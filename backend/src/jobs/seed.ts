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
  const superAdminHash = await bcrypt.hash('BCK@123', 12);
  const superAdmin = await UserModel.create({
    email: process.env.SUPER_ADMIN_EMAIL || 'admin@noxphere.com',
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
  const assocHash = await bcrypt.hash('BCK@123', 12);
  const assocOwner = await UserModel.create({
    email: 'association@noxphere.com',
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
    contactEmail: 'association@noxphere.com',
    isVerified: true,
    isActive: true,
  });

  await UserModel.findByIdAndUpdate(assocOwner._id, { associationId: association._id });
  logger.info(`Association created: ${association.name}`);

  // Create managers
  const managers = [];
  const managerData = [
    { firstName: 'Akhil', lastName: '', email: 'france@noxphere.com' },
    { firstName: 'Akash', lastName: '', email: 'norway@noxphere.com' },
    { firstName: 'Anees', lastName: 'Roshan', email: 'brazil@noxphere.com' },
    { firstName: 'Akhil', lastName: 'Jose', email: 'spain@noxphere.com' },
    { firstName: 'Junaid', lastName: '', email: 'argentina@noxphere.com' },
    { firstName: 'Majid', lastName: '', email: 'portugal@noxphere.com' },
  ];

  const managerHash = await bcrypt.hash('BCK@123', 12);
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
    name: 'Brototype World Cup 2026',
    slug: 'brototype-world-cup-2026',
    associationId: association._id,
    format: 'group_knockout',
    status: 'registration_open',
    description: 'The premier football tournament of Brototype featuring the best clubs from across the state.',
    registrationDeadline: new Date(),
    startDate: tournamentStart,
    endDate: tournamentEnd,
    venue: 'Jawaharlal Nehru Stadium, Kochi',
    maxTeams: 8,
    registeredTeams: 6,
    entryFee: 50000,
    prizePool: 1000000,
    currency: 'INR',
    groupConfig: {
      numberOfGroups: 2,
      teamsPerGroup: 3,
      qualifiersPerGroup: 2,
      roundRobin: true,
      twoLegs: false,
      thirdPlaceMatch: false,
    },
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
    {
      name: 'France',
      shortName: 'FRA',
      primaryColor: '#002654',
      secondaryColor: '#ED2939',
    },
    {
      name: 'Norway',
      shortName: 'NOR',
      primaryColor: '#BA0C2F',
      secondaryColor: '#00205B',
    },
    {
      name: 'Brazil',
      shortName: 'BRA',
      primaryColor: '#009C3B',
      secondaryColor: '#FFDF00',
    },
    {
      name: 'Spain',
      shortName: 'ESP',
      primaryColor: '#AA151B',
      secondaryColor: '#F1BF00',
    },
    {
      name: 'Argentina',
      shortName: 'ARG',
      primaryColor: '#74ACDF',
      secondaryColor: '#FFFFFF',
    },
    {
      name: 'Portugal',
      shortName: 'POR',
      primaryColor: '#006600',
      secondaryColor: '#FF0000',
    },
  ];

  const teams = [];
  for (let i = 0; i < teamData.length; i++) {
    const team = await TeamModel.create({
      ...teamData[i],
      tournamentId: tournament._id,
      associationId: association._id,
      managerId: managers[i]._id,
      budget: { initial: 50000, spent: 0, remaining: 50000 },
      squadSize: 0,
      isConfirmed: true,
      stats: { matchesPlayed: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, points: 0, cleanSheets: 0 },
    });
    teams.push(team);
  }
  logger.info(`${teams.length} teams created`);

  // Create Players
  const playerData = [
  // --- GOALKEEPERS (6) ---
  { firstName: "Busthan", lastName: "thasreef. C", position: "GK", category: "BCK316" },
  { firstName: "Abin", lastName: "George", position: "GK", category: "BCK318" },
  { firstName: "Mohammed", lastName: "Anshad MT", position: "GK", category: "BCK321" },
  { firstName: "Rashi", lastName: "", position: "GK", category: "BCK323" },
  { firstName: "Nishmil", lastName: "", position: "GK", category: "BCK325" },
  { firstName: "Sadhikul", lastName: "vahad MV", position: "GK", category: "BCR63" },

  // --- DEFENDERS (21) ---
  { firstName: "Basil", lastName: "shan mk", position: "DF", category: "BCK211" },
  { firstName: "Najath", lastName: "Muhammad", position: "DF", category: "BCK219" },
  { firstName: "Nazeeb", lastName: "", position: "DF", category: "BCK225" },
  { firstName: "Fahad", lastName: "vm", position: "DF", category: "BCK225" },
  { firstName: "Ijaz", lastName: "Ahmed", position: "DF", category: "BCK225" },
  { firstName: "Shamveel", lastName: "P", position: "DF", category: "BCK225" },
  { firstName: "Muhammad", lastName: "Niyas", position: "DF", category: "BCK241" },
  { firstName: "Fayiz", lastName: "", position: "DF", category: "BCK241" },
  { firstName: "Abhiram", lastName: "PV", position: "DF", category: "BCK301" },
  { firstName: "Mohammed", lastName: "Muklis PT", position: "DF", category: "BCK301" },
  { firstName: "Muhammed", lastName: "arifudheen t", position: "DF", category: "BCK301" },
  { firstName: "Shejin", lastName: "", position: "DF", category: "BCK307" },
  { firstName: "Mufeed", lastName: "Np", position: "DF", category: "BCK314" },
  { firstName: "Muhammad", lastName: "Ashique", position: "DF", category: "BCK316" },
  { firstName: "Rishan", lastName: "", position: "DF", category: "BCK318" },
  { firstName: "Mohd", lastName: "Anshad N", position: "DF", category: "BCK318" },
  { firstName: "Nandagopan", lastName: "", position: "DF", category: "BCK318" },
  { firstName: "Lashin", lastName: "", position: "DF", category: "BCK321" },
  { firstName: "Anjal", lastName: "P", position: "DF", category: "BCK323" },
  { firstName: "Ashmil", lastName: "", position: "DF", category: "BCR69" },
  { firstName: "Rohith", lastName: "ks", position: "DF", category: "BCK318" },

  // --- MIDFIELDERS (29) ---
  { firstName: "Vaishnav", lastName: "CV", position: "MF", category: "BCK217" },
  { firstName: "Almas", lastName: "", position: "MF", category: "BCK223" },
  { firstName: "Sanju", lastName: "", position: "MF", category: "BCK225" },
  { firstName: "Abhinav", lastName: "A M", position: "MF", category: "BCK318" },
  { firstName: "Anupam", lastName: "DS", position: "MF", category: "BCK301" },
  { firstName: "Midlaj", lastName: "Kasim", position: "MF", category: "BCK301" },
  { firstName: "Arshaad", lastName: "", position: "MF", category: "BCK307" },
  { firstName: "Adeeb", lastName: "Nishan R", position: "MF", category: "BCK310" },
  { firstName: "Muhammed", lastName: "adil", position: "MF", category: "BCK316" },
  { firstName: "Ramsan", lastName: "", position: "MF", category: "BCK316" },
  { firstName: "Nishad", lastName: "", position: "MF", category: "BCK316" },
  { firstName: "Muhammed", lastName: "Sajad", position: "MF", category: "BCK316" },
  { firstName: "Vishnu", lastName: "", position: "MF", category: "BCK318" },
  { firstName: "Muhammed", lastName: "Abdul Naafih E", position: "MF", category: "BCK318" },
  { firstName: "Mohammed", lastName: "Saad", position: "MF", category: "BCK318" },
  { firstName: "Ahammed", lastName: "Shehin", position: "MF", category: "BCK318" },
  { firstName: "Shibin", lastName: "das vp", position: "MF", category: "BCK318" },
  { firstName: "Muhammed", lastName: "Munavvar K", position: "MF", category: "BCK323" },
  { firstName: "Muhammed", lastName: "Risal", position: "MF", category: "BCK323" },
  { firstName: "Jaseem", lastName: "M", position: "MF", category: "BCK323" },
  { firstName: "Muhammed", lastName: "anshid T", position: "MF", category: "BCK323" },
  { firstName: "Labeeb", lastName: "", position: "MF", category: "BCK325" },
  { firstName: "Midhun", lastName: "K", position: "MF", category: "BCK325" },
  { firstName: "Sachin", lastName: "VK", position: "MF", category: "BCR70" },
  { firstName: "Irshad", lastName: "KM", position: "MF", category: "BCR78" },
  { firstName: "Varun", lastName: "PC", position: "MF", category: "BCR31" },
  { firstName: "Abhay", lastName: "Krishna KP", position: "MF", category: "BCR306" },
  { firstName: "Muhammed", lastName: "sinan k", position: "MF", category: "BCR70" },
  { firstName: "Kunchi", lastName: "mohamed M", position: "MF", category: "BCK215" },

  // --- FORWARDS (16) ---
  { firstName: "Muhammed", lastName: "Althaf NP", position: "FW", category: "BCK198" },
  { firstName: "Muhammed", lastName: "Savad T M", position: "FW", category: "BCK215" },
  { firstName: "Muhammed", lastName: "Sinan K", position: "FW", category: "BCK217" },
  { firstName: "Kiran", lastName: "Peter", position: "FW", category: "BCK223" },
  { firstName: "Muhammed", lastName: "Hafeef cp", position: "FW", category: "BCK307" },
  { firstName: "Ameen", lastName: "", position: "FW", category: "BCK314" },
  { firstName: "Muhammed", lastName: "Darwish", position: "FW", category: "BCK318" },
  { firstName: "Al", lastName: "Aman", position: "FW", category: "BCK318" },
  { firstName: "Anuroop", lastName: "", position: "FW", category: "BCK323" },
  { firstName: "Thwalhath", lastName: "kp", position: "FW", category: "BCK323" },
  { firstName: "Hamzath", lastName: "", position: "FW", category: "BCK325" },
  { firstName: "Thoha", lastName: "Murshid Alam T M", position: "FW", category: "BCK325" },
  { firstName: "Hathim", lastName: "Mohammed", position: "FW", category: "BCR313" },
  { firstName: "Muhammed", lastName: "Dilshad MP", position: "FW", category: "BCR72" },
  { firstName: "Muhammed", lastName: "Sinan Pc", position: "FW", category: "BCR324" },
  { firstName: "Akhil", lastName: "", position: "FW", category: "BCK325" }
];

const categories = ['A', 'A', 'B', 'B', 'B', 'C', 'C', 'C', 'C', 'D', 'D', 'emerging'];

let playerCount = 0;

for (let p = 0; p < playerData.length; p++) {
  const player = playerData[p];

  const dob = new Date();
  dob.setFullYear(dob.getFullYear() - (18 + Math.floor(Math.random() * 15)));

  await PlayerModel.create({
    tournamentId: tournament._id,
    associationId: association._id,
    firstName: player.firstName,
    lastName: player.lastName,
    dateOfBirth: dob,
    age: new Date().getFullYear() - dob.getFullYear(),
    position: player.position,
    category: player.category,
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
    email: 'player@noxphere.com',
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
  logger.info('Super Admin: admin@noxphere.com / BCK@123');
  logger.info('Association: association@noxphere.com / Assoc@123456');
  logger.info('Manager 1: manager1@noxphere.com / Manager@123456');
  logger.info('Manager 2: manager2@noxphere.com / Manager@123456');
  logger.info('Player: player@noxphere.com / Player@123456');
  logger.info('====================\n');

  await mongoose.disconnect();
  logger.info('Disconnected from MongoDB');
}

seed().catch((err) => {
  logger.error('Seed failed:', err);
  process.exit(1);
});
