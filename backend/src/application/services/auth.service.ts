import bcrypt from 'bcryptjs';
import { UserModel } from '../../infrastructure/database/models/User.model';
import { generateAccessToken, generateRefreshToken, verifyRefreshToken } from '../../utils/jwt';
import { AppError } from '../../utils/response';
import { CacheService } from '../../config/redis';
import { EmailService } from '../../infrastructure/email/email.service';
import crypto from 'crypto';
import { logger } from '../../utils/logger';
import { TeamModel } from '../../infrastructure/database/models/Match.model';

interface LoginDTO {
  email: string;
  password: string;
}

interface RegisterDTO {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  role: 'association' | 'manager' | 'player';
  phone?: string;
}

interface AuthResult {
  accessToken: string;
  refreshToken: string;
  user: {
    _id: string;
    email: string;
    firstName: string;
    lastName: string;
    role: string;
    avatar?: string;
    isEmailVerified: boolean;
    associationId?: string;
  };
}

export class AuthService {
  static async login(dto: LoginDTO): Promise<AuthResult & { activeTournament?: any }> {
    const user = await UserModel.findOne({ email: dto.email.toLowerCase(), isActive: true });
    if (!user) throw new AppError('Invalid email or password', 401);

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) throw new AppError('Invalid email or password', 401);

    const accessToken = generateAccessToken({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      associationId: user.associationId?.toString(),
    });

    const refreshToken = generateRefreshToken({
      userId: user._id.toString(),
      tokenVersion: user.refreshTokens.length,
    });

    const updatedTokens = [...user.refreshTokens.slice(-4), refreshToken];
    await UserModel.findByIdAndUpdate(user._id, {
      refreshTokens: updatedTokens,
      lastLogin: new Date(),
    });

    let activeTournament = null;
    if (user.role === 'manager') {
      const activeTeam = await TeamModel.findOne({ managerId: user._id, isDeleted: false })
        .populate('tournamentId', '_id name slug status format logo')
        .lean();
      
      if (activeTeam && activeTeam.tournamentId) {
        activeTournament = activeTeam.tournamentId;
      }
    }

    return {
      accessToken,
      refreshToken,
      user: {
        _id: user._id.toString(),
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        avatar: user.avatar,
        isEmailVerified: user.isEmailVerified,
        associationId: user.associationId?.toString(),
      },
      ...(activeTournament && { activeTournament }), // Attached conditionally
    };
  }

  static async register(dto: RegisterDTO): Promise<AuthResult> {
    const existing = await UserModel.findOne({ email: dto.email.toLowerCase() });
    if (existing) throw new AppError('Email already registered', 409);

    const passwordHash = await bcrypt.hash(dto.password, 12);
    const emailVerificationToken = crypto.randomBytes(32).toString('hex');

    const user = await UserModel.create({
      email: dto.email.toLowerCase(),
      passwordHash,
      firstName: dto.firstName,
      lastName: dto.lastName,
      role: dto.role,
      phone: dto.phone,
      emailVerificationToken,
      isEmailVerified: false,
      refreshTokens: [],
    });

    // Send verification email (non-blocking)
    EmailService.sendVerificationEmail(user.email, user.firstName, emailVerificationToken).catch(
      (err) => logger.error('Failed to send verification email:', err)
    );

    const accessToken = generateAccessToken({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
    });

    const refreshToken = generateRefreshToken({
      userId: user._id.toString(),
      tokenVersion: 0,
    });

    await UserModel.findByIdAndUpdate(user._id, { refreshTokens: [refreshToken] });

    return {
      accessToken,
      refreshToken,
      user: {
        _id: user._id.toString(),
        email: user.email,
        firstName: user.firstName,
        lastName: user.lastName,
        role: user.role,
        isEmailVerified: false,
      },
    };
  }

  static async refreshToken(token: string): Promise<{ accessToken: string; refreshToken: string }> {
    const payload = verifyRefreshToken(token);
    const user = await UserModel.findById(payload.userId).select('+refreshTokens');
    if (!user || !user.isActive) throw new AppError('Invalid refresh token', 401);

    if (!user.refreshTokens.includes(token)) {
      // Token reuse detected - invalidate all sessions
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
      tokenVersion: user.refreshTokens.length,
    });

    // Rotate refresh token
    const updatedTokens = user.refreshTokens
      .filter((t) => t !== token)
      .concat(newRefreshToken)
      .slice(-5);

    await UserModel.findByIdAndUpdate(user._id, { refreshTokens: updatedTokens });

    return { accessToken: newAccessToken, refreshToken: newRefreshToken };
  }

  static async logout(userId: string, token: string): Promise<void> {
    // Blacklist the access token (for remaining TTL)
    await CacheService.set(`blacklist:${token}`, '1', 900); // 15 minutes
    
    // Remove specific refresh token
    const user = await UserModel.findById(userId);
    if (user) {
      await UserModel.findByIdAndUpdate(userId, {
        refreshTokens: user.refreshTokens.filter((t) => t !== token),
      });
    }
  }

  static async verifyEmail(token: string): Promise<void> {
    const user = await UserModel.findOne({ emailVerificationToken: token });
    if (!user) throw new AppError('Invalid or expired verification token', 400);

    await UserModel.findByIdAndUpdate(user._id, {
      isEmailVerified: true,
      emailVerificationToken: undefined,
    });
  }

  static async forgotPassword(email: string): Promise<void> {
    const user = await UserModel.findOne({ email: email.toLowerCase() });
    if (!user) return; // Don't reveal if email exists

    const resetToken = crypto.randomBytes(32).toString('hex');
    const resetExpiry = new Date(Date.now() + 3600000); // 1 hour

    await UserModel.findByIdAndUpdate(user._id, {
      passwordResetToken: resetToken,
      passwordResetExpires: resetExpiry,
    });

    await EmailService.sendPasswordResetEmail(user.email, user.firstName, resetToken);
  }

  static async resetPassword(token: string, newPassword: string): Promise<void> {
    const user = await UserModel.findOne({
      passwordResetToken: token,
      passwordResetExpires: { $gt: new Date() },
    });

    if (!user) throw new AppError('Invalid or expired reset token', 400);

    const passwordHash = await bcrypt.hash(newPassword, 12);

    await UserModel.findByIdAndUpdate(user._id, {
      passwordHash,
      passwordResetToken: undefined,
      passwordResetExpires: undefined,
      refreshTokens: [], // Invalidate all sessions
    });
  }

  static async changePassword(userId: string, currentPassword: string, newPassword: string): Promise<void> {
    const user = await UserModel.findById(userId);
    if (!user) throw new AppError('User not found', 404);

    const isValid = await bcrypt.compare(currentPassword, user.passwordHash);
    if (!isValid) throw new AppError('Current password is incorrect', 400);

    const passwordHash = await bcrypt.hash(newPassword, 12);
    await UserModel.findByIdAndUpdate(userId, { passwordHash, refreshTokens: [] });
  }
}
