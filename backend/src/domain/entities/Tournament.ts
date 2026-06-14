export type CompetitionFormat = 
  | 'franchise_league' 
  | 'knockout' 
  | 'group_knockout' 
  | 'round_robin'
  | 'hybrid';

export type TournamentStatus = 
  | 'draft' 
  | 'registration_open' 
  | 'registration_closed' 
  | 'auction_pending'
  | 'auction_active'
  | 'fixture_generation'
  | 'ongoing' 
  | 'completed' 
  | 'cancelled';

export interface GroupConfig {
  numberOfGroups: number;
  teamsPerGroup: number;
  qualifiersPerGroup: number;
  roundRobin: boolean;
  twoLegs: boolean;
  thirdPlaceMatch: boolean;
}

export interface KnockoutConfig {
  rounds: Array<'round_of_32' | 'round_of_16' | 'quarter_final' | 'semi_final' | 'final'>;
  thirdPlaceMatch: boolean;
  twoLegs: boolean;
}

export interface LeagueConfig {
  rounds: number;
  homeAndAway: boolean;
  pointsForWin: number;
  pointsForDraw: number;
  pointsForLoss: number;
  tiebreakers: Array<'goal_difference' | 'goals_scored' | 'head_to_head' | 'away_goals'>;
}

export interface SquadRules {
  minPlayers: number;
  maxPlayers: number;
  maxForeignPlayers?: number;
  positionLimits?: Record<string, { min: number; max: number }>;
  categoryLimits?: Record<string, number>;
}

export interface TournamentEntity {
  _id: string;
  name: string;
  slug: string;
  associationId: string;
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
  groupConfig?: GroupConfig;
  knockoutConfig?: KnockoutConfig;
  leagueConfig?: LeagueConfig;
  squadRules: SquadRules;
  auctionId?: string;
  settings: {
    allowLateRegistration: boolean;
    requireManagerApproval: boolean;
    publicRegistration: boolean;
    showStandings: boolean;
    showStats: boolean;
    allowExports: boolean;
  };
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}
