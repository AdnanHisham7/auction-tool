import mongoose, { Schema, Document } from 'mongoose';
import {
  PlayerPosition,
  PlayerCategory,
  AuctionEligibility,
  PLAYER_POSITIONS,
  PLAYER_CATEGORIES,
  AUCTION_ELIGIBILITIES,
} from '../../../domain/entities/Player';

export type PlayerRegistrationStatus = 'approved' | 'pending' | 'rejected';

export interface IPlayer extends Document {
  userId?: mongoose.Types.ObjectId;
  tournamentId: mongoose.Types.ObjectId;
  associationId: mongoose.Types.ObjectId;
  firstName: string;
  lastName: string;
  dateOfBirth: Date;
  age: number;
  nationality?: string;
  position: PlayerPosition;
  secondaryPositions?: PlayerPosition[];
  category: PlayerCategory;
  jerseyNumber?: number;
  photo?: string;
  basePrice: number;
  skills: {
    pace?: number;
    shooting?: number;
    passing?: number;
    dribbling?: number;
    defending?: number;
    physical?: number;
    overall: number;
  };
  auctionEligibility: AuctionEligibility;
  teamId?: mongoose.Types.ObjectId;
  soldPrice?: number;
  soldToManagerId?: mongoose.Types.ObjectId;
  registrationNumber: string;
  qrRegistered: boolean;
  registrationStatus: PlayerRegistrationStatus;
  bio?: string;
  isActive: boolean;
  isDeleted: boolean;
  matchStats: {
    goals: number;
    assists: number;
    ownGoals: number;
    yellowCards: number;
    redCards: number;
    penaltyGoals: number;
    penaltyMissed: number;
    matchesPlayed: number;
  };
}

const PlayerSchema = new Schema<IPlayer>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User' },
    tournamentId: { type: Schema.Types.ObjectId, ref: 'Tournament', required: true },
    associationId: { type: Schema.Types.ObjectId, ref: 'Association', required: true },
    firstName: { type: String, required: true, trim: true },
    lastName: { type: String, trim: true, default: '' },
    dateOfBirth: { type: Date, required: true },
    age: { type: Number, required: true },
    nationality: { type: String },
    position: {
      type: String,
      enum: PLAYER_POSITIONS,
      required: true,
    },
    secondaryPositions: [{ type: String }],
    category: {
      type: String,
      enum: PLAYER_CATEGORIES,
      default: 'uncategorized' as PlayerCategory,
    },
    jerseyNumber: { type: Number },
    photo: { type: String },
    basePrice: { type: Number, default: 0 },
    skills: {
      pace: { type: Number, min: 0, max: 100 },
      shooting: { type: Number, min: 0, max: 100 },
      passing: { type: Number, min: 0, max: 100 },
      dribbling: { type: Number, min: 0, max: 100 },
      defending: { type: Number, min: 0, max: 100 },
      physical: { type: Number, min: 0, max: 100 },
      overall: { type: Number, default: 50, min: 0, max: 100 },
    },
    auctionEligibility: {
      type: String,
      enum: AUCTION_ELIGIBILITIES,
      default: 'eligible' as AuctionEligibility,
    },
    teamId: { type: Schema.Types.ObjectId, ref: 'Team' },
    soldPrice: { type: Number },
    soldToManagerId: { type: Schema.Types.ObjectId, ref: 'User' },
    registrationNumber: { type: String, required: true, unique: true },
    qrRegistered: { type: Boolean, default: false },
    registrationStatus: {
      type: String,
      enum: ['approved', 'pending', 'rejected'],
      default: 'approved',
    },
    bio: { type: String },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    matchStats: {
      goals: { type: Number, default: 0 },
      assists: { type: Number, default: 0 },
      ownGoals: { type: Number, default: 0 },
      yellowCards: { type: Number, default: 0 },
      redCards: { type: Number, default: 0 },
      penaltyGoals: { type: Number, default: 0 },
      penaltyMissed: { type: Number, default: 0 },
      matchesPlayed: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);

PlayerSchema.index({ tournamentId: 1, isDeleted: 1 });
PlayerSchema.index({ associationId: 1 });
PlayerSchema.index({ teamId: 1 });
PlayerSchema.index({ registrationStatus: 1 });

export const PlayerModel = mongoose.model<IPlayer>('Player', PlayerSchema);
