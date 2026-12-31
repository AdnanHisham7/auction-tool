import { Request, Response, NextFunction } from 'express';
import { ZodError } from 'zod';
import { AppError, sendError } from '../../../utils/response';
import { logger } from '../../../utils/logger';
import mongoose from 'mongoose';

const redactSensitiveUrl = (url: string): string =>
  url
    .replace(/(\/verify-email\/)[^/?#]+/i, '$1[REDACTED]')
    .replace(/([?&]token=)[^&#]+/i, '$1[REDACTED]');

export const errorHandler = (
  err: Error,
  req: Request,
  res: Response,
  _next: NextFunction
): void => {
  logger.error('Error:', {
    message: err.message,
    stack: process.env.NODE_ENV === 'production' ? undefined : err.stack,
    url: redactSensitiveUrl(req.url),
    method: req.method,
  });

  // Operational errors
  if (err instanceof AppError) {
    sendError(res, err.message, err.statusCode, err.errors);
    return;
  }

  // JWT errors (e.g., refresh token verification)
  if (err.name === 'TokenExpiredError' || err.name === 'JsonWebTokenError') {
    sendError(res, err.name === 'TokenExpiredError' ? 'Token has expired' : 'Invalid token', 401);
    return;
  }

  // Zod validation errors
  if (err instanceof ZodError) {
    const errors = err.errors.map((e) => ({
      field: e.path.join('.'),
      message: e.message,
    }));
    sendError(res, 'Validation failed', 422, errors);
    return;
  }

  // MongoDB duplicate key
  if ((err as any).code === 11000) {
    const field = Object.keys((err as any).keyValue || {})[0] || 'field';
    sendError(res, `${field} already exists`, 409);
    return;
  }

  // MongoDB validation error
  if (err instanceof mongoose.Error.ValidationError) {
    const errors = Object.values(err.errors).map((e) => ({
      field: e.path,
      message: e.message,
    }));
    sendError(res, 'Validation failed', 422, errors);
    return;
  }

  // MongoDB cast error / BSON error
  if (err instanceof mongoose.Error.CastError || err.name === 'BSONError') {
    sendError(res, 'Invalid identifier', 400);
    return;
  }

  // Default internal server error
  const message = process.env.NODE_ENV === 'production' ? 'Internal server error' : err.message;
  sendError(res, message, 500);
};

export const notFoundHandler = (req: Request, res: Response): void => {
  sendError(res, `Route ${req.method} ${redactSensitiveUrl(req.url)} not found`, 404);
};
