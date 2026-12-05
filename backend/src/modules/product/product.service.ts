import { Op } from 'sequelize';
import { v4 as uuidv4 } from 'uuid';
import * as XLSX from 'xlsx';
import {
  sequelize,
  Product,
  Category,
  Brand,
  Barcode,
  ProductVariant,
  StockMovement,
  Warehouse,
} from '../../database/models';
import { AppError } from '../../utils/AppError';
import { parsePagination, buildPaginationMeta } from '../../utils/pagination';
import { SubscriptionService } from '../subscription/subscription.service';

export interface ProductFilterQuery {
  page?: string | number;
  limit?: string | number;
  search?: string;
  categoryId?: string;
  brandId?: string;
  isActive?: string | boolean;
  [key: string]: any;
}

export class ProductService {
  static async list(businessId: string, query: ProductFilterQuery) {
    const { page, limit, offset } = parsePagination(query);

    const where: any = { businessId };

    if (query.isActive !== undefined) {
      where.isActive = String(query.isActive) === 'true';
    }

    if (query.categoryId) {
      where.categoryId = query.categoryId;
    }

    if (query.brandId) {
      where.brandId = query.brandId;
    }

    if (query.search) {
      const search = query.search.trim();
      // Also search barcodes
      const matchedBarcodes = await Barcode.findAll({
        where: { businessId, barcode: { [Op.iLike]: `%${search}%` } },
        attributes: ['productId'],
      });
      const productIdsFromBarcodes = matchedBarcodes.map((b) => b.productId);

      where[Op.or] = [
        { name: { [Op.iLike]: `%${search}%` } },
        { sku: { [Op.iLike]: `%${search}%` } },
        { id: { [Op.in]: productIdsFromBarcodes } },
      ];
    }

    const { count, rows } = await Product.findAndCountAll({
      where,
      limit,
      offset,
      order: [['createdAt', 'DESC']],
      include: [
        { model: Category, as: 'category', attributes: ['id', 'name', 'slug'] },
        { model: Brand, as: 'brand', attributes: ['id', 'name', 'slug'] },
        { model: Barcode, as: 'barcodes', attributes: ['id', 'barcode', 'type'] },
        { model: ProductVariant, as: 'variants' },
      ],
      distinct: true,
    });

    const productIds = rows.map((p) => p.id);
    const stockMap = new Map<string, number>();

    if (productIds.length > 0) {
      const grouped = (await StockMovement.findAll({
        attributes: [
          ['product_id', 'productId'],
          [sequelize.fn('SUM', sequelize.col('quantity')), 'totalQty'],
        ],
        where: { businessId, productId: { [Op.in]: productIds } },
        group: ['product_id'],
        raw: true,
      })) as unknown as Array<{ productId: string; totalQty: string | number }>;

      grouped.forEach((row) => stockMap.set(row.productId, Number(row.totalQty) || 0));
    }

    rows.forEach((row) => {
      row.setDataValue('currentStock' as any, stockMap.get(row.id) || 0);
    });

    const meta = buildPaginationMeta(count, page, limit);

    return { products: rows, meta };
  }

  static async getById(id: string, businessId: string) {
    const product = await Product.findOne({
      where: { id, businessId },
      include: [
        { model: Category, as: 'category' },
        { model: Brand, as: 'brand' },
        { model: Barcode, as: 'barcodes' },
        { model: ProductVariant, as: 'variants' },
      ],
    });

    if (!product) {
      throw new AppError('Mahsulot topilmadi', 404);
    }

    const totalStock = await StockMovement.sum('quantity', {
      where: { businessId, productId: product.id },
    });
    product.setDataValue('currentStock' as any, Number(totalStock) || 0);

    return product;
  }

