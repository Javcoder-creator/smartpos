import { Op } from 'sequelize';
import {
  sequelize,
  Business,
  User,
  Product,
  Sale,
  SaleItem,
  StockMovement,
  Customer,
  Expense,
  Subscription,
  SubscriptionPlan,
} from '../../database/models';
import { env } from '../../config/env';
import { AppError } from '../../utils/AppError';

export interface ChatHistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

interface StoreSnapshot {
  businessName: string;
  planName: string;
  canViewFinance: boolean;
  canViewInventory: boolean;
  today: {
    salesCount: number;
    revenue: number;
    profit?: number;
    expenses?: number;
  };
  last30Days: {
    salesCount: number;
    revenue: number;
    profit?: number;
    expenses?: number;
  };
  topProducts: Array<{ name: string; qtySold: number; revenue: number }>;
  lowStockProducts: Array<{ name: string; currentStock: number; minStockQty: number; unit: string }>;
  totalProducts: number;
  topDebtors: Array<{ name: string; phone?: string; balance: number }>;
  totalCustomerDebt: number;
}

interface PlatformSnapshot {
  totalBusinesses: number;
  activeBusinesses: number;
  inactiveBusinesses: number;
  newBusinessesLast30Days: number;
  totalUsers: number;
  byPlan: Array<{ planName: string; count: number }>;
  byStatus: Record<string, number>;
  expiringSoon: Array<{
    businessName: string;
    phone?: string;
    planName: string;
    endDate: string;
    daysLeft: number;
  }>;
  expiredList: Array<{
    businessName: string;
    phone?: string;
    planName: string;
    status: string;
    endDate: string;
  }>;
  recentBusinesses: Array<{
    name: string;
    phone?: string;
    planName: string;
    status: string;
    createdAt: string;
  }>;
  platformSalesToday: { salesCount: number; revenue: number };
  platformSales30Days: { salesCount: number; revenue: number };
}

// Simple in-memory per-user rate limiter (max 30 AI messages per hour)
const userRateMap = new Map<string, { count: number; resetAt: number }>();
const MAX_MESSAGES_PER_HOUR = 30;

function assertAiRateLimit(userId: string) {
  const now = Date.now();
  const entry = userRateMap.get(userId);
  if (!entry || now > entry.resetAt) {
    userRateMap.set(userId, { count: 1, resetAt: now + 60 * 60 * 1000 });
    return;
  }
  if (entry.count >= MAX_MESSAGES_PER_HOUR) {
    throw new AppError(
      'Soatlik AI so‘rovlar limiti (30 ta) tugadi. Birozdan so‘ng qayta urinib ko‘ring.',
      429
    );
  }
  entry.count += 1;
}

const fmt = (n: number) => `${Math.round(Number(n) || 0).toLocaleString('uz-UZ')} UZS`;

