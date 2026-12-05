import { Router } from 'express';
import multer from 'multer';
import { CustomerController } from './customer.controller';
import { authenticate } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { requirePermission } from '../../middleware/authorize';

const router = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

router.use(authenticate);
router.use(tenantMiddleware);

router.post('/import/excel', requirePermission('customers.create'), upload.single('file'), CustomerController.importExcel);
router.get('/', requirePermission('customers.read'), CustomerController.list);
router.get('/:id', requirePermission('customers.read'), CustomerController.getById);
router.post('/', requirePermission('customers.create'), CustomerController.create);
router.put('/:id', requirePermission('customers.update'), CustomerController.update);
router.delete('/:id', requirePermission('customers.delete'), CustomerController.delete);

export default router;
