import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import { UserModel } from '../../infrastructure/database/models/User.model';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from '../../utils/jwt';
import { AppError } from '../../utils/response';
import { CacheService } from '../../config/redis';
import { EmailService } from '../../infrastructure/email/email.service';
import { logger } from '../../utils/logger';
import { TeamModel } from '../../infrastructure/database/models/Match.model';
import { SubscriptionModel } from '../../infrastructure/database/models/Subscription.model';
import { deriveSubscriptionStatus } from './subscription.service';

interface LoginDTO {
  email: string;
  password: string;
}

interface RegisterDTO {
  email: string;
  password: string;
  firstName: string;
  lastName?: string;
  role: 'manager' | 'player';
  phone?: string;
}

interface AuthResult {
  accessToken: string;
  refreshToken: string;
  user: {
    _id: string;
    email: string;
    firstName: string;
    lastName?: string;
    role: string;
    avatar?: string;
    isEmailVerified: boolean;
    associationId?: string | { _id: string; name?: string; logo?: string; slug?: string; portalType?: string };
    subscriptionStatus?: 'active' | 'expired' | 'not_applicable';
  };
}

export const hashToken = (token: string): string =>
  crypto.createHash('sha256').update(token).digest('hex');

export class AuthService {
  static async login(dto: LoginDTO): Promise<AuthResult & { activeTournament?: any }> {
    const user = await UserModel.findOne({ email: dto.email.toLowerCase(), isActive: true })
      .select('+passwordHash +refreshTokens')
      .populate('associationId', 'name logo slug portalType');
    if (!user) throw new AppError('Invalid email or password', 401);

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) throw new AppError('Invalid email or password', 401);

    const assocObj =
      user.associationId && typeof user.associationId === 'object' && (user.associationId as any)._id
        ? (user.associationId as any)
        : null;
    const associationIdStr = assocObj ? assocObj._id.toString() : user.associationId?.toString();

    const accessToken = generateAccessToken({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      associationId: associationIdStr,
    });

    const refreshToken = generateRefreshToken({
      userId: user._id.toString(),
      tokenVersion: (user.refreshTokens?.length || 0) + 1,
    });

    const updatedTokens = [...(user.refreshTokens || []).slice(-4), refreshToken];
    await UserModel.findByIdAndUpdate(user._id, {
      refreshTokens: updatedTokens,
      lastLogin: new Date(),
    });

    let subscriptionStatus: 'active' | 'expired' | 'not_applicable' = 'not_applicable';
    if (user.role !== 'super_admin' && associationIdStr) {
      const subscription = await SubscriptionModel.findOne({
        associationId: associationIdStr,
      })
        .sort({ updatedAt: -1, createdAt: -1 })
        .lean();
      subscriptionStatus = subscription
        ? deriveSubscriptionStatus(subscription as any)
        : 'expired';
    } else if (user.role === 'association' && !associationIdStr) {
      subscriptionStatus = 'expired';
    }

    let activeTournament = null;
    if (user.role === 'manager') {
      const teams = await TeamModel.find({ managerId: user._id, isDeleted: false })
        .populate({
          path: 'tournamentId',
          match: { isDeleted: false },
          select: '_id name slug status format logo updatedAt',
        })
        .sort({ updatedAt: -1 })
        .lean();

      const validTournaments = teams
        .map((t: any) => t.tournamentId)
        .filter((t: any) => t && t._id);

      const priority: Record<string, number> = {
        ongoing: 1,
        auction_active: 2,
        fixture_generation: 3,
        auction_pending: 4,
        registration_open: 5,
        registration_closed: 6,
        draft: 7,
        completed: 8,
        cancelled: 9,
      };

      validTournaments.sort((a: any, b: any) => {
        const pa = priority[a.status] ?? 99;
        const pb = priority[b.status] ?? 99;
        if (pa !== pb) return pa - pb;
        return new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime();
      });

      activeTournament = validTournaments[0] || null;
    }

