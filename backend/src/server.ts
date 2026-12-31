import express from 'express';
import http from 'http';
import cors from 'cors';
import helmet from 'helmet';
import compression from 'compression';
import morgan from 'morgan';
import rateLimit from 'express-rate-limit';
import dotenv from 'dotenv';
import bcrypt from 'bcryptjs';

dotenv.config();

import { connectDatabase } from './config/database';
import { connectRedis } from './config/redis';
import { initSocketServer } from './infrastructure/socket/socket.server';
import { errorHandler, notFoundHandler } from './interfaces/http/middlewares/error.middleware';
import { logger } from './utils/logger';

import {
  authRouter,
  tournamentRouter,
  playerRouter,
  auctionRouter,
  fixtureRouter,
  statsRouter,
  enquiryRouter,
  pricingRouter,
  subscriptionRouter,
  adminRouter,
  auctionPortalRouter,
} from './interfaces/http/routes/index';

// Association + Team routes inline
import { Router } from 'express';
import { AssociationModel } from './infrastructure/database/models/Tournament.model';
import { TeamModel } from './infrastructure/database/models/Match.model';
import { UserModel } from './infrastructure/database/models/User.model';
import { NotificationModel } from './infrastructure/database/models/Match.model';
import { authenticate, authorize } from './interfaces/http/middlewares/auth.middleware';
import { sendSuccess, sendCreated, sendPaginated, sendError } from './utils/response';
import { MediaService } from './infrastructure/media/cloudinary.service';
import multer from 'multer';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

const associationRouter = Router();
associationRouter.use(authenticate);

// Super admin: list all associations
associationRouter.get('/', authorize('super_admin'), async (req: any, res, next) => {
  try {
    const page = Number(req.query.page) || 1;
    const limit = Number(req.query.limit) || 20;
    const skip = (page - 1) * limit;
    const filter: any = { isDeleted: false };
    if (req.query.search) {
      filter.$or = [
        { name: { $regex: req.query.search, $options: 'i' } },
        { country: { $regex: req.query.search, $options: 'i' } },
        { contactEmail: { $regex: req.query.search, $options: 'i' } },
      ];
    }
    const [associations, total] = await Promise.all([
      AssociationModel.find(filter)
        .populate('ownerId', 'firstName lastName email')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      AssociationModel.countDocuments(filter),
    ]);
    sendPaginated(res, associations, total, page, limit);
  } catch (err) { next(err); }
});

associationRouter.post('/', authorize('association', 'super_admin'), async (req: any, res, next) => {
  try {
    let slug = req.body.name?.toLowerCase().replace(/[^a-z0-9]/g, '-').replace(/-+/g, '-') + '-' + Date.now();
    const assoc = await AssociationModel.create({ ...req.body, ownerId: req.user.userId, slug });
    await UserModel.findByIdAndUpdate(req.user.userId, { associationId: assoc._id });
    sendCreated(res, assoc, 'Association created');
  } catch (err) { next(err); }
});

// Add to associationRouter or a dedicated user management endpoint
associationRouter.get('/managers/list', authorize('association', 'super_admin'), async (req: any, res, next) => {
  try {
    // Find all users registered with the 'manager' role
    const managers = await UserModel.find({ 
      role: 'manager', 
      isActive: true 
    })
    .select('firstName lastName email')
    .sort({ firstName: 1 })
    .lean();

    sendSuccess(res, managers);
  } catch (err) { next(err); }
});

associationRouter.get('/mine', async (req: any, res, next) => {
  try {
    const assoc = await AssociationModel.findOne({ ownerId: req.user.userId, isDeleted: false }).lean();
    sendSuccess(res, assoc);
  } catch (err) { next(err); }
});

associationRouter.get('/:id', async (req, res, next) => {
  try {
    const assoc = await AssociationModel.findOne({ _id: req.params.id, isDeleted: false }).lean();
    if (!assoc) { sendError(res, 'Association not found', 404); return; }
    sendSuccess(res, assoc);
  } catch (err) { next(err); }
});

associationRouter.patch('/:id', authorize('association', 'super_admin'), async (req: any, res, next) => {
  try {
    const assoc = await AssociationModel.findOneAndUpdate(
      { _id: req.params.id, ownerId: req.user.userId },
      req.body,
      { new: true }
    );
    sendSuccess(res, assoc, 'Updated');
  } catch (err) { next(err); }
});

