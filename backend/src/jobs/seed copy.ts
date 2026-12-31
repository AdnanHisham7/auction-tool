import dotenv from 'dotenv';
dotenv.config();

import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import { UserModel } from '../infrastructure/database/models/User.model';
import { AssociationModel, TournamentModel } from '../infrastructure/database/models/Tournament.model';
import { PlayerModel } from '../infrastructure/database/models/Player.model';
import { TeamModel } from '../infrastructure/database/models/Match.model';
import { logger } from '../utils/logger';

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/football_auction';

async function seed() {
  await mongoose.connect(MONGODB_URI);
  logger.info('Connected to MongoDB');

  // Clear existing data
  await Promise.all([
    UserModel.deleteMany({}),
    AssociationModel.deleteMany({}),
    TournamentModel.deleteMany({}),
    PlayerModel.deleteMany({}),
    TeamModel.deleteMany({}),
  ]);
  logger.info('Cleared existing data');

  // Create Super Admin
  const superAdminHash = await bcrypt.hash('Admin@123456', 12);
  const superAdmin = await UserModel.create({
    email: process.env.SUPER_ADMIN_EMAIL || 'admin@footballpro.com',
    passwordHash: superAdminHash,
    firstName: 'Super',
    lastName: 'Admin',
    role: 'super_admin',
    isEmailVerified: true,
    isActive: true,
    refreshTokens: [],
  });
  logger.info(`Super Admin created: ${superAdmin.email}`);

  // Create Association owner
  const assocHash = await bcrypt.hash('Admin@123456', 12);
  const assocOwner = await UserModel.create({
    email: 'association@footballpro.com',
    passwordHash: assocHash,
    firstName: 'Ravi',
    lastName: 'Shankar',
    role: 'association',
    isEmailVerified: true,
    isActive: true,
    refreshTokens: [],
  });

  // Create Association
  const association = await AssociationModel.create({
    ownerId: assocOwner._id,
    name: 'Kerala Football Association',
    slug: 'kerala-football-association',
    country: 'India',
    state: 'Kerala',
    city: 'Thiruvananthapuram',
    contactEmail: 'association@footballpro.com',
    isVerified: true,
    isActive: true,
  });

  await UserModel.findByIdAndUpdate(assocOwner._id, { associationId: association._id });
  logger.info(`Association created: ${association.name}`);

  // Create managers
  const managers = [];
  const managerData = [
    { firstName: 'Arjun', lastName: 'Menon', email: 'manager1@footballpro.com' },
    { firstName: 'Priya', lastName: 'Nair', email: 'manager2@footballpro.com' },
    { firstName: 'Rahul', lastName: 'Kumar', email: 'manager3@footballpro.com' },
    { firstName: 'Sneha', lastName: 'Das', email: 'manager4@footballpro.com' },
  ];

  const managerHash = await bcrypt.hash('Admin@123456', 12);
  for (const md of managerData) {
    const mgr = await UserModel.create({
      ...md,
      passwordHash: managerHash,
      role: 'manager',
      isEmailVerified: true,
      isActive: true,
      refreshTokens: [],
    });
    managers.push(mgr);
  }
  logger.info(`${managers.length} managers created`);

  // Create Tournament
  const tournamentStart = new Date();
  tournamentStart.setDate(tournamentStart.getDate() + 30);
  const tournamentEnd = new Date(tournamentStart);
  tournamentEnd.setDate(tournamentEnd.getDate() + 60);

  const tournament = await TournamentModel.create({
    name: 'Kerala Premier League 2025',
    slug: 'kerala-premier-league-2025',
    associationId: association._id,
    format: 'group_knockout',
    status: 'registration_open',
    description: 'The premier football tournament of Kerala featuring the best clubs from across the state.',
    registrationDeadline: new Date(),
    startDate: tournamentStart,
    endDate: tournamentEnd,
    venue: 'Jawaharlal Nehru Stadium, Kochi',
    maxTeams: 8,
    registeredTeams: 4,
    entryFee: 50000,
    prizePool: 1000000,
    currency: 'INR',
    leagueConfig: {
      rounds: 1,
      homeAndAway: true,
      pointsForWin: 3,
      pointsForDraw: 1,
      pointsForLoss: 0,
      tiebreakers: ['goal_difference', 'goals_scored'],
    },
    squadRules: { minPlayers: 11, maxPlayers: 25 },
    settings: {
      allowLateRegistration: false,
      requireManagerApproval: true,
      publicRegistration: true,
      showStandings: true,
      showStats: true,
      allowExports: true,
    },
  });
  logger.info(`Tournament created: ${tournament.name}`);

  // Create Teams
  const teamData = [
    { name: 'Kochi Kings FC', shortName: 'KKF', primaryColor: '#00d4ff', secondaryColor: '#1a1a2e' },
    { name: 'Trivandrum Tigers', shortName: 'TRT', primaryColor: '#ccff00', secondaryColor: '#111' },
    { name: 'Calicut United', shortName: 'CAL', primaryColor: '#ff6b35', secondaryColor: '#1a0a00' },
    { name: 'Thrissur City FC', shortName: 'THR', primaryColor: '#00ff88', secondaryColor: '#001a0d' },
  ];

  const teams = [];
  for (let i = 0; i < teamData.length; i++) {
    const team = await TeamModel.create({
      ...teamData[i],
      tournamentId: tournament._id,
      associationId: association._id,
      managerId: managers[i]._id,
      budget: { initial: 1000000, spent: 0, remaining: 1000000 },
      squadSize: 0,
      isConfirmed: true,
      stats: { matchesPlayed: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, points: 0, cleanSheets: 0 },
    });
    teams.push(team);
  }
  logger.info(`${teams.length} teams created`);

  // Create Players
  const positions = ['GK', 'CB', 'CB', 'RB', 'LB', 'DMF', 'CMF', 'CMF', 'AMF', 'RWF', 'LWF', 'CF'];
  const categories = ['A', 'A', 'B', 'B', 'B', 'C', 'C', 'C', 'C', 'D', 'D', 'emerging'];
  const firstNames = ['Aarav','Vivaan','Aditya','Rajan','Suresh','Mohan','Deepak','Rohit','Sanjay','Vikas','Amit','Rajesh','Karan','Dev','Aryan','Nikhil','Ankit','Prateek','Siddharth','Varun','Ishaan','Akash','Mayank','Tarun','Manish'];
  const lastNames = ['Kumar','Sharma','Singh','Patel','Mehta','Nair','Pillai','Menon','Das','Roy','Gupta','Verma','Yadav','Tiwari','Pandey','Joshi','Shah','Reddy','Rao','Iyer','Krishnan','Mohan','Rajan','Nambiar','Thomas'];

  let playerCount = 0;
  for (let p = 0; p < 60; p++) {
    const posIdx = p % positions.length;
    const catIdx = p % categories.length;
    const dob = new Date();
    dob.setFullYear(dob.getFullYear() - (18 + Math.floor(Math.random() * 15)));

    await PlayerModel.create({
      tournamentId: tournament._id,
      associationId: association._id,
      firstName: firstNames[p % firstNames.length],
      lastName: lastNames[Math.floor(p / firstNames.length) % lastNames.length],
      dateOfBirth: dob,
      age: new Date().getFullYear() - dob.getFullYear(),
      position: positions[posIdx],
      category: categories[catIdx],
      jerseyNumber: (p % 99) + 1,
      basePrice: 500,
      skills: {
        overall: 60 + Math.floor(Math.random() * 30),
        pace: 55 + Math.floor(Math.random() * 35),
        shooting: 50 + Math.floor(Math.random() * 40),
        passing: 55 + Math.floor(Math.random() * 35),
        dribbling: 50 + Math.floor(Math.random() * 40),
        defending: 45 + Math.floor(Math.random() * 45),
        physical: 60 + Math.floor(Math.random() * 30),
      },
      auctionEligibility: 'eligible',
      registrationNumber: `REG-SEED-${String(p + 1).padStart(4, '0')}`,
      qrRegistered: false,
      isActive: true,
    });
    playerCount++;
  }
  logger.info(`${playerCount} players created`);

  // Create player users
  const playerHash = await bcrypt.hash('Player@123456', 12);
  await UserModel.create({
    email: 'player@footballpro.com',
    passwordHash: playerHash,
    firstName: 'Demo',
    lastName: 'Player',
    role: 'player',
    isEmailVerified: true,
    isActive: true,
    refreshTokens: [],
  });

  // Summary
  logger.info('\n=== SEED COMPLETE ===');
  logger.info('Super Admin: admin@footballpro.com / Admin@123456');
  logger.info('Association: association@footballpro.com / Assoc@123456');
  logger.info('Manager 1: manager1@footballpro.com / Manager@123456');
  logger.info('Manager 2: manager2@footballpro.com / Manager@123456');
  logger.info('Player: player@footballpro.com / Player@123456');
  logger.info('====================\n');

  await mongoose.disconnect();
  logger.info('Disconnected from MongoDB');
}

seed().catch((err) => {
  logger.error('Seed failed:', err);
  process.exit(1);
});
