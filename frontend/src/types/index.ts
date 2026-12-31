// ==========================================
// 1. Core Auth & User Types
// ==========================================

export type UserRole = 'super_admin' | 'association' | 'manager' | 'player' | 'scorer';
export type SubscriptionStatus = 'active' | 'expired' | 'not_applicable';
export type PortalType = 'tournament_only' | 'auction_only' | 'auction_tournament';

export interface User {
  _id: string;
  email: string;
  firstName: string;
  lastName: string;
  role: UserRole;
  avatar?: string;
  isEmailVerified: boolean;
  associationId?: string | Association;
  phone?: string;
  lastLogin?: string;
  createdAt: string;
  subscriptionStatus?: SubscriptionStatus; // Added in new
}

// ==========================================
// 2. Association & Subscription Management
// ==========================================

export interface Association {
  _id: string;
  name: string;
  slug: string;
  logo?: string;
  banner?: string;
  country: string;
  state?: string;
  city?: string;
  contactEmail: string;
  contactPhone?: string; // Added in new
  isVerified: boolean;
  isActive: boolean; // Added in new
  portalType: PortalType; // Added in new
  subscriptionId?: string; // Added in new
  registrationFee?: number; // Added in new
  registrationPaymentRef?: string; // Added in new
  onboardedBy?: string; // Added in new
  createdAt: string;
}

