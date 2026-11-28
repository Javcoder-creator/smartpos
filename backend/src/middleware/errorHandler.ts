import { Request, Response, NextFunction } from 'express';
import { AppError } from '../utils/AppError';
import { env } from '../config/env';

export const errorHandler = (
  err: Error,
  _req: Request,
  res: Response,
  _next: NextFunction
): void => {
  if (err instanceof AppError) {
    res.status(err.statusCode).json({
      success: false,
      error: {
        message: err.message,
        statusCode: err.statusCode,
        ...(env.NODE_ENV === 'development' && { stack: err.stack }),
      },
    });
    return;
  }

  const anyErr = err as any;
  if (anyErr?.name === 'SequelizeDatabaseError' && anyErr?.parent?.code === '22P02') {
    res.status(400).json({
      success: false,
      error: {
        message: 'Noto‘g‘ri ID formati',
        statusCode: 400,
      },
    });
    return;
  }

  if (anyErr?.name === 'SequelizeValidationError' || anyErr?.name === 'SequelizeUniqueConstraintError') {
    res.status(400).json({
      success: false,
      error: {
        message: anyErr.errors?.[0]?.message || err.message,
        statusCode: 400,
      },
    });
    return;
  }

  if (err instanceof SyntaxError && 'body' in err) {
    res.status(400).json({
      success: false,
      error: {
        message: 'Noto‘g‘ri JSON formati',
        statusCode: 400,
      },
    });
    return;
  }

  console.error('Unhandled Error:', err);

  res.status(500).json({
    success: false,
    error: {
      message: 'Internal server error',
      statusCode: 500,
      ...(env.NODE_ENV === 'development' && { stack: err.stack }),
    },
  });
};
