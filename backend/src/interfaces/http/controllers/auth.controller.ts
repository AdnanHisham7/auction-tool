import { Request, Response, NextFunction } from 'express';
import { AuthService } from '../../../application/services/auth.service';
import { sendSuccess, sendCreated, sendError } from '../../../utils/response';
import { AuthRequest } from '../middlewares/auth.middleware';
import { z } from 'zod';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(6),
});

const registerSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/, 'Password must contain uppercase, lowercase and number'),
  firstName: z.string().min(2).max(50),
  lastName: z.string().min(2).max(50),
  role: z.enum(['association', 'manager', 'player']),
  phone: z.string().optional(),
});

const updateProfileSchema = z.object({
  firstName: z.string().min(2).max(50).optional(),
  lastName: z.string().min(2).max(50).optional(),
  phone: z.string().optional(),
});

export class AuthController {
  static async login(req: Request, res: Response, next: NextFunction) {
    try {
      const dto = loginSchema.parse(req.body);
      const result = await AuthService.login(dto);
      sendSuccess(res, result, 'Login successful');
    } catch (err) {
      next(err);
    }
  }

  static async register(req: Request, res: Response, next: NextFunction) {
    try {
      const dto = registerSchema.parse(req.body);
      const result = await AuthService.register(dto);
      sendCreated(res, result, 'Registration successful. Please verify your email.');
    } catch (err) {
      next(err);
    }
  }

  static async refreshToken(req: Request, res: Response, next: NextFunction) {
    try {
      const { refreshToken } = req.body;
      if (!refreshToken) {
        sendError(res, 'Refresh token required', 400);
        return;
      }
      const tokens = await AuthService.refreshToken(refreshToken);
      sendSuccess(res, tokens, 'Token refreshed');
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

  static async verifyEmail(req: Request, res: Response, next: NextFunction) {
    try {
      const { token } = req.params;
      await AuthService.verifyEmail(token);
      sendSuccess(res, null, 'Email verified successfully');
    } catch (err) {
      next(err);
    }
  }

  static async forgotPassword(req: Request, res: Response, next: NextFunction) {
    try {
      const { email } = z.object({ email: z.string().email() }).parse(req.body);
      await AuthService.forgotPassword(email);
      sendSuccess(res, null, 'If that email exists, a reset link has been sent');
    } catch (err) {
      next(err);
    }
  }

  static async resetPassword(req: Request, res: Response, next: NextFunction) {
    try {
      const { token, password } = z.object({
        token: z.string(),
        password: z.string().min(8),
      }).parse(req.body);
      await AuthService.resetPassword(token, password);
      sendSuccess(res, null, 'Password reset successfully');
    } catch (err) {
      next(err);
    }
  }

  static async changePassword(req: AuthRequest, res: Response, next: NextFunction) {
    try {
      const { currentPassword, newPassword } = z.object({
        currentPassword: z.string(),
        newPassword: z.string().min(8),
      }).parse(req.body);
      await AuthService.changePassword(req.user!.userId, currentPassword, newPassword);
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
        .populate('associationId', 'name logo slug')
        .lean();
      sendSuccess(res, user, 'Profile fetched');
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
        .populate('associationId', 'name logo slug')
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
      const { MediaService } = await import('../../../infrastructure/media/cloudinary.service');
      const { UserModel } = await import('../../../infrastructure/database/models/User.model');
      const result = await MediaService.uploadUserAvatar(req.file.buffer, req.user!.userId);
      await UserModel.findByIdAndUpdate(req.user!.userId, { avatar: result.url });
      sendSuccess(res, { url: result.url }, 'Avatar uploaded');
    } catch (err) {
      next(err);
    }
  }
}
