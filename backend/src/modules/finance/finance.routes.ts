import { Router } from 'express';
import { FinanceController } from './finance.controller';
import { authenticate } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { requirePermission } from '../../middleware/authorize';

const router = Router();

router.use(authenticate);
router.use(tenantMiddleware);

router.get('/summary', requirePermission('finance.read'), FinanceController.getSummary);
router.get('/expenses', requirePermission('finance.read'), FinanceController.listExpenses);
router.post('/expenses', requirePermission('finance.manage'), FinanceController.createExpense);
router.delete('/expenses/:id', requirePermission('finance.manage'), FinanceController.deleteExpense);
router.post('/customers/:id/debt-payment', requirePermission('finance.manage'), FinanceController.recordCustomerDebtPayment);

export default router;
