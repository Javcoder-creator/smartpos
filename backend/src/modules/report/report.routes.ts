import { Router } from 'express';
import { ReportController } from './report.controller';
import { authenticate } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { requirePermission } from '../../middleware/authorize';

const router = Router();

router.use(authenticate);
router.use(tenantMiddleware);

router.get('/sales-trend', requirePermission('reports.read'), ReportController.getSalesTrend);
router.get('/top-products', requirePermission('reports.read'), ReportController.getTopProducts);
router.get('/categories', requirePermission('reports.read'), ReportController.getSalesByCategory);
router.get('/cashiers', requirePermission('reports.read'), ReportController.getCashierPerformance);
router.get('/inventory-valuation', requirePermission('reports.read'), ReportController.getInventoryValuation);

export default router;
