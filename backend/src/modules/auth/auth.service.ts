import bcrypt from 'bcryptjs';
import { Op } from 'sequelize';
import { v4 as uuidv4 } from 'uuid';
import {
  sequelize,
  Business,
  SubscriptionPlan,
  Subscription,
  Role,
  User,
  Branch,
  Warehouse,
  AuditLog,
} from '../../database/models';
import { AppError } from '../../utils/AppError';
import { env } from '../../config/env';
import { sendPasswordResetEmail } from '../../utils/mailer';
import {
  generateAccessToken,
  generateRefreshToken,
  verifyRefreshToken,
  generateResetToken,
  verifyResetToken,
} from '../../utils/jwt';

export class AuthService {
  static async register(data: {
    businessName: string;
    email?: string;
    password: string;
    firstName: string;
    lastName: string;
    phone?: string;
  }) {
    const cleanPhone = data.phone?.trim() || undefined;
    const phoneDigits = cleanPhone ? cleanPhone.replace(/\D/g, '') : '';
    const normalizedEmail = data.email?.trim().toLowerCase()
      || (phoneDigits.length >= 7 ? `u${phoneDigits}@phone.dokonpro.uz` : '');

    if (!normalizedEmail) {
      throw new AppError('Email yoki telefon raqam kiritilishi shart', 400);
    }

    const existingUser = await User.findOne({
      where: { email: { [Op.iLike]: normalizedEmail } },
    });
    if (existingUser) {
      throw new AppError('Ushbu email yoki telefon raqam bilan allaqachon ro‘yxatdan o‘tilgan', 400);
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
        throw new AppError('Ushbu telefon raqam bilan allaqachon ro‘yxatdan o‘tilgan', 400);
      }
    }

    const transaction = await sequelize.transaction();

    try {
      // 1. Generate unique slug
      let baseSlug = data.businessName
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/(^-|-$)/g, '');
      if (!baseSlug) baseSlug = 'business';
      const slug = `${baseSlug}-${Date.now().toString().slice(-4)}`;

      // 2. Create Business
      const trialEndDate = new Date();
      trialEndDate.setDate(trialEndDate.getDate() + 14);

      const business = await Business.create(
        {
          id: uuidv4(),
          name: data.businessName,
          slug,
          email: normalizedEmail,
          phone: cleanPhone,
          timezone: 'Asia/Tashkent',
          currency: 'UZS',
          defaultLanguage: 'uz',
          isActive: true,
          trialEndsAt: trialEndDate,
        },
        { transaction }
      );

      // 3. Find START plan & create 14-day trial subscription
      const plan = await SubscriptionPlan.findOne({ where: { slug: 'start' } });
      if (plan) {
        await Subscription.create(
          {
            id: uuidv4(),
            businessId: business.id,
            planId: plan.id,
            status: 'trial',
            startDate: new Date(),
            endDate: trialEndDate,
            trialEndDate,
            amount: 0,
            billingCycle: 'monthly',
            autoRenew: true,
          },
          { transaction }
        );
      }

      // 4. Create default Main Branch
      const branch = await Branch.create(
        {
          id: uuidv4(),
          businessId: business.id,
          name: 'Asosiy filial',
          isMain: true,
          isActive: true,
        },
        { transaction }
      );

      // 5. Create default Main Warehouse
      await Warehouse.create(
        {
          id: uuidv4(),
          businessId: business.id,
          branchId: branch.id,
          name: 'Asosiy ombor',
          isDefault: true,
          isActive: true,
        },
        { transaction }
      );

      // 6. Find business_owner role
      const ownerRole = await Role.findOne({ where: { slug: 'business_owner' } });
      if (!ownerRole) {
        throw new AppError('Tizim roli topilmadi', 500);
      }

      // 7. Hash password & create User
      const hashedPassword = await bcrypt.hash(data.password, 10);
      const user = await User.create(
        {
          id: uuidv4(),
          businessId: business.id,
          email: normalizedEmail,
          phone: cleanPhone,
          password: hashedPassword,
          firstName: data.firstName,
          lastName: data.lastName,
          roleId: ownerRole.id,
          branchId: branch.id,
          isActive: true,
          language: 'uz',
        },
        { transaction }
      );

