export type UserRole = 'super_admin' | 'association' | 'manager' | 'player' | 'scorer';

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
}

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
  isVerified: boolean;
  createdAt: string;
}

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
  settings: {
    publicRegistration: boolean;
    showStandings: boolean;
    showStats: boolean;
  };
  auctionId?: string;
  createdAt: string;
}

export type PlayerPosition =
  | 'GK' | 'CB' | 'RB' | 'LB' | 'RWB' | 'LWB'
  | 'DMF' | 'CMF' | 'AMF' | 'RMF' | 'LMF'
  | 'CF' | 'SS' | 'RWF' | 'LWF';

export type PlayerCategory = 'A' | 'B' | 'C' | 'D' | 'icon' | 'emerging';
export type AuctionEligibility = 'eligible' | 'ineligible' | 'sold' | 'unsold' | 'withdrawn';

export interface Player {
  _id: string;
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
  auctionEligibility: AuctionEligibility;
  teamId?: string | Team;
  soldPrice?: number;
  registrationNumber: string;
  tournamentId: string;
  bio?: string;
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
  manOfMatch?: string | Player;
  broadcastedLive: boolean;
}

export interface MatchEvent {
  _id: string;
  type: 'goal' | 'own_goal' | 'penalty_goal' | 'yellow_card' | 'red_card' | 'substitution' | 'penalty_missed';
  minute: number;
  teamId: string;
  playerId: string;
  playerName: string;
  secondaryPlayerName?: string;
  timestamp: string;
}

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
