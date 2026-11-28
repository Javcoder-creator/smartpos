import { Router } from 'express';
import { EmployeeController } from './employee.controller';
import { authenticate } from '../../middleware/auth';
import { tenantMiddleware } from '../../middleware/tenant';
import { requirePermission } from '../../middleware/authorize';

const router = Router();

router.use(authenticate);
router.use(tenantMiddleware);

router.get('/roles', requirePermission('employees.read'), EmployeeController.listRoles);
router.get('/', requirePermission('employees.read'), EmployeeController.list);
router.post('/', requirePermission('employees.create'), EmployeeController.create);
router.put('/:id', requirePermission('employees.update'), EmployeeController.update);
router.delete('/:id', requirePermission('employees.delete'), EmployeeController.delete);

export default router;