      await transaction.commit();

      // 8. Generate tokens
      const accessToken = generateAccessToken({
        id: user.id,
        businessId: business.id,
        role: 'business_owner',
        email: user.email,
      });

      const refreshToken = generateRefreshToken({ id: user.id });
      await user.update({ refreshToken, lastLoginAt: new Date() });

      return {
        user: {
          id: user.id,
          email: user.email,
          firstName: user.firstName,
          lastName: user.lastName,
          role: 'business_owner',
          businessId: business.id,
        },
        business: {
          id: business.id,
          name: business.name,
          slug: business.slug,
          currency: business.currency,
        },
        tokens: {
          accessToken,
          refreshToken,
        },
      };
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  static async login(data: { email: string; password: string }) {
    const rawIdentifier = String(data.email || '').trim();
    const digitsOnly = rawIdentifier.replace(/\D/g, '');
    const isEmailInput = rawIdentifier.includes('@');

    const includeRelations = [
      { model: Role, as: 'role' },
      { model: Business, as: 'business' },
      { model: Branch, as: 'branch' },
    ];

    let user = await User.findOne({
      where: { email: { [Op.iLike]: rawIdentifier } },
      include: includeRelations,
    });

    // If not found by email and input looks like a phone number, match normalized phone digits
    if (!user && !isEmailInput && digitsOnly.length >= 7) {
      const candidatePhones = new Set<string>([digitsOnly]);
      if (digitsOnly.length === 9) {
        candidatePhones.add(`998${digitsOnly}`);
      } else if (digitsOnly.length === 12 && digitsOnly.startsWith('998')) {
        candidatePhones.add(digitsOnly.slice(3));
      }

      const candidatesArr = Array.from(candidatePhones);
      user = await User.findOne({
        where: {
          [Op.or]: [
            { phone: rawIdentifier },
            sequelize.where(
              sequelize.fn('REGEXP_REPLACE', sequelize.col('User.phone'), '[^0-9]', '', 'g'),
              { [Op.in]: candidatesArr }
            ),
          ],
        },
        include: includeRelations,
      });
    }

    if (!user) {
      throw new AppError('Login (email/telefon) yoki parol noto‘g‘ri', 401);
    }

    if (!user.isActive) {
      throw new AppError('Hisobingiz faol emas. Administratorga murojaat qiling', 403);
    }

    const isMatch = await bcrypt.compare(data.password, user.password);
    if (!isMatch) {
      throw new AppError('Login (email/telefon) yoki parol noto‘g‘ri', 401);
    }

    const userRole = (user as any).role?.slug || 'cashier';
    const userBusiness = (user as any).business;

    if (user.businessId && userBusiness && !userBusiness.isActive) {
      throw new AppError('Kompaniya hisobi to‘xtatilgan', 403);
    }

    const accessToken = generateAccessToken({
      id: user.id,
      businessId: user.businessId,
      role: userRole,
      email: user.email,
    });

    const refreshToken = generateRefreshToken({ id: user.id });

    await user.update({
      refreshToken,
      lastLoginAt: new Date(),
    });

    // Record audit log
    try {
      await AuditLog.create({
        id: uuidv4(),
        businessId: user.businessId,
        userId: user.id,
        action: 'auth.login',
        entity: 'User',
        entityId: user.id,
      });
    } catch {
      // audit log shouldn't block login
    }

    return {
      user: {
        id: user.id,
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        phone: user.phone,
        role: userRole,
        businessId: user.businessId,
        branchId: user.branchId,
        language: user.language,
        avatarUrl: user.avatarUrl,
      },
      business: userBusiness
        ? {
            id: userBusiness.id,
            name: userBusiness.name,
            slug: userBusiness.slug,
            currency: userBusiness.currency,
            timezone: userBusiness.timezone,
            logoUrl: userBusiness.logoUrl,
          }
        : null,
      tokens: {
        accessToken,
        refreshToken,
      },
    };
  }

