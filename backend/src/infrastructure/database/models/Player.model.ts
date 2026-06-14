import mongoose, { Schema, Document } from 'mongoose';
import { PlayerPosition, PlayerCategory, AuctionEligibility } from '../../../domain/entities/Player';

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
    lastName: { type: String, trim: true },
    dateOfBirth: { type: Date, required: true },
    age: { type: Number, required: true },
    nationality: { type: String },
    position: {
      type: String,
      enum: ['GK', 'CB', 'RB', 'LB', 'RWB', 'LWB', 'DMF', 'CMF', 'AMF', 'RMF', 'LMF', 'CF', 'SS', 'RWF', 'LWF', 'LW', 'RW', 'CM', 'DM', 'AM', 'ST', 'DF', 'MF', 'FW'],
      required: true,
    },
    secondaryPositions: [{ type: String }],
    category: {
      type: String,
    },
    jerseyNumber: { type: Number, min: 1, max: 99 },
    photo: { type: String },
    basePrice: { type: Number, required: true, min: 0 },
    skills: {
      pace: { type: Number, min: 1, max: 100 },
      shooting: { type: Number, min: 1, max: 100 },
      passing: { type: Number, min: 1, max: 100 },
      dribbling: { type: Number, min: 1, max: 100 },
      defending: { type: Number, min: 1, max: 100 },
      physical: { type: Number, min: 1, max: 100 },
      overall: { type: Number, required: true, min: 1, max: 100 },
    },
    auctionEligibility: {
      type: String,
      enum: ['eligible', 'ineligible', 'sold', 'unsold', 'withdrawn'],
      default: 'eligible',
    },
    teamId: { type: Schema.Types.ObjectId, ref: 'Team' },
    soldPrice: { type: Number },
    soldToManagerId: { type: Schema.Types.ObjectId, ref: 'User' },
    registrationNumber: { type: String, required: true, unique: true },
    qrRegistered: { type: Boolean, default: false },
    bio: { type: String },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
    matchStats: {
      goals:         { type: Number, default: 0 },
      assists:       { type: Number, default: 0 },
      ownGoals:      { type: Number, default: 0 },
      yellowCards:   { type: Number, default: 0 },
      redCards:      { type: Number, default: 0 },
      penaltyGoals:  { type: Number, default: 0 },
      penaltyMissed: { type: Number, default: 0 },
      matchesPlayed: { type: Number, default: 0 },
    },
  },
  { timestamps: true }
);

PlayerSchema.index({ tournamentId: 1 });
PlayerSchema.index({ associationId: 1 });
PlayerSchema.index({ auctionEligibility: 1 });
PlayerSchema.index({ teamId: 1 });
PlayerSchema.index({ registrationNumber: 1 });
PlayerSchema.index({ position: 1, category: 1 });

export const PlayerModel = mongoose.model<IPlayer>('Player', PlayerSchema);