export class AiService {
  private static async buildStoreSnapshot(
    businessId: string,
    role: string
  ): Promise<StoreSnapshot> {
    const canViewFinance = ['super_admin', 'business_owner', 'administrator', 'accountant'].includes(role);
    const canViewInventory = ['super_admin', 'business_owner', 'administrator', 'manager', 'warehouse_manager', 'accountant'].includes(role);

    const [business, subscription, totalProducts] = await Promise.all([
      Business.findByPk(businessId, { attributes: ['name'] }),
      Subscription.findOne({
        where: { businessId },
        include: [{ model: SubscriptionPlan, as: 'plan', attributes: ['name'] }],
      }),
      Product.count({ where: { businessId, isActive: true } }),
    ]);

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOf30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    // Default safe empty snapshot for cashier (zero financial/cost-price leakage!)
    let todaySalesCount = 0;
    let todayRevenue = 0;
    let todayProfit: number | undefined;
    let todayExpenses: number | undefined;

    let monthSalesCount = 0;
    let monthRevenue = 0;
    let monthProfit: number | undefined;
    let monthExpenses: number | undefined;

    let topProducts: StoreSnapshot['topProducts'] = [];
    let lowStockProducts: StoreSnapshot['lowStockProducts'] = [];
    let topDebtors: StoreSnapshot['topDebtors'] = [];
    let totalCustomerDebt = 0;

    if (canViewInventory) {
      // Today & 30-day sales summary
      const [todaySales, monthSales] = await Promise.all([
        Sale.findAll({
          where: {
            businessId,
            status: 'completed',
            createdAt: { [Op.gte]: startOfToday },
          },
          attributes: ['id', 'totalAmount'],
          raw: true,
        }),
        Sale.findAll({
          where: {
            businessId,
            status: 'completed',
            createdAt: { [Op.gte]: startOf30Days },
          },
          attributes: ['id', 'totalAmount'],
          raw: true,
        }),
      ]);

      todaySalesCount = todaySales.length;
      todayRevenue = todaySales.reduce((acc, s: any) => acc + Number(s.totalAmount || 0), 0);

      monthSalesCount = monthSales.length;
      monthRevenue = monthSales.reduce((acc, s: any) => acc + Number(s.totalAmount || 0), 0);

      // Top 5 selling products over last 30 days
      const monthSaleIds = monthSales.map((s: any) => s.id);
      if (monthSaleIds.length > 0) {
        const groupedItems = (await SaleItem.findAll({
          attributes: [
            'productId',
            [sequelize.fn('SUM', sequelize.col('SaleItem.quantity')), 'qtySold'],
            [sequelize.fn('SUM', sequelize.col('SaleItem.total_price')), 'revenue'],
          ],
          where: { saleId: { [Op.in]: monthSaleIds } },
          include: [{ model: Product, as: 'product', attributes: ['name', 'purchasePrice'] }],
          group: ['SaleItem.product_id', 'product.id'],
          order: [[sequelize.literal('SUM("SaleItem"."total_price")'), 'DESC']],
          limit: 10,
        })) as any[];

        topProducts = groupedItems.slice(0, 5).map((row) => ({
          name: row.product?.name || 'Mahsulot',
          qtySold: Number(row.getDataValue('qtySold') || 0),
          revenue: Number(row.getDataValue('revenue') || 0),
        }));

        if (canViewFinance) {
          // Estimate gross profit (revenue - COGS) for 30 days & today
          const todaySaleIds = new Set(todaySales.map((s: any) => s.id));
          const allMonthItems = (await SaleItem.findAll({
            where: { saleId: { [Op.in]: monthSaleIds } },
            attributes: ['saleId', 'quantity', 'totalPrice'],
            include: [{ model: Product, as: 'product', attributes: ['purchasePrice'] }],
          })) as any[];

          let mCost = 0;
          let tCost = 0;
          for (const it of allMonthItems) {
            const cost = Number(it.quantity || 0) * Number(it.product?.purchasePrice || 0);
            mCost += cost;
            if (todaySaleIds.has(it.saleId)) tCost += cost;
          }

          const [tExp, mExp] = await Promise.all([
            Expense.sum('amount', {
              where: { businessId, createdAt: { [Op.gte]: startOfToday } },
            }),
            Expense.sum('amount', {
              where: { businessId, createdAt: { [Op.gte]: startOf30Days } },
            }),
          ]);

          todayExpenses = Number(tExp || 0);
          monthExpenses = Number(mExp || 0);
          todayProfit = todayRevenue - tCost - todayExpenses;
          monthProfit = monthRevenue - mCost - monthExpenses;
        }
      } else if (canViewFinance) {
        const [tExp, mExp] = await Promise.all([
          Expense.sum('amount', { where: { businessId, createdAt: { [Op.gte]: startOfToday } } }),
          Expense.sum('amount', { where: { businessId, createdAt: { [Op.gte]: startOf30Days } } }),
        ]);
        todayExpenses = Number(tExp || 0);
        monthExpenses = Number(mExp || 0);
        todayProfit = -todayExpenses;
        monthProfit = -monthExpenses;
      }

      // Low stock products (batched single query)
      const activeProducts = await Product.findAll({
        where: { businessId, isActive: true, trackInventory: true },
        attributes: ['id', 'name', 'minStockQty', 'unit'],
        limit: 200,
      });

      if (activeProducts.length > 0) {
        const pIds = activeProducts.map((p) => p.id);
        const groupedStock = (await StockMovement.findAll({
          attributes: [
            ['product_id', 'productId'],
            [sequelize.fn('SUM', sequelize.col('quantity')), 'totalQty'],
          ],
          where: { businessId, productId: { [Op.in]: pIds } },
          group: ['product_id'],
          raw: true,
        })) as unknown as Array<{ productId: string; totalQty: string | number }>;

        const stockMap = new Map<string, number>();
        groupedStock.forEach((r) => stockMap.set(r.productId, Number(r.totalQty) || 0));

        lowStockProducts = activeProducts
          .map((p) => ({
            name: p.name,
            currentStock: stockMap.get(p.id) || 0,
            minStockQty: Number(p.minStockQty || 0),
            unit: p.unit || 'dona',
          }))
          .filter((p) => p.currentStock <= p.minStockQty)
          .sort((a, b) => a.currentStock - b.currentStock)
          .slice(0, 8);
      }

      // Customer debts (Nasiya)
      const debtors = await Customer.findAll({
        where: { businessId, isActive: true, balance: { [Op.gt]: 0 } },
        attributes: ['firstName', 'lastName', 'phone', 'balance'],
        order: [['balance', 'DESC']],
        limit: 5,
      });

      topDebtors = debtors.map((c) => ({
        name: `${c.firstName} ${c.lastName || ''}`.trim(),
        phone: c.phone,
        balance: Number(c.balance || 0),
      }));

      const totalDebtRaw = await Customer.sum('balance', {
        where: { businessId, isActive: true, balance: { [Op.gt]: 0 } },
      });
      totalCustomerDebt = Number(totalDebtRaw || 0);
    }

    return {
      businessName: business?.name || 'Do‘kon',
      planName: (subscription as any)?.plan?.name || 'START',
      canViewFinance,
      canViewInventory,
      today: {
        salesCount: todaySalesCount,
        revenue: todayRevenue,
        ...(canViewFinance ? { profit: todayProfit, expenses: todayExpenses } : {}),
      },
      last30Days: {
        salesCount: monthSalesCount,
        revenue: monthRevenue,
        ...(canViewFinance ? { profit: monthProfit, expenses: monthExpenses } : {}),
      },
      topProducts,
      lowStockProducts,
      totalProducts,
      topDebtors,
      totalCustomerDebt,
    };
  }

