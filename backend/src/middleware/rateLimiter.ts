import rateLimit from 'express-rate-limit';

export const apiRateLimiter = rateLimit({
  windowMs: 60 * 1000, // 1 minute
  max: 500,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      message: 'Too many requests, please try again later.',
      statusCode: 429,
    },
  },
});

// Strict anti-brute-force limiter for login & password reset
export const authRateLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      message: 'Juda ko‘p urinish qilindi. 15 daqiqadan so‘ng qayta urinib ko‘ring.',
      statusCode: 429,
    },
  },
});

// Anti-spam limiter for new store registrations
export const registerRateLimiter = rateLimit({
  windowMs: 60 * 60 * 1000, // 1 hour
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: {
      message: 'Bir soatda juda ko‘p ro‘yxatdan o‘tish urinishi. Birozdan so‘ng qayta urinib ko‘ring.',
      statusCode: 429,
    },
  },
});
