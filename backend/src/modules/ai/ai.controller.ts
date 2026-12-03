import { Request, Response, NextFunction } from 'express';
import { AiService } from './ai.service';
import { sendSuccess } from '../../utils/response';
import { AppError } from '../../utils/AppError';

export class AiController {
  static async chat(req: Request, res: Response, next: NextFunction) {
    try {
      const userId = req.user!.id;
      const role = req.user!.role;
      const businessId = req.user!.businessId || null;

      if (role !== 'super_admin' && !businessId) {
        throw new AppError('Tenant context is required. Business ID missing.', 403);
      }

      const { message, history } = req.body || {};

      const result = await AiService.chat(businessId, userId, role, message, history);
      return sendSuccess(res, result, 'AI javobi');
    } catch (error) {
      next(error);
    }
  }
}
