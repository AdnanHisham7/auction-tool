import { Request, Response, NextFunction } from 'express';
import mongoose from 'mongoose';
import { ZodSchema } from 'zod';
import { AppError } from './response';

export const escapeRegex = (input: string): string =>
  input.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

export const isValidObjectId = (id: unknown): id is string =>
  typeof id === 'string' && mongoose.Types.ObjectId.isValid(id);

export const assertObjectId = (id: unknown, label = 'ID'): string => {
  if (!isValidObjectId(id)) {
    throw new AppError(`Invalid ${label}`, 400);
  }
  return id;
};

export const clampPagination = (
  rawPage: unknown,
  rawLimit: unknown,
  defaultLimit = 20,
  maxLimit = 100
): { page: number; limit: number; skip: number } => {
  const parsedPage = Number(rawPage);
  const parsedLimit = Number(rawLimit);
  const page = Number.isFinite(parsedPage) && parsedPage >= 1 ? Math.floor(parsedPage) : 1;
  const limit =
    Number.isFinite(parsedLimit) && parsedLimit >= 1
      ? Math.min(maxLimit, Math.floor(parsedLimit))
      : defaultLimit;
  return { page, limit, skip: (page - 1) * limit };
};

export const escapeHtml = (input: unknown): string => {
  const str = String(input ?? '');
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
};

export const validateBody = <T>(schema: ZodSchema<T>) => {
  return (req: Request, _res: Response, next: NextFunction): void => {
    try {
      req.body = schema.parse(req.body);
      next();
    } catch (err) {
      next(err);
    }
  };
};

export const isSafeHttpsUrl = (url: string): boolean => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};
