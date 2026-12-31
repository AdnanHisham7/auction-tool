import { Response, NextFunction } from 'express';
import { z } from 'zod';
import { AuthService } from '../../../application/services/auth.service';
import { AuthRequest } from '../middlewares/auth.middleware';
import { sendSuccess, sendCreated, sendError } from '../../../utils/response';
import { MediaService } from '../../../infrastructure/media/cloudinary.service';
import { SubscriptionModel } from '../../../infrastructure/database/models/Subscription.model';
import { UserModel } from '../../../infrastructure/database/models/User.model';
import { deriveSubscriptionStatus } from '../../../application/services/subscription.service';
import { isSafeHttpsUrl } from '../../../utils/validation';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
  firstName: z.string().min(1).max(80).trim(),
  lastName: z.string().max(80).trim().optional(),
  role: z.enum(['manager', 'player']),
  phone: z.string().max(30).trim().optional(),
});

const refreshTokenSchema = z.object({
  refreshToken: z.string().min(1),
});

const forgotPasswordSchema = z.object({
  email: z.string().email(),
});

const resetPasswordSchema = z.object({
  token: z.string().min(1),
  newPassword: z.string().min(8, 'Password must be at least 8 characters'),
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(8, 'Password must be at least 8 characters'),
});

const updateProfileSchema = z
  .object({
    firstName: z.string().min(1).max(80).trim().optional(),
    lastName: z.string().max(80).trim().optional(),
    phone: z.string().max(30).trim().optional(),
    avatar: z
      .string()
      .url()
      .refine((v) => isSafeHttpsUrl(v), 'Avatar URL must use http or https')
      .optional(),
  })
  .strict();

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
      const result = await AuthService.register(dto);
      sendCreated(res, result, 'Registration successful');
    } catch (err) {
      next(err);
    }
  }

  static async refreshToken(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { refreshToken } = refreshTokenSchema.parse(req.body);
      const result = await AuthService.refreshToken(refreshToken);
      sendSuccess(res, result, 'Token refreshed');
    } catch (err) {
      next(err);
    }
  }

  static async logout(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const accessToken = req.headers.authorization?.substring(7) || '';
      const refreshToken = typeof req.body?.refreshToken === 'string' ? req.body.refreshToken : undefined;
      await AuthService.logout(req.user!.userId, accessToken, refreshToken);
      sendSuccess(res, null, 'Logged out successfully');
    } catch (err) {
      next(err);
    }
  }

  static async verifyEmail(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const token = z.string().min(1).parse(req.params.token);
      await AuthService.verifyEmail(token);
      sendSuccess(res, null, 'Email verified successfully');
    } catch (err) {
      next(err);
    }
  }

  static async forgotPassword(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { email } = forgotPasswordSchema.parse(req.body);
      await AuthService.forgotPassword(email);
      sendSuccess(res, null, 'If that email exists, a reset link has been sent');
    } catch (err) {
      next(err);
    }
  }

  static async resetPassword(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { token, newPassword } = resetPasswordSchema.parse(req.body);
      await AuthService.resetPassword(token, newPassword);
      sendSuccess(res, null, 'Password reset successfully');
    } catch (err) {
      next(err);
    }
  }

  static async changePassword(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { currentPassword, newPassword } = changePasswordSchema.parse(req.body);
      await AuthService.changePassword(req.user!.userId, currentPassword, newPassword);
      sendSuccess(res, null, 'Password changed successfully');
    } catch (err) {
      next(err);
    }
  }

  static async me(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const user = await UserModel.findById(req.user!.userId)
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
        })
          .sort({ updatedAt: -1, createdAt: -1 })
          .lean();
        if (subscription) {
          subscriptionStatus = deriveSubscriptionStatus(subscription as any);
        } else {
          subscriptionStatus = 'expired';
        }
      } else if (req.user!.role === 'association' && !req.user!.associationId) {
        subscriptionStatus = 'expired';
      }

      sendSuccess(res, { ...user, subscriptionStatus }, 'Profile fetched');
    } catch (err) {
      next(err);
    }
  }

  static async updateMe(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const dto = updateProfileSchema.parse(req.body);
      const user = await UserModel.findByIdAndUpdate(
        req.user!.userId,
        { $set: dto },
        { new: true, runValidators: true }
      )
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

      const uploadResult = await MediaService.uploadAvatar(req.file.buffer, req.user!.userId);
      const avatarUrl = uploadResult.url;

      await UserModel.findByIdAndUpdate(req.user!.userId, { avatar: avatarUrl });

      sendSuccess(res, { url: avatarUrl }, 'Avatar uploaded');
    } catch (err) {
      next(err);
    }
  }
}