  static async refreshToken(token: string) {
    if (!token) {
      throw new AppError('Refresh token talab qilinadi', 401);
    }

    let decoded: { id: string };
    try {
      decoded = verifyRefreshToken(token);
    } catch {
      throw new AppError('Yaroqsiz yoki muddati o‘tgan refresh token', 401);
    }

    const user = await User.findOne({
      where: { id: decoded.id },
      include: [{ model: Role, as: 'role' }],
    });

    if (!user || user.refreshToken !== token) {
      throw new AppError('Refresh token mos kelmadi', 401);
    }

    const userRole = (user as any).role?.slug || 'cashier';

    const newAccessToken = generateAccessToken({
      id: user.id,
      businessId: user.businessId,
      role: userRole,
      email: user.email,
    });

    const newRefreshToken = generateRefreshToken({ id: user.id });
    await user.update({ refreshToken: newRefreshToken });

    return {
      accessToken: newAccessToken,
      refreshToken: newRefreshToken,
    };
  }

  static async logout(userId: string) {
    await User.update({ refreshToken: undefined }, { where: { id: userId } });
    return { success: true };
  }

  static async getProfile(userId: string) {
    const user = await User.findByPk(userId, {
      attributes: { exclude: ['password', 'refreshToken'] },
      include: [
        { model: Role, as: 'role' },
        { model: Business, as: 'business', include: [{ model: Subscription, as: 'subscription', include: [{ model: SubscriptionPlan, as: 'plan' }] }] },
        { model: Branch, as: 'branch' },
      ],
    });

    if (!user) {
      throw new AppError('Foydalanuvchi topilmadi', 404);
    }

    return user;
  }

  static async updateProfile(
    userId: string,
    data: {
      firstName?: string;
      lastName?: string;
      email?: string;
      currentPassword?: string;
      phone?: string;
      language?: string;
      avatarUrl?: string;
    }
  ) {
    const user = await User.findByPk(userId);
    if (!user) {
      throw new AppError('Foydalanuvchi topilmadi', 404);
    }

    const updates: Record<string, any> = {};
    if (data.firstName !== undefined) updates.firstName = data.firstName.trim();
    if (data.lastName !== undefined) updates.lastName = data.lastName.trim();
    if (data.phone !== undefined) updates.phone = data.phone.trim();
    if (data.language !== undefined) updates.language = data.language;
    if (data.avatarUrl !== undefined) updates.avatarUrl = data.avatarUrl;

    if (data.email !== undefined) {
      const normalizedEmail = data.email.trim().toLowerCase();
      if (normalizedEmail !== user.email.toLowerCase()) {
        if (!data.currentPassword) {
          throw new AppError('Login (email) ni o‘zgartirish uchun joriy parolni kiriting', 400);
        }
        const isMatch = await bcrypt.compare(data.currentPassword, user.password);
        if (!isMatch) {
          throw new AppError('Joriy parol noto‘g‘ri', 400);
        }
        const existing = await User.findOne({
          where: {
            email: { [Op.iLike]: normalizedEmail },
            id: { [Op.ne]: userId },
          },
        });
        if (existing) {
          throw new AppError('Ushbu email boshqa foydalanuvchi tomonidan band qilingan', 409);
        }
        updates.email = normalizedEmail;
      }
    }

    await user.update(updates);
    return {
      id: user.id,
      firstName: user.firstName,
      lastName: user.lastName,
      email: user.email,
      phone: user.phone,
      language: user.language,
      avatarUrl: user.avatarUrl,
    };
  }

