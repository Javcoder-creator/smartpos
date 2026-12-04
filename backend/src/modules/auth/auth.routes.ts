import { Router } from 'express';
import { AuthController } from './auth.controller';
import { validate } from '../../middleware/validate';
import { authenticate } from '../../middleware/auth';
import { authRateLimiter, registerRateLimiter } from '../../middleware/rateLimiter';
import {
  registerSchema,
  loginSchema,
  refreshTokenSchema,
  forgotPasswordSchema,
  resetPasswordSchema,
  updateProfileSchema,
  changePasswordSchema,
} from './auth.validators';

const router = Router();

// Public routes (protected by strict brute-force & anti-spam rate limiters)
router.post('/register', registerRateLimiter, validate(registerSchema, 'body'), AuthController.register);
router.post('/login', authRateLimiter, validate(loginSchema, 'body'), AuthController.login);
router.post('/refresh-token', validate(refreshTokenSchema, 'body'), AuthController.refreshToken);
router.post('/forgot-password', authRateLimiter, validate(forgotPasswordSchema, 'body'), AuthController.forgotPassword);
router.post('/reset-password', authRateLimiter, validate(resetPasswordSchema, 'body'), AuthController.resetPassword);

// Protected routes (requires authentication)
router.use(authenticate);
router.post('/logout', AuthController.logout);
router.get('/me', AuthController.getMe);
router.put('/profile', validate(updateProfileSchema, 'body'), AuthController.updateProfile);
router.put('/change-password', validate(changePasswordSchema, 'body'), AuthController.changePassword);
router.get('/business', AuthController.getBusinessSettings);
router.put('/business', AuthController.updateBusinessSettings);

export default router;
