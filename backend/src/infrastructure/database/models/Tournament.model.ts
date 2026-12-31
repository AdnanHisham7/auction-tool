import mongoose, { Schema, Document } from 'mongoose';
import { PricingPortalType } from './PricingConfig.model';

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
  portalType: PricingPortalType;
  subscriptionId?: mongoose.Types.ObjectId;
  registrationFee?: number;
  registrationPaymentRef?: string;
  onboardedBy?: mongoose.Types.ObjectId;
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
    portalType: {
      type: String,
      enum: ['tournament_only', 'auction_only', 'auction_tournament', 'registration_fee', 'auction_upgrade'],
      required: true,
      default: 'tournament_only',
    },
    subscriptionId: { type: Schema.Types.ObjectId, ref: 'Subscription' },
    registrationFee: { type: Number },
    registrationPaymentRef: { type: String },
    onboardedBy: { type: Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: true }
);

AssociationSchema.index({ ownerId: 1 });
AssociationSchema.index({ isDeleted: 1 });

export const AssociationModel = mongoose.model<IAssociation>('Association', AssociationSchema);

export interface ITeamRegistration {
  managerId: mongoose.Types.ObjectId;
  teamId?: mongoose.Types.ObjectId;
  teamName: string;
  managerName: string;
  managerEmail: string;
  managerPhone?: string;
  paymentMethod: 'online' | 'in_hand';
  paymentStatus: 'pending' | 'paid' | 'failed';
  paymentReference?: string;
  paymentAmount: number;
  approvedAt?: Date;
  approvedBy?: mongoose.Types.ObjectId;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  createdAt: Date;
}

export interface ITournament extends Document {
  associationId: mongoose.Types.ObjectId;
  name: string;
  slug: string;
  format: string;
  status: string;
  registeredTeams: number;
  description?: string;
  banner?: string;
  logo?: string;
  trophyImage?: string;
  qrCodeUrl?: string;
  registrationDeadline: Date;
  startDate: Date;
  endDate: Date;
  venue?: string;
  maxTeams: number;
  entryFee?: number;
  prizePool?: number;
  currency: string;
  registrationConstraints?: {
    allowedNationalities?: string[];
    minAge?: number;
    maxAge?: number;
    maxPlayersPerTeam?: number;
    minPlayersPerTeam?: number;
  };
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
  };
  settings: {
    allowLateRegistration: boolean;
    requireManagerApproval: boolean;
    publicRegistration: boolean;
    showStandings: boolean;
    showStats: boolean;
    allowExports: boolean;
    allowInHandPayment: boolean;
    requirePaymentBeforeApproval: boolean;
  };
  teamRegistrations: ITeamRegistration[];
  auctionId?: mongoose.Types.ObjectId;
  convertedTournamentId?: mongoose.Types.ObjectId;
  isDeleted: boolean;
}

const TeamRegistrationSchema = new Schema<ITeamRegistration>(
  {
    managerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    teamId: { type: Schema.Types.ObjectId, ref: 'Team' },
    teamName: { type: String, required: true },
    managerName: { type: String, required: true },
    managerEmail: { type: String, required: true, lowercase: true, trim: true },
    managerPhone: { type: String },
    paymentMethod: { type: String, enum: ['online', 'in_hand'], required: true },
    paymentStatus: { type: String, enum: ['pending', 'paid', 'failed'], default: 'pending' },
    paymentReference: { type: String },
    paymentAmount: { type: Number, default: 0 },
    approvedAt: { type: Date },
    approvedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    status: { type: String, enum: ['pending', 'approved', 'rejected'], default: 'pending' },
    rejectionReason: { type: String },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const TournamentSchema = new Schema<ITournament>(
  {
    associationId: { type: Schema.Types.ObjectId, ref: 'Association', required: true },
    name: { type: String, required: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true },
    format: {
      type: String,
      enum: ['franchise_league', 'knockout', 'group_knockout', 'round_robin', 'hybrid'],
      required: true,
    },
    status: {
      type: String,
      enum: [
        'draft', 'registration_open', 'registration_closed',
        'auction_pending', 'auction_active', 'fixture_generation',
        'ongoing', 'completed', 'cancelled',
      ],
      default: 'draft',
    },
    description: { type: String },
    banner: { type: String },
    logo: { type: String },
    trophyImage: { type: String },
    qrCodeUrl: { type: String },
    registrationDeadline: { type: Date, required: true },
    startDate: { type: Date, required: true },
    endDate: { type: Date, required: true },
    venue: { type: String },
    maxTeams: { type: Number, required: true },
    registeredTeams: { type: Number, default: 0 },
    entryFee: { type: Number },
    prizePool: { type: Number },
    currency: { type: String, default: 'INR' },
    registrationConstraints: {
      allowedNationalities: [{ type: String }],
      minAge: { type: Number },
      maxAge: { type: Number },
      maxPlayersPerTeam: { type: Number },
      minPlayersPerTeam: { type: Number },
      notes: { type: String },
    },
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
    },
    settings: {
      allowLateRegistration: { type: Boolean, default: false },
      requireManagerApproval: { type: Boolean, default: true },
      publicRegistration: { type: Boolean, default: true },
      showStandings: { type: Boolean, default: true },
      showStats: { type: Boolean, default: true },
      allowExports: { type: Boolean, default: true },
      allowInHandPayment: { type: Boolean, default: true },
      requirePaymentBeforeApproval: { type: Boolean, default: false },
    },
    teamRegistrations: [TeamRegistrationSchema],
    auctionId: { type: Schema.Types.ObjectId, ref: 'Auction' },
    convertedTournamentId: { type: Schema.Types.ObjectId, ref: 'Tournament' },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

TournamentSchema.index({ associationId: 1, isDeleted: 1 });
TournamentSchema.index({ status: 1 });

export const TournamentModel = mongoose.model<ITournament>('Tournament', TournamentSchema);
