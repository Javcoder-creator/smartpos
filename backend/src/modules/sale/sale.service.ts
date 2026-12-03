import { v4 as uuidv4 } from 'uuid';
import { Op } from 'sequelize';
import {
  sequelize,
  Sale,
  SaleItem,
  Payment,
  Product,
  Warehouse,
  Branch,
  Business,
  User,
  Customer,
  CashierShift,
  StockMovement,
  Return,
  ReturnItem,
} from '../../database/models';
import { AppError } from '../../utils/AppError';
import { parsePagination, buildPaginationMeta } from '../../utils/pagination';
import { InventoryService } from '../inventory/inventory.service';
import { ShiftService } from '../shift/shift.service';

export interface CheckoutItemInput {
  productId: string;
  variantId?: string;
  quantity: number;
  unitPrice?: number;
  discountAmount?: number;
}

export interface CheckoutPaymentInput {
  method: 'cash' | 'card' | 'transfer' | 'split';
  amount: number;
  reference?: string;
}

export interface CheckoutInput {
  branchId: string;
  warehouseId?: string;
  customerId?: string;
  shiftId?: string;
  items: CheckoutItemInput[];
  discountAmount?: number;
  discountPercent?: number;
  payments: CheckoutPaymentInput[];
  notes?: string;
}

export class SaleService {
  /**
   * Helper to generate unique sale number: CHK-YYYYMMDD-XXXX
   */
  private static generateSaleNumber(): string {
    const today = new Date();
    const dateStr = today.toISOString().slice(0, 10).replace(/-/g, '');
    const rand = Math.floor(1000 + Math.random() * 9000);
    return `CHK-${dateStr}-${rand}`;
  }

