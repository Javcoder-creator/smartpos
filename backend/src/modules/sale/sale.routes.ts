import { Router } from 'express';
import multer from 'multer';
import { SaleController } from './sale.controller';
import { authenticate } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { authorize, requirePermission } from '../../middleware/authorize';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

// Public electronic receipt verification (opened by scanning receipt QR code)
router.get('/public/receipt/:saleNumber', SaleController.getPublicReceipt);

router.use(authenticate);
router.use(tenantMiddleware);

router.post(
  '/import/excel',
  authorize('business_owner', 'administrator'),
  upload.single('file'),
  SaleController.importExcel
);
router.post('/checkout', requirePermission('sales.create'), SaleController.checkout);
router.post('/hold', requirePermission('sales.create'), SaleController.hold);
router.get('/held', requirePermission('sales.read'), SaleController.getHeld);
router.post('/:id/resume', requirePermission('sales.create'), SaleController.resume);
router.post('/:id/return', requirePermission('sales.return'), SaleController.return);
router.get('/', requirePermission('sales.read'), SaleController.list);
router.get('/:id', requirePermission('sales.read'), SaleController.getById);

export default router;
