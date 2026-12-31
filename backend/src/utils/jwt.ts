import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import { UserRole } from '../domain/entities/User';

interface TokenPayload {
  userId: string;
  email: string;
  role: UserRole;
  associationId?: string;
}

interface RefreshTokenPayload {
  userId: string;
  tokenVersion: number;
  jti?: string;
}

export const generateAccessToken = (payload: TokenPayload): string => {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret) throw new Error('JWT_ACCESS_SECRET is not defined');

  return jwt.sign(payload, secret, {
    algorithm: 'HS256',
    expiresIn: (process.env.JWT_ACCESS_EXPIRES_IN || '15m') as any,
    issuer: 'football-system',
    audience: 'football-system-client',
  });
};

export const generateRefreshToken = (payload: RefreshTokenPayload): string => {
  const secret = process.env.JWT_REFRESH_SECRET;
  if (!secret) throw new Error('JWT_REFRESH_SECRET is not defined');

  return jwt.sign({ ...payload, jti: payload.jti || crypto.randomUUID() }, secret, {
    algorithm: 'HS256',
    expiresIn: (process.env.JWT_REFRESH_EXPIRES_IN || '7d') as any,
    issuer: 'football-system',
    audience: 'football-system-client',
  });
};

export const verifyAccessToken = (token: string): TokenPayload => {
  const secret = process.env.JWT_ACCESS_SECRET;
  if (!secret) throw new Error('JWT_ACCESS_SECRET is not defined');

  return jwt.verify(token, secret, {
    algorithms: ['HS256'],
    issuer: 'football-system',
    audience: 'football-system-client',
  }) as TokenPayload;
};

export const verifyRefreshToken = (token: string): RefreshTokenPayload => {
  const secret = process.env.JWT_REFRESH_SECRET;
  if (!secret) throw new Error('JWT_REFRESH_SECRET is not defined');

  return jwt.verify(token, secret, {
    algorithms: ['HS256'],
    issuer: 'football-system',
    audience: 'football-system-client',
  }) as RefreshTokenPayload;
};
