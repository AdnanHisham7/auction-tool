import { Response, NextFunction } from 'express';
import { AuthRequest } from './auth.middleware';
import { SubscriptionModel } from '../../../infrastructure/database/models/Subscription.model';
import { AssociationModel } from '../../../infrastructure/database/models/Tournament.model';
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

/**
 * Blocks `auction_only` association accounts from accessing tournament-scoped APIs
 * (tournaments, teams, players, fixtures, tournament-linked auctions).
 * Non-association roles (super_admin, manager, player, scorer) pass through.
 */
export const requireTournamentPortal = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  if (!req.user) {
    sendError(res, 'Not authenticated', 401);
    return;
  }

  if (req.user.role !== 'association') {
    next();
    return;
  }

  if (!req.user.associationId) {
    sendError(res, 'Association account is not linked to an association', 403);
    return;
  }

  try {
    const assoc = await AssociationModel.findById(req.user.associationId)
      .select('portalType')
      .lean();
    if (!assoc) {
      sendError(res, 'Association not found', 404);
      return;
    }
    if ((assoc as any).portalType === 'auction_only') {
      res.status(403).json({
        success: false,
        message: 'Your account is configured for Auction Portal only. Upgrade to Tournament or Auction + Tournament to access tournament features.',
        portalRestricted: true,
      });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
};

/**
 * Blocks `tournament_only` association accounts from accessing auction APIs
 * (both tournament-linked auctions and standalone auction portals).
 * Non-association roles (super_admin, manager, player, scorer) pass through.
 */
export const requireAuctionPortal = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> => {
  if (!req.user) {
    sendError(res, 'Not authenticated', 401);
    return;
  }

  if (req.user.role !== 'association') {
    next();
    return;
  }

  if (!req.user.associationId) {
    sendError(res, 'Association account is not linked to an association', 403);
    return;
  }

  try {
    const assoc = await AssociationModel.findById(req.user.associationId)
      .select('portalType')
      .lean();
    if (!assoc) {
      sendError(res, 'Association not found', 404);
      return;
    }
    if ((assoc as any).portalType === 'tournament_only') {
      res.status(403).json({
        success: false,
        message: 'Your account is configured for Tournament Portal only. Upgrade to Auction or Auction + Tournament to access auction features.',
        portalRestricted: true,
      });
      return;
    }
    next();
  } catch (err) {
    next(err);
  }
};