  /**
   * Platform-wide SaaS snapshot — strictly ONLY for super_admin
   */
  private static async buildPlatformSnapshot(): Promise<PlatformSnapshot> {
    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const startOf30Days = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);
    const next7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

    const [businesses, totalUsers, salesTodayAgg, sales30Agg] = await Promise.all([
      Business.findAll({
        attributes: ['id', 'name', 'phone', 'isActive', 'createdAt'],
        include: [
          {
            model: Subscription,
            as: 'subscription',
            attributes: ['status', 'endDate', 'amount', 'billingCycle'],
            include: [{ model: SubscriptionPlan, as: 'plan', attributes: ['name'] }],
          },
        ],
        order: [['createdAt', 'DESC']],
      }),
      User.count(),
      Sale.findOne({
        where: { status: 'completed', createdAt: { [Op.gte]: startOfToday } },
        attributes: [
          [sequelize.fn('COUNT', sequelize.col('id')), 'cnt'],
          [sequelize.fn('COALESCE', sequelize.fn('SUM', sequelize.col('total_amount')), 0), 'rev'],
        ],
        raw: true,
      }) as Promise<any>,
      Sale.findOne({
        where: { status: 'completed', createdAt: { [Op.gte]: startOf30Days } },
        attributes: [
          [sequelize.fn('COUNT', sequelize.col('id')), 'cnt'],
          [sequelize.fn('COALESCE', sequelize.fn('SUM', sequelize.col('total_amount')), 0), 'rev'],
        ],
        raw: true,
      }) as Promise<any>,
    ]);