    return {
      accessToken,
      refreshToken,
      user: {
        _id: user._id.toString(),
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName || '',
        role: user.role,
        avatar: user.avatar || '',
        isEmailVerified: user.isEmailVerified,
        associationId: assocObj
          ? {
              _id: assocObj._id.toString(),
              name: assocObj.name,
              logo: assocObj.logo,
              slug: assocObj.slug,
              portalType: assocObj.portalType,
            }
          : associationIdStr,
        subscriptionStatus,
      },
      ...(activeTournament && { activeTournament }),
    };
  }

  static async register(dto: RegisterDTO): Promise<AuthResult> {
    const existing = await UserModel.findOne({ email: dto.email.toLowerCase() });
    if (existing) throw new AppError('Email already registered', 409);

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const rawVerificationToken = crypto.randomBytes(32).toString('hex');
    const hashedVerificationToken = hashToken(rawVerificationToken);

    const user = await UserModel.create({
      email: dto.email.toLowerCase(),
      passwordHash,
      firstName: dto.firstName,
      lastName: dto.lastName || '',
      role: dto.role,
      phone: dto.phone,
      emailVerificationToken: hashedVerificationToken,
      isEmailVerified: false,
      refreshTokens: [],
    });

    EmailService.sendVerificationEmail(user.email, user.firstName, rawVerificationToken).catch(
      (err) => logger.error('Failed to send verification email:', err)
    );

    const accessToken = generateAccessToken({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
    });

    const refreshToken = generateRefreshToken({
      userId: user._id.toString(),
      tokenVersion: 1,
    });

    await UserModel.findByIdAndUpdate(user._id, { refreshTokens: [refreshToken] });

    return {
      accessToken,
      refreshToken,
      user: {
        _id: user._id.toString(),
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName || '',
        role: user.role,
        avatar: user.avatar || '',
        isEmailVerified: false,
      },
    };
  }

  static async refreshToken(token: string): Promise<{ accessToken: string; refreshToken: string }> {
    const payload = verifyRefreshToken(token);
    const user = await UserModel.findById(payload.userId).select('+refreshTokens');
    if (!user || !user.isActive) throw new AppError('Invalid refresh token', 401);

    if (!user.refreshTokens.includes(token)) {
      await UserModel.findByIdAndUpdate(user._id, { refreshTokens: [] });
      throw new AppError('Refresh token reuse detected. Please login again.', 401);
    }

    const newAccessToken = generateAccessToken({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      associationId: user.associationId?.toString(),
    });

    const newRefreshToken = generateRefreshToken({
      userId: user._id.toString(),
      tokenVersion: user.refreshTokens.length + 1,
    });

    const updatedTokens = user.refreshTokens
      .filter((t) => t !== token)
      .concat(newRefreshToken)
      .slice(-5);

    await UserModel.findByIdAndUpdate(user._id, { refreshTokens: updatedTokens });

    return { accessToken: newAccessToken, refreshToken: newRefreshToken };
  }

  static async logout(userId: string, accessToken: string, refreshToken?: string): Promise<void> {
    if (accessToken) {
      try {
        await CacheService.set(`blacklist:${accessToken}`, '1', 900);
      } catch (err) {
        logger.warn('Failed to blacklist access token on logout:', err);
      }
    }

    const user = await UserModel.findById(userId).select('+refreshTokens');
    if (user) {
      const nextTokens = refreshToken
        ? user.refreshTokens.filter((t) => t !== refreshToken)
        : user.refreshTokens.filter((t) => t !== accessToken);
      await UserModel.findByIdAndUpdate(userId, { refreshTokens: nextTokens });
    }
  }

  static async verifyEmail(token: string): Promise<void> {
    const hashed = hashToken(token);
    const user = await UserModel.findOne({
      $or: [{ emailVerificationToken: hashed }, { emailVerificationToken: token }],
    }).select('+emailVerificationToken');
    if (!user) throw new AppError('Invalid or expired verification token', 400);

    await UserModel.findByIdAndUpdate(user._id, {
      isEmailVerified: true,
      $unset: { emailVerificationToken: 1 },
    });
  }

  static async forgotPassword(email: string): Promise<void> {
    const user = await UserModel.findOne({ email: email.toLowerCase(), isActive: true });
    if (!user) return;

    const rawResetToken = crypto.randomBytes(32).toString('hex');
    const hashedResetToken = hashToken(rawResetToken);
    const resetExpiry = new Date(Date.now() + 3600000);

    await UserModel.findByIdAndUpdate(user._id, {
      passwordResetToken: hashedResetToken,
      passwordResetExpires: resetExpiry,
    });

    await EmailService.sendPasswordResetEmail(user.email, user.firstName, rawResetToken);
  }

  static async resetPassword(token: string, newPassword: string): Promise<void> {
    const hashed = hashToken(token);
    const user = await UserModel.findOne({
      $or: [{ passwordResetToken: hashed }, { passwordResetToken: token }],
      passwordResetExpires: { $gt: new Date() },
    }).select('+passwordResetToken +passwordResetExpires');

    if (!user) throw new AppError('Invalid or expired reset token', 400);

    const passwordHash = await bcrypt.hash(newPassword, 12);

    await UserModel.findByIdAndUpdate(user._id, {
      passwordHash,
      $unset: { passwordResetToken: 1, passwordResetExpires: 1 },
      refreshTokens: [],
    });
  }

  static async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await UserModel.findById(userId).select('+passwordHash');
    if (!user) throw new AppError('User not found', 404);

    const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isValid) throw new AppError('Current password is incorrect', 400);

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await UserModel.findByIdAndUpdate(userId, { passwordHash, refreshTokens: [] });
  }

  static async createPasswordSetupToken(userId: string, ttlHours = 24): Promise<string> {
    const rawToken = crypto.randomBytes(32).toString('hex');
    const hashedToken = hashToken(rawToken);
    const expires = new Date(Date.now() + ttlHours * 3600000);
    await UserModel.findByIdAndUpdate(userId, {
      passwordResetToken: hashedToken,
      passwordResetExpires: expires,
    });
    return rawToken;
  }
}
