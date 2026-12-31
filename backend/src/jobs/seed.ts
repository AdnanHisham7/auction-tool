import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { UserModel } from '../infrastructure/database/models/User.model';
import { AssociationModel, TournamentModel } from '../infrastructure/database/models/Tournament.model';
import { PlayerModel } from '../infrastructure/database/models/Player.model';
import { TeamModel } from '../infrastructure/database/models/Match.model';
import { logger } from '../utils/logger';

async function seed() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Refusing to run destructive seed script in production!');
  }
  if (!process.argv.includes('--force')) {
    throw new Error('Pass --force to confirm wiping and reseeding the local database.');
  }

  const MONGODB_URI = process.env.MONGODB_URI;
  if (!MONGODB_URI) {
    throw new Error('MONGODB_URI is not defined');
  }

  const defaultAdminPass = process.env.SEED_ADMIN_PASSWORD || 'ChangeMe!Admin123';
  const defaultAssocPass = process.env.SEED_ASSOC_PASSWORD || 'ChangeMe!Assoc123';
  const defaultManagerPass = process.env.SEED_MANAGER_PASSWORD || 'ChangeMe!Manager123';
  const defaultPlayerPass = process.env.SEED_PLAYER_PASSWORD || 'ChangeMe!Player123';

  await mongoose.connect(MONGODB_URI);
  logger.info('Connected to MongoDB');

  await Promise.all([
    UserModel.deleteMany({}),
    AssociationModel.deleteMany({}),
    TournamentModel.deleteMany({}),
    PlayerModel.deleteMany({}),
    TeamModel.deleteMany({}),
  ]);
  logger.info('Cleared existing data');

  const superAdmin = await UserModel.create({
    email: process.env.SUPER_ADMIN_EMAIL || 'admin@noxphere.local',
    passwordHash: await bcrypt.hash(defaultAdminPass, 12),
    firstName: 'Super',
    lastName: 'Admin',
    role: 'super_admin',
    isEmailVerified: true,
    isActive: true,
    refreshTokens: [],
  });

  const assocOwner = await UserModel.create({
    email: 'association@noxphere.local',
    passwordHash: await bcrypt.hash(defaultAssocPass, 12),
    firstName: 'Demo',
    lastName: 'Organizer',
    role: 'association',
    isEmailVerified: true,
    isActive: true,
    refreshTokens: [],
  });

  const association = await AssociationModel.create({
    ownerId: assocOwner._id,
    name: 'Demo Football Association',
    slug: 'demo-football-association',
    country: 'India',
    state: 'Kerala',
    city: 'Kochi',
    contactEmail: 'association@noxphere.local',
    portalType: 'auction_tournament',
    isVerified: true,
    isActive: true,
  });

  await UserModel.findByIdAndUpdate(assocOwner._id, { associationId: association._id });

  const teamNames = [
    { name: 'United FC', shortName: 'UFC', primaryColor: '#002654', secondaryColor: '#ED2939' },
    { name: 'Metro Stars', shortName: 'MST', primaryColor: '#BA0C2F', secondaryColor: '#00205B' },
    { name: 'Coastal XI', shortName: 'CXI', primaryColor: '#009C3B', secondaryColor: '#FFDF00' },
    { name: 'Highland City', shortName: 'HLC', primaryColor: '#AA151B', secondaryColor: '#F1BF00' },
  ];

  const managerHash = await bcrypt.hash(defaultManagerPass, 12);
  const managers = [];
  for (let i = 0; i < teamNames.length; i++) {
    const mgr = await UserModel.create({
      email: `manager${i + 1}@noxphere.local`,
      passwordHash: managerHash,
      firstName: 'Manager',
      lastName: `${i + 1}`,
      role: 'manager',
      associationId: association._id,
      isEmailVerified: true,
      isActive: true,
      refreshTokens: [],
    });
    managers.push(mgr);
  }

  const start = new Date(Date.now() + 14 * 86400000);
  const end = new Date(start.getTime() + 30 * 86400000);
  const deadline = new Date(Date.now() + 7 * 86400000);

  const tournament = await TournamentModel.create({
    name: 'Demo Cup 2026',
    slug: 'demo-cup-2026',
    associationId: association._id,
    format: 'group_knockout',
    status: 'registration_open',
    description: 'Sample tournament generated for local development.',
    registrationDeadline: deadline,
    startDate: start,
    endDate: end,
    venue: 'Demo Stadium',
    maxTeams: 8,
    registeredTeams: teamNames.length,
    entryFee: 5000,
    prizePool: 100000,
    currency: 'INR',
    squadRules: { minPlayers: 5, maxPlayers: 15 },
    settings: {
      allowLateRegistration: false,
      requireManagerApproval: true,
      publicRegistration: true,
      showStandings: true,
      showStats: true,
      allowExports: true,
    },
  });

  for (let i = 0; i < teamNames.length; i++) {
    await TeamModel.create({
      ...teamNames[i],
      tournamentId: tournament._id,
      associationId: association._id,
      managerId: managers[i]._id,
      budget: { initial: 50000, spent: 0, remaining: 50000 },
      squadSize: 0,
      isConfirmed: true,
    });
  }

  const positions = ['goalkeeper', 'defender', 'midfielder', 'forward', 'all_rounder'] as const;
  const categories = ['A', 'B', 'C', 'D'] as const;
  for (let i = 0; i < 24; i++) {
    const dob = new Date(Date.UTC(1998 + (i % 8), i % 12, 10));
    await PlayerModel.create({
      tournamentId: tournament._id,
      associationId: association._id,
      firstName: `Player`,
      lastName: `${i + 1}`,
      dateOfBirth: dob,
      age: new Date().getUTCFullYear() - dob.getUTCFullYear(),
      position: positions[i % positions.length],
      category: categories[i % categories.length],
      jerseyNumber: i + 1,
      basePrice: 1000,
      registrationStatus: 'approved',
      auctionEligibility: 'eligible',
      registrationNumber: `REG-SEED-${String(i + 1).padStart(4, '0')}`,
      qrRegistered: false,
      isActive: true,
    });
  }

  await UserModel.create({
    email: 'player@noxphere.local',
    passwordHash: await bcrypt.hash(defaultPlayerPass, 12),
    firstName: 'Demo',
    lastName: 'Player',
    role: 'player',
    associationId: association._id,
    isEmailVerified: true,
    isActive: true,
    refreshTokens: [],
  });

  logger.info('Seed complete.');
  logger.info(`Super Admin: ${superAdmin.email}`);
  logger.info(`Association: ${assocOwner.email}`);
  logger.info(`Managers: manager1@noxphere.local .. manager${managers.length}@noxphere.local`);
  logger.info('Player: player@noxphere.local');

  await mongoose.disconnect();
}

seed().catch((err) => {
  logger.error('Seed failed:', err);
  process.exit(1);
});
