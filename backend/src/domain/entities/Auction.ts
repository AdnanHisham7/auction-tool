export type AuctionStatus = 
  | 'pending' 
  | 'active' 
  | 'paused' 
  | 'completed' 
  | 'cancelled';

export type PlayerAuctionStatus =
  | 'queued'
  | 'active'
  | 'sold'
  | 'unsold'
  | 'skipped'
  | 'withdrawn'
  | 'unavailable';

export interface AuctionBidEntity {
  _id: string;
  auctionId: string;
  playerId: string;
  managerId: string;
  managerName: string;
  teamId: string;
  teamName?: string;
  amount: number;
  timestamp: Date;
  isValid: boolean;
  rejectionReason?: string;
}

export interface AuctionPlayerSlot {
  playerId: string;
  order: number;
  status: PlayerAuctionStatus;
  soldPrice?: number;
  soldToManagerId?: string;
  soldToTeamId?: string;
  unsoldReason?: string;
  startedAt?: Date;
  completedAt?: Date;
}

export interface ManagerWallet {
  managerId: string;
  teamId: string;
  initialBudget: number;
  remainingBudget: number;
  amountSpent: number;
  playersAcquired: number;
}

export interface AuctionConfig {
  baseBidIncrement: number;
  countdownDuration: number; // seconds per bid
  maxPlayersPerManager: number;
  minPlayersPerManager: number;
  autoAdvance: boolean;
  unsoldReturnToPool: boolean;
  categoryLimits?: Record<string, number>;
}

export interface AuctionEntity {
  _id: string;
  tournamentId: string;
  associationId: string;
  name: string;
  status: AuctionStatus;
  config: AuctionConfig;
  playerSlots: AuctionPlayerSlot[];
  managerWallets: ManagerWallet[];
  currentPlayerIndex: number;
  currentHighestBid?: number;
  currentHighestBidderId?: string;
  currentBidderName?: string;
  currentBidderTeamName?: string;
  currentPlayerBasePrice?: number;
  countdownEndsAt?: Date;
  activeRoom: boolean;
  roomCode: string;
  auctioneerId?: string;
  totalBids: number;
  startedAt?: Date;
  completedAt?: Date;
  isSecondRound: boolean;
  convertedTournamentId?: string;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}
