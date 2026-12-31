import mongoose, { Schema, Document } from 'mongoose';
import { MatchStatus, FixtureStage, MatchEventType } from '../../../domain/entities/Match';

// ---- Team Model ----
export interface ITeam extends Document {
  tournamentId: mongoose.Types.ObjectId;
  associationId: mongoose.Types.ObjectId;
  managerId: mongoose.Types.ObjectId;
  name: string;
  shortName: string;
  logo?: string;
  primaryColor: string;
  secondaryColor: string;
  homeVenue?: string;
  groupId?: string;
  groupName?: string;
  players: mongoose.Types.ObjectId[];
  captainId?: mongoose.Types.ObjectId;
  viceCaptainId?: mongoose.Types.ObjectId;
  budget: {
    initial: number;
    spent: number;
    remaining: number;
  };
  squadSize: number;
  stats: {
    matchesPlayed: number;
    wins: number;
    draws: number;
    losses: number;
    goalsFor: number;
    goalsAgainst: number;
    points: number;
    cleanSheets: number;
  };
  isConfirmed: boolean;
  isDeleted: boolean;
}

const TeamSchema = new Schema<ITeam>(
  {
    tournamentId: { type: Schema.Types.ObjectId, ref: 'Tournament', required: true },
    associationId: { type: Schema.Types.ObjectId, ref: 'Association', required: true },
    managerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true, trim: true },
    shortName: { type: String, required: true, trim: true, maxlength: 5 },
    logo: String,
    primaryColor: { type: String, default: '#00ff88' },
    secondaryColor: { type: String, default: '#1a1a2e' },
    homeVenue: String,
    groupId: String,
    groupName: String,
    players: [{ type: Schema.Types.ObjectId, ref: 'Player' }],
    captainId: { type: Schema.Types.ObjectId, ref: 'Player' },
    viceCaptainId: { type: Schema.Types.ObjectId, ref: 'Player' },
    budget: {
      initial: { type: Number, default: 0 },
      spent: { type: Number, default: 0 },
      remaining: { type: Number, default: 0 },
    },
    squadSize: { type: Number, default: 0 },
    stats: {
      matchesPlayed: { type: Number, default: 0 },
      wins: { type: Number, default: 0 },
      draws: { type: Number, default: 0 },
      losses: { type: Number, default: 0 },
      goalsFor: { type: Number, default: 0 },
      goalsAgainst: { type: Number, default: 0 },
      points: { type: Number, default: 0 },
      cleanSheets: { type: Number, default: 0 },
    },
    isConfirmed: { type: Boolean, default: false },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

TeamSchema.index({ tournamentId: 1 });
TeamSchema.index({ managerId: 1 });
TeamSchema.index(
  { tournamentId: 1, managerId: 1 },
  { unique: true, partialFilterExpression: { isDeleted: false } }
);

export const TeamModel = mongoose.model<ITeam>('Team', TeamSchema);

// ---- Match Model ----
export interface IMatch extends Document {
  tournamentId: mongoose.Types.ObjectId;
  associationId: mongoose.Types.ObjectId;
  stage: FixtureStage;
  round?: number;
  groupId?: string;
  groupName?: string;
  matchday?: number;
  homeTeamId?: mongoose.Types.ObjectId | null;
  awayTeamId?: mongoose.Types.ObjectId | null;
  homeTBDLabel?: string;
  awayTBDLabel?: string;
  homeSourceMatchId?: mongoose.Types.ObjectId;
  awaySourceMatchId?: mongoose.Types.ObjectId;
  homeSourceOutcome?: 'winner' | 'loser';
  awaySourceOutcome?: 'winner' | 'loser';
  homeGroupId?: string;
  homeGroupPosition?: number;
  awayGroupId?: string;
  awayGroupPosition?: number;
  isBye?: boolean;
  venue?: string;
  scheduledAt: Date;
  status: MatchStatus;
  result?: {
    homeScore: number;
    awayScore: number;
    homePenaltyScore?: number;
    awayPenaltyScore?: number;
    winner?: mongoose.Types.ObjectId;
    isDraw: boolean;
    extraTime: boolean;
    penaltyShootout: boolean;
  };
  events: Array<{
    type: MatchEventType;
    minute: number;
    extraMinute?: number;
    teamId: mongoose.Types.ObjectId;
    playerId: mongoose.Types.ObjectId;
    playerName: string;
    secondaryPlayerId?: mongoose.Types.ObjectId;
    secondaryPlayerName?: string;
    description?: string;
    timestamp: Date;
  }>;
  lineups?: {
    home?: {
      teamId?: mongoose.Types.ObjectId;
      startingXI?: Array<{ playerId: mongoose.Types.ObjectId; jerseyNumber: number; position: string }>;
      substitutes?: Array<{ playerId: mongoose.Types.ObjectId; jerseyNumber: number }>;
      captain?: mongoose.Types.ObjectId;
      formation?: string;
      slots?: Array<{
        slotIndex: number;
        x: number;
        y: number;
        role: string;
        playerId: mongoose.Types.ObjectId | null;
      }>;
      updatedAt?: Date;
    };
    away?: {
      teamId?: mongoose.Types.ObjectId;
      startingXI?: Array<{ playerId: mongoose.Types.ObjectId; jerseyNumber: number; position: string }>;
      substitutes?: Array<{ playerId: mongoose.Types.ObjectId; jerseyNumber: number }>;
      captain?: mongoose.Types.ObjectId;
      formation?: string;
      slots?: Array<{
        slotIndex: number;
        x: number;
        y: number;
        role: string;
        playerId: mongoose.Types.ObjectId | null;
      }>;
      updatedAt?: Date;
    };
  };
  manOfMatch?: mongoose.Types.ObjectId;
  referee?: string;
  attendance?: number;
  notes?: string;
  broadcastedLive: boolean;
  legNumber?: number;
  parentFixtureId?: mongoose.Types.ObjectId;
  isDeleted: boolean;
}

const MatchSchema = new Schema<IMatch>(
  {
    tournamentId: { type: Schema.Types.ObjectId, ref: 'Tournament', required: true },
    associationId: { type: Schema.Types.ObjectId, ref: 'Association', required: true },
    stage: {
      type: String,
      enum: ['group_stage', 'round_of_32', 'round_of_16', 'quarter_final', 'semi_final', 'third_place', 'final', 'league'],
      required: true,
    },
    round: Number,
    groupId: String,
    groupName: String,
    matchday: Number,
    homeTeamId: { type: Schema.Types.ObjectId, ref: 'Team' },
    awayTeamId: { type: Schema.Types.ObjectId, ref: 'Team' },
    homeTBDLabel: String,
    awayTBDLabel: String,
    homeSourceMatchId: { type: Schema.Types.ObjectId, ref: 'Match' },
    awaySourceMatchId: { type: Schema.Types.ObjectId, ref: 'Match' },
    homeSourceOutcome: { type: String, enum: ['winner', 'loser'], default: 'winner' },
    awaySourceOutcome: { type: String, enum: ['winner', 'loser'], default: 'winner' },
    homeGroupId: String,
    homeGroupPosition: Number,
    awayGroupId: String,
    awayGroupPosition: Number,
    isBye: { type: Boolean, default: false },
    venue: String,
    scheduledAt: { type: Date, required: true },
    status: {
      type: String,
      enum: ['scheduled', 'live', 'completed', 'postponed', 'cancelled', 'walkover'],
      default: 'scheduled',
    },
    result: {
      homeScore: Number,
      awayScore: Number,
      homePenaltyScore: Number,
      awayPenaltyScore: Number,
      winner: { type: Schema.Types.ObjectId, ref: 'Team' },
      isDraw: Boolean,
      extraTime: { type: Boolean, default: false },
      penaltyShootout: { type: Boolean, default: false },
    },
    events: [
      {
        type: {
          type: String,
          enum: ['goal', 'own_goal', 'penalty_goal', 'yellow_card', 'red_card', 'yellow_red_card', 'substitution', 'penalty_missed', 'var_decision'],
        },
        minute: Number,
        extraMinute: Number,
        teamId: { type: Schema.Types.ObjectId, ref: 'Team' },
        playerId: { type: Schema.Types.ObjectId, ref: 'Player' },
        playerName: String,
        secondaryPlayerId: { type: Schema.Types.ObjectId, ref: 'Player' },
        secondaryPlayerName: String,
        description: String,
        timestamp: { type: Date, default: Date.now },
      },
    ],
    lineups: {
      home: {
        teamId: Schema.Types.ObjectId,
        startingXI: [{ playerId: Schema.Types.ObjectId, jerseyNumber: Number, position: String }],
        substitutes: [{ playerId: Schema.Types.ObjectId, jerseyNumber: Number }],
        captain: Schema.Types.ObjectId,
        formation: String,
        slots: [
          {
            slotIndex: Number,
            x: Number,
            y: Number,
            role: String,
            playerId: { type: Schema.Types.ObjectId, ref: 'Player', default: null },
          },
        ],
        updatedAt: Date,
      },
      away: {
        teamId: Schema.Types.ObjectId,
        startingXI: [{ playerId: Schema.Types.ObjectId, jerseyNumber: Number, position: String }],
        substitutes: [{ playerId: Schema.Types.ObjectId, jerseyNumber: Number }],
        captain: Schema.Types.ObjectId,
        formation: String,
        slots: [
          {
            slotIndex: Number,
            x: Number,
            y: Number,
            role: String,
            playerId: { type: Schema.Types.ObjectId, ref: 'Player', default: null },
          },
        ],
        updatedAt: Date,
      },
    },
    manOfMatch: { type: Schema.Types.ObjectId, ref: 'Player' },
    referee: String,
    attendance: Number,
    notes: String,
    broadcastedLive: { type: Boolean, default: false },
    legNumber: Number,
    parentFixtureId: { type: Schema.Types.ObjectId, ref: 'Match' },
    isDeleted: { type: Boolean, default: false },
  },
  { timestamps: true }
);

MatchSchema.index({ tournamentId: 1, stage: 1 });
MatchSchema.index({ homeTeamId: 1, awayTeamId: 1 });
MatchSchema.index({ status: 1 });
MatchSchema.index({ scheduledAt: 1 });

export const MatchModel = mongoose.model<IMatch>('Match', MatchSchema);

// ---- Notification Model ----
export interface INotification extends Document {
  recipientId: mongoose.Types.ObjectId;
  type: string;
  title: string;
  message: string;
  data?: Record<string, unknown>;
  isRead: boolean;
  createdAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    recipientId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    type: { type: String, required: true },
    title: { type: String, required: true },
    message: { type: String, required: true },
    data: { type: Schema.Types.Mixed },
    isRead: { type: Boolean, default: false },
  },
  { timestamps: true }
);

NotificationSchema.index({ recipientId: 1, isRead: 1 });
NotificationSchema.index({ createdAt: -1 });

export const NotificationModel = mongoose.model<INotification>('Notification', NotificationSchema);

// ---- Activity Log Model ----
export interface IActivityLog extends Document {
  userId: mongoose.Types.ObjectId;
  action: string;
  resource: string;
  resourceId?: string;
  details?: Record<string, unknown>;
  ipAddress?: string;
  userAgent?: string;
  createdAt: Date;
}

const ActivityLogSchema = new Schema<IActivityLog>(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    action: { type: String, required: true },
    resource: { type: String, required: true },
    resourceId: String,
    details: Schema.Types.Mixed,
    ipAddress: String,
    userAgent: String,
  },
  { timestamps: true }
);

ActivityLogSchema.index({ userId: 1 });
ActivityLogSchema.index({ createdAt: -1 });
ActivityLogSchema.index({ resource: 1, resourceId: 1 });

export const ActivityLogModel = mongoose.model<IActivityLog>('ActivityLog', ActivityLogSchema);
