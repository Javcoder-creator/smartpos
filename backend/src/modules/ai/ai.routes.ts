import { Router } from 'express';
import { AiController } from './ai.controller';
import { authenticate } from '../../middleware/auth';

const router = Router();

router.use(authenticate);

router.post('/chat', AiController.chat);

export default router;