  /**
   * Process Checkout / Complete Sale
   */
  static async checkout(businessId: string, userId: string, data: CheckoutInput, userRole?: string) {
    if (!data.items || data.items.length === 0) {
      throw new AppError('Savatchada kamida bitta mahsulot bo‘lishi kerak', 400);
    }

    if (!data.branchId) {
      throw new AppError('Filial tanlanishi shart', 400);
    }

    // Verify branch belongs to this tenant
    const branch = await Branch.findOne({
      where: { id: data.branchId, businessId, isActive: true },
    });
    if (!branch) {
      throw new AppError('Filial topilmadi', 404);
    }

    // Determine and verify target warehouse belongs to this tenant
    let warehouseId = data.warehouseId;
    if (warehouseId) {
      const wh = await Warehouse.findOne({
        where: { id: warehouseId, businessId, isActive: true },
      });
      if (!wh) {
        throw new AppError('Ombor topilmadi', 404);
      }
    } else {
      const defaultWarehouse = await Warehouse.findOne({
        where: { businessId, branchId: data.branchId, isActive: true },
        order: [['isDefault', 'DESC']],
      });
      if (!defaultWarehouse) {
        throw new AppError('Ushbu filial uchun ombor topilmadi', 400);
      }
      warehouseId = defaultWarehouse.id;
    }

    // Verify customer belongs to this tenant if specified
    if (data.customerId) {
      const customerExists = await Customer.findOne({
        where: { id: data.customerId, businessId, isActive: true },
      });
      if (!customerExists) {
        throw new AppError('Mijoz topilmadi', 404);
      }
    }

    // Validate top-level numeric inputs
    if (data.discountAmount !== undefined && (!Number.isFinite(Number(data.discountAmount)) || Number(data.discountAmount) < 0)) {
      throw new AppError('Chegirma summasi manfiy bo‘lishi mumkin emas', 400);
    }
    if (
      data.discountPercent !== undefined &&
      (!Number.isFinite(Number(data.discountPercent)) || Number(data.discountPercent) < 0 || Number(data.discountPercent) > 100)
    ) {
      throw new AppError('Chegirma foizi 0 dan 100 gacha bo‘lishi kerak', 400);
    }

    const paymentsList = data.payments || [];
    for (const p of paymentsList) {
      const amt = Number(p.amount);
      if (!Number.isFinite(amt) || amt < 0) {
        throw new AppError('To‘lov summasi manfiy bo‘lishi mumkin emas', 400);
      }
    }

    // Determine active cashier shift
    let shiftId = data.shiftId;
    if (shiftId) {
      const shiftExists = await CashierShift.findOne({
        where: { id: shiftId, businessId, status: 'open' },
      });
      if (!shiftExists) {
        throw new AppError('Faol kassa smenasi topilmadi', 404);
      }
    } else {
      const activeShift = await ShiftService.getCurrentShift(userId, businessId);
      if (activeShift) {
        shiftId = activeShift.id;
      }
    }

    // Validate item quantities & prices before entering transaction
    const qtyByProduct = new Map<string, number>();
    for (const item of data.items) {
      const qty = Number(item.quantity);
      if (!item.productId || !Number.isFinite(qty) || qty <= 0) {
        throw new AppError('Mahsulot miqdori musbat bo‘lishi kerak', 400);
      }
      if (item.discountAmount !== undefined && (!Number.isFinite(Number(item.discountAmount)) || Number(item.discountAmount) < 0)) {
        throw new AppError('Mahsulot chegirmasi manfiy bo‘lishi mumkin emas', 400);
      }
      if (item.unitPrice !== undefined && (!Number.isFinite(Number(item.unitPrice)) || Number(item.unitPrice) < 0)) {
        throw new AppError('Mahsulot narxi manfiy bo‘lishi mumkin emas', 400);
      }
      qtyByProduct.set(item.productId, (qtyByProduct.get(item.productId) || 0) + qty);
    }

    const sortedProductIds = Array.from(qtyByProduct.keys()).sort();

    // Execute atomic transaction with row-level lock on products
    return await sequelize.transaction(async (t) => {
      const products = await Product.findAll({
        where: {
          id: { [Op.in]: sortedProductIds },
          businessId,
          isActive: true,
        },
        order: [['id', 'ASC']],
        lock: t.LOCK.UPDATE,
        transaction: t,
      });

      const productMap = new Map<string, Product>();
      products.forEach((p) => productMap.set(p.id, p));

      for (const pid of sortedProductIds) {
        const prod = productMap.get(pid);
        if (!prod) {
          throw new AppError(`Mahsulot topilmadi yoki faol emas (ID: ${pid})`, 404);
        }
      }

      // Check aggregated warehouse stock under lock and track running stock per product
      const runningStockMap = new Map<string, number>();
      for (const pid of sortedProductIds) {
        const prod = productMap.get(pid)!;
        const currentStock =
          Number(
            await StockMovement.sum('quantity', {
              where: { businessId, productId: pid, warehouseId },
              transaction: t,
            })
          ) || 0;
        runningStockMap.set(pid, currentStock);

        const requestedTotal = qtyByProduct.get(pid) || 0;
        if (prod.trackInventory !== false && !prod.allowNegativeStock && currentStock < requestedTotal) {
          throw new AppError(
            `"${prod.name}" uchun omborda yetarli qoldiq mavjud emas (Mavjud: ${currentStock}, so‘ralgan: ${requestedTotal})`,
            400
          );
        }
      }

      // Calculate line items & enforce cashier pricing rules
      let grossItemValue = 0;
      let totalItemDiscounts = 0;
      let calculatedSubtotal = 0;
      const preparedItems: Array<{
        id: string;
        productId: string;
        variantId?: string;
        quantity: number;
        unitPrice: number;
        purchasePrice: number;
        discountAmount: number;
        totalPrice: number;
        unit: string;
      }> = [];

      for (const item of data.items) {
        const prod = productMap.get(item.productId)!;
        const sellingPrice = Number(prod.sellingPrice);
        const unitPrice = item.unitPrice !== undefined ? Number(item.unitPrice) : sellingPrice;

        if (userRole === 'cashier' && item.unitPrice !== undefined && unitPrice < sellingPrice) {
          throw new AppError('Kassir belgilangan sotish narxidan past narxda sota olmaydi', 403);
        }

        const purchasePrice = Number(prod.purchasePrice ?? (prod as any).costPrice) || 0;
        const itemDiscount = Number(item.discountAmount) || 0;
        const lineGross = Number(item.quantity) * unitPrice;
        const lineTotal = Math.max(0, lineGross - itemDiscount);

        grossItemValue += lineGross;
        totalItemDiscounts += itemDiscount;
        calculatedSubtotal += lineTotal;

        preparedItems.push({
          id: uuidv4(),
          productId: prod.id,
          variantId: item.variantId,
          quantity: Number(item.quantity),
          unitPrice,
          purchasePrice,
          discountAmount: itemDiscount,
          totalPrice: lineTotal,
          unit: prod.unit || 'dona',
        });
      }

      // Calculate global discounts and final totals
      let globalDiscount = Number(data.discountAmount) || 0;
      if (data.discountPercent && data.discountPercent > 0) {
        if (userRole === 'cashier' && Number(data.discountPercent) > 20) {
          throw new AppError('Kassir 20% dan ortiq chegirma bera olmaydi', 403);
        }
        globalDiscount += (calculatedSubtotal * Number(data.discountPercent)) / 100;
      }

      if (userRole === 'cashier' && grossItemValue > 0 && globalDiscount + totalItemDiscounts > grossItemValue * 0.2 + 0.01) {
        throw new AppError('Kassir 20% dan ortiq chegirma bera olmaydi', 403);
      }

      const totalAmount = Math.max(0, calculatedSubtotal - globalDiscount);

      // Sum payments
      const totalPaid = paymentsList.reduce((acc, p) => acc + Number(p.amount), 0);

      let changeAmount = 0;
      let debtAmount = 0;

      if (totalPaid >= totalAmount) {
        changeAmount = totalPaid - totalAmount;
      } else {
        debtAmount = totalAmount - totalPaid;
      }

      // Check credit / debt sale rule
      if (debtAmount > 0 && !data.customerId) {
        throw new AppError('Qarz (nasiya) savdoni amalga oshirish uchun mijoz tanlanishi shart', 400);
      }

      const saleId = uuidv4();
      const saleNumber = this.generateSaleNumber();

      // 1. Create Sale record
      const sale = await Sale.create(
        {
          id: saleId,
          businessId,
          branchId: data.branchId,
          customerId: data.customerId,
          userId,
          shiftId,
          saleNumber,
          subtotal: calculatedSubtotal,
          discountAmount: globalDiscount,
          discountPercent: Number(data.discountPercent) || 0,
          taxAmount: 0,
          totalAmount,
          paidAmount: Math.min(totalPaid, totalAmount),
          changeAmount,
          debtAmount,
          status: 'completed',
          notes: data.notes,
          completedAt: new Date(),
        },
        { transaction: t }
      );

      // 2. Create Sale Items & Deduct Stock
      for (const item of preparedItems) {
        await SaleItem.create(
          {
            id: item.id,
            saleId,
            productId: item.productId,
            variantId: item.variantId,
            businessId,
            quantity: item.quantity,
            unitPrice: item.unitPrice,
            purchasePrice: item.purchasePrice,
            discountAmount: item.discountAmount,
            totalPrice: item.totalPrice,
            unit: item.unit,
          },
          { transaction: t }
        );

        const prevQty = runningStockMap.get(item.productId) ?? 0;
        const nextQty = prevQty - Math.abs(item.quantity);
        runningStockMap.set(item.productId, nextQty);

        // 3. Record Stock Movement (Inventory Deduction)
        await StockMovement.create(
          {
            id: uuidv4(),
            businessId,
            warehouseId: warehouseId!,
            productId: item.productId,
            variantId: item.variantId,
            userId,
            type: 'sale_out',
            quantity: -Math.abs(item.quantity),
            previousQty: prevQty,
            currentQty: nextQty,
            unitCost: item.purchasePrice,
            referenceType: 'sale',
            referenceId: saleId,
            notes: `Sotuv № ${saleNumber}`,
          },
          { transaction: t }
        );
      }

      // 4. Create Payment records
      for (const p of paymentsList) {
        if (Number(p.amount) > 0) {
          await Payment.create(
            {
              id: uuidv4(),
              businessId,
              saleId,
              amount: Number(p.amount),
              method: p.method,
              reference: p.reference,
              receivedAt: new Date(),
            },
            { transaction: t }
          );
        }
      }

      // 5. If debt exists, increment customer balance
      if (debtAmount > 0 && data.customerId) {
        const customer = await Customer.findOne({
          where: { id: data.customerId, businessId },
          transaction: t,
        });
        if (customer) {
          await customer.update(
            {
              balance: Number(customer.balance) + debtAmount,
            },
            { transaction: t }
          );
        }
      }

      // 6. Sodiqlik ballari (Loyalty points: 1% cashback in points)
      if (data.customerId) {
        const customer = await Customer.findOne({
          where: { id: data.customerId, businessId },
          transaction: t,
        });
        if (customer) {
          const earnedPoints = Math.floor(totalAmount * 0.01);
          await customer.update(
            {
              loyaltyPoints: Number(customer.loyaltyPoints) + earnedPoints,
            },
            { transaction: t }
          );
        }
      }

      // 7. Update cashier shift totals if active
      if (shiftId) {
        const shift = await CashierShift.findOne({
          where: { id: shiftId, businessId },
          transaction: t,
        });
        if (shift) {
          await shift.update(
            {
              totalSales: Number(shift.totalSales) + totalAmount,
            },
            { transaction: t }
          );
        }
      }

      return sale;
    });
  }

