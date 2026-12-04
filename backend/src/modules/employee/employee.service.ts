import bcrypt from 'bcryptjs';
import { Op } from 'sequelize';
import { v4 as uuidv4 } from 'uuid';
import { sequelize, User, Role, Branch, Permission } from '../../database/models';
import { AppError } from '../../utils/AppError';
import { SubscriptionService } from '../subscription/subscription.service';

const ASSIGNABLE_ROLES = ['administrator', 'manager', 'cashier', 'warehouse_manager', 'accountant'];

export class EmployeeService {
  /**
   * List all employees for a business
   */
  static async list(businessId: string) {
    return User.findAll({
      where: { businessId },
      attributes: { exclude: ['password', 'refreshToken'] },
      include: [
        { model: Role, as: 'role', attributes: ['id', 'name', 'slug', 'description'] },
        { model: Branch, as: 'branch', attributes: ['id', 'name'] },
      ],
      order: [['createdAt', 'DESC']],
    });
  }

  /**
   * List available roles
   */
  static async listRoles() {
    return Role.findAll({
      where: {
        slug: ['administrator', 'manager', 'cashier', 'warehouse_manager', 'accountant'],
      },
      include: [{ model: Permission, as: 'permissions', through: { attributes: [] } }],
      order: [['name', 'ASC']],
    });
  }

  /**
   * Create an employee
   */
  static async create(
    businessId: string,
    data: {
      firstName: string;
      lastName?: string;
      email?: string;
      phone?: string;
      password?: string;
      roleId: string;
      branchId?: string;
    }
  ) {
    const cleanPhone = data.phone?.trim() || undefined;
    const phoneDigits = cleanPhone ? cleanPhone.replace(/\D/g, '') : '';
    const normalizedEmail =
      data.email?.trim().toLowerCase() ||
      (phoneDigits.length >= 7 ? `u${phoneDigits}@phone.dokonpro.uz` : '');

    if (!data.firstName || !data.roleId || !normalizedEmail) {
      throw new AppError('Ism, rol va email yoki telefon raqam kiritilishi shart', 400);
    }

    await SubscriptionService.assertQuota(businessId, 'cashiers');

    const targetRole = await Role.findByPk(data.roleId);
    if (!targetRole || !ASSIGNABLE_ROLES.includes(targetRole.slug)) {
      throw new AppError('Ushbu tizim rolini biriktirish taqiqlangan', 403);
    }

    if (data.branchId) {
      const branch = await Branch.findOne({ where: { id: data.branchId, businessId } });
      if (!branch) {
        throw new AppError('Filial ushbu biznesga tegishli emas yoki topilmadi', 400);
      }
    }

    const existing = await User.findOne({ where: { email: { [Op.iLike]: normalizedEmail } } });
    if (existing) {
      throw new AppError('Ushbu email yoki telefon raqam bilan foydalanuvchi allaqachon mavjud', 400);
    }

    if (phoneDigits.length >= 7) {
      const candidates = new Set<string>([phoneDigits]);
      if (phoneDigits.length === 9) candidates.add(`998${phoneDigits}`);
      if (phoneDigits.length === 12 && phoneDigits.startsWith('998')) candidates.add(phoneDigits.slice(3));

      const existingPhone = await User.findOne({
        where: sequelize.where(
          sequelize.fn('REGEXP_REPLACE', sequelize.col('User.phone'), '[^0-9]', '', 'g'),
          { [Op.in]: Array.from(candidates) }
        ),
      });
      if (existingPhone) {
        throw new AppError('Ushbu telefon raqam bilan foydalanuvchi allaqachon mavjud', 400);
      }
    }

    const rawPassword = data.password || 'Employee@123';
    const hashedPassword = await bcrypt.hash(rawPassword, 10);

    const employee = await User.create({
      id: uuidv4(),
      businessId,
      branchId: data.branchId || undefined,
      roleId: data.roleId,
      firstName: data.firstName.trim(),
      lastName: data.lastName?.trim(),
      email: normalizedEmail,
      phone: cleanPhone,
      password: hashedPassword,
      isActive: true,
      language: 'uz',
    });

    return User.findByPk(employee.id, {
      attributes: { exclude: ['password', 'refreshToken'] },
      include: [
        { model: Role, as: 'role' },
        { model: Branch, as: 'branch' },
      ],
    });
  }

  /**
   * Update employee details
   */
  static async update(
    id: string,
    businessId: string,
    data: {
      firstName?: string;
      lastName?: string;
      phone?: string;
      roleId?: string;
      branchId?: string;
      isActive?: boolean;
      password?: string;
    }
  ) {
    const employee = await User.findOne({
      where: { id, businessId },
      include: [{ model: Role, as: 'role', attributes: ['id', 'slug'] }],
    });
    if (!employee) {
      throw new AppError('Xodim topilmadi', 404);
    }

    const currentRoleSlug = (employee as any).role?.slug;
    if (currentRoleSlug === 'business_owner' || currentRoleSlug === 'super_admin') {
      if (data.isActive === false || data.roleId) {
        throw new AppError('Biznes egasi hisobini cheklash yoki rolini o‘zgartirish mumkin emas', 403);
      }
    }

    const updateFields: any = {};
    if (data.firstName) updateFields.firstName = data.firstName;
    if (data.lastName !== undefined) updateFields.lastName = data.lastName;
    if (data.phone !== undefined) updateFields.phone = data.phone;
    if (data.roleId) {
      const targetRole = await Role.findByPk(data.roleId);
      if (!targetRole || !ASSIGNABLE_ROLES.includes(targetRole.slug)) {
        throw new AppError('Ushbu tizim rolini biriktirish taqiqlangan', 403);
      }
      updateFields.roleId = data.roleId;
    }
    if (data.branchId !== undefined) {
      if (data.branchId) {
        const branch = await Branch.findOne({ where: { id: data.branchId, businessId } });
        if (!branch) {
          throw new AppError('Filial ushbu biznesga tegishli emas yoki topilmadi', 400);
        }
        updateFields.branchId = data.branchId;
      } else {
        updateFields.branchId = null;
      }
    }
    if (data.isActive !== undefined) updateFields.isActive = data.isActive;

    if (data.password) {
      updateFields.password = await bcrypt.hash(data.password, 10);
    }

    await employee.update(updateFields);

    return User.findByPk(id, {
      attributes: { exclude: ['password', 'refreshToken'] },
      include: [
        { model: Role, as: 'role' },
        { model: Branch, as: 'branch' },
      ],
    });
  }

  /**
   * Deactivate employee
   */
  static async delete(id: string, businessId: string) {
    const employee = await User.findOne({
      where: { id, businessId },
      include: [{ model: Role, as: 'role', attributes: ['id', 'slug'] }],
    });
    if (!employee) {
      throw new AppError('Xodim topilmadi', 404);
    }

    const currentRoleSlug = (employee as any).role?.slug;
    if (currentRoleSlug === 'business_owner' || currentRoleSlug === 'super_admin') {
      throw new AppError('Biznes egasi hisobini cheklash yoki o‘chirish mumkin emas', 403);
    }

    await employee.update({ isActive: false });
    return { success: true, message: 'Xodim faoliyati to‘xtatildi' };
  }
}
