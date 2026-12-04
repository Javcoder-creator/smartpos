import { Router, Request, Response } from 'express';
import { PaymeService } from './payme.service';
import { ClickService } from './click.service';
import { FiscalService } from './fiscal.service';
import { authenticate } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { env } from '../../config/env';

const router = Router();

// Payme JSON-RPC webhook endpoint (disabled until PAYME_KEY is explicitly configured)
router.post('/payme', async (req: Request, res: Response) => {
  if (!env.PAYME_KEY || env.PAYME_KEY === 'payme_test_secret') {
    return res.status(503).json({
      success: false,
      error: { message: 'Payme webhook is not configured', statusCode: 503 },
    });
  }
  const result = await PaymeService.handleRpc(req.body, req.headers.authorization);
  return res.json(result);
});

// Click webhook endpoint (disabled until CLICK_SECRET_KEY is explicitly configured)
router.post('/click', async (req: Request, res: Response) => {
  if (!env.CLICK_SECRET_KEY || env.CLICK_SECRET_KEY === 'click_test_secret') {
    return res.status(503).json({
      success: false,
      error: { message: 'Click webhook is not configured', statusCode: 503 },
    });
  }
  const result = await ClickService.handleWebhook(req.body);
  return res.json(result);
});

// Soliq OFD Fiscal receipt query (strictly authenticated + tenant-scoped)
router.get('/fiscal/:saleId', authenticate, tenantMiddleware, async (req: Request, res: Response) => {
  const receipt = await FiscalService.buildReceiptPayload(String(req.params.saleId), req.businessId!);
  if (!receipt) {
    return res.status(404).json({
      success: false,
      error: { message: 'Chek topilmadi', statusCode: 404 },
    });
  }
  return res.json({ success: true, data: receipt });
});

export default router;