  /**
   * Hold Sale (Savdoni kechiktirib turish)
   */
  static async holdSale(businessId: string, userId: string, data: CheckoutInput) {
    if (!data.items || data.items.length === 0) {
      throw new AppError('Savatcha bo‘sh', 400);
    }

    const saleId = uuidv4();
    const saleNumber = `HELD-${Date.now().toString().slice(-6)}`;

    let subtotal = 0;
    const itemsData = data.items.map((it) => {
      const price = Number(it.unitPrice) || 0;
      const total = it.quantity * price;
      subtotal += total;
      return {
        id: uuidv4(),
        saleId,
        productId: it.productId,
        variantId: it.variantId,
        businessId,
        quantity: it.quantity,
        unitPrice: price,
        purchasePrice: 0,
        discountAmount: 0,
        totalPrice: total,
        unit: 'dona',
      };
    });

    const sale = await sequelize.transaction(async (t) => {
      const createdSale = await Sale.create(
        {
          id: saleId,
          businessId,
          branchId: data.branchId,
          customerId: data.customerId,
          userId,
          shiftId: data.shiftId,
          saleNumber,
          subtotal,
          discountAmount: 0,
          discountPercent: 0,
          taxAmount: 0,
          totalAmount: subtotal,
          paidAmount: 0,
          changeAmount: 0,
          debtAmount: 0,
          status: 'held',
          notes: data.notes || 'Kechiktirilgan chek',
        },
        { transaction: t }
      );

      for (const item of itemsData) {
        await SaleItem.create(item, { transaction: t });
      }

      return createdSale;
    });

    return this.getById(sale.id, businessId);
  }

