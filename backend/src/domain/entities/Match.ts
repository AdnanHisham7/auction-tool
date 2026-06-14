export type MatchStatus = 
  | 'scheduled' 
  | 'live' 
  | 'completed' 
  | 'postponed' 
  | 'cancelled'
  | 'walkover';

export type FixtureStage = 
  | 'group_stage'
  | 'round_of_32'
  | 'round_of_16'
  | 'quarter_final'
  | 'semi_final'
  | 'third_place'
  | 'final'
  | 'league';

export type MatchEventType = 
  | 'goal' 
  | 'own_goal' 
  | 'penalty_goal'
  | 'yellow_card' 
  | 'red_card' 
  | 'yellow_red_card'
  | 'substitution' 
  | 'penalty_missed'
  | 'var_decision';

export interface MatchEvent {
  _id: string;
  matchId: string;
  type: MatchEventType;
  minute: number;
  extraMinute?: number;
  teamId: string;
  playerId: string;
  playerName: string;
  secondaryPlayerId?: string;
  secondaryPlayerName?: string;
  description?: string;
  timestamp: Date;
}

export interface MatchLineup {
  teamId: string;
  startingXI: Array<{ playerId: string; jerseyNumber: number; position: string }>;
  substitutes: Array<{ playerId: string; jerseyNumber: number }>;
  captain?: string;
  formation?: string;
}

export interface MatchResult {
  homeScore: number;
  awayScore: number;
  homePenaltyScore?: number;
  awayPenaltyScore?: number;
  winner?: string;
  isDraw: boolean;
  extraTime: boolean;
  penaltyShootout: boolean;
}

export interface MatchEntity {
  _id: string;
  tournamentId: string;
  associationId: string;
  stage: FixtureStage;
  round?: number;
  groupId?: string;
  matchday?: number;
  homeTeamId: string;
  awayTeamId: string;
  venue?: string;
  scheduledAt: Date;
  status: MatchStatus;
  result?: MatchResult;
  events: MatchEvent[];
  lineups?: { home: MatchLineup; away: MatchLineup };
  manOfMatch?: string;
  referee?: string;
  attendance?: number;
  notes?: string;
  broadcastedLive: boolean;
  legNumber?: 1 | 2;
  parentFixtureId?: string;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

export interface StandingEntry {
  teamId: string;
  teamName: string;
  played: number;
  won: number;
  drawn: number;
  lost: number;
  goalsFor: number;
  goalsAgainst: number;
  goalDifference: number;
  points: number;
  form: Array<'W' | 'D' | 'L'>;
  qualified?: boolean;
  eliminated?: boolean;
}

export interface GroupStanding {
  groupId: string;
  groupName: string;
  tournamentId: string;
  entries: StandingEntry[];
}