    let activeBusinesses = 0;
    let inactiveBusinesses = 0;
    let newBusinessesLast30Days = 0;
    const planCountMap = new Map<string, number>();
    const byStatus: Record<string, number> = {
      trial: 0,
      active: 0,
      expired: 0,
      suspended: 0,
      cancelled: 0,
      none: 0,
    };
    const expiringSoon: PlatformSnapshot['expiringSoon'] = [];
    const expiredList: PlatformSnapshot['expiredList'] = [];

    for (const b of businesses as any[]) {
      if (b.isActive) activeBusinesses++;
      else inactiveBusinesses++;

      if (b.createdAt && new Date(b.createdAt) >= startOf30Days) {
        newBusinessesLast30Days++;
      }

      const sub = b.subscription;
      const planName = sub?.plan?.name || 'Tarifsiz';
      const status = sub?.status || 'none';
      planCountMap.set(planName, (planCountMap.get(planName) || 0) + 1);
      byStatus[status] = (byStatus[status] || 0) + 1;

      if (sub?.endDate) {
        const endDate = new Date(sub.endDate);
        const endIso = endDate.toISOString().slice(0, 10);
        if (
          status === 'expired' ||
          status === 'suspended' ||
          status === 'cancelled' ||
          endDate < now
        ) {
          if (expiredList.length < 10) {
            expiredList.push({
              businessName: b.name,
              phone: b.phone || undefined,
              planName,
              status,
              endDate: endIso,
            });
          }
        } else if (endDate <= next7Days) {
          const daysLeft = Math.max(0, Math.ceil((endDate.getTime() - now.getTime()) / (24 * 60 * 60 * 1000)));
          if (expiringSoon.length < 10) {
            expiringSoon.push({
              businessName: b.name,
              phone: b.phone || undefined,
              planName,
              endDate: endIso,
              daysLeft,
            });
          }
        }
      }
    }

    const byPlan = Array.from(planCountMap.entries())
      .map(([planName, count]) => ({ planName, count }))
      .sort((a, b) => b.count - a.count);

    const recentBusinesses = (businesses as any[]).slice(0, 8).map((b) => ({
      name: b.name,
      phone: b.phone || undefined,
      planName: b.subscription?.plan?.name || 'Tarifsiz',
      status: b.subscription?.status || 'none',
      createdAt: b.createdAt ? new Date(b.createdAt).toISOString().slice(0, 10) : '',
    }));