  /**
   * Get all currently held sales
   */
  static async getHeldSales(businessId: string, branchId?: string) {
    const where: any = { businessId, status: 'held' };
    if (branchId) where.branchId = branchId;

    return Sale.findAll({
      where,
      include: [
        { model: Customer, as: 'customer', attributes: ['id', 'firstName', 'lastName', 'phone'] },
        {
          model: SaleItem,
          as: 'items',
          include: [{ model: Product, as: 'product', attributes: ['id', 'name', 'sku', 'unit', 'sellingPrice'] }],
        },
      ],
      order: [['createdAt', 'DESC']],
    });
  }

  /**
   * Resume and remove held sale
   */
  static async resumeSale(saleId: string, businessId: string) {
    const sale = await Sale.findOne({
      where: { id: saleId, businessId, status: 'held' },
      include: [
        { model: Customer, as: 'customer' },
        {
          model: SaleItem,
          as: 'items',
          include: [{ model: Product, as: 'product' }],
        },
      ],
    });

    if (!sale) {
      throw new AppError('Kechiktirilgan chek topilmadi', 404);
    }

    // Delete held sale record so it can be re-checked out
    await SaleItem.destroy({ where: { saleId } });
    await Sale.destroy({ where: { id: saleId } });

    return sale;
  }

