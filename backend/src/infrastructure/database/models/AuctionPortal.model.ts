/**
 * AuctionPortal — a standalone auction room that does NOT require a pre-existing tournament.
 * Each AuctionPortal belongs to one Association (portalType: 'auction_only' or 'auction_tournament').
 * Teams (with their managers) are configured here directly.
 * Players are added manually by the association or via QR self-registration (status: pending).
 * After auction completion, the portal can be upgraded to a full tournament.
 */
import mongoose, { Schema, Document } from 'mongoose';

export type AuctionPortalStatus = 'config' | 'open' | 'active' | 'paused' | 'completed' | 'cancelled';

export interface IAuctionPortalTeam {
  _id?: mongoose.Types.ObjectId;
  managerId: mongoose.Types.ObjectId;
  managerName: string;
  managerEmail: string;
  teamName: string;
  shortName?: string;
  primaryColor?: string;
  logo?: string;
  budget: number;
  initialBudget: number;
  remainingBudget: number;
  amountSpent: number;
  playersAcquired: number;
}

export interface IAuctionPortalPlayer {
  _id?: mongoose.Types.ObjectId;
  firstName: string;
  lastName: string;
  dateOfBirth: Date;
  age: number;
  position: string;
  category: string;
  nationality?: string;
  jerseyNumber?: number;
  photo?: string;
  basePrice: number;
  bio?: string;
  skills?: {
    pace?: number;
    shooting?: number;
    passing?: number;
    dribbling?: number;
    defending?: number;
    physical?: number;
    overall: number;
  };
  registrationNumber: string;
  registrationStatus: 'approved' | 'pending' | 'rejected';
  qrRegistered: boolean;
  auctionStatus: 'queued' | 'active' | 'sold' | 'skipped' | 'unsold';
  soldPrice?: number;
  soldToManagerId?: mongoose.Types.ObjectId;
  soldToManagerName?: string;
  soldToTeamId?: mongoose.Types.ObjectId;
  soldToTeamName?: string;
  unsoldReason?: string;
  order?: number;
}

export interface IAuctionPortal extends Document {
  associationId: mongoose.Types.ObjectId;
  name: string;
  description?: string;
  status: AuctionPortalStatus;
  qrCodeUrl?: string;
  config: {
    maxTeams: number;
    maxPlayersTotal: number;
    minPlayersToStart: number;
    baseBidIncrement: number;
    countdownDuration: number;
    maxPlayersPerManager: number;
    minPlayersPerManager: number;
    autoAdvance: boolean;
    unsoldReturnToPool: boolean;
  };
  teams: IAuctionPortalTeam[];
  players: IAuctionPortalPlayer[];
  roomCode: string;
  auctioneerId?: mongoose.Types.ObjectId;
  currentPlayerIndex: number;
  currentHighestBid?: number;
  currentHighestBidderId?: mongoose.Types.ObjectId;
  currentBidderName?: string;
  currentBidderTeamName?: string;
  currentPlayerBasePrice?: number;
  countdownEndsAt?: Date;
  activeRoom: boolean;
  totalBids: number;
  bids: Array<{
    playerId: mongoose.Types.ObjectId;
    managerId: mongoose.Types.ObjectId;
    managerName: string;
    teamId: mongoose.Types.ObjectId;
    teamName?: string;
    amount: number;
    timestamp: Date;
  }>;
  isSecondRound: boolean;
  startedAt?: Date;
  completedAt?: Date;
  convertedTournamentId?: mongoose.Types.ObjectId;
  isDeleted: boolean;
}

const AuctionPortalTeamSchema = new Schema<IAuctionPortalTeam>({
  managerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  managerName: { type: String, required: true },
  managerEmail: { type: String, required: true, lowercase: true },
  teamName: { type: String, required: true },
  shortName: String,
  primaryColor: String,
  logo: String,
  budget: { type: Number, required: true },
  initialBudget: { type: Number, default: 0 },
  remainingBudget: { type: Number, default: 0 },
  amountSpent: { type: Number, default: 0 },
  playersAcquired: { type: Number, default: 0 },
}, { _id: true });

