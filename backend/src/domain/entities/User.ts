export type UserRole = 'super_admin' | 'association' | 'manager' | 'player' | 'scorer';

export interface UserEntity {
  _id: string;
  email: string;
  passwordHash: string;
  role: UserRole;
  firstName: string;
  lastName: string;
  phone?: string;
  avatar?: {
    url: {
      type: String,
      default: ""
    },
    publicId: {
      type: String,
      default: ""
    },
    width: Number,
    height: Number,
    format: String,
    bytes: Number
  },
  isActive: boolean;
  isEmailVerified: boolean;
  emailVerificationToken?: string;
  passwordResetToken?: string;
  passwordResetExpires?: Date;
  refreshTokens: string[];
  associationId?: string;
  lastLogin?: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface CreateUserDTO {
  email: string;
  password: string;
  role: UserRole;
  firstName: string;
  lastName: string;
  phone?: string;
  associationId?: string;
}