  /**
   * Return items from a completed sale / Refund
   */
  static async returnSale(
    saleId: string,
    businessId: string,
    userId: string,
    data: {
      items: Array<{ itemId: string; quantity: number }>;
      reason?: string;
      refundMethod?: 'cash' | 'card';
    }
  ) {
    if (!Array.isArray(data.items) || data.items.length === 0) {
      throw new AppError('Qaytarish uchun kamida bitta mahsulot tanlanishi shart', 400);
    }

    return await sequelize.transaction(async (t) => {
      // Lock Sale row without outer-join includes (PostgreSQL FOR UPDATE constraint)
      const sale = await Sale.findOne({
        where: { id: saleId, businessId },
        lock: t.LOCK.UPDATE,
        transaction: t,
      });

      if (!sale) {
        throw new AppError('Sotuv hujjati topilmadi', 404);
      }

      if (sale.status === 'cancelled' || sale.status === 'held') {
        throw new AppError('Bekor qilingan yoki kechiktirilgan chekni qaytarib bo‘lmaydi', 400);
      }

      const saleItems = await SaleItem.findAll({
        where: { saleId: sale.id, businessId },
        transaction: t,
      });

      if (saleItems.length === 0) {
        throw new AppError('Chek tarkibida mahsulot topilmadi', 400);
      }

      const defaultWarehouse = await Warehouse.findOne({
        where: { businessId, branchId: sale.branchId, isActive: true },
        order: [['isDefault', 'DESC']],
        transaction: t,
      });
      if (!defaultWarehouse) {
        throw new AppError('Omborxona topilmadi', 400);
      }

      // Compute already-returned quantities per saleItemId
      const existingReturnItems = await ReturnItem.findAll({
        where: {
          businessId,
          saleItemId: { [Op.in]: saleItems.map((it) => it.id) },
        },
        transaction: t,
      });

      const returnedByItem = new Map<string, number>();
      let alreadyReturnedTotalQty = 0;
      for (const ri of existingReturnItems) {
        const q = Number(ri.quantity) || 0;
        if (ri.saleItemId) {
          returnedByItem.set(ri.saleItemId, (returnedByItem.get(ri.saleItemId) || 0) + q);
        }
        alreadyReturnedTotalQty += q;
      }

      const totalSoldQty = saleItems.reduce((sum, it) => sum + Number(it.quantity), 0);

      let returnTotal = 0;
      let currentReturnTotalQty = 0;
      const returnNumber = `RET-${Date.now().toString().slice(-6)}`;
      const returnId = uuidv4();

      // Pre-validate every requested return line before inserting rows
      const validatedLines: Array<{ saleItem: SaleItem; returnQty: number; itemRefund: number }> = [];
      const pendingQtyInRequest = new Map<string, number>();

      for (const reqItem of data.items) {
        const saleItem = saleItems.find((it) => it.id === reqItem.itemId);
        if (!saleItem) {
          throw new AppError('Chekda bunday mahsulot qatori topilmadi', 400);
        }

        const reqQty = Number(reqItem.quantity);
        if (!Number.isFinite(reqQty) || reqQty <= 0) {
          throw new AppError('Qaytarish miqdori musbat bo‘lishi kerak', 400);
        }

        const prior = (returnedByItem.get(saleItem.id) || 0) + (pendingQtyInRequest.get(saleItem.id) || 0);
        const remainingQty = Number(saleItem.quantity) - prior;

        if (reqQty > remainingQty + 0.0001) {
          throw new AppError('Qaytarish miqdori chekdagi qolgan miqdordan oshib ketdi yoki allaqachon qaytarilgan', 400);
        }

        pendingQtyInRequest.set(saleItem.id, (pendingQtyInRequest.get(saleItem.id) || 0) + reqQty);
        const itemRefund = reqQty * Number(saleItem.unitPrice);
        returnTotal += itemRefund;
        currentReturnTotalQty += reqQty;

        validatedLines.push({ saleItem, returnQty: reqQty, itemRefund });
      }

      if (validatedLines.length === 0) {
        throw new AppError('Qaytarish uchun yaroqli mahsulot topilmadi', 400);
      }

      // 1. Create Return record
      const returnRecord = await Return.create(
        {
          id: returnId,
          businessId,
          saleId: sale.id,
          userId,
          returnNumber,
          totalAmount: returnTotal,
          reason: data.reason || 'Mijoz tomonidan qaytarildi',
          status: 'completed',
        },
        { transaction: t }
      );

      // 2. Process return items & restore stock
      for (const line of validatedLines) {
        const { saleItem, returnQty, itemRefund } = line;

        await ReturnItem.create(
          {
            id: uuidv4(),
            returnId,
            saleItemId: saleItem.id,
            productId: saleItem.productId,
            businessId,
            quantity: returnQty,
            unitPrice: Number(saleItem.unitPrice),
            totalPrice: itemRefund,
          },
          { transaction: t }
        );

        const prevQty =
          Number(
            await StockMovement.sum('quantity', {
              where: { businessId, productId: saleItem.productId, warehouseId: defaultWarehouse.id },
              transaction: t,
            })
          ) || 0;

        await StockMovement.create(
          {
            id: uuidv4(),
            businessId,
            warehouseId: defaultWarehouse.id,
            productId: saleItem.productId,
            variantId: saleItem.variantId,
            userId,
            type: 'return_in',
            quantity: Math.abs(returnQty),
            previousQty: prevQty,
            currentQty: prevQty + Math.abs(returnQty),
            unitCost: Number(saleItem.purchasePrice),
            referenceType: 'return',
            referenceId: returnId,
            notes: `Tovar qaytarilishi: ${returnNumber}`,
          },
          { transaction: t }
        );
      }

      // 3. Only mark sale as 'returned' once total returned quantity covers total sold quantity
      if (alreadyReturnedTotalQty + currentReturnTotalQty >= totalSoldQty - 0.0001) {
        await sale.update({ status: 'returned' }, { transaction: t });
      }

      // 4. Increment CashierShift.totalReturns if sale belonged to a shift
      if (sale.shiftId) {
        const shift = await CashierShift.findOne({
          where: { id: sale.shiftId, businessId },
          transaction: t,
        });
        if (shift) {
          await shift.update(
            { totalReturns: Number(shift.totalReturns) + returnTotal },
            { transaction: t }
          );
        }
      }

      // 5. Adjust customer debt if sale had debt
      if (sale.customerId && Number(sale.debtAmount) > 0) {
        const customer = await Customer.findOne({
          where: { id: sale.customerId, businessId },
          transaction: t,
        });
        if (customer) {
          const debtReduction = Math.min(Number(sale.debtAmount), returnTotal);
          await customer.update(
            { balance: Math.max(0, Number(customer.balance) - debtReduction) },
            { transaction: t }
          );
        }
      }

      return returnRecord;
    });
  }