associationRouter.post('/:id/logo', upload.single('file'), async (req: any, res, next) => {
  try {
    if (!req.file) { sendError(res, 'No file', 400); return; }
    const result = await MediaService.uploadImage(req.file.buffer, 'associations', { publicId: `assoc_logo_${req.params.id}` });
    await AssociationModel.findByIdAndUpdate(req.params.id, { logo: result.url });
    sendSuccess(res, { url: result.url });
  } catch (err) { next(err); }
});

// Team router
const teamRouter = Router();
teamRouter.use(authenticate);

teamRouter.get('/tournament/:tournamentId', async (req, res, next) => {
  try {
    const teams = await TeamModel.find({ tournamentId: req.params.tournamentId, isDeleted: false })
      .populate('managerId', 'firstName lastName avatar email')
      .sort({ 'stats.points': -1 })
      .lean();
    sendSuccess(res, teams);
  } catch (err) { next(err); }
});

teamRouter.get('/:id', async (req, res, next) => {
  try {
    const team = await TeamModel.findOne({ _id: req.params.id, isDeleted: false })
      .populate('players', 'firstName lastName position photo jerseyNumber category basePrice soldPrice skills')
      .populate('managerId', 'firstName lastName avatar email')
      .populate('captainId', 'firstName lastName')
      .lean();
    if (!team) { sendError(res, 'Team not found', 404); return; }
    sendSuccess(res, team);
  } catch (err) { next(err); }
});

teamRouter.post('/', authorize('association', 'super_admin', 'manager'), async (req: any, res, next) => {
  try {
    let managerId = req.user.userId;

    // Check if the request comes from an elevated role looking to assign/create a manager
    if (['association', 'super_admin'].includes(req.user.role)) {
      if (req.body.isNewManager && req.body.newManager) {
        const { email, firstName, lastName, phone } = req.body.newManager;

        if (!email || !firstName || !lastName) {
          return sendError(res, 'Missing required details for creating a new manager', 400);
        }

        // Check if user already exists
        const existingUser = await UserModel.findOne({ email: email.toLowerCase() });
        if (existingUser) {
          return sendError(res, 'A user account with this email already exists', 400);
        }

        // Hash default password
        const passwordHash = await bcrypt.hash('manager@123', 10);

        // Fetch or assign the associationId attached to the team's tournament configuration
        const newManagerUser = await UserModel.create({
          email: email.toLowerCase(),
          passwordHash,
          role: 'manager',
          firstName,
          lastName,
          phone,
          isActive: true,
          isEmailVerified: true, // Auto-verify setup or false depending on your notification flows
          associationId: req.body.associationId
        });

        managerId = newManagerUser._id;
      } else if (req.body.managerId) {
        // Use the picked existing manager
        managerId = req.body.managerId;
      } else {
        return sendError(res, 'Please specify an existing manager or provide new manager parameters.', 400);
      }
    }

    // Create the team with the evaluated managerId assignment
    const team = await TeamModel.create({ 
      ...req.body, 
      managerId 
    });

    sendCreated(res, team, 'Team created successfully');
  } catch (err) { next(err); }
});

teamRouter.patch('/:id', authorize('association', 'super_admin', 'manager'), async (req: any, res, next) => {
  try {
    const filter: any = { _id: req.params.id, isDeleted: false };
    if (req.user.role === 'manager') filter.managerId = req.user.userId;
    const team = await TeamModel.findOneAndUpdate(filter, req.body, { new: true });
    if (!team) { sendError(res, 'Team not found', 404); return; }
    sendSuccess(res, team, 'Team updated');
  } catch (err) { next(err); }
});

teamRouter.post('/:id/logo', upload.single('file'), async (req: any, res, next) => {
  try {
    if (!req.file) { sendError(res, 'No file', 400); return; }
    const result = await MediaService.uploadTeamLogo(req.file.buffer, req.params.id);
    await TeamModel.findByIdAndUpdate(req.params.id, { logo: result.url });
    sendSuccess(res, { url: result.url });
  } catch (err) { next(err); }
});

teamRouter.patch('/:id/confirm', authorize('association', 'super_admin'), async (req: any, res, next) => {
  try {
    const team = await TeamModel.findByIdAndUpdate(
      req.params.id,
      { isConfirmed: true },
      { new: true }
    );
    if (!team) { sendError(res, 'Team not found', 404); return; }
    sendSuccess(res, team, 'Team confirmed');
  } catch (err) { next(err); }
});

teamRouter.patch('/tournament/:tournamentId/confirm-all', authorize('association', 'super_admin'), async (req: any, res, next) => {
  try {
    await TeamModel.updateMany(
      { tournamentId: req.params.tournamentId, isDeleted: false },
      { isConfirmed: true }
    );
    sendSuccess(res, null, 'All teams confirmed');
  } catch (err) { next(err); }
});

