export type PlayerPosition = 
  | 'GK' | 'CB' | 'RB' | 'LB' | 'RWB' | 'LWB'
  | 'DMF' | 'CMF' | 'AMF' | 'RMF' | 'LMF'
  | 'CF' | 'SS' | 'RWF' | 'LWF';

export type PlayerCategory = 'A' | 'B' | 'C' | 'D' | 'icon' | 'emerging';

export type AuctionEligibility = 'eligible' | 'ineligible' | 'sold' | 'unsold' | 'withdrawn';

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
  userId: string;
  tournamentId: string;
  associationId: string;
  firstName: string;
  lastName: string;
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
