export type PlayerPosition =
  | 'goalkeeper'
  | 'defender'
  | 'midfielder'
  | 'forward'
  | 'all_rounder'
  | 'GK'
  | 'DF'
  | 'MF'
  | 'FW'
  | 'CB'
  | 'RB'
  | 'LB'
  | 'RWB'
  | 'LWB'
  | 'DMF'
  | 'CMF'
  | 'AMF'
  | 'RMF'
  | 'LMF'
  | 'CF'
  | 'SS'
  | 'RWF'
  | 'LWF';

export const PLAYER_POSITIONS: PlayerPosition[] = [
  'goalkeeper',
  'defender',
  'midfielder',
  'forward',
  'all_rounder',
  'GK',
  'DF',
  'MF',
  'FW',
  'CB',
  'RB',
  'LB',
  'RWB',
  'LWB',
  'DMF',
  'CMF',
  'AMF',
  'RMF',
  'LMF',
  'CF',
  'SS',
  'RWF',
  'LWF',
];

export type PlayerCategory = 'A' | 'B' | 'C' | 'D' | 'icon' | 'emerging' | 'uncategorized';

export const PLAYER_CATEGORIES: PlayerCategory[] = [
  'A',
  'B',
  'C',
  'D',
  'icon',
  'emerging',
  'uncategorized',
];

export type AuctionEligibility = 'eligible' | 'ineligible' | 'sold' | 'unsold' | 'withdrawn';

export const AUCTION_ELIGIBILITIES: AuctionEligibility[] = [
  'eligible',
  'ineligible',
  'sold',
  'unsold',
  'withdrawn',
];

export interface PlayerSkills {
  pace?: number;
  shooting?: number;
  passing?: number;
  dribbling?: number;
  defending?: number;
  physical?: number;
  overall: number;
}

export interface PlayerEntity {
  _id: string;
  userId?: string;
  tournamentId: string;
  associationId: string;
  firstName: string;
  lastName?: string;
  dateOfBirth: Date;
  age: number;
  nationality?: string;
  position: PlayerPosition;
  secondaryPositions?: PlayerPosition[];
  category: PlayerCategory;
  jerseyNumber?: number;
  photo?: string;
  basePrice: number;
  skills: PlayerSkills;
  auctionEligibility: AuctionEligibility;
  teamId?: string;
  soldPrice?: number;
  soldToManagerId?: string;
  registrationNumber: string;
  qrRegistered: boolean;
  bio?: string;
  isActive: boolean;
  isDeleted: boolean;
  createdAt: Date;
  updatedAt: Date;
}
