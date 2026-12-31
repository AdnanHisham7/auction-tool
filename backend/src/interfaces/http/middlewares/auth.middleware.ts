import { Request, Response, NextFunction } from 'express';
import { verifyAccessToken } from '../../../utils/jwt';
import { UserModel } from '../../../infrastructure/database/models/User.model';
import { sendError } from '../../../utils/response';
import { UserRole } from '../../../domain/entities/User';
import { CacheService } from '../../../config/redis';
import { logger } from '../../../utils/logger';

export interface AuthRequest extends Request {
  user?: {
    userId: string;
    email: string;
    role: UserRole;
    associationId?: string;
  };
}

export const authenticate = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader?.startsWith('Bearer ')) {
      sendError(res, 'No authentication token provided', 401);
      return;
    }

    const token = authHeader.substring(7);

    // Check token blacklist
    try {
      const isBlacklisted = await CacheService.exists(`blacklist:${token}`);
      if (isBlacklisted) {
        sendError(res, 'Token has been invalidated', 401);
        return;
      }
    } catch (redisErr) {
      logger.warn('Redis blacklist check failed:', redisErr);
    }

    const payload = verifyAccessToken(token);

    // Verify user still exists and is active
    const user = await UserModel.findById(payload.userId)
      .select('isActive role associationId')
      .lean();
    if (!user || !user.isActive) {
      sendError(res, 'User account is inactive or not found', 401);
      return;
    }

    req.user = {
      userId: payload.userId,
      email: payload.email,
      role: user.role,
      associationId: user.associationId?.toString(),
    };

    next();
  } catch (error) {
    if (error instanceof Error) {
      if (error.name === 'TokenExpiredError') {
        sendError(res, 'Access token has expired', 401);
        return;
      }
      if (error.name === 'JsonWebTokenError') {
        sendError(res, 'Invalid access token', 401);
        return;
      }
    }
    sendError(res, 'Authentication failed', 401);
  }
};

export const authorize = (...roles: UserRole[]) => {
  return (req: AuthRequest, res: Response, next: NextFunction): void => {
    if (!req.user) {
      sendError(res, 'Not authenticated', 401);
      return;
    }

    if (!roles.includes(req.user.role)) {
      sendError(res, `Access denied. Required role: ${roles.join(' or ')}`, 403);
      return;
    }

    next();
  };
};

export const optionalAuth = async (
  req: AuthRequest,
  _res: Response,
  next: NextFunction
): Promise<void> => {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader?.startsWith('Bearer ')) {
      const token = authHeader.substring(7);
      try {
        const isBlacklisted = await CacheService.exists(`blacklist:${token}`);
        if (isBlacklisted) return next();
      } catch {
        // Proceed to JWT + DB check
      }
      const payload = verifyAccessToken(token);
      const user = await UserModel.findById(payload.userId)
        .select('isActive role associationId')
        .lean();
      if (user && user.isActive) {
        req.user = {
          userId: payload.userId,
          email: payload.email,
          role: user.role,
          associationId: user.associationId?.toString(),
        };
      }
    }
  } catch {
    // Ignore auth errors for optional auth
  }
  next();
};
