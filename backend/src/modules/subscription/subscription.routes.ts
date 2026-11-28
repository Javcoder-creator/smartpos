import { Router } from 'express';
import { SubscriptionController } from './subscription.controller';
import { authenticate } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { authorize } from '../../middleware/authorize';

const router = Router();

router.use(authenticate);

router.get('/plans', SubscriptionController.getPlans);
router.get('/current', tenantMiddleware, authorize('business_owner', 'administrator'), SubscriptionController.getCurrent);
router.post('/upgrade', tenantMiddleware, authorize('business_owner', 'administrator'), SubscriptionController.upgrade);

export default router;