// Notification router
const notificationRouter = Router();
notificationRouter.use(authenticate);

notificationRouter.get('/', async (req: any, res, next) => {
  try {
    const notifs = await NotificationModel.find({ recipientId: req.user.userId })
      .sort({ createdAt: -1 }).limit(50).lean();
    sendSuccess(res, notifs);
  } catch (err) { next(err); }
});

notificationRouter.patch('/:id/read', async (req: any, res, next) => {
  try {
    await NotificationModel.findOneAndUpdate(
      { _id: req.params.id, recipientId: req.user.userId },
      { isRead: true }
    );
    sendSuccess(res, null, 'Marked as read');
  } catch (err) { next(err); }
});

notificationRouter.patch('/read-all', async (req: any, res, next) => {
  try {
    await NotificationModel.updateMany({ recipientId: req.user.userId, isRead: false }, { isRead: true });
    sendSuccess(res, null, 'All marked as read');
  } catch (err) { next(err); }
});

// User management (super admin)
const userRouter = Router();
userRouter.use(authenticate, authorize('super_admin'));

userRouter.get('/', async (req, res, next) => {
  try {
    const page = Number((req.query as any).page) || 1;
    const limit = Number((req.query as any).limit) || 20;
    const skip = (page - 1) * limit;
    const filter: any = {};
    if ((req.query as any).role) filter.role = (req.query as any).role;
    if ((req.query as any).search) {
      filter.$or = [
        { firstName: { $regex: (req.query as any).search, $options: 'i' } },
        { lastName: { $regex: (req.query as any).search, $options: 'i' } },
        { email: { $regex: (req.query as any).search, $options: 'i' } },
      ];
    }
    const [users, total] = await Promise.all([
      UserModel.find(filter).select('-passwordHash -refreshTokens').sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      UserModel.countDocuments(filter),
    ]);
    sendPaginated(res, users, total, page, limit);
  } catch (err) { next(err); }
});

userRouter.patch('/:id/toggle', async (req, res, next) => {
  try {
    const user = await UserModel.findById(req.params.id);
    if (!user) { sendError(res, 'User not found', 404); return; }
    user.isActive = !user.isActive;
    await user.save();
    sendSuccess(res, { isActive: user.isActive }, `User ${user.isActive ? 'activated' : 'deactivated'}`);
  } catch (err) { next(err); }
});

// Dashboard routes
const dashboardRouter = Router();
dashboardRouter.use(authenticate);

dashboardRouter.get('/super-admin', authorize('super_admin'), async (_req, res, next) => {
  try {
    const [
      totalUsers, totalAssociations, totalTournaments, activeTournaments,
      totalPlayers, totalTeams,
    ] = await Promise.all([
      UserModel.countDocuments({ isActive: true }),
      AssociationModel.countDocuments({ isDeleted: false }),
      (await import('./infrastructure/database/models/Tournament.model')).TournamentModel.countDocuments({ isDeleted: false }),
      (await import('./infrastructure/database/models/Tournament.model')).TournamentModel.countDocuments({ status: 'ongoing', isDeleted: false }),
      (await import('./infrastructure/database/models/Player.model')).PlayerModel.countDocuments({ isDeleted: false }),
      TeamModel.countDocuments({ isDeleted: false }),
    ]);
    sendSuccess(res, { totalUsers, totalAssociations, totalTournaments, activeTournaments, totalPlayers, totalTeams });
  } catch (err) { next(err); }
});

dashboardRouter.get('/association', authorize('association', 'super_admin'), async (req: any, res, next) => {
  try {
    const assocId = req.user.associationId;
    const { TournamentModel, AssociationModel: AssocMdl } = await import('./infrastructure/database/models/Tournament.model');
    const { PlayerModel } = await import('./infrastructure/database/models/Player.model');
    const { AuctionPortalModel } = await import('./infrastructure/database/models/AuctionPortal.model');

    const association = await AssocMdl.findById(assocId).lean();
    const portalType = (association as any)?.portalType || 'tournament_only';

    const [tournamentsTotal, activeTournaments, totalPlayers, totalTeams, auctionPortalsTotal, activeAuctionPortals] = await Promise.all([
      TournamentModel.countDocuments({ associationId: assocId, isDeleted: false }),
      TournamentModel.countDocuments({ associationId: assocId, status: 'ongoing', isDeleted: false }),
      PlayerModel.countDocuments({ associationId: assocId, isDeleted: false }),
      TeamModel.countDocuments({ associationId: assocId, isDeleted: false }),
      AuctionPortalModel.countDocuments({ associationId: assocId, isDeleted: false }),
      AuctionPortalModel.countDocuments({ associationId: assocId, status: 'active', isDeleted: false }),
    ]);

    const recentTournaments = await TournamentModel.find({ associationId: assocId, isDeleted: false })
      .sort({ createdAt: -1 }).limit(5).lean();
    const recentAuctionPortals = await AuctionPortalModel.find({ associationId: assocId, isDeleted: false })
      .sort({ createdAt: -1 }).limit(5).lean();

    sendSuccess(res, {
      portalType,
      tournamentsTotal, activeTournaments,
      totalPlayers, totalTeams,
      auctionPortalsTotal, activeAuctionPortals,
      recentTournaments,
      recentAuctionPortals,
    });
  } catch (err) { next(err); }
});

