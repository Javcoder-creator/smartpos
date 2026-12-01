import { Router } from 'express';
import { SaleController } from './sale.controller';
import { authenticate } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { requirePermission } from '../../middleware/authorize';

const router = Router();

// Public electronic receipt verification (opened by scanning receipt QR code)
router.get('/public/receipt/:saleNumber', SaleController.getPublicReceipt);

router.use(authenticate);
router.use(tenantMiddleware);

router.post('/checkout', requirePermission('sales.create'), SaleController.checkout);
router.post('/hold', requirePermission('sales.create'), SaleController.hold);
router.get('/held', requirePermission('sales.read'), SaleController.getHeld);
router.post('/:id/resume', requirePermission('sales.create'), SaleController.resume);
router.post('/:id/return', requirePermission('sales.return'), SaleController.return);
router.get('/', requirePermission('sales.read'), SaleController.list);
router.get('/:id', requirePermission('sales.read'), SaleController.getById);

export default router;
