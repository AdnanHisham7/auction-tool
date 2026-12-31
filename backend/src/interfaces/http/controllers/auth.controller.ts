import { Response, NextFunction } from 'express';
import { z } from 'zod';
import { AuthService } from '../../../application/services/auth.service';
import { AuthRequest } from '../middlewares/auth.middleware';
import { sendSuccess, sendCreated, sendError } from '../../../utils/response';
import { MediaService } from '../../../infrastructure/media/cloudinary.service';
import { SubscriptionModel } from '../../../infrastructure/database/models/Subscription.model';
import { deriveSubscriptionStatus } from '../../../application/services/subscription.service';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  firstName: z.string().min(1),
  lastName: z.string().optional(),
  role: z.enum(['association', 'manager', 'player']),
  phone: z.string().optional(),
});

const updateProfileSchema = z.object({
  firstName: z.string().min(1).optional(),
  lastName: z.string().optional(),
  phone: z.string().optional(),
  avatar: z.string().url().optional(),
}).strict();

export class AuthController {
  static async login(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const dto = loginSchema.parse(req.body);
      const result = await AuthService.login(dto);
      sendSuccess(res, result, 'Login successful');
    } catch (err) {
      next(err);
    }
  }

  static async register(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const dto = registerSchema.parse(req.body);
      const result = await AuthService.register(dto as any);
      sendCreated(res, result, 'Registration successful');
    } catch (err) {
      next(err);
    }
  }

  static async refreshToken(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { refreshToken } = req.body;
      if (!refreshToken) {
        sendError(res, 'Refresh token required', 400);
        return;
      }
      const result = await AuthService.refreshToken(refreshToken);
      sendSuccess(res, result, 'Token refreshed');
    } catch (err) {
      next(err);
    }
  }

  static async logout(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const token = req.headers.authorization?.substring(7) || '';
      await AuthService.logout(req.user!.userId, token);
      sendSuccess(res, null, 'Logged out successfully');
    } catch (err) {
      next(err);
    }
  }

  static async verifyEmail(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      await AuthService.verifyEmail(req.params.token);
      sendSuccess(res, null, 'Email verified successfully');
    } catch (err) {
      next(err);
    }
  }

  static async forgotPassword(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      await AuthService.forgotPassword(req.body.email);
      sendSuccess(res, null, 'If that email exists, a reset link has been sent');
    } catch (err) {
      next(err);
    }
  }

  static async resetPassword(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      await AuthService.resetPassword(req.body.token, req.body.newPassword);
      sendSuccess(res, null, 'Password reset successfully');
    } catch (err) {
      next(err);
    }
  }

  static async changePassword(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      await AuthService.changePassword(req.user!.userId, req.body.currentPassword, req.body.newPassword);
      sendSuccess(res, null, 'Password changed successfully');
    } catch (err) {
      next(err);
    }
  }

  static async me(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { UserModel } = await import('../../../infrastructure/database/models/User.model');
      const user = await UserModel.findById(req.user!.userId)
        .select('-passwordHash -refreshTokens -emailVerificationToken -passwordResetToken')
        .populate('associationId', 'name logo slug portalType')
        .lean();

      if (!user) {
        sendError(res, 'User not found', 404);
        return;
      }

      let subscriptionStatus: 'active' | 'expired' | 'not_applicable' = 'not_applicable';

      if (req.user!.role !== 'super_admin' && req.user!.associationId) {
        const subscription = await SubscriptionModel.findOne({
          associationId: req.user!.associationId,
        }).lean();
        if (subscription) {
          subscriptionStatus = deriveSubscriptionStatus(subscription as any);
        } else {
          subscriptionStatus = 'expired';
        }
      }

      sendSuccess(res, { ...user, subscriptionStatus }, 'Profile fetched');
    } catch (err) {
      next(err);
    }
  }

  static async updateMe(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const dto = updateProfileSchema.parse(req.body);
      const { UserModel } = await import('../../../infrastructure/database/models/User.model');
      const user = await UserModel.findByIdAndUpdate(
        req.user!.userId,
        { $set: dto },
        { new: true, runValidators: true }
      )
        .select('-passwordHash -refreshTokens -emailVerificationToken -passwordResetToken')
        .populate('associationId', 'name logo slug portalType')
        .lean();
      if (!user) {
        sendError(res, 'User not found', 404);
        return;
      }
      sendSuccess(res, user, 'Profile updated');
    } catch (err) {
      next(err);
    }
  }

  static async uploadAvatar(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      if (!req.file) {
        sendError(res, 'No file uploaded', 400);
        return;
      }
      
      const uploadResult = await MediaService.uploadImage(req.file.buffer, 'avatars');
      const { UserModel } = await import('../../../infrastructure/database/models/User.model');
      
      // Extract the string URL property here 
      const avatarUrl = typeof uploadResult === 'object' ? uploadResult.url : uploadResult;

      await UserModel.findByIdAndUpdate(req.user!.userId, { avatar: avatarUrl });
      
      sendSuccess(res, { url: avatarUrl }, 'Avatar uploaded');
    } catch (err) {
      next(err);
    }
  }
}