    return {
      totalBusinesses: businesses.length,
      activeBusinesses,
      inactiveBusinesses,
      newBusinessesLast30Days,
      totalUsers,
      byPlan,
      byStatus,
      expiringSoon: expiringSoon.sort((a, b) => a.daysLeft - b.daysLeft),
      expiredList,
      recentBusinesses,
      platformSalesToday: {
        salesCount: Number(salesTodayAgg?.cnt || 0),
        revenue: Number(salesTodayAgg?.rev || 0),
      },
      platformSales30Days: {
        salesCount: Number(sales30Agg?.cnt || 0),
        revenue: Number(sales30Agg?.rev || 0),
      },
    };
  }

  /**
   * Smart built-in data responder used as fallback when GEMINI_API_KEY is not configured or rate-limited
   */
  private static buildLocalSmartReply(
    message: string,
    snap: StoreSnapshot | undefined,
    role: string,
    platform?: PlatformSnapshot
  ): string {
    const q = message.toLowerCase();

    // 1. How-to / Support questions (works for every role including cashier)
    if (q.includes('skaner') || q.includes('kamera') || q.includes('shtrix')) {
      return [
        '📷 **Kamera skaneridan foydalanish:**',
        '1. **POS Kassa**da qidiruv qatori yonidagi **«Skaner»** tugmasini bosing.',
        '2. Telefon kamerasini mahsulot shtrix-kodiga tuting — ovozli signal bilan avtomatik savatchaga tushadi.',
        '3. Bir nechta tovarni to‘xtamasdan urish uchun **«Ketma-ket skanerlash»** katakchasini yoqib qo‘ying.',
        '4. Yangi tovar qo‘shishda ham **Shtrix-kod** katagi ichidagi 📷 belgisidan foydalanishingiz mumkin.',
      ].join('\n');
    }

    if (q.includes('oflayn') || q.includes('offline') || q.includes('internet')) {
      return [
        '📶 **Internet o‘chib qolganda nima qilish kerak?**',
        '1. Hech narsani yopmang — POS tepasida sariq **«Oflayn rejim»** yozuvi yonadi.',
        '2. Sotuvni odatdagidek davom ettiring — barcha cheklar qurilma xotirasida (IndexedDB) saqlanadi.',
        '3. Internet qaytishi bilan tizim cheklarni avtomatik (yoki **«Sinxronlash»** tugmasi bilan) serverga yuklaydi.',
        '⚠️ Muhim: sinxronlanmaguncha brauzer keshini tozalamang.',
      ].join('\n');
    }

    if (q.includes('qaytar') || q.includes('vozvrat') || q.includes('return')) {
      return [
        '↩️ **Tovarni qaytarish (Vozvrat) tartibi:**',
        '1. Chap menyudan **«Savdolar tarixi»** bo‘limiga kiring.',
        '2. Kerakli chekni topib, o‘ng tomonidagi **«Qaytarish» (↩)** tugmasini bosing.',
        '3. Qaysi tovardan nechta qaytarilayotganini va sababini kiriting — tovar avtomatik omborga qaytadi, summa kassa (yoki nasiya qarzidan) ayiriladi.',
      ].join('\n');
    }

    if (q.includes('etiketka') || q.includes('yorliq') || q.includes('cennik')) {
      return [
        '🖨️ **Shtrix-kod va narx yorlig‘i (Etiketka) chop etish:**',
        '1. **«Mahsulotlar»** bo‘limiga kiring.',
        '2. Kerakli mahsulot qatoridagi **printer (🖨️)** belgisini bosing.',
        '3. O‘lchamni (`58×40 mm`, `40×30 mm` yoki `A4`) va nusxa sonini tanlab **«Chop etish»** tugmasini bosing.',
      ].join('\n');
    }

    // Cashier guard
    if (role === 'cashier') {
      return [
        `Salom! Men **DokonPro AI** yordamchisiman.`,
        `Siz **Kassir** rolida kirgansiz, shuning uchun moliya va foyda ma’lumotlari yopiq.`,
        `Men sizga **POS kassa**, **kamera skaner**, **oflayn rejim**, **chekni kechiktirish (F4)** va **tovarni qaytarish** bo‘yicha yordam bera olaman. Savolingizni yozing!`,
      ].join('\n');
    }

    // Super Admin platform-wide queries
    if (role === 'super_admin' && platform) {
      if (q.includes('obuna') || q.includes('tugay') || q.includes('muddat') || q.includes('blok')) {
        const lines: string[] = [];
        if (platform.expiringSoon.length > 0) {
          lines.push(`⏳ **7 kun ichida obunasi tugaydigan do‘konlar (${platform.expiringSoon.length} ta):**`);
          platform.expiringSoon.forEach((b, i) => {
            lines.push(
              `${i + 1}. **${b.businessName}** (${b.planName}) — ${b.endDate} (${b.daysLeft} kun qoldi)${b.phone ? ` | ${b.phone}` : ''}`
            );
          });
        } else {
          lines.push(`✅ Yaqin 7 kun ichida obunasi tugaydigan do‘konlar yo‘q.`);
        }

        if (platform.expiredList.length > 0) {
          lines.push('');
          lines.push(`🔴 **Muddati o‘tgan / to‘xtatilgan obunalar (${platform.expiredList.length} ta):**`);
          platform.expiredList.forEach((b, i) => {
            lines.push(
              `${i + 1}. **${b.businessName}** (${b.planName}, ${b.status}) — ${b.endDate}${b.phone ? ` | ${b.phone}` : ''}`
            );
          });
        }
        return lines.join('\n');
      }

      if (q.includes('tarif') || q.includes('plan')) {
        const planLines = platform.byPlan.map((p) => `• **${p.planName}:** ${p.count} ta do‘kon`);
        return [
          `📋 **Tariflar bo‘yicha taqsimot (Jami ${platform.totalBusinesses} ta do‘kon):**`,
          ...planLines,
          '',
          `• Faol obunalar: **${platform.byStatus.active || 0}** | Sinov (trial): **${platform.byStatus.trial || 0}** | Muddati o‘tgan: **${platform.byStatus.expired || 0}**`,
        ].join('\n');
      }

      if (
        !snap ||
        q.includes('platforma') ||
        q.includes('nechta do') ||
        q.includes('jami do') ||
        q.includes('yangi do') ||
        q.includes('saas')
      ) {
        const recentLines = platform.recentBusinesses
          .slice(0, 5)
          .map((b, i) => `${i + 1}. **${b.name}** (${b.planName}, ${b.status}) — ${b.createdAt}`);
        return [
          `🏢 **DokonPro Platformasi — Jonli SaaS ko‘rsatkichlar:**`,
          `• **Jami do‘konlar:** ${platform.totalBusinesses} ta (Faol: ${platform.activeBusinesses}, Nofaol: ${platform.inactiveBusinesses})`,
          `• **Oxirgi 30 kunda yangi do‘konlar:** +${platform.newBusinessesLast30Days} ta`,
          `• **Jami foydalanuvchilar:** ${platform.totalUsers} nafar`,
          `• **Bugungi umumiy platforma savdosi:** ${platform.platformSalesToday.salesCount} ta chek — **${fmt(platform.platformSalesToday.revenue)}**`,
          `• **30 kunlik umumiy savdo:** ${platform.platformSales30Days.salesCount} ta chek — **${fmt(platform.platformSales30Days.revenue)}**`,
          '',
          `🆕 **Oxirgi qo‘shilgan do‘konlar:**`,
          ...recentLines,
        ].join('\n');
      }
    }

    if (!snap) {
      return 'Do‘kon ma’lumotlari topilmadi.';
    }

    // 2. Low stock / Zakup
    if (q.includes('zakup') || q.includes('kam qol') || q.includes('tugay') || q.includes('ombor') || q.includes('olib kel')) {
      if (snap.lowStockProducts.length === 0) {
        return `✅ **${snap.businessName}** omborida hozircha minimal chegaradan kam qolgan tovarlar yo‘q (jami **${snap.totalProducts} ta** faol mahsulot).`;
      }
      const lines = snap.lowStockProducts.map(
        (p, i) => `${i + 1}. **${p.name}** — qoldiq: **${p.currentStock} ${p.unit}** (min: ${p.minStockQty})`
      );
      return [
        `📦 **Xarid (zakup) qilish tavsiya etiladigan tovarlar (${snap.lowStockProducts.length} ta):**`,
        ...lines,
        '',
        '💡 *Maslahat:* Qoldig‘i `0` bo‘lgan tovarlarni birinchi navbatda kirim qiling, aks holda kassada sotib bo‘lmaydi.',
      ].join('\n');
    }

    // 3. Top products
    if (q.includes('top') || q.includes('eng ko') || q.includes('sotilgan') || q.includes('xaridorgir')) {
      if (snap.topProducts.length === 0) {
        return `📊 Oxirgi 30 kunda hali yakunlangan savdolar qayd etilmagan. Birinchi sotuvlar amalga oshgach eng ko‘p sotilgan tovarlarni ko‘rsatib beraman!`;
      }
      const lines = snap.topProducts.map(
        (p, i) => `${i + 1}. **${p.name}** — ${p.qtySold} dona (${fmt(p.revenue)})`
      );
      return [
        `🏆 **Oxirgi 30 kunda eng ko‘p daromad keltirgan tovarlar:**`,
        ...lines,
      ].join('\n');
    }

    // 4. Customer debts (Nasiya)
    if (q.includes('qarz') || q.includes('nasiya') || q.includes('mijoz')) {
      if (snap.topDebtors.length === 0) {
        return `✅ Hozirda nasiya (qarz) qarzdorligi bor mijozlar yo‘q!`;
      }
      const lines = snap.topDebtors.map(
        (d, i) => `${i + 1}. **${d.name}**${d.phone ? ` (${d.phone})` : ''} — **${fmt(d.balance)}**`
      );
      return [
        `💳 **Eng katta qarzdor mijozlar (Jami nasiya: ${fmt(snap.totalCustomerDebt)}):**`,
        ...lines,
        '',
        '💡 *Mijozlar* bo‘limidan «Qarz to‘lovi» tugmasi orqali to‘lov qabul qilishingiz mumkin.',
      ].join('\n');
    }

    // 5. Default / Today's sales & profit summary
    const summaryLines = [
      `📊 **${snap.businessName} — Jonli ko‘rsatkichlar:**`,
      `• **Bugungi savdo:** ${snap.today.salesCount} ta chek — **${fmt(snap.today.revenue)}**`,
    ];
    if (snap.canViewFinance && snap.today.profit !== undefined) {
      summaryLines.push(
        `• **Bugungi taxminiy sof foyda:** **${fmt(snap.today.profit)}** (xarajat: ${fmt(snap.today.expenses || 0)})`
      );
    }
    summaryLines.push(
      `• **Oxirgi 30 kun:** ${snap.last30Days.salesCount} ta chek — **${fmt(snap.last30Days.revenue)}**`
    );
    if (snap.canViewFinance && snap.last30Days.profit !== undefined) {
      summaryLines.push(`• **30 kunlik sof foyda:** **${fmt(snap.last30Days.profit)}**`);
    }
    summaryLines.push(
      `• **Kam qolgan tovarlar:** ${snap.lowStockProducts.length} ta | **Jami nasiya:** ${fmt(snap.totalCustomerDebt)}`
    );
    return summaryLines.join('\n');
  }

  /**
   * Main AI Assistant chat method
   */
  static async chat(
    businessId: string | null,
    userId: string,
    role: string,
    message: string,
    history: ChatHistoryMessage[] = []
  ) {
    const cleanMsg = String(message || '').trim();
    if (!cleanMsg) {
      throw new AppError('Savol matnini kiriting', 400);
    }
    if (cleanMsg.length > 1000) {
      throw new AppError('Savol matni 1000 ta belgidan oshmasligi kerak', 400);
    }

    assertAiRateLimit(userId);

    const [snapshot, platformSnapshot] = await Promise.all([
      businessId ? this.buildStoreSnapshot(businessId, role) : Promise.resolve(undefined),
      role === 'super_admin' ? this.buildPlatformSnapshot() : Promise.resolve(undefined),
    ]);

    // If GEMINI_API_KEY is configured, call Google Gemini with automatic model fallback
    const apiKey = env.GEMINI_API_KEY?.trim();
    if (apiKey) {
      const promptLines = [
        'Sen DokonPro (dokonpro.uz) savdo va ombor platformasining aqlli AI biznes yordamchisisan.',
        'Foydalanuvchi qaysi tilda (o‘zbekcha yoki ruscha) yozsa, o‘sha tilda qisqa, aniq va foydali javob ber.',
        'Faqat quyidagi REAL ma’lumotlarga tayanib raqam ayt — hech qachon yo‘q raqamlarni to‘qima.',
        'Agar foydalanuvchi roli "cashier" bo‘lsa, xarid narxi (tannarx), xarajat va sof foyda haqida hech narsa aytma.',
        'DokonPro funksiyalari: POS kassa (F2 to‘lov, F4 kechiktirish), telefon kamerasi skaneri (ketma-ket rejim), oflayn rejim (IndexedDB), 58/80mm QR elektron chek, etiketka chop etish (58x40, 40x30, A4), boshlang‘ich qoldiq, kirim, nasiya (qarz), vozvrat, 7 xil rol, Android/iPhone PWA ilova.',
        '',
        `FOYDALANUVCHI ROLI: ${role}`,
      ];

      if (snapshot) {
        promptLines.push(`DO‘KONNING REAL MA’LUMOTLARI (JSON): ${JSON.stringify(snapshot)}`);
      }

      if (role === 'super_admin' && platformSnapshot) {
        promptLines.push(
          `BUTUN DOKONPRO PLATFORMASINING REAL SAAS STATISTIKASI (FAQAT SUPER ADMIN UCHUN, JSON): ${JSON.stringify(platformSnapshot)}`
        );
        promptLines.push(
          'Super Admin platformadagi barcha do‘konlar, obunasi tugayotgan/muddati o‘tgan do‘konlar, tariflar, yangi ro‘yxatdan o‘tganlar va umumiy platforma savdosi haqida so‘rasa, yuqoridagi PLATFORM STATISTIKASI asosida aniq javob ber.'
        );
      }

      const systemPrompt = promptLines.join('\n');

      const safeHistory = (Array.isArray(history) ? history : [])
        .slice(-8)
        .filter((m) => m && typeof m.content === 'string' && m.content.trim())
        .map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content.slice(0, 800) }],
        }));

      const contents = [...safeHistory, { role: 'user', parts: [{ text: cleanMsg }] }];

      const candidateModels = Array.from(
        new Set([
          env.GEMINI_MODEL.trim(),
          'gemini-3.5-flash-lite',
          'gemini-2.5-flash-lite',
          'gemini-flash-latest',
        ].filter(Boolean))
      );

      for (const modelName of candidateModels) {
        try {
          const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
            modelName
          )}:generateContent?key=${encodeURIComponent(apiKey)}`;

          const response = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents,
              generationConfig: {
                temperature: 0.4,
                maxOutputTokens: 1200,
              },
            }),
            signal: AbortSignal.timeout(15000),
          });

          if (response.ok) {
            const data: any = await response.json();
            const replyText = data?.candidates?.[0]?.content?.parts
              ?.map((p: any) => p.text || '')
              .join('')
              .trim();

            if (replyText) {
              return {
                reply: replyText,
                engine: 'gemini',
                model: modelName,
              };
            }
          } else {
            const errBody = await response.text();
            console.error(`[AI/Gemini] Model ${modelName} error ${response.status}:`, errBody.slice(0, 300));
            // Only try next model on 404 (not found / deprecated) or 429 (quota)
            if (response.status !== 404 && response.status !== 429) {
              break;
            }
          }
        } catch (err: any) {
          console.error(`[AI/Gemini] Model ${modelName} request failed:`, err?.message || err);
        }
      }
    }

    // Built-in smart data fallback (works 100% even without GEMINI_API_KEY)
    return {
      reply: this.buildLocalSmartReply(cleanMsg, snapshot, role, platformSnapshot),
      engine: 'smart-analytics',
    };
  }
}
