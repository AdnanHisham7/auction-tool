import mongoose, { Schema, Document } from 'mongoose';
import { AuctionStatus, PlayerAuctionStatus } from '../../../domain/entities/Auction';

export interface IAuction extends Document {
  tournamentId: mongoose.Types.ObjectId;
  associationId: mongoose.Types.ObjectId;
  name: string;
  status: AuctionStatus;
  config: {
    baseBidIncrement: number;
    countdownDuration: number;
    maxPlayersPerManager: number;
    minPlayersPerManager: number;
    autoAdvance: boolean;
    unsoldReturnToPool: boolean;
    categoryLimits?: Map<string, number>;
  };
  playerSlots: Array<{
    toObject(): any;
    playerId: mongoose.Types.ObjectId;
    order: number;
    status: PlayerAuctionStatus;
    soldPrice?: number;
    soldToManagerId?: mongoose.Types.ObjectId;
    soldToTeamId?: mongoose.Types.ObjectId;
    unsoldReason?: string;
    startedAt?: Date;
    completedAt?: Date;
  }>;
  managerWallets: Array<{
    managerId: mongoose.Types.ObjectId;
    teamId: mongoose.Types.ObjectId;
    initialBudget: number;
    remainingBudget: number;
    amountSpent: number;
    playersAcquired: number;
  }>;
  currentPlayerIndex: number;
  currentHighestBid?: number;
  currentHighestBidderId?: mongoose.Types.ObjectId;
  currentBidderName?: string;
  currentBidderTeamName?: string;
  currentPlayerBasePrice?: number;
  countdownEndsAt?: Date;
  activeRoom: boolean;
  roomCode: string;
  auctioneerId?: mongoose.Types.ObjectId;
  totalBids: number;
  startedAt?: Date;
  completedAt?: Date;
  isSecondRound: boolean;
  isDeleted: boolean;
  convertedTournamentId?: mongoose.Types.ObjectId;
}

const AuctionSchema = new Schema<IAuction>(
  {
    tournamentId: { type: Schema.Types.ObjectId, ref: 'Tournament', required: true },
    associationId: { type: Schema.Types.ObjectId, ref: 'Association', required: true },
    name: { type: String, required: true },
    status: {
      type: String,
      enum: ['pending', 'active', 'paused', 'completed', 'cancelled'],
      default: 'pending',
    },
    config: {
      baseBidIncrement: { type: Number, default: 1000 },
      countdownDuration: { type: Number, default: 30 },
      maxPlayersPerManager: { type: Number, default: 15 },
      minPlayersPerManager: { type: Number, default: 11 },
      autoAdvance: { type: Boolean, default: true },
      unsoldReturnToPool: { type: Boolean, default: false },
      categoryLimits: { type: Map, of: Number },
    },
    playerSlots: [
      {
        playerId: { type: Schema.Types.ObjectId, ref: 'Player', required: true },
        order: { type: Number, required: true },
        status: {
          type: String,
          enum: ['queued', 'active', 'sold', 'unsold', 'skipped', 'withdrawn', 'unavailable'],
          default: 'queued',
        },
        soldPrice: Number,
        soldToManagerId: { type: Schema.Types.ObjectId, ref: 'User' },
        soldToTeamId: { type: Schema.Types.ObjectId, ref: 'Team' },
        unsoldReason: String,
        startedAt: Date,
        completedAt: Date,
      },
    ],
    managerWallets: [
      {
        managerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
        teamId: { type: Schema.Types.ObjectId, ref: 'Team', required: true },
        initialBudget: { type: Number, required: true },
        remainingBudget: { type: Number, required: true },
        amountSpent: { type: Number, default: 0 },
        playersAcquired: { type: Number, default: 0 },
      },
    ],
    currentPlayerIndex: { type: Number, default: 0 },
    currentHighestBid: Number,
    currentHighestBidderId: { type: Schema.Types.ObjectId, ref: 'User' },
    currentBidderName: String,
    currentBidderTeamName: String,
    currentPlayerBasePrice: Number,
    countdownEndsAt: Date,
    activeRoom: { type: Boolean, default: false },
    roomCode: { type: String, required: true, unique: true },
    auctioneerId: { type: Schema.Types.ObjectId, ref: 'User' },
    totalBids: { type: Number, default: 0 },
    startedAt: Date,
    completedAt: Date,
    isDeleted: { type: Boolean, default: false },
    isSecondRound: { type: Boolean, default: false },
    convertedTournamentId: { type: Schema.Types.ObjectId, ref: 'Tournament' },
  },
  { timestamps: true }
);

AuctionSchema.index({ tournamentId: 1 });
AuctionSchema.index({ status: 1 });

export const AuctionModel = mongoose.model<IAuction>('Auction', AuctionSchema);

// ---- Auction Bid Model ----
export interface IAuctionBid extends Document {
  auctionId: mongoose.Types.ObjectId;
  playerId: mongoose.Types.ObjectId;
  managerId: mongoose.Types.ObjectId;
  managerName: string;
  teamId: mongoose.Types.ObjectId;
  teamName?: string;
  amount: number;
  timestamp: Date;
  isValid: boolean;
  rejectionReason?: string;
}

const AuctionBidSchema = new Schema<IAuctionBid>({
  auctionId: { type: Schema.Types.ObjectId, ref: 'Auction', required: true },
  playerId: { type: Schema.Types.ObjectId, ref: 'Player', required: true },
  managerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
  managerName: { type: String, required: true },
  teamId: { type: Schema.Types.ObjectId, ref: 'Team', required: true },
  teamName: { type: String, default: '' },
  amount: { type: Number, required: true },
  timestamp: { type: Date, default: Date.now },
  isValid: { type: Boolean, default: true },
  rejectionReason: String,
});

AuctionBidSchema.index({ auctionId: 1, playerId: 1 });
AuctionBidSchema.index({ auctionId: 1, managerId: 1 });

export const AuctionBidModel = mongoose.model<IAuctionBid>('AuctionBid', AuctionBidSchema);
