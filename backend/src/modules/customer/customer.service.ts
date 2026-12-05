import { v4 as uuidv4 } from 'uuid';
import { Op } from 'sequelize';
import * as XLSX from 'xlsx';
import { Customer, CustomerGroup, Sale } from '../../database/models';
import { AppError } from '../../utils/AppError';
import { parsePagination, buildPaginationMeta } from '../../utils/pagination';

export class CustomerService {
  static async list(businessId: string, search?: string) {
    const where: any = { businessId, isActive: true };
    if (search) {
      where[Op.or] = [
        { firstName: { [Op.iLike]: `%${search.trim()}%` } },
        { lastName: { [Op.iLike]: `%${search.trim()}%` } },
        { phone: { [Op.iLike]: `%${search.trim()}%` } },
      ];
    }

    return Customer.findAll({
      where,
      include: [{ model: CustomerGroup, as: 'group', attributes: ['id', 'name', 'discountPercent'] }],
      order: [['firstName', 'ASC']],
      limit: 100,
    });
  }

  static async getById(id: string, businessId: string) {
    const customer = await Customer.findOne({
      where: { id, businessId },
      include: [
        { model: CustomerGroup, as: 'group' },
        { model: Sale, as: 'sales', limit: 10, order: [['createdAt', 'DESC']] },
      ],
    });

    if (!customer) {
      throw new AppError('Mijoz topilmadi', 404);
    }
    return customer;
  }

  static async create(
    businessId: string,
    data: {
      firstName: string;
      lastName?: string;
      phone: string;
      email?: string;
      address?: string;
      groupId?: string;
      notes?: string;
    }
  ) {
    const customer = await Customer.create({
      id: uuidv4(),
      businessId,
      groupId: data.groupId,
      firstName: data.firstName,
      lastName: data.lastName,
      phone: data.phone,
      email: data.email,
      address: data.address,
      loyaltyPoints: 0,
      balance: 0,
      notes: data.notes,
      isActive: true,
    });

    return customer;
  }

  static async update(
    id: string,
    businessId: string,
    data: {
      firstName?: string;
      lastName?: string;
      phone?: string;
      email?: string;
      address?: string;
      groupId?: string;
      notes?: string;
      isActive?: boolean;
    }
  ) {
    const customer = await this.getById(id, businessId);
    await customer.update(data);
    return customer;
  }

  static async delete(id: string, businessId: string) {
    const customer = await this.getById(id, businessId);
    await customer.update({ isActive: false });
    return { success: true, message: 'Mijoz o‘chirildi' };
  }

  /**
   * Bulk-import customers & debt balances from BILLZ / DokonPro Excel (.xlsx)
   */
  static async importFromExcel(businessId: string, fileBuffer: Buffer) {
    const workbook = XLSX.read(fileBuffer, { type: 'buffer', raw: false });
    const sheetName = workbook.SheetNames[0];
    const sheet = workbook.Sheets[sheetName];
    const rawRows: any[] = XLSX.utils.sheet_to_json(sheet, { defval: '' });

    if (rawRows.length === 0) {
      throw new AppError('Excel fayl bo‘sh', 400);
    }

    const pick = (row: Record<string, any>, candidates: string[]): any => {
      const keys = Object.keys(row);
      for (const c of candidates) {
        const target = c.toLowerCase();
        const foundKey = keys.find((k) => k.trim().toLowerCase() === target);
        if (foundKey !== undefined && String(row[foundKey]).trim() !== '' && String(row[foundKey]).trim() !== '-') {
          return row[foundKey];
        }
      }
      for (const c of candidates) {
        const target = c.toLowerCase();
        const foundKey = keys.find((k) => k.trim().toLowerCase().startsWith(target));
        if (foundKey !== undefined && String(row[foundKey]).trim() !== '' && String(row[foundKey]).trim() !== '-') {
          return row[foundKey];
        }
      }
      return undefined;
    };

    const parseMoney = (val: any): number => {
      if (val === undefined || val === null || val === '') return 0;
      const cleaned = String(val).replace(/uzs|so['‘]m|сум/gi, '').replace(/\s+/g, '').replace(/,/g, '.');
      const n = Number(cleaned);
      return Number.isFinite(n) ? Math.max(0, n) : 0;
    };

    const existing = await Customer.findAll({
      where: { businessId, isActive: true },
      attributes: ['firstName', 'lastName', 'phone'],
      raw: true,
    });

    const existingKeys = new Set<string>();
    for (const c of existing as any[]) {
      const fullName = `${c.firstName || ''} ${c.lastName || ''}`.trim().toLowerCase();
      const digits = String(c.phone || '').replace(/\D/g, '');
      existingKeys.add(`${fullName}|${digits}`);
      if (digits.length >= 9 && !/^9980+$/.test(digits) && !/^0+$/.test(digits)) {
        existingKeys.add(`phone:${digits}`);
      }
    }

    const customersToCreate: any[] = [];

    for (const row of rawRows) {
      const rawFullName = pick(row, ['F.I.Sh.', 'F.I.Sh', 'ФИО', 'ФИО клиента', 'Имя', 'Ism', 'Mijoz', 'Name']);
      if (!rawFullName) continue;

      const fullNameStr = String(rawFullName).trim();
      const parts = fullNameStr.split(/\s+/);
      const firstName = parts[0] || fullNameStr;
      const lastName = parts.slice(1).join(' ') || undefined;

      const rawPhone = pick(row, ['Telefon', 'Телефон', 'Телефон клиента', 'Phone']);
      const phone = rawPhone ? String(rawPhone).trim() : '';
      const digits = phone.replace(/\D/g, '');

      const isDummyPhone = !digits || /^9980+$/.test(digits) || /^0+$/.test(digits);
      const dupKey = `${fullNameStr.toLowerCase()}|${digits}`;
      if (existingKeys.has(dupKey) || (!isDummyPhone && digits.length >= 9 && existingKeys.has(`phone:${digits}`))) {
        continue;
      }

      const rawDebt = pick(row, ['Qarz', 'Долг', 'Остаток долга', 'Баланс', 'Debt', 'Balance']);
      const debt = parseMoney(rawDebt);

      const rawNotes = pick(row, ['Izoh', 'Комментарий', 'Teglar', 'Теги', 'Notes']);
      const notes = rawNotes ? String(rawNotes).trim() : 'Excel Import';

      customersToCreate.push({
        id: uuidv4(),
        businessId,
        firstName,
        lastName,
        phone: phone || '-',
        balance: debt,
        loyaltyPoints: 0,
        notes,
        isActive: true,
      });

      existingKeys.add(dupKey);
      if (!isDummyPhone && digits.length >= 9) {
        existingKeys.add(`phone:${digits}`);
      }
    }

    if (customersToCreate.length > 0) {
      await Customer.bulkCreate(customersToCreate);
    }

    return {
      importedCount: customersToCreate.length,
      totalRows: rawRows.length,
    };
  }
}