dashboardRouter.get('/manager', authorize('manager'), async (req: any, res, next) => {
  try {
    const teams = await TeamModel.find({ managerId: req.user.userId, isDeleted: false })
      .populate('tournamentId', 'name status')
      .lean();
    const upcomingMatches = await (await import('./infrastructure/database/models/Match.model')).MatchModel.find({
      $or: teams.map(t => ({ $or: [{ homeTeamId: t._id }, { awayTeamId: t._id }] })),
      status: 'scheduled',
      scheduledAt: { $gte: new Date() },
    }).sort({ scheduledAt: 1 }).limit(5)
      .populate('homeTeamId', 'name shortName primaryColor')
      .populate('awayTeamId', 'name shortName primaryColor')
      .lean();
    sendSuccess(res, { teams, upcomingMatches });
  } catch (err) { next(err); }
});

dashboardRouter.get('/player', authorize('player'), async (req: any, res, next) => {
  try {
    const { PlayerModel } = await import('./infrastructure/database/models/Player.model');
    const playerRecords = await PlayerModel.find({ userId: req.user.userId, isDeleted: false })
      .populate('tournamentId', 'name status startDate')
      .populate('teamId', 'name shortName primaryColor logo')
      .lean();
    sendSuccess(res, { playerRecords });
  } catch (err) { next(err); }
});

// ===================== Express App Setup =====================

const app = express();
const httpServer = http.createServer(app);

// Security + utils
app.use(helmet({ crossOriginEmbedderPolicy: false }));
app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:5173', credentials: true }));
app.use(compression());
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

if (process.env.NODE_ENV !== 'test') {
  app.use(
    morgan(':method :url :status', {
      stream: {
        write: (msg) => process.stdout.write(msg),
      },
    })
  );
}

// Rate limiting
// const limiter = rateLimit({
//   windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS) || 900000,
//   max: Number(process.env.RATE_LIMIT_MAX) || 100,
//   standardHeaders: true,
//   legacyHeaders: false,
//   message: { success: false, message: 'Too many requests, please try again later.' },
// });

// app.use('/api/', limiter);

// Routes
app.use('/api/auth', authRouter);
app.use('/api/enquiries', enquiryRouter);
app.use('/api/pricing', pricingRouter);
app.use('/api/subscriptions', subscriptionRouter);
app.use('/api/admin', adminRouter);
app.use('/api/associations', associationRouter);
app.use('/api/tournaments', tournamentRouter);
app.use('/api/players', playerRouter);
app.use('/api/auctions', auctionRouter);
app.use('/api/fixtures', fixtureRouter);
app.use('/api/stats', statsRouter);
app.use('/api/teams', teamRouter);
app.use('/api/notifications', notificationRouter);
app.use('/api/users', userRouter);
app.use('/api/dashboard', dashboardRouter);
app.use('/api/auction-portals', auctionPortalRouter);

// Health check
app.get('/health', (_req, res) => {
  res.json({ status: 'healthy', timestamp: new Date().toISOString(), version: '1.0.0' });
});

app.use(notFoundHandler);
app.use(errorHandler);

// ===================== Server Bootstrap =====================
const PORT = Number(process.env.PORT) || 5000;

const bootstrap = async () => {
  try {
    await connectDatabase();
    await connectRedis();
    initSocketServer(httpServer);

    httpServer.listen(PORT, () => {
      logger.info(`🚀 Football System API running on port ${PORT}`);
      logger.info(`📡 Socket.IO ready`);
      logger.info(`🌍 Environment: ${process.env.NODE_ENV}`);
    });
  } catch (err) {
    logger.error('Bootstrap failed:', err);
    process.exit(1);
  }
};

bootstrap();

process.on('unhandledRejection', (err) => {
  logger.error('Unhandled Rejection:', err);
  process.exit(1);
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught Exception:', err);
  process.exit(1);
});

export { app, httpServer };
