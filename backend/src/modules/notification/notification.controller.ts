import { Request, Response, NextFunction } from 'express';
import { NotificationService } from './notification.service';
import { sendSuccess } from '../../utils/response';

export class NotificationController {
  static async list(req: Request, res: Response, next: NextFunction) {
    try {
      const result = await NotificationService.list(req.user?.businessId, req.user?.id);
      return sendSuccess(res, result, 'Bildirishnomalar ro‘yxati');
    } catch (error) {
      next(error);
    }
  }

  static async markAsRead(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.businessId) {
        return sendSuccess(res, { success: true }, 'O‘qilgan deb belgilandi');
      }
      const result = await NotificationService.markAsRead(String(req.params.id), req.user.businessId);
      return sendSuccess(res, result, 'O‘qilgan deb belgilandi');
    } catch (error) {
      next(error);
    }
  }

  static async markAllAsRead(req: Request, res: Response, next: NextFunction) {
    try {
      if (!req.user?.businessId) {
        return sendSuccess(res, { success: true }, 'Barcha bildirishnomalar o‘qildi');
      }
      const result = await NotificationService.markAllAsRead(req.user.businessId, req.user.id);
      return sendSuccess(res, result, 'Barcha bildirishnomalar o‘qildi');
    } catch (error) {
      next(error);
    }
  }
}