  /**
   * Batch-attach returnedQuantity / remainingQuantity / returnState to sales & items
   */
  private static async attachReturnMetadata(sales: Sale[], businessId: string) {
    const plainSales = sales.map((s) => s.toJSON() as any);
    const allItemIds: string[] = [];
    for (const s of plainSales) {
      if (Array.isArray(s.items)) {
        for (const it of s.items) {
          if (it?.id) allItemIds.push(it.id);
        }
      }
    }

    const returnedMap = new Map<string, number>();
    if (allItemIds.length > 0) {
      const returnItems = await ReturnItem.findAll({
        where: {
          businessId,
          saleItemId: { [Op.in]: allItemIds },
        },
        attributes: ['saleItemId', 'quantity'],
        raw: true,
      });

      for (const ri of returnItems as any[]) {
        if (!ri.saleItemId) continue;
        returnedMap.set(
          ri.saleItemId,
          (returnedMap.get(ri.saleItemId) || 0) + (Number(ri.quantity) || 0)
        );
      }
    }

    for (const s of plainSales) {
      let totalSold = 0;
      let totalReturned = 0;
      if (Array.isArray(s.items)) {
        for (const it of s.items) {
          const sold = Number(it.quantity) || 0;
          const ret = returnedMap.get(it.id) || 0;
          it.returnedQuantity = ret;
          it.remainingQuantity = Math.max(0, Math.round((sold - ret) * 1000) / 1000);
          totalSold += sold;
          totalReturned += ret;
        }
      }

      s.returnedQuantity = Math.round(totalReturned * 1000) / 1000;
      if (s.status === 'returned' || (totalSold > 0 && totalReturned >= totalSold - 0.0001)) {
        s.returnState = 'full';
      } else if (totalReturned > 0.0001) {
        s.returnState = 'partial';
      } else {
        s.returnState = 'none';
      }
    }

    return plainSales;
  }

