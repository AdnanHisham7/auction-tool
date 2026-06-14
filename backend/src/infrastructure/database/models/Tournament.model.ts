import mongoose, { Schema, Document } from 'mongoose';
import { CompetitionFormat, TournamentStatus } from '../../../domain/entities/Tournament';

export interface IAssociation extends Document {
  ownerId: mongoose.Types.ObjectId;
  name: string;
  slug: string;
  logo?: string;
  banner?: string;
  country: string;
  state?: string;
  city?: string;
  website?: string;
  contactEmail: string;
  contactPhone?: string;
  description?: string;
  isVerified: boolean;
  isActive: boolean;
  isDeleted: boolean;
}

const AssociationSchema = new Schema<IAssociation>(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true },
    logo: { type: String },
    banner: { type: String },
    country: { type: String, required: true },
    state: { type: String },
    city: { type: String },
    website: { type: String },
    contactEmail: { type: String, required: true },
    contactPhone: { type: String },
    description: { type: String },
    isVerified: { type: Boolean, default: false },
    isActive: { type: Boolean, default: true },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

AssociationSchema.index({ slug: 1 });
AssociationSchema.index({ ownerId: 1 });
AssociationSchema.index({ isDeleted: 1 });

export const AssociationModel = mongoose.model<IAssociation>('Association', AssociationSchema);

// ---- Tournament Model ----

export interface ITournament extends Document {
  name: string;
  slug: string;
  associationId: mongoose.Types.ObjectId;
  format: CompetitionFormat;
  status: TournamentStatus;
  description?: string;
  banner?: string;
  logo?: string;
  qrCodeUrl?: string;
  registrationDeadline: Date;
  startDate: Date;
  endDate: Date;
  venue?: string;
  maxTeams: number;
  registeredTeams: number;
  entryFee?: number;
  prizePool?: number;
  currency: string;
  groupConfig?: {
    numberOfGroups: number;
    teamsPerGroup: number;
    qualifiersPerGroup: number;
    roundRobin: boolean;
    twoLegs: boolean;
    thirdPlaceMatch: boolean;
  };
  knockoutConfig?: {
    rounds: string[];
    thirdPlaceMatch: boolean;
    twoLegs: boolean;
  };
  leagueConfig?: {
    rounds: number;
    homeAndAway: boolean;
    pointsForWin: number;
    pointsForDraw: number;
    pointsForLoss: number;
    tiebreakers: string[];
  };
  squadRules: {
    minPlayers: number;
    maxPlayers: number;
    maxForeignPlayers?: number;
    positionLimits?: Map<string, { min: number; max: number }>;
    categoryLimits?: Map<string, number>;
  };
  auctionId?: mongoose.Types.ObjectId;
  settings: {
    allowLateRegistration: boolean;
    requireManagerApproval: boolean;
    publicRegistration: boolean;
    showStandings: boolean;
    showStats: boolean;
    allowExports: boolean;
  };
  isDeleted: boolean;
}

const TournamentSchema = new Schema<ITournament>(
  {
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true },
    associationId: { type: Schema.Types.ObjectId, ref: 'Association', required: true },
    format: {
      type: String,
      enum: ['franchise_league', 'knockout', 'group_knockout', 'round_robin', 'hybrid'],
      required: true,
    },
    status: {
      type: String,
      enum: [
        'draft', 'registration_open', 'registration_closed', 'auction_pending',
        'auction_active', 'fixture_generation', 'ongoing', 'completed', 'cancelled',
      ],
      default: 'draft',
    },
    description: { type: String },
    banner: { type: String },
    logo: { type: String },
    qrCodeUrl: { type: String },
    registrationDeadline: { type: Date, required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    venue: { type: String },
    maxTeams: { type: Number, required: true, min: 2 },
    registeredTeams: { type: Number, default: 0 },
    entryFee: { type: Number, min: 0 },
    prizePool: { type: Number, min: 0 },
    currency: { type: String, default: 'INR' },
    groupConfig: {
      numberOfGroups: Number,
      teamsPerGroup: Number,
      qualifiersPerGroup: Number,
      roundRobin: Boolean,
      twoLegs: Boolean,
      thirdPlaceMatch: Boolean,
    },
    knockoutConfig: {
      rounds: [String],
      thirdPlaceMatch: Boolean,
      twoLegs: Boolean,
    },
    leagueConfig: {
      rounds: Number,
      homeAndAway: Boolean,
      pointsForWin: { type: Number, default: 3 },
      pointsForDraw: { type: Number, default: 1 },
      pointsForLoss: { type: Number, default: 0 },
      tiebreakers: [String],
    },
    squadRules: {
      minPlayers: { type: Number, default: 11 },
      maxPlayers: { type: Number, default: 25 },
      maxForeignPlayers: Number,
      positionLimits: { type: Map, of: { min: Number, max: Number } },
      categoryLimits: { type: Map, of: Number },
    },
    auctionId: { type: Schema.Types.ObjectId, ref: 'Auction' },
    settings: {
      allowLateRegistration: { type: Boolean, default: false },
      requireManagerApproval: { type: Boolean, default: true },
      publicRegistration: { type: Boolean, default: true },
      showStandings: { type: Boolean, default: true },
      showStats: { type: Boolean, default: true },
      allowExports: { type: Boolean, default: true },
    },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

TournamentSchema.index({ associationId: 1 });
TournamentSchema.index({ status: 1 });
TournamentSchema.index({ slug: 1 });
TournamentSchema.index({ isDeleted: 1 });

export const TournamentModel = mongoose.model<ITournament>('Tournament', TournamentSchema);