export interface Enquiry {
  _id: string;
  name: string;
  email: string;
  phone?: string;
  organisation?: string;
  portalType: 'tournament' | 'auction' | 'auction_tournament';
  message: string;
  status: 'new' | 'reviewed' | 'converted' | 'rejected';
  convertedAssociationId?: string;
  adminNotes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PricingConfig {
  _id: string;
  portalType: string;
  cycle: 'monthly' | 'yearly';
  amount: number;
  currency: string;
  description?: string;
  isActive: boolean;
}

export interface SubscriptionPeriod {
  periodStart: string;
  periodEnd: string;
  amount: number;
  paymentStatus: 'paid' | 'unpaid' | 'overdue';
  paymentDate?: string;
  paymentReference?: string;
  notes?: string;
}

export interface Subscription {
  _id: string;
  associationId: string | Association;
  portalType: PortalType;
  cycle: 'monthly' | 'yearly';
  status: 'active' | 'expired' | 'cancelled';
  startDate: string;
  periods: SubscriptionPeriod[];
  createdBy: string;
  subscriptionStatus: 'active' | 'expired' | 'not_applicable';
  createdAt: string;
}

export interface AdminStats {
  totalRevenue: number;
  revenueThisMonth: number;
  revenueThisYear: number;
  totalAssociations: number;
  associationsByPortalType: {
    tournament_only: number;
    auction_only: number;
    auction_tournament: number;
  };
  activeSubscriptions: number;
  expiredSubscriptions: number;
  newEnquiries: number;
  recentPayments: Array<{
    association: string;
    amount: number;
    date: string;
    cycle: string;
  }>;
}

// ==========================================
// 3. Tournament & Registration Types
// ==========================================

export type TournamentStatus =
  | 'draft' | 'registration_open' | 'registration_closed'
  | 'auction_pending' | 'auction_active' | 'fixture_generation'
  | 'ongoing' | 'completed' | 'cancelled';

export type CompetitionFormat =
  | 'franchise_league' | 'knockout' | 'group_knockout' | 'round_robin' | 'hybrid';

export interface Tournament {
  _id: string;
  name: string;
  slug: string;
  associationId: string | Association;
  format: CompetitionFormat;
  status: TournamentStatus;
  description?: string;
  banner?: string;
  logo?: string;
  trophyImage?: string;
  qrCodeUrl?: string;
  registrationDeadline: string;
  startDate: string;
  endDate: string;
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
  leagueConfig?: {
    rounds: number;
    homeAndAway: boolean;
    pointsForWin: number;
    pointsForDraw: number;
    pointsForLoss: number;
  };
  squadRules: {
    minPlayers: number;
    maxPlayers: number;
  };
  registrationConstraints?: {
    allowedNationalities?: string[];
    minAge?: number;
    maxAge?: number;
    maxPlayersPerTeam?: number;
    minPlayersPerTeam?: number;
    notes?: string;
  };
  settings: {
    publicRegistration: boolean;
    showStandings: boolean;
    showStats?: boolean; // Maintained from old configuration
    allowInHandPayment: boolean; // Added in new
    requirePaymentBeforeApproval: boolean; // Added in new
  };
  auctionId?: string; // Maintained from old configuration
  teamRegistrations?: TeamRegistration[]; // Added in new
  convertedTournamentId?: string; // Added in new
  createdAt: string;
}

export interface TeamRegistration {
  _id: string;
  managerId: string;
  teamId?: string;
  teamName: string;
  managerName: string;
  managerEmail: string;
  managerPhone?: string;
  paymentMethod: 'online' | 'in_hand';
  paymentStatus: 'pending' | 'paid' | 'failed';
  paymentReference?: string;
  paymentAmount: number;
  approvedAt?: string;
  approvedBy?: string;
  status: 'pending' | 'approved' | 'rejected';
  rejectionReason?: string;
  createdAt: string;
}

// ==========================================
// 4. Team & Player Engine
// ==========================================

export type PlayerPosition =
  | 'goalkeeper' | 'defender' | 'midfielder' | 'forward' | 'all_rounder'
  | 'GK' | 'DF' | 'MF' | 'FW'
  | 'CB' | 'RB' | 'LB' | 'RWB' | 'LWB' | 'DMF' | 'CMF' | 'AMF' | 'RMF' | 'LMF' | 'CF' | 'SS' | 'RWF' | 'LWF';

export type PlayerCategory = 'A' | 'B' | 'C' | 'D' | 'icon' | 'emerging' | 'uncategorized';

export type PlayerRegistrationStatus = 'approved' | 'pending' | 'rejected';
export type AuctionEligibility = 'eligible' | 'ineligible' | 'sold' | 'unsold' | 'withdrawn';

export interface Player {
  _id: string;
  tournamentId: string;
  associationId: string; // Added in new
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  age: number;
  nationality?: string;
  position: PlayerPosition;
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
  auctionEligibility: AuctionEligibility; // Combines variants smoothly
  teamId?: string | Team; // Union pattern maintained from old configuration
  soldPrice?: number; // Maintained from old configuration
  registrationNumber: string;
  bio?: string; // Maintained from old configuration
  qrRegistered: boolean; // Added in new
  registrationStatus: PlayerRegistrationStatus; // Added in new
  matchStats: { // Advanced match metrics from new configuration
    goals: number;
    assists: number;
    ownGoals: number;
    yellowCards: number;
    redCards: number;
    penaltyGoals: number;
    penaltyMissed: number;
    matchesPlayed: number;
  };
  createdAt: string;
}

export interface Team {
  _id: string;
  name: string;
  shortName: string;
  logo?: string;
  primaryColor: string;
  secondaryColor: string;
  managerId: string | User;
  tournamentId: string;
  groupId?: string;
  groupName?: string;
  players: string[] | Player[];
  captainId?: string;
  budget: { initial: number; spent: number; remaining: number };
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
}

// ==========================================
// 5. Match Engine Types (Restored from Old)
// ==========================================

export type MatchStatus = 'scheduled' | 'live' | 'completed' | 'postponed' | 'cancelled' | 'walkover';
export type FixtureStage = 'group_stage' | 'round_of_32' | 'round_of_16' | 'quarter_final' | 'semi_final' | 'third_place' | 'final' | 'league';

export interface Match {
  _id: string;
  tournamentId: string;
  stage: FixtureStage;
  round?: number;
  groupId?: string;
  groupName?: string;
  matchday?: number;
  homeTeamId: Team;
  awayTeamId: Team;
  venue?: string;
  scheduledAt: string;
  status: MatchStatus;
  result?: {
    homeScore: number;
    awayScore: number;
    homePenaltyScore?: number;
    awayPenaltyScore?: number;
    winner?: string;
    isDraw: boolean;
    extraTime: boolean;
    penaltyShootout: boolean;
  };
  events: MatchEvent[];
  lineups?: {
    home?: TeamLineup;
    away?: TeamLineup;
  };
  manOfMatch?: string | Player;
  broadcastedLive: boolean;
}

export interface LineupSlot {
  slotIndex: number;
  x: number;
  y: number;
  role: string;
  playerId: string | null;
}

export interface TeamLineup {
  teamId?: string;
  formation?: string;
  slots?: LineupSlot[];
  updatedAt?: string;
}

export interface MatchEvent {
  _id: string;
  type: 'goal' | 'own_goal' | 'penalty_goal' | 'yellow_card' | 'red_card' | 'yellow_red_card' | 'substitution' | 'penalty_missed';
  minute: number;
  extraMinute?: number;
  teamId: string;
  playerId: string;
  playerName: string;
  secondaryPlayerId?: string;
  secondaryPlayerName?: string;
  timestamp: string;
}

// ==========================================
// 6. Real-Time Auction Types (Restored from Old)
// ==========================================

export type AuctionStatus = 'pending' | 'active' | 'paused' | 'completed' | 'cancelled';

export interface AuctionPlayerSlot {
  playerId: Player;
  order: number;
  status: 'queued' | 'active' | 'sold' | 'unsold' | 'withdrawn' | 'unavailable' | 'skipped';
  soldPrice?: number;
  soldToManagerId?: string;
  startedAt?: string;
  completedAt?: string;
}

export interface ManagerWallet {
  managerId: User;
  teamId: Team;
  initialBudget: number;
  remainingBudget: number;
  amountSpent: number;
  playersAcquired: number;
}

export interface Auction {
  _id: string;
  tournamentId: string;
  name: string;
  status: AuctionStatus;
  config: {
    baseBidIncrement: number;
    countdownDuration: number;
    maxPlayersPerManager: number;
    minPlayersPerManager: number;
    autoAdvance: boolean;
  };
  playerSlots: AuctionPlayerSlot[];
  managerWallets: ManagerWallet[];
  currentPlayerIndex: number;
  currentHighestBid?: number;
  currentBidderName?: string;
  currentHighestBidderId?: string;
  countdownEndsAt?: string;
  roomCode: string;
  totalBids: number;
  startedAt?: string;
  completedAt?: string;
}

// ==========================================
// 7. Standings, Performance Metrics & Utilities
// ==========================================

export interface StandingEntry {
  teamId: string;
  teamName: string;
  shortName: string;
  logo?: string;
  primaryColor: string;
  groupId?: string;
  groupName?: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  cleanSheets: number;
}

export interface PlayerStat {
  _id: string;
  playerId: Player;
  teamId: Team;
  tournamentId: string;
  stats: {
    goals: number;
    assists: number;
    ownGoals: number;
    yellowCards: number;
    redCards: number;
    minutesPlayed: number;
    matchesPlayed: number;
    cleanSheets: number;
    manOfMatchAwards: number;
  };
}

export interface Notification {
  _id: string;
  type: string;
  title: string;
  message: string;
  isRead: boolean;
  data?: Record<string, unknown>;
  createdAt: string;
}

export interface ApiResponse<T> {
  success: boolean;
  message: string;
  data: T;
  meta?: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}

export interface PaginatedResponse<T> {
  success: boolean;
  data: T[];
  meta: {
    page: number;
    limit: number;
    total: number;
    totalPages: number;
  };
}