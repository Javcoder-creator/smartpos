import { Request, Response, NextFunction } from 'express';
import { AiService } from './ai.service';
import { sendSuccess } from '../../utils/response';

export class AiController {
  static async chat(req: Request, res: Response, next: NextFunction) {
    try {
      const businessId = req.businessId!;
      const userId = req.user!.id;
      const role = req.user!.role;
      const { message, history } = req.body || {};

      const result = await AiService.chat(businessId, userId, role, message, history);
      return sendSuccess(res, result, 'AI javobi');
    } catch (error) {
      next(error);
    }
  }
}
