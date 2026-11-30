import { Op } from 'sequelize';
import {
  sequelize,
  Notification,
  Product,
  StockMovement,
  Subscription,
  SubscriptionPlan,
} from '../../database/models';

export interface NotificationItemDTO {
  id: string;
  title: string;
  message: string;
  type: 'info' | 'warning' | 'error' | 'success';
  isRead: boolean;
  createdAt: string;
  link?: string;
  isSystemAlert?: boolean;
}

export class NotificationService {
  static async list(businessId?: string, userId?: string): Promise<{ items: NotificationItemDTO[]; unreadCount: number }> {
    const items: NotificationItemDTO[] = [];

    if (!businessId) {
      // Platform-level Super Admin has no tenant businessId
      return { items: [], unreadCount: 0 };
    }

    // 1. Persisted DB notifications
    const dbNotifications = await Notification.findAll({
      where: {
        businessId,
        [Op.or]: [{ userId: null as any }, ...(userId ? [{ userId }] : [])],
      },
      order: [['createdAt', 'DESC']],
      limit: 20,
    });

    for (const n of dbNotifications) {
      items.push({
        id: n.id,
        title: n.title,
        message: n.message,
        type: n.type,
        isRead: n.isRead,
        createdAt: n.createdAt.toISOString(),
        link: n.data?.link,
        isSystemAlert: false,
      });
    }

    // 2. Live Low-Stock Alerts (single grouped query, no N+1)
    const trackedProducts = await Product.findAll({
      where: {
        businessId,
        isActive: true,
        trackInventory: true,
        minStockQty: { [Op.gt]: 0 },
      },
      attributes: ['id', 'name', 'minStockQty', 'unit', 'updatedAt'],
      limit: 50,
    });

    if (trackedProducts.length > 0) {
      const productIds = trackedProducts.map((p) => p.id);
      const grouped = (await StockMovement.findAll({
        attributes: [
          ['product_id', 'productId'],
          [sequelize.fn('SUM', sequelize.col('quantity')), 'totalQty'],
        ],
        where: { businessId, productId: { [Op.in]: productIds } },
        group: ['product_id'],
        raw: true,
      })) as unknown as Array<{ productId: string; totalQty: string | number }>;

      const stockMap = new Map<string, number>();
      grouped.forEach((row) => stockMap.set(row.productId, Number(row.totalQty) || 0));

      const lowStockProducts = trackedProducts.filter((p) => (stockMap.get(p.id) || 0) <= Number(p.minStockQty));
      for (const p of lowStockProducts.slice(0, 5)) {
        const stock = stockMap.get(p.id) || 0;
        items.push({
          id: `low-stock-${p.id}`,
          title: 'Kam qolgan tovar',
          message: `"${p.name}" qoldig‘i: ${stock} ${p.unit} (minimal: ${p.minStockQty} ${p.unit})`,
          type: stock <= 0 ? 'error' : 'warning',
          isRead: false,
          createdAt: new Date().toISOString(),
          link: '/inventory',
          isSystemAlert: true,
        });
      }
    }

    // 3. Expiring / Expired Product Alerts (within 14 days)
    const now = new Date();
    const in14Days = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
    const expiringProducts = await Product.findAll({
      where: {
        businessId,
        isActive: true,
        expirationDate: {
          [Op.ne]: null as any,
          [Op.lte]: in14Days.toISOString().slice(0, 10) as any,
        },
      },
      attributes: ['id', 'name', 'expirationDate'],
      limit: 5,
    });

    for (const p of expiringProducts) {
      const expStr = String(p.expirationDate);
      const isExpired = new Date(expStr) < now;
      items.push({
        id: `exp-${p.id}`,
        title: isExpired ? 'Muddati o‘tgan tovar' : 'Muddati yaqinlashmoqda',
        message: `"${p.name}" yaroqlilik muddati: ${expStr}`,
        type: isExpired ? 'error' : 'warning',
        isRead: false,
        createdAt: new Date().toISOString(),
        link: '/products',
        isSystemAlert: true,
      });
    }

    // 4. Subscription Expiration Alert (within 7 days)
    const sub = await Subscription.findOne({
      where: { businessId },
      include: [{ model: SubscriptionPlan, as: 'plan' }],
    });
    if (sub && sub.endDate) {
      const daysLeft = Math.ceil((new Date(sub.endDate).getTime() - now.getTime()) / (1000 * 3600 * 24));
      if (daysLeft <= 7) {
        const planName = (sub as any).plan?.name || 'Tarif';
        items.push({
          id: `sub-exp-${sub.id}`,
          title: daysLeft <= 0 ? 'Obuna muddati tugadi' : 'Obuna muddati tugamoqda',
          message:
            daysLeft <= 0
              ? `${planName} tarifi muddati tugagan. Iltimos, tarifni yangilang.`
              : `${planName} tarifi tugashiga ${daysLeft} kun qoldi.`,
          type: daysLeft <= 0 ? 'error' : 'warning',
          isRead: false,
          createdAt: new Date().toISOString(),
          link: '/settings',
          isSystemAlert: true,
        });
      }
    }

    const unreadCount = items.filter((it) => !it.isRead).length;
    return { items, unreadCount };
  }

  static async markAsRead(id: string, businessId: string) {
    const notification = await Notification.findOne({ where: { id, businessId } });
    if (!notification) return { success: true };
    await notification.update({ isRead: true, readAt: new Date() });
    return { success: true };
  }

  static async markAllAsRead(businessId: string, userId?: string) {
    await Notification.update(
      { isRead: true, readAt: new Date() },
      {
        where: {
          businessId,
          isRead: false,
          [Op.or]: [{ userId: null as any }, ...(userId ? [{ userId }] : [])],
        },
      }
    );
    return { success: true };
  }
}