  static async getByBarcode(barcodeStr: string, businessId: string) {
    // 1. Check Barcode table
    const barcodeRecord = await Barcode.findOne({
      where: { barcode: barcodeStr.trim(), businessId },
      include: [
        {
          model: Product,
          as: 'product',
          include: [
            { model: Category, as: 'category' },
            { model: Brand, as: 'brand' },
            { model: Barcode, as: 'barcodes' },
            { model: ProductVariant, as: 'variants' },
          ],
        },
      ],
    });

    if (barcodeRecord && (barcodeRecord as any).product) {
      return (barcodeRecord as any).product;
    }

    // 2. Check Product SKU directly
    const productBySku = await Product.findOne({
      where: { sku: barcodeStr.trim(), businessId },
      include: [
        { model: Category, as: 'category' },
        { model: Brand, as: 'brand' },
        { model: Barcode, as: 'barcodes' },
        { model: ProductVariant, as: 'variants' },
      ],
    });

    if (productBySku) {
      return productBySku;
    }

    throw new AppError(`Shtrix-kod (${barcodeStr}) bo‘yicha mahsulot topilmadi`, 404);
  }

  static async create(
    businessId: string,
    data: {
      name: string;
      categoryId?: string;
      brandId?: string;
      sku?: string;
      barcode?: string;
      barcodes?: string[];
      purchasePrice: number;
      sellingPrice: number;
      wholesalePrice?: number;
      minStockQty?: number;
      initialStock?: number;
      quantity?: number;
      warehouseId?: string;
      unit?: string;
      description?: string;
      imageUrl?: string;
      trackInventory?: boolean;
      allowNegativeStock?: boolean;
      expirationDate?: string;
      variants?: Array<{ name: string; sku?: string; purchasePrice?: number; sellingPrice?: number }>;
    },
    userId?: string
  ) {
    await SubscriptionService.assertQuota(businessId, 'products');

    const rawInitialStock = data.initialStock ?? data.quantity;
    const initialQty =
      rawInitialStock !== undefined && rawInitialStock !== null && String(rawInitialStock).trim() !== ''
        ? Number(rawInitialStock)
        : 0;
    if (Number.isNaN(initialQty) || initialQty < 0) {
      throw new AppError('Boshlang‘ich qoldiq 0 dan kichik bo‘lishi mumkin emas', 400);
    }

    const transaction = await sequelize.transaction();

    try {
      // 1. SKU generation
      let sku = data.sku ? data.sku.trim() : null;
      if (!sku) {
        sku = `DP-${Date.now().toString().slice(-6)}-${Math.floor(Math.random() * 900 + 100)}`;
      }

      // Check unique SKU per business
      const existingSku = await Product.findOne({ where: { businessId, sku } });
      if (existingSku) {
        throw new AppError(`Ushbu SKU (${sku}) allaqachon mavjud`, 400);
      }

      // 2. Slug generation (collision-free even during fast bulk Excel imports)
      let baseSlug = data.name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      if (!baseSlug) baseSlug = 'product';
      const slug = `${baseSlug}-${uuidv4().slice(0, 6)}`;

      // 3. Create Product
      const product = await Product.create(
        {
          id: uuidv4(),
          businessId,
          categoryId: data.categoryId || undefined,
          brandId: data.brandId || undefined,
          name: data.name,
          slug,
          sku,
          description: data.description,
          purchasePrice: Number(data.purchasePrice ?? (data as any).costPrice) || 0,
          sellingPrice: data.sellingPrice || 0,
          wholesalePrice: data.wholesalePrice || undefined,
          minStockQty: data.minStockQty || 0,
          unit: data.unit || 'dona',
          imageUrl: data.imageUrl,
          trackInventory: data.trackInventory ?? true,
          allowNegativeStock: data.allowNegativeStock ?? false,
          expirationDate: data.expirationDate as any,
          isActive: true,
        },
        { transaction }
      );

      // 4. Barcodes
      const barcodeList: string[] = [];
      if (data.barcode && data.barcode.trim()) {
        barcodeList.push(data.barcode.trim());
      }
      if (Array.isArray(data.barcodes)) {
        for (const b of data.barcodes) {
          if (b && !barcodeList.includes(b.trim())) barcodeList.push(b.trim());
        }
      }

      // If no barcode provided, generate standard EAN-13 compatible or Code-128 barcode
      if (barcodeList.length === 0) {
        const generatedBarcode = '200' + Date.now().toString().slice(-9) + Math.floor(Math.random() * 10);
        barcodeList.push(generatedBarcode);
      }

      for (const bc of barcodeList) {
        await Barcode.create(
          {
            id: uuidv4(),
            productId: product.id,
            businessId,
            barcode: bc,
            type: bc.length === 13 ? 'ean13' : 'code128',
          },
          { transaction }
        );
      }

      // 5. Variants (optional)
      if (Array.isArray(data.variants) && data.variants.length > 0) {
        for (const v of data.variants) {
          const variantSku = v.sku || `${sku}-${v.name.toLowerCase().replace(/\s+/g, '-')}`;
          await ProductVariant.create(
            {
              id: uuidv4(),
              productId: product.id,
              businessId,
              name: v.name,
              sku: variantSku,
              purchasePrice: v.purchasePrice || product.purchasePrice,
              sellingPrice: v.sellingPrice || product.sellingPrice,
              isActive: true,
            },
            { transaction }
          );
        }
      }

      // 6. Optional initial stock movement
      if (initialQty > 0) {
        let targetWarehouse: Warehouse | null = null;
        if (data.warehouseId) {
          targetWarehouse = await Warehouse.findOne({
            where: { id: data.warehouseId, businessId, isActive: true },
            transaction,
          });
          if (!targetWarehouse) {
            throw new AppError('Tanlangan ombor topilmadi', 404);
          }
        } else {
          targetWarehouse = await Warehouse.findOne({
            where: { businessId, isActive: true },
            order: [
              ['isDefault', 'DESC'],
              ['createdAt', 'ASC'],
            ],
            transaction,
          });
        }

        if (targetWarehouse && userId) {
          await StockMovement.create(
            {
              id: uuidv4(),
              businessId,
              productId: product.id,
              warehouseId: targetWarehouse.id,
              type: 'adjustment',
              quantity: initialQty,
              previousQty: 0,
              currentQty: initialQty,
              referenceType: 'initial_stock',
              notes: 'Boshlang‘ich qoldiq',
              userId,
            },
            { transaction }
          );
        }
      }

      await transaction.commit();
      return this.getById(product.id, businessId);
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  static async update(id: string, businessId: string, data: any) {
    const product = await this.getById(id, businessId);
    const transaction = await sequelize.transaction();

    try {
      await product.update(data, { transaction });

      // Update barcodes if provided
      if (data.barcode) {
        const existingBc = await Barcode.findOne({ where: { productId: id, businessId } });
        if (existingBc) {
          await existingBc.update({ barcode: data.barcode.trim() }, { transaction });
        } else {
          await Barcode.create(
            {
              id: uuidv4(),
              productId: id,
              businessId,
              barcode: data.barcode.trim(),
              type: data.barcode.trim().length === 13 ? 'ean13' : 'code128',
            },
            { transaction }
          );
        }
      }

      await transaction.commit();
      return this.getById(id, businessId);
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  static async delete(id: string, businessId: string) {
    const product = await this.getById(id, businessId);
    await product.update({ isActive: false });
    return { success: true, message: 'Mahsulot arxivlandi' };
  }

  static async exportToExcel(businessId: string): Promise<Buffer> {
    const products = await Product.findAll({
      where: { businessId },
      include: [
        { model: Category, as: 'category' },
        { model: Brand, as: 'brand' },
        { model: Barcode, as: 'barcodes' },
      ],
      order: [['name', 'ASC']],
    });

    const rows = products.map((p, idx) => {
      const primaryBarcode = (p as any).barcodes?.[0]?.barcode || '';
      return {
        '№': idx + 1,
        'Mahsulot nomi': p.name,
        'SKU': p.sku,
        'Shtrix-kod': primaryBarcode,
        'Kategoriya': (p as any).category?.name || 'Kategoriyasiz',
        'Brend': (p as any).brand?.name || '',
        'Xarid narxi (UZS)': Number(p.purchasePrice),
        'Sotish narxi (UZS)': Number(p.sellingPrice),
        'Ulgurji narxi (UZS)': p.wholesalePrice ? Number(p.wholesalePrice) : '',
        'O‘lchov birligi': p.unit,
        'Minimal qoldiq': p.minStockQty,
        'Holat': p.isActive ? 'Faol' : 'Nofaol',
      };
    });

    const worksheet = XLSX.utils.json_to_sheet(rows);
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, worksheet, 'Mahsulotlar');

    return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' });
  }

  static async importFromExcel(businessId: string, fileBuffer: Buffer, userId?: string) {
    const workbook = XLSX.read(fileBuffer, { type: 'buffer', raw: false });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const rawRows: any[] = XLSX.utils.sheet_to_json(sheet, { defval: '' });

    if (rawRows.length === 0) {
      throw new AppError('Excel fayl bo‘sh', 400);
    }

    // Helper: pick value by any matching column name (case-insensitive, trimmed)
    const pick = (row: Record<string, any>, candidates: string[]): any => {
      const keys = Object.keys(row);
      for (const c of candidates) {
        const target = c.toLowerCase();
        const foundKey = keys.find((k) => k.trim().toLowerCase() === target);
        if (foundKey !== undefined && String(row[foundKey]).trim() !== '') {
          return row[foundKey];
        }
      }
      // Partial prefix match fallback (for truncated headers)
      for (const c of candidates) {
        const target = c.toLowerCase();
        const foundKey = keys.find((k) => k.trim().toLowerCase().startsWith(target));
        if (foundKey !== undefined && String(row[foundKey]).trim() !== '') {
          return row[foundKey];
        }
      }
      return undefined;
    };

    const parseNum = (val: any): number => {
      if (val === undefined || val === null || val === '') return 0;
      const cleaned = String(val).replace(/\s+/g, '').replace(/,/g, '.');
      const n = Number(cleaned);
      return Number.isFinite(n) ? n : 0;
    };

    const normalizeUnit = (val: any): string => {
      const u = String(val || '').trim().toLowerCase();
      if (!u || u.includes('штук') || u === 'шт' || u === 'шт.' || u === 'pcs' || u === 'dona') return 'dona';
      if (u.includes('килог') || u === 'кг' || u === 'kg') return 'kg';
      if (u.includes('литр') || u === 'л' || u === 'l' || u === 'litr') return 'litr';
      if (u.includes('метр') || u === 'м' || u === 'm' || u === 'metr') return 'metr';
      if (u.includes('упаков') || u.includes('короб') || u.includes('блок') || u === 'quti') return 'quti';
      return 'dona';
    };

    // Preload existing categories & brands so BILLZ categories/brands auto-link or auto-create fast
    const [existingCategories, existingBrands] = await Promise.all([
      Category.findAll({ where: { businessId }, attributes: ['id', 'name'] }),
      Brand.findAll({ where: { businessId }, attributes: ['id', 'name'] }),
    ]);

    const categoryMap = new Map<string, string>();
    for (const c of existingCategories) {
      categoryMap.set(c.name.trim().toLowerCase(), c.id);
    }

    const brandMap = new Map<string, string>();
    for (const b of existingBrands) {
      brandMap.set(b.name.trim().toLowerCase(), b.id);
    }

    let importedCount = 0;
    const errors: string[] = [];

    for (let i = 0; i < rawRows.length; i++) {
      const row = rawRows[i];
      const name = pick(row, ['Наименование', 'Mahsulot nomi', 'Nomi', 'Name', 'Товар']);
      if (!name) continue;

      try {
        const sellingPrice = parseNum(
          pick(row, ['Цена продажи', 'Розничная цена', 'Sotish narxi (UZS)', 'Sotish narxi', 'Price'])
        );
        const purchasePrice = parseNum(
          pick(row, ['Цена поставки', 'Цена поступления', 'Цена прихода', 'Закупочная цена', 'Xarid narxi (UZS)', 'Xarid narxi', 'Cost'])
        );
        const wholesaleRaw = pick(row, ['Скидочная цена', 'Оптовая цена', 'Ulgurji narxi (UZS)', 'Ulgurji narxi']);
        const wholesalePrice = wholesaleRaw !== undefined ? parseNum(wholesaleRaw) : undefined;

        const initialStock = parseNum(
          pick(row, ['Количество', 'Остаток', 'Boshlang‘ich qoldiq', 'Qoldiq', 'Miqdori', 'Quantity'])
        );
        const unit = normalizeUnit(pick(row, ['Единица измерения', 'O‘lchov birligi', 'Birligi', 'Unit']));

        const rawBarcode = pick(row, ['Баркод', 'Штрих-код', 'Штрихкод', 'Shtrix-kod', 'Barcode']);
        const barcode = rawBarcode !== undefined ? String(rawBarcode).trim().replace(/\.0+$/, '') : undefined;

        const rawSku = pick(row, ['Артикул', 'SKU', 'Artikul']);
        let sku = rawSku !== undefined ? String(rawSku).trim() : undefined;

        // Avoid duplicate SKU failure on repeated BILLZ SKUs by appending a short unique suffix
        if (sku) {
          const skuExists = await Product.findOne({ where: { businessId, sku }, attributes: ['id'] });
          if (skuExists) {
            sku = `${sku}-${i + 1}`;
          }
        }

        // Auto-resolve or auto-create Category (supports BILLZ "Parent > Child" format)
        let categoryId: string | undefined;
        const rawCategory = pick(row, ['Категория', 'Kategoriya', 'Category']);
        if (rawCategory) {
          const cleanCatName = String(rawCategory)
            .split('>')
            .map((s) => s.trim())
            .filter(Boolean)
            .pop();
          if (cleanCatName && cleanCatName.toLowerCase() !== 'kategoriyasiz') {
            const catKey = cleanCatName.toLowerCase();
            if (categoryMap.has(catKey)) {
              categoryId = categoryMap.get(catKey);
            } else {
              const catSlugBase = cleanCatName
                .toLowerCase()
                .replace(/[^a-z0-9]+/g, '-')
                .replace(/(^-|-$)/g, '') || 'cat';
              const createdCat = await Category.create({
                id: uuidv4(),
                businessId,
                name: cleanCatName,
                slug: `${catSlugBase}-${uuidv4().slice(0, 6)}`,
                isActive: true,
              });
              categoryMap.set(catKey, createdCat.id);
              categoryId = createdCat.id;
            }
          }
        }

        // Auto-resolve or auto-create Brand
        let brandId: string | undefined;
        const rawBrand = pick(row, ['Бренд', 'Brend', 'Brand']);
        if (rawBrand) {
          const cleanBrandName = String(rawBrand).trim();
          if (cleanBrandName) {
            const brandKey = cleanBrandName.toLowerCase();
            if (brandMap.has(brandKey)) {
              brandId = brandMap.get(brandKey);
            } else {
              const createdBrand = await Brand.create({
                id: uuidv4(),
                businessId,
                name: cleanBrandName,
                isActive: true,
              });
              brandMap.set(brandKey, createdBrand.id);
              brandId = createdBrand.id;
            }
          }
        }

        await this.create(
          businessId,
          {
            name: String(name).trim(),
            categoryId,
            brandId,
            sellingPrice,
            purchasePrice,
            wholesalePrice: wholesalePrice && wholesalePrice > 0 ? wholesalePrice : undefined,
            initialStock: initialStock > 0 ? initialStock : undefined,
            unit,
            barcode,
            sku,
          },
          userId
        );

        importedCount++;
      } catch (err: any) {
        errors.push(`Qator ${i + 2}: ${err.message}`);
      }
    }

    return {
      success: true,
      importedCount,
      totalRows: rawRows.length,
      errors: errors.slice(0, 5),
    };
  }
}