  /**
   * List sales history with filters
   */
  static async list(
    businessId: string,
    query: {
      search?: string;
      branchId?: string;
      userId?: string;
      customerId?: string;
      status?: string;
      startDate?: string;
      endDate?: string;
      page?: any;
      limit?: any;
    }
  ) {
    const { page, limit, offset } = parsePagination(query);

    const where: any = { businessId };
    if (query.branchId) where.branchId = query.branchId;
    if (query.userId) where.userId = query.userId;
    if (query.customerId) where.customerId = query.customerId;
    if (query.status) where.status = query.status;

    if (query.search) {
      where.saleNumber = { [Op.iLike]: `%${query.search}%` };
    }

    if (query.startDate && query.endDate) {
      where.createdAt = {
        [Op.between]: [new Date(query.startDate), new Date(query.endDate)],
      };
    }

    const { count, rows: sales } = await Sale.findAndCountAll({
      where,
      limit,
      offset,
      order: [['createdAt', 'DESC']],
      include: [
        { model: Business, as: 'business', attributes: ['id', 'name', 'phone', 'address'] },
        { model: Branch, as: 'branch', attributes: ['id', 'name', 'phone', 'address'] },
        { model: Customer, as: 'customer', attributes: ['id', 'firstName', 'lastName', 'phone'] },
        { model: User, as: 'cashier', attributes: ['id', 'firstName', 'lastName'] },
        { model: Payment, as: 'payments' },
        {
          model: SaleItem,
          as: 'items',
          include: [{ model: Product, as: 'product', attributes: ['id', 'name', 'sku', 'unit'] }],
        },
      ],
      distinct: true,
    });

    const enrichedSales = await this.attachReturnMetadata(sales, businessId);

    return {
      sales: enrichedSales,
      meta: buildPaginationMeta(count, page, limit),
    };
  }

  /**
   * Get single sale details by ID
   */
  static async getById(id: string, businessId: string) {
    const sale = await Sale.findOne({
      where: { id, businessId },
      include: [
        { model: Business, as: 'business', attributes: ['id', 'name', 'phone', 'address'] },
        { model: Branch, as: 'branch', attributes: ['id', 'name', 'address', 'phone'] },
        { model: Customer, as: 'customer', attributes: ['id', 'firstName', 'lastName', 'phone', 'balance', 'loyaltyPoints'] },
        { model: User, as: 'cashier', attributes: ['id', 'firstName', 'lastName', 'email'] },
        { model: Payment, as: 'payments' },
        {
          model: SaleItem,
          as: 'items',
          include: [{ model: Product, as: 'product', attributes: ['id', 'name', 'sku', 'unit', 'sellingPrice'] }],
        },
      ],
    });

    if (!sale) {
      throw new AppError('Sotuv hujjati topilmadi', 404);
    }

    const [enriched] = await this.attachReturnMetadata([sale], businessId);
    return enriched;
  }

  /**
   * Public read-only electronic receipt verification by saleNumber (used when scanning receipt QR code)
   */
  static async getPublicReceiptByNumber(saleNumber: string) {
    const normalized = String(saleNumber || '').trim();
    if (!normalized || normalized.length > 64) {
      throw new AppError('Chek raqami noto‘g‘ri', 400);
    }

    const sale = await Sale.findOne({
      where: { saleNumber: normalized },
      include: [
        { model: Business, as: 'business', attributes: ['name', 'phone', 'address'] },
        { model: Branch, as: 'branch', attributes: ['name', 'phone', 'address'] },
        { model: Payment, as: 'payments', attributes: ['method', 'amount'] },
        {
          model: SaleItem,
          as: 'items',
          attributes: ['id', 'quantity', 'unitPrice', 'discountAmount', 'totalPrice'],
          include: [{ model: Product, as: 'product', attributes: ['name', 'unit'] }],
        },
      ],
    });

    if (!sale || sale.status === 'held') {
      throw new AppError('Elektron chek topilmadi', 404);
    }

    const plain = sale.toJSON() as any;

    return {
      saleNumber: plain.saleNumber,
      status: plain.status,
      createdAt: plain.completedAt || plain.createdAt,
      subtotal: Number(plain.subtotal || 0),
      discountAmount: Number(plain.discountAmount || 0),
      totalAmount: Number(plain.totalAmount || 0),
      paidAmount: Number(plain.paidAmount || 0),
      changeAmount: Number(plain.changeAmount || 0),
      debtAmount: Number(plain.debtAmount || 0),
      business: {
        name: plain.business?.name || 'DokonPro',
        phone: plain.business?.phone || null,
        address: plain.business?.address || null,
      },
      branch: {
        name: plain.branch?.name || null,
        phone: plain.branch?.phone || null,
        address: plain.branch?.address || null,
      },
      items: (plain.items || []).map((it: any) => ({
        name: it.product?.name || 'Mahsulot',
        unit: it.product?.unit || 'dona',
        quantity: Number(it.quantity || 0),
        unitPrice: Number(it.unitPrice || 0),
        discountAmount: Number(it.discountAmount || 0),
        totalPrice: Number(it.totalPrice || 0),
      })),
      payments: (plain.payments || []).map((p: any) => ({
        method: p.method,
        amount: Number(p.amount || 0),
      })),
    };
  }
}