const AuctionPortalPlayerSchema = new Schema<IAuctionPortalPlayer>({
  firstName: { type: String, required: true, trim: true },
  lastName: { type: String, trim: true },
  dateOfBirth: { type: Date, required: true },
  age: { type: Number, required: true },
  position: { type: String, required: true },
  category: { type: String, default: 'uncategorized' },
  nationality: String,
  jerseyNumber: Number,
  photo: String,
  basePrice: { type: Number, default: 0 },
  bio: String,
  skills: {
    pace: Number,
    shooting: Number,
    passing: Number,
    dribbling: Number,
    defending: Number,
    physical: Number,
    overall: { type: Number, default: 70 },
  },
  registrationNumber: { type: String, required: true },
  registrationStatus: { type: String, enum: ['approved', 'pending', 'rejected'], default: 'approved' },
  qrRegistered: { type: Boolean, default: false },
  auctionStatus: { type: String, enum: ['queued', 'active', 'sold', 'skipped', 'unsold'], default: 'queued' },
  soldPrice: Number,
  soldToManagerId: { type: Schema.Types.ObjectId, ref: 'User' },
  soldToManagerName: String,
  soldToTeamId: Schema.Types.ObjectId,
  soldToTeamName: String,
  unsoldReason: String,
  order: Number,
}, { _id: true });

const AuctionPortalSchema = new Schema<IAuctionPortal>({
  associationId: { type: Schema.Types.ObjectId, ref: 'Association', required: true },
  name: { type: String, required: true, trim: true },
  description: String,
  status: {
    type: String,
    enum: ['config', 'open', 'active', 'paused', 'completed', 'cancelled'],
    default: 'config',
  },
  qrCodeUrl: String,
  config: {
    maxTeams: { type: Number, default: 8 },
    maxPlayersTotal: { type: Number, default: 100 },
    minPlayersToStart: { type: Number, default: 20 },
    baseBidIncrement: { type: Number, default: 1000 },
    countdownDuration: { type: Number, default: 30 },
    maxPlayersPerManager: { type: Number, default: 15 },
    minPlayersPerManager: { type: Number, default: 11 },
    autoAdvance: { type: Boolean, default: true },
    unsoldReturnToPool: { type: Boolean, default: false },
  },
  teams: [AuctionPortalTeamSchema],
  players: [AuctionPortalPlayerSchema],
  roomCode: { type: String, required: true, unique: true },
  auctioneerId: { type: Schema.Types.ObjectId, ref: 'User' },
  currentPlayerIndex: { type: Number, default: 0 },
  currentHighestBid: Number,
  currentHighestBidderId: { type: Schema.Types.ObjectId, ref: 'User' },
  currentBidderName: String,
  currentBidderTeamName: String,
  currentPlayerBasePrice: Number,
  countdownEndsAt: Date,
  activeRoom: { type: Boolean, default: false },
  totalBids: { type: Number, default: 0 },
  bids: [
    {
      playerId: { type: Schema.Types.ObjectId, required: true },
      managerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
      managerName: { type: String, required: true },
      teamId: { type: Schema.Types.ObjectId, required: true },
      teamName: { type: String, default: '' },
      amount: { type: Number, required: true },
      timestamp: { type: Date, default: Date.now },
    },
  ],
  isSecondRound: { type: Boolean, default: false },
  startedAt: Date,
  completedAt: Date,
  convertedTournamentId: { type: Schema.Types.ObjectId, ref: 'Tournament' },
  isDeleted: { type: Boolean, default: false },
}, { timestamps: true });

AuctionPortalSchema.index({ associationId: 1, isDeleted: 1 });
AuctionPortalSchema.index({ status: 1 });

export const AuctionPortalModel = mongoose.model<IAuctionPortal>('AuctionPortal', AuctionPortalSchema);
