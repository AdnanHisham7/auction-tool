import { Response, NextFunction } from 'express';
import { AuthRequest } from './auth.middleware';
import { SubscriptionModel } from '../../../infrastructure/database/models/Subscription.model';
import { sendError } from '../../../utils/response';
import { deriveSubscriptionStatus } from '../../../application/services/subscription.service';

export const checkSubscriptionActive = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  if (!req.user) {
    sendError(res, 'Not authenticated', 401);
    return;
  }

  if (req.user.role === 'super_admin') {
    next();
    return;
  }

  // Association owners must have an association + active subscription
  if (!req.user.associationId) {
    if (req.user.role === 'association') {
      res.status(403).json({
        success: false,
        message: 'No active subscription found',
        subscriptionExpired: true,
      });
      return;
    }
    next();
    return;
  }

  try {
    const subscription = await SubscriptionModel.findOne({
      associationId: req.user.associationId,
    })
      .sort({ updatedAt: -1, createdAt: -1 })
      .lean();

    if (!subscription) {
      res.status(403).json({
        success: false,
        message: 'No active subscription found',
        subscriptionExpired: true,
      });
      return;
    }

    const status = deriveSubscriptionStatus(subscription as any);

    if (status !== 'active') {
      res.status(403).json({
        success: false,
        message: 'Subscription expired',
        subscriptionExpired: true,
      });
      return;
    }

    next();
  } catch (err) {
    next(err);
  }
};