  static async changePassword(userId: string, currentPassword: string, newPassword: string) {
    const user = await User.findByPk(userId);
    if (!user) {
      throw new AppError('Foydalanuvchi topilmadi', 404);
    }

    const isMatch = await bcrypt.compare(currentPassword, user.password);
    if (!isMatch) {
      throw new AppError('Joriy parol noto‘g‘ri', 400);
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await user.update({ password: hashedPassword, refreshToken: undefined });

    return { success: true, message: 'Parol muvaffaqiyatli yangilandi' };
  }

  static async getBusinessSettings(businessId: string) {
    const business = await Business.findByPk(businessId, {
      attributes: ['id', 'name', 'phone', 'address', 'city', 'settings'],
    });
    if (!business) {
      throw new AppError('Do‘kon topilmadi', 404);
    }
    const settings = (business.settings || {}) as Record<string, any>;
    return {
      id: business.id,
      name: business.name,
      phone: business.phone || '',
      address: business.address || '',
      receiptFooter: settings.receiptFooter || 'Xaridingiz uchun rahmat! Yana kutib qolamiz.',
      receiptWidth: settings.receiptWidth === '58mm' ? '58mm' : '80mm',
    };
  }

  static async updateBusinessSettings(
    businessId: string,
    data: {
      name?: string;
      phone?: string;
      address?: string;
      receiptFooter?: string;
      receiptWidth?: '58mm' | '80mm';
    }
  ) {
    const business = await Business.findByPk(businessId);
    if (!business) {
      throw new AppError('Do‘kon topilmadi', 404);
    }

    const nextName = data.name?.trim();
    if (nextName !== undefined && nextName.length < 2) {
      throw new AppError('Do‘kon nomi kamida 2 ta belgidan iborat bo‘lishi kerak', 400);
    }

    const currentSettings = (business.settings || {}) as Record<string, any>;
    const nextSettings = {
      ...currentSettings,
      ...(data.receiptFooter !== undefined ? { receiptFooter: String(data.receiptFooter).trim() } : {}),
      ...(data.receiptWidth === '58mm' || data.receiptWidth === '80mm'
        ? { receiptWidth: data.receiptWidth }
        : {}),
    };

    await business.update({
      ...(nextName ? { name: nextName } : {}),
      ...(data.phone !== undefined ? { phone: String(data.phone).trim() } : {}),
      ...(data.address !== undefined ? { address: String(data.address).trim() } : {}),
      settings: nextSettings,
    });

    return {
      id: business.id,
      name: business.name,
      phone: business.phone || '',
      address: business.address || '',
      receiptFooter: nextSettings.receiptFooter || 'Xaridingiz uchun rahmat! Yana kutib qolamiz.',
      receiptWidth: nextSettings.receiptWidth === '58mm' ? '58mm' : '80mm',
    };
  }

  static async forgotPassword(email: string) {
    const normalizedEmail = email.trim().toLowerCase();
    const user = await User.findOne({ where: { email: { [Op.iLike]: normalizedEmail }, isActive: true } });

    if (user) {
      const token = generateResetToken({ id: user.id, email: user.email });
      const resetUrl = `${env.FRONTEND_URL}/reset-password?token=${encodeURIComponent(token)}`;
      await sendPasswordResetEmail({
        to: user.email,
        firstName: user.firstName,
        resetUrl,
      });
    }

    // Never leak whether email exists and never return resetToken in HTTP response
    return {
      message: 'Agar ushbu email tizimda ro‘yxatdan o‘tgan bo‘lsa, unga parolni tiklash havolasi yuborildi',
    };
  }

  static async resetPassword(token: string, newPassword: string) {
    let decoded: { id: string; email: string };
    try {
      decoded = verifyResetToken(token);
    } catch {
      throw new AppError('Yaroqsiz yoki muddati o‘tgan tiklash havolasi', 400);
    }

    const user = await User.findOne({ where: { id: decoded.id, isActive: true } });
    if (!user) {
      throw new AppError('Foydalanuvchi topilmadi yoki bloklangan', 404);
    }

    const hashedPassword = await bcrypt.hash(newPassword, 10);
    await user.update({ password: hashedPassword, refreshToken: undefined });

    return { success: true, message: 'Parol muvaffaqiyatli yangilandi. Endi yangi parol bilan kiring.' };
  }
}
