export interface TeamEntity {
  _id: string;
  tournamentId: string;
  associationId: string;
  managerId: string;
  name: string;
  shortName: string;
  logo?: string;
  primaryColor: string;
  secondaryColor: string;
  homeVenue?: string;
  groupId?: string;
  groupName?: string;
  players: string[];
  captainId?: string;
  viceCaptainId?: string;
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
  createdAt: Date;
  updatedAt: Date;
}

export interface AssociationEntity {
  _id: string;
  ownerId: string;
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
  createdAt: Date;
  updatedAt: Date;
}
