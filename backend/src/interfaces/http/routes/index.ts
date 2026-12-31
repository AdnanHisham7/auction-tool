import { Router } from 'express';
import multer from 'multer';
import { z } from 'zod';
import { AuthController } from '../controllers/auth.controller';
import { TournamentController } from '../controllers/tournament.controller';
import { authenticate, authorize, AuthRequest } from '../middlewares/auth.middleware';
import { checkSubscriptionActive, requireTournamentPortal, requireAuctionPortal } from '../middlewares/subscription.middleware';
import { multerOptions } from '../../../infrastructure/media/cloudinary.service';
import { EnquiryService } from '../../../application/services/enquiry.service';
import { PricingService } from '../../../application/services/pricing.service';
import { SubscriptionService } from '../../../application/services/subscription.service';
import { AdminStatsService } from '../../../application/services/admin.stats.service';
import { FixtureService } from '../../../application/services/fixture.service';
import { StatsService } from '../../../application/services/stats.service';
import { TournamentService } from '../../../application/services/tournament.service';
import { PlayerService } from '../../../application/services/player.service';
import { AuctionService } from '../../../application/services/auction.service';
import { AuctionPortalService } from '../../../application/services/auctionPortal.service';
import { AuctionModel } from '../../../infrastructure/database/models/Auction.model';
import { TeamModel } from '../../../infrastructure/database/models/Match.model';
import { PlayerModel } from '../../../infrastructure/database/models/Player.model';
import { sendSuccess, sendCreated, sendPaginated, sendError } from '../../../utils/response';
import { assertObjectId, clampPagination, isValidObjectId, validateBody } from '../../../utils/validation';
import {
  PLAYER_POSITIONS,
  PLAYER_CATEGORIES,
  AUCTION_ELIGIBILITIES,
} from '../../../domain/entities/Player';

const upload = multer({
  storage: multer.memoryStorage(),
  ...multerOptions,
});

const assocScope = (req: AuthRequest): string | undefined =>
  req.user?.role === 'super_admin' ? undefined : req.user?.associationId;

// ─── Shared Zod Schemas ──────────────────────────────────────────────────────
const enquiryCreateSchema = z
  .object({
    name: z.string().min(2).max(120).trim(),
    email: z.string().email(),
    phone: z.string().max(30).trim().optional(),
    organisation: z.string().max(150).trim().optional(),
    portalType: z.enum(['tournament', 'auction', 'auction_tournament']),
    message: z.string().min(5).max(2000).trim(),
  })
  .strict();

const enquiryUpdateSchema = z
  .object({
    status: z.enum(['new', 'reviewed', 'converted', 'rejected']).optional(),
    adminNotes: z.string().max(2000).optional(),
  })
  .strict();

const playerRegisterSchema = z
  .object({
    tournamentId: z.string().refine(isValidObjectId, 'Invalid tournamentId').optional(),
    teamId: z.string().refine(isValidObjectId, 'Invalid teamId').optional(),
    firstName: z.string().min(1).max(80).trim(),
    lastName: z.string().max(80).trim().optional(),
    dateOfBirth: z.string().min(1),
    position: z.enum(PLAYER_POSITIONS as [string, ...string[]]),
    secondaryPositions: z.array(z.string()).optional(),
    category: z.enum(PLAYER_CATEGORIES as [string, ...string[]]).optional(),
    jerseyNumber: z.coerce.number().int().min(0).max(999).optional(),
    basePrice: z.coerce.number().min(0).optional(),
    nationality: z.string().max(80).trim().optional(),
    bio: z.string().max(1000).trim().optional(),
    email: z.string().email().optional(),
    skills: z
      .object({
        pace: z.number().min(0).max(100).optional(),
        shooting: z.number().min(0).max(100).optional(),
        passing: z.number().min(0).max(100).optional(),
        dribbling: z.number().min(0).max(100).optional(),
        defending: z.number().min(0).max(100).optional(),
        physical: z.number().min(0).max(100).optional(),
        overall: z.number().min(0).max(100),
      })
      .optional(),
  })
  .strict();

const bidSchema = z.object({
  amount: z.coerce.number().int().min(0),
});

const portalTeamSchema = z
  .object({
    managerName: z.string().min(1).max(120).trim(),
    managerEmail: z.string().email(),
    teamName: z.string().min(1).max(120).trim(),
    budget: z.coerce.number().positive(),
  })
  .strict();

const portalPlayerSchema = z
  .object({
    firstName: z.string().min(1).max(80).trim(),
    lastName: z.string().max(80).trim().optional(),
    dateOfBirth: z.string().min(1),
    position: z.enum(PLAYER_POSITIONS as [string, ...string[]]),
    category: z.enum(PLAYER_CATEGORIES as [string, ...string[]]).optional(),
    nationality: z.string().max(80).trim().optional(),
    jerseyNumber: z.coerce.number().int().min(0).max(999).optional(),
    basePrice: z.coerce.number().min(0).optional(),
    bio: z.string().max(1000).trim().optional(),
    skills: z.record(z.any()).optional(),
  })
  .strict();

// ---- Auth Routes ----
export const authRouter = Router();
authRouter.post('/login', AuthController.login);
authRouter.post('/register', AuthController.register);
authRouter.post('/refresh', AuthController.refreshToken);
authRouter.post('/logout', authenticate, AuthController.logout);
authRouter.get('/verify-email/:token', AuthController.verifyEmail);
authRouter.post('/forgot-password', AuthController.forgotPassword);
authRouter.post('/reset-password', AuthController.resetPassword);
authRouter.post('/change-password', authenticate, AuthController.changePassword);
authRouter.get('/me', authenticate, AuthController.me);
authRouter.patch('/me', authenticate, AuthController.updateMe);
authRouter.post('/avatar', authenticate, upload.single('file'), AuthController.uploadAvatar);

// ---- Enquiry Routes ----
export const enquiryRouter = Router();

enquiryRouter.post('/', validateBody(enquiryCreateSchema), async (req, res, next) => {
  try {
    const enquiry = await EnquiryService.create(req.body);
    sendCreated(res, enquiry, 'Enquiry submitted successfully');
  } catch (err) {
    next(err);
  }
});

enquiryRouter.get('/', authenticate, authorize('super_admin'), async (req, res, next) => {
  try {
    const { enquiries, total, page, limit } = await EnquiryService.list({
      status: req.query.status as string,
      portalType: req.query.portalType as string,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    });
    sendPaginated(res, enquiries, total, page, limit);
  } catch (err) {
    next(err);
  }
});

enquiryRouter.get('/:id', authenticate, authorize('super_admin'), async (req, res, next) => {
  try {
    const enquiry = await EnquiryService.getById(req.params.id);
    sendSuccess(res, enquiry);
  } catch (err) {
    next(err);
  }
});

enquiryRouter.patch(
  '/:id',
  authenticate,
  authorize('super_admin'),
  validateBody(enquiryUpdateSchema),
  async (req, res, next) => {
    try {
      const enquiry = await EnquiryService.update(req.params.id, req.body);
      sendSuccess(res, enquiry, 'Enquiry updated');
    } catch (err) {
      next(err);
    }
  }
);

enquiryRouter.post('/:id/convert', authenticate, authorize('super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const result = await EnquiryService.convertToAssociation(
      req.params.id,
      req.user!.userId,
      req.body
    );
    sendCreated(res, result, 'Lead converted to association');
  } catch (err) {
    next(err);
  }
});

// ---- Pricing Routes ----
export const pricingRouter = Router();

pricingRouter.get('/public', async (_req, res, next) => {
  try {
    const configs = await PricingService.listPublic();
    sendSuccess(res, configs);
  } catch (err) {
    next(err);
  }
});

pricingRouter.get('/', authenticate, authorize('super_admin'), async (_req, res, next) => {
  try {
    const configs = await PricingService.listAll();
    sendSuccess(res, configs);
  } catch (err) {
    next(err);
  }
});

pricingRouter.put('/:portalType/:cycle', authenticate, authorize('super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const config = await PricingService.upsert(
      req.params.portalType as any,
      req.params.cycle as any,
      {
        amount: Number(req.body.amount),
        currency: req.body.currency,
        description: req.body.description,
        isActive: req.body.isActive,
        updatedBy: req.user!.userId,
      }
    );
    sendSuccess(res, config, 'Pricing updated');
  } catch (err) {
    next(err);
  }
});

// ---- Subscription Routes ----
export const subscriptionRouter = Router();
subscriptionRouter.use(authenticate);

subscriptionRouter.get('/', authorize('super_admin'), async (req, res, next) => {
  try {
    const { subscriptions, total, page, limit } = await SubscriptionService.listAll(
      Number(req.query.page) || 1,
      Number(req.query.limit) || 20
    );
    sendPaginated(res, subscriptions, total, page, limit);
  } catch (err) {
    next(err);
  }
});

subscriptionRouter.get('/:id', authorize('super_admin', 'association'), async (req: AuthRequest, res, next) => {
  try {
    const sub = await SubscriptionService.getById(req.params.id, req.user);
    sendSuccess(res, sub);
  } catch (err) {
    next(err);
  }
});

subscriptionRouter.post('/:id/mark-paid', authorize('super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const sub = await SubscriptionService.markPeriodPaid(
      req.params.id,
      Number(req.body.periodIndex),
      {
        paymentDate: req.body.paymentDate ? new Date(req.body.paymentDate) : new Date(),
        paymentReference: req.body.paymentReference,
        notes: req.body.notes,
        markedPaidBy: req.user!.userId,
      }
    );
    sendSuccess(res, sub, 'Period marked as paid');
  } catch (err) {
    next(err);
  }
});

subscriptionRouter.post('/:id/add-period', authorize('super_admin'), async (req, res, next) => {
  try {
    const sub = await SubscriptionService.addNextPeriod(req.params.id);
    sendSuccess(res, sub, 'Next period added');
  } catch (err) {
    next(err);
  }
});

subscriptionRouter.patch('/:id', authorize('super_admin'), async (req, res, next) => {
  try {
    const sub = await SubscriptionService.update(req.params.id, {
      cycle: req.body.cycle,
      notes: req.body.notes,
      status: req.body.status,
    });
    sendSuccess(res, sub, 'Subscription updated');
  } catch (err) {
    next(err);
  }
});

// ---- Admin Stats Routes ----
export const adminRouter = Router();
adminRouter.use(authenticate);
adminRouter.get('/stats', authorize('super_admin'), async (_req, res, next) => {
  try {
    const stats = await AdminStatsService.getDashboardStats();
    sendSuccess(res, stats);
  } catch (err) {
    next(err);
  }
});

// ---- Tournament Routes ----
export const tournamentRouter = Router();

tournamentRouter.get('/public', TournamentController.listPublic);
tournamentRouter.get('/slug/:slug', TournamentController.getBySlug);

tournamentRouter.get('/public/:slug', async (req, res, next) => {
  try {
    const tournament = await TournamentService.getTournamentBySlug(req.params.slug);
    const tid = (tournament as any)._id.toString();
    const overview = await FixtureService.getTournamentOverview(tid);
    const { tournament: _tournament, ...overviewData } = overview;

    const showStats = (tournament as any).settings?.showStats !== false;
    const [scorers, assists] = showStats
      ? await Promise.all([
          StatsService.getTopScorers(tid, 10).catch(() => []),
          StatsService.getTopAssists(tid, 10).catch(() => []),
        ])
      : [[], []];

    sendSuccess(res, { tournament, ...overviewData, scorers, assists });
  } catch (err) {
    next(err);
  }
});

tournamentRouter.post('/:id/register-team', TournamentController.registerTeam);
tournamentRouter.get('/:id/stats', authenticate, TournamentController.getStats);
tournamentRouter.get('/:id', authenticate, TournamentController.getById);

tournamentRouter.use(authenticate, checkSubscriptionActive, requireTournamentPortal);
tournamentRouter.get('/', authorize('association', 'super_admin', 'manager'), TournamentController.list);
tournamentRouter.post('/', authorize('association', 'super_admin'), TournamentController.create);
tournamentRouter.patch('/:id', authorize('association', 'super_admin'), TournamentController.update);
tournamentRouter.patch('/:id/status', authorize('association', 'super_admin'), TournamentController.updateStatus);
tournamentRouter.post('/:id/start', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const result = await TournamentService.startTournament(req.params.id, assocScope(req));
    sendSuccess(res, result, 'Tournament started');
  } catch (err) {
    next(err);
  }
});
tournamentRouter.post('/:id/close-registration', authorize('association', 'super_admin'), TournamentController.closeRegistration);
tournamentRouter.delete('/:id', authorize('association', 'super_admin'), TournamentController.delete);
tournamentRouter.post('/:id/banner', authorize('association', 'super_admin'), upload.single('file'), TournamentController.uploadBanner);
tournamentRouter.post('/:id/logo', authorize('association', 'super_admin'), upload.single('file'), TournamentController.uploadLogo);
tournamentRouter.post('/:id/trophy', authorize('association', 'super_admin'), upload.single('file'), TournamentController.uploadTrophy);
tournamentRouter.post('/:id/register-team-inhand', authorize('association', 'super_admin'), TournamentController.registerTeamInHand);
tournamentRouter.patch('/:id/registrations/:registrationId/approve', authorize('association', 'super_admin'), TournamentController.approveRegistration);
tournamentRouter.patch('/:id/registrations/:registrationId/reject', authorize('association', 'super_admin'), TournamentController.rejectRegistration);
tournamentRouter.patch('/:id/registrations/:registrationId/payment', authorize('association', 'super_admin'), TournamentController.markPaymentReceived);

// ---- Player Routes ----
export const playerRouter = Router();

playerRouter.get('/verify/:registrationNumber', async (req, res, next) => {
  try {
    const player = await PlayerService.getPlayerByRegistrationNumber(req.params.registrationNumber);
    sendSuccess(res, player);
  } catch (err) {
    next(err);
  }
});

playerRouter.post('/qr-register/:slug', validateBody(playerRegisterSchema), async (req, res, next) => {
  try {
    const player = await PlayerService.registerViaQR(req.params.slug, req.body);
    sendCreated(
      res,
      {
        registrationNumber: player.registrationNumber,
        registrationStatus: player.registrationStatus,
        firstName: player.firstName,
        lastName: player.lastName,
      },
      'Registration submitted for review'
    );
  } catch (err) {
    next(err);
  }
});

playerRouter.use(authenticate, checkSubscriptionActive, requireTournamentPortal);

// Manager-specific routes (strictly scoped to own team)
playerRouter.post('/my-team', authorize('manager'), validateBody(playerRegisterSchema), async (req: AuthRequest, res, next) => {
  try {
    if (!req.body.tournamentId) {
      sendError(res, 'tournamentId is required', 400);
      return;
    }
    const player = await PlayerService.registerPlayer({
      ...req.body,
      managerId: req.user!.userId,
    });
    sendCreated(res, player, 'Player added to team');
  } catch (err) {
    next(err);
  }
});

playerRouter.get('/my-team/:tournamentId', authorize('manager'), async (req: AuthRequest, res, next) => {
  try {
    const tournamentId = assertObjectId(req.params.tournamentId, 'tournamentId');
    const team = await TeamModel.findOne({
      tournamentId,
      managerId: req.user!.userId,
      isDeleted: false,
    }).lean();
    if (!team) {
      sendError(res, 'Team not found for this manager', 404);
      return;
    }
    const players = await PlayerModel.find({ teamId: team._id, isDeleted: false }).lean();
    sendSuccess(res, { team, players });
  } catch (err) {
    next(err);
  }
});

playerRouter.get('/tournament/:tournamentId/export', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const csv = await PlayerService.exportPlayersCsv(req.params.tournamentId, assocScope(req));
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="players-${req.params.tournamentId}.csv"`);
    res.status(200).send(csv);
  } catch (err) {
    next(err);
  }
});

playerRouter.get('/tournament/:tournamentId/eligible', async (req: AuthRequest, res, next) => {
  try {
    const players = await PlayerService.getAuctionEligiblePlayers(
      req.params.tournamentId,
      assocScope(req)
    );
    sendSuccess(res, players);
  } catch (err) {
    next(err);
  }
});

playerRouter.get('/tournament/:tournamentId', async (req: AuthRequest, res, next) => {
  try {
    const { page, limit } = clampPagination(req.query.page, req.query.limit);
    const { players, total } = await PlayerService.listPlayers(
      req.params.tournamentId,
      {
        position: req.query.position as string,
        category: req.query.category as string,
        auctionEligibility: req.query.auctionEligibility as string,
        registrationStatus: req.query.registrationStatus as string,
        search: req.query.search as string,
        minPrice: req.query.minPrice ? Number(req.query.minPrice) : undefined,
        maxPrice: req.query.maxPrice ? Number(req.query.maxPrice) : undefined,
        teamId: req.query.teamId as string,
        page,
        limit,
        sortBy: req.query.sortBy as string,
        sortOrder: req.query.sortOrder as 'asc' | 'desc',
      },
      assocScope(req)
    );
    sendPaginated(res, players, total, page, limit);
  } catch (err) {
    next(err);
  }
});

playerRouter.get('/:id', async (req: AuthRequest, res, next) => {
  try {
    const player = await PlayerService.getPlayerById(req.params.id, req.user);
    sendSuccess(res, player);
  } catch (err) {
    next(err);
  }
});

// Managers must use POST /players/my-team so team ownership is enforced
playerRouter.post('/', authorize('association', 'super_admin'), validateBody(playerRegisterSchema), async (req: AuthRequest, res, next) => {
  try {
    if (!req.body.tournamentId) {
      sendError(res, 'tournamentId is required', 400);
      return;
    }
    const player = await PlayerService.registerPlayer({
      ...req.body,
      associationId: assocScope(req),
    });
    sendCreated(res, player, 'Player registered');
  } catch (err) {
    next(err);
  }
});

playerRouter.patch('/:id', authorize('association', 'super_admin', 'manager'), async (req: AuthRequest, res, next) => {
  try {
    const managerUserId = req.user!.role === 'manager' ? req.user!.userId : undefined;
    const player = await PlayerService.updatePlayer(
      req.params.id,
      assocScope(req),
      req.body,
      managerUserId
    );
    sendSuccess(res, player, 'Player updated');
  } catch (err) {
    next(err);
  }
});

playerRouter.post(
  '/:id/photo',
  authorize('association', 'super_admin', 'manager', 'player'),
  upload.single('file'),
  async (req: AuthRequest, res, next) => {
    try {
      if (!req.file) {
        sendError(res, 'No file', 400);
        return;
      }
      const url = await PlayerService.uploadPlayerPhoto(req.params.id, req.file.buffer, req.user!);
      sendSuccess(res, { url }, 'Photo uploaded');
    } catch (err) {
      next(err);
    }
  }
);

playerRouter.patch('/:id/eligibility', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const eligibility = z.enum(AUCTION_ELIGIBILITIES as [string, ...string[]]).parse(req.body.eligibility);
    const player = await PlayerService.updateAuctionEligibility(
      req.params.id,
      assocScope(req),
      eligibility
    );
    sendSuccess(res, player, 'Eligibility updated');
  } catch (err) {
    next(err);
  }
});

playerRouter.patch('/:id/registration-status', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const registrationStatus = z
      .enum(['approved', 'pending', 'rejected'])
      .parse(req.body.registrationStatus);
    const player = await PlayerService.updateRegistrationStatus(
      req.params.id,
      assocScope(req),
      registrationStatus
    );
    sendSuccess(res, player, 'Registration status updated');
  } catch (err) {
    next(err);
  }
});

playerRouter.delete('/:id', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    await PlayerService.deletePlayer(req.params.id, assocScope(req));
    sendSuccess(res, null, 'Player deleted');
  } catch (err) {
    next(err);
  }
});

// ---- Auction Routes ----
export const auctionRouter = Router();
auctionRouter.use(authenticate, checkSubscriptionActive, requireTournamentPortal, requireAuctionPortal);

auctionRouter.post('/', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const auction = await AuctionService.createAuction(
      req.body.tournamentId,
      assocScope(req),
      req.body
    );
    sendCreated(res, auction, 'Auction created');
  } catch (err) {
    next(err);
  }
});

auctionRouter.get('/tournament/:tournamentId', async (req: AuthRequest, res, next) => {
  try {
    const tournamentId = assertObjectId(req.params.tournamentId, 'tournamentId');
    const filter: any = { tournamentId, isDeleted: false };
    if (req.user!.role !== 'super_admin' && req.user!.associationId) {
      filter.associationId = req.user!.associationId;
    }
    const auction = await AuctionModel.findOne(filter)
      .sort({ createdAt: -1 })
      .populate('playerSlots.playerId', 'firstName lastName position category basePrice photo skills jerseyNumber')
      .populate('managerWallets.managerId', 'firstName lastName avatar')
      .populate('managerWallets.teamId', 'name shortName primaryColor logo')
      .lean();
    if (!auction) {
      sendError(res, 'No auction for this tournament', 404);
      return;
    }
    sendSuccess(res, auction);
  } catch (err) {
    next(err);
  }
});

auctionRouter.get('/:id/results', async (req: AuthRequest, res, next) => {
  try {
    const results = await AuctionService.getAuctionResults(req.params.id, req.user);
    sendSuccess(res, results);
  } catch (err) {
    next(err);
  }
});

auctionRouter.get('/:id/bids', async (req: AuthRequest, res, next) => {
  try {
    const bids = await AuctionService.getAuctionBidHistory(
      req.params.id,
      req.query.playerId as string | undefined,
      req.user
    );
    sendSuccess(res, bids);
  } catch (err) {
    next(err);
  }
});

auctionRouter.get('/:id', async (req: AuthRequest, res, next) => {
  try {
    const auction = await AuctionService.getAuction(req.params.id, req.user);
    sendSuccess(res, auction);
  } catch (err) {
    next(err);
  }
});

auctionRouter.patch('/:id/config', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const auction = await AuctionService.updateAuctionConfig(req.params.id, assocScope(req), req.body);
    sendSuccess(res, auction, 'Auction config updated');
  } catch (err) {
    next(err);
  }
});

auctionRouter.post('/:id/players', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const auction = await AuctionService.addPlayersToAuction(
      req.params.id,
      assocScope(req),
      req.body.playerIds || []
    );
    sendSuccess(res, auction, 'Players added to auction');
  } catch (err) {
    next(err);
  }
});

auctionRouter.post('/:id/managers', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const auction = await AuctionService.setupManagerWallets(
      req.params.id,
      assocScope(req),
      req.body.managers || []
    );
    sendSuccess(res, auction, 'Manager wallets configured');
  } catch (err) {
    next(err);
  }
});

auctionRouter.post('/:id/start', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const auction = await AuctionService.startAuction(
      req.params.id,
      assocScope(req),
      req.user!.userId
    );
    sendSuccess(res, auction, 'Auction started');
  } catch (err) {
    next(err);
  }
});

auctionRouter.post('/:id/pause', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const auction = await AuctionService.pauseAuction(req.params.id, assocScope(req));
    sendSuccess(res, auction, 'Auction paused');
  } catch (err) {
    next(err);
  }
});

auctionRouter.post('/:id/resume', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const auction = await AuctionService.resumeAuction(req.params.id, assocScope(req));
    sendSuccess(res, auction, 'Auction resumed');
  } catch (err) {
    next(err);
  }
});

auctionRouter.post('/:id/restart', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const auction = await AuctionService.restartAuction(req.params.id, assocScope(req));
    sendSuccess(res, auction, 'Auction restarted');
  } catch (err) {
    next(err);
  }
});

auctionRouter.post('/:id/bid', authorize('manager'), validateBody(bidSchema), async (req: AuthRequest, res, next) => {
  try {
    const result = await AuctionService.placeBid(req.params.id, req.user!.userId, req.body.amount);
    sendSuccess(res, result, 'Bid placed');
  } catch (err) {
    next(err);
  }
});

auctionRouter.post('/:id/skip', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const auction = await AuctionService.skipPlayer(req.params.id, assocScope(req), req.body?.reason);
    sendSuccess(res, auction, 'Player skipped');
  } catch (err) {
    next(err);
  }
});

auctionRouter.post('/:id/advance', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    await AuctionService.advanceToNextPlayer(req.params.id);
    const auction = await AuctionService.getAuction(req.params.id, req.user);
    sendSuccess(res, auction, 'Advanced to next player');
  } catch (err) {
    next(err);
  }
});

auctionRouter.post('/:id/end', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const result = await AuctionService.forceEndAuction(req.params.id, assocScope(req));
    sendSuccess(res, result, 'Auction ended');
  } catch (err) {
    next(err);
  }
});

auctionRouter.post('/:id/withdraw/:playerId', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    await AuctionService.withdrawPlayer(req.params.id, req.params.playerId, assocScope(req));
    sendSuccess(res, null, 'Player withdrawn');
  } catch (err) {
    next(err);
  }
});

auctionRouter.post('/:id/convert-to-tournament', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const result = await AuctionService.convertToTournament(
      req.params.id,
      assocScope(req),
      req.user!.role
    );
    sendSuccess(res, result, result.message);
  } catch (err) {
    next(err);
  }
});

// ---- Fixture Routes ----
export const fixtureRouter = Router();

fixtureRouter.get('/tournament/:tournamentId', async (req, res, next) => {
  try {
    const { page, limit } = clampPagination(req.query.page, req.query.limit, 50, 500);
    const matches = await FixtureService.getFixtures(req.params.tournamentId, {
      stage: req.query.stage as string,
      status: req.query.status as string,
      teamId: req.query.teamId as string,
      groupId: req.query.groupId as string,
      matchday: req.query.matchday ? Number(req.query.matchday) : undefined,
      page,
      limit,
    });
    sendSuccess(res, matches);
  } catch (err) {
    next(err);
  }
});

fixtureRouter.get('/tournament/:tournamentId/standings', async (req, res, next) => {
  try {
    const standings = await FixtureService.getStandings(
      req.params.tournamentId,
      req.query.groupId as string
    );
    sendSuccess(res, standings);
  } catch (err) {
    next(err);
  }
});

fixtureRouter.get('/tournament/:tournamentId/overview', async (req, res, next) => {
  try {
    const overview = await FixtureService.getTournamentOverview(req.params.tournamentId);
    sendSuccess(res, overview);
  } catch (err) {
    next(err);
  }
});

fixtureRouter.get('/:id/players', async (req, res, next) => {
  try {
    const data = await FixtureService.getPlayersForMatch(req.params.id);
    sendSuccess(res, data);
  } catch (err) {
    next(err);
  }
});

// Public match details (pitch lineups, events, players, tournament branding)
fixtureRouter.get('/:id/detail', async (req, res, next) => {
  try {
    const data = await FixtureService.getMatchDetail(req.params.id);
    sendSuccess(res, data);
  } catch (err) {
    next(err);
  }
});

fixtureRouter.use(authenticate, checkSubscriptionActive, requireTournamentPortal);

fixtureRouter.put('/:id/lineup', authorize('manager', 'association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const { side, formation, slots } = req.body || {};
    const result = await FixtureService.updateMatchLineup(
      req.params.id,
      req.user!,
      side,
      { formation, slots }
    );
    sendSuccess(res, result, 'Lineup updated');
  } catch (err) {
    next(err);
  }
});

fixtureRouter.post('/generate/group-stage', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const matches = await FixtureService.generateGroupStageFixtures({
      tournamentId: req.body.tournamentId,
      associationId: assocScope(req),
      startDate: new Date(req.body.startDate),
      defaultVenue: req.body.defaultVenue,
      matchTimeSlots: req.body.matchTimeSlots,
      force: Boolean(req.body.force),
    });
    sendCreated(res, matches, `${matches.length} fixtures generated`);
  } catch (err) {
    next(err);
  }
});

fixtureRouter.post('/generate/league', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const matches = await FixtureService.generateLeagueFixtures({
      tournamentId: req.body.tournamentId,
      associationId: assocScope(req),
      startDate: new Date(req.body.startDate),
      defaultVenue: req.body.defaultVenue,
      matchTimeSlots: req.body.matchTimeSlots,
      force: Boolean(req.body.force),
    });
    sendCreated(res, matches, `${matches.length} fixtures generated`);
  } catch (err) {
    next(err);
  }
});

fixtureRouter.post('/generate/knockout', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const matches = await FixtureService.generateKnockoutFixtures({
      tournamentId: req.body.tournamentId,
      associationId: assocScope(req),
      stage: req.body.stage,
      startDate: new Date(req.body.startDate),
      defaultVenue: req.body.defaultVenue,
      teamIds: req.body.teamIds,
      crossPairings: req.body.crossPairings,
      force: Boolean(req.body.force),
    });
    sendCreated(res, matches, `${matches.length} knockout fixtures generated`);
  } catch (err) {
    next(err);
  }
});

fixtureRouter.post('/generate/tbd', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const matches = await FixtureService.generateTBDKnockout({
      tournamentId: req.body.tournamentId,
      associationId: assocScope(req),
      stage: req.body.stage,
      startDate: new Date(req.body.startDate),
      defaultVenue: req.body.defaultVenue,
      slots: req.body.slots,
    });
    sendCreated(res, matches, `${matches.length} TBD fixtures created`);
  } catch (err) {
    next(err);
  }
});

fixtureRouter.post('/tournament/:tournamentId/resolve-tbd', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const stage: string | undefined = req.body.stage || undefined;
    const resolved = await FixtureService.resolveTBDMatches(
      req.params.tournamentId,
      assocScope(req),
      stage
    );
    const label = stage ? stage.replace(/_/g, ' ') : 'TBD';
    sendSuccess(res, resolved, `${resolved.length} ${label} match(es) resolved`);
  } catch (err) {
    next(err);
  }
});

fixtureRouter.patch('/:id/result', authorize('association', 'super_admin', 'scorer'), async (req: AuthRequest, res, next) => {
  try {
    const match = await FixtureService.updateMatchResult(req.params.id, assocScope(req), req.body);
    sendSuccess(res, match, 'Result updated');
  } catch (err) {
    next(err);
  }
});

fixtureRouter.post('/:id/events', authorize('association', 'super_admin', 'scorer'), async (req: AuthRequest, res, next) => {
  try {
    const match = await FixtureService.addMatchEvent(req.params.id, assocScope(req), req.body);
    sendSuccess(res, match, 'Event added');
  } catch (err) {
    next(err);
  }
});

fixtureRouter.patch('/:id/events/:eventId', authorize('association', 'super_admin', 'scorer'), async (req: AuthRequest, res, next) => {
  try {
    const match = await FixtureService.editMatchEvent(
      req.params.id,
      assocScope(req),
      req.params.eventId,
      req.body
    );
    sendSuccess(res, match, 'Event updated');
  } catch (err) {
    next(err);
  }
});

fixtureRouter.delete('/:id/events/:eventId', authorize('association', 'super_admin', 'scorer'), async (req: AuthRequest, res, next) => {
  try {
    const match = await FixtureService.deleteMatchEvent(
      req.params.id,
      assocScope(req),
      req.params.eventId
    );
    sendSuccess(res, match, 'Event deleted');
  } catch (err) {
    next(err);
  }
});

fixtureRouter.patch('/:id/complete', authorize('association', 'super_admin', 'scorer'), async (req: AuthRequest, res, next) => {
  try {
    const match = await FixtureService.completeMatch(req.params.id, assocScope(req), req.body);
    sendSuccess(res, match, 'Match completed');
  } catch (err) {
    next(err);
  }
});

fixtureRouter.patch('/:id/live', authorize('association', 'super_admin', 'scorer'), async (req: AuthRequest, res, next) => {
  try {
    const match = await FixtureService.setMatchLive(req.params.id, assocScope(req));
    sendSuccess(res, match, 'Match set to live');
  } catch (err) {
    next(err);
  }
});

fixtureRouter.patch('/:id/reschedule', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const match = await FixtureService.rescheduleMatch(
      req.params.id,
      assocScope(req),
      new Date(req.body.newDate),
      req.body.reason
    );
    sendSuccess(res, match, 'Match rescheduled');
  } catch (err) {
    next(err);
  }
});

// ---- Stats Routes ----
export const statsRouter = Router();

statsRouter.get('/tournament/:tournamentId/scorers', async (req, res, next) => {
  try {
    const data = await StatsService.getTopScorers(
      req.params.tournamentId,
      Number(req.query.limit) || 10
    );
    sendSuccess(res, data);
  } catch (err) {
    next(err);
  }
});

statsRouter.get('/tournament/:tournamentId/assists', async (req, res, next) => {
  try {
    const data = await StatsService.getTopAssists(
      req.params.tournamentId,
      Number(req.query.limit) || 10
    );
    sendSuccess(res, data);
  } catch (err) {
    next(err);
  }
});

statsRouter.get('/tournament/:tournamentId/cards', async (req, res, next) => {
  try {
    const cardType = z
      .enum(['yellow_card', 'red_card', 'yellow_red_card'])
      .parse(req.query.type || 'yellow_card');
    const data = await StatsService.getMostCards(
      req.params.tournamentId,
      cardType,
      Number(req.query.limit) || 10
    );
    sendSuccess(res, data);
  } catch (err) {
    next(err);
  }
});

statsRouter.get('/tournament/:tournamentId/awards', async (req, res, next) => {
  try {
    const awards = await StatsService.getTournamentAwards(req.params.tournamentId);
    sendSuccess(res, awards);
  } catch (err) {
    next(err);
  }
});

statsRouter.get('/tournament/:tournamentId/overview', async (req, res, next) => {
  try {
    const overview = await StatsService.getTournamentOverview(req.params.tournamentId);
    sendSuccess(res, overview);
  } catch (err) {
    next(err);
  }
});

statsRouter.get('/player/:playerId/tournament/:tournamentId', async (req, res, next) => {
  try {
    const stats = await StatsService.getPlayerStats(req.params.playerId, req.params.tournamentId);
    sendSuccess(res, stats);
  } catch (err) {
    next(err);
  }
});

statsRouter.get('/team/:teamId', async (req, res, next) => {
  try {
    const stats = await StatsService.getTeamStats(req.params.teamId);
    sendSuccess(res, stats);
  } catch (err) {
    next(err);
  }
});

// ---- Auction Portal Routes (standalone, no tournament required) ----
export const auctionPortalRouter = Router();

auctionPortalRouter.post('/qr-register/:roomCode', validateBody(portalPlayerSchema), async (req, res, next) => {
  try {
    const registration = await AuctionPortalService.registerPlayerViaQR(req.params.roomCode, req.body);
    sendCreated(res, registration, 'Registration submitted for review');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.use(authenticate, checkSubscriptionActive, requireAuctionPortal);

auctionPortalRouter.get('/', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const { portals, total, page, limit } = await AuctionPortalService.list(assocScope(req), {
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 10,
    });
    sendPaginated(res, portals, total, page, limit);
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.post('/', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const associationId =
      req.user!.role === 'super_admin' && req.body.associationId
        ? req.body.associationId
        : req.user!.associationId;
    if (!associationId) {
      sendError(res, 'associationId is required', 400);
      return;
    }
    const portal = await AuctionPortalService.create(associationId, req.body);
    sendCreated(res, portal, 'Auction portal created');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.get('/:id/results', async (req: AuthRequest, res, next) => {
  try {
    const results = await AuctionPortalService.getResults(req.params.id, req.user);
    sendSuccess(res, results);
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.get('/:id/bids', async (req: AuthRequest, res, next) => {
  try {
    const bids = await AuctionPortalService.getBidHistory(req.params.id, req.user);
    sendSuccess(res, bids);
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.get('/:id', async (req: AuthRequest, res, next) => {
  try {
    const portal = await AuctionPortalService.getById(req.params.id, req.user);
    sendSuccess(res, portal);
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.patch('/:id/config', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const portal = await AuctionPortalService.updateConfig(req.params.id, assocScope(req), req.body);
    sendSuccess(res, portal, 'Config updated');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.post('/:id/open-registration', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const portal = await AuctionPortalService.openRegistration(req.params.id, assocScope(req));
    sendSuccess(res, portal, 'Registration opened');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.post('/:id/teams', authorize('association', 'super_admin'), validateBody(portalTeamSchema), async (req: AuthRequest, res, next) => {
  try {
    const portal = await AuctionPortalService.addTeam(req.params.id, assocScope(req), req.body);
    sendSuccess(res, portal, 'Team added');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.delete('/:id/teams/:teamId', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const portal = await AuctionPortalService.removeTeam(req.params.id, assocScope(req), req.params.teamId);
    sendSuccess(res, portal, 'Team removed');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.post('/:id/players', authorize('association', 'super_admin'), validateBody(portalPlayerSchema), async (req: AuthRequest, res, next) => {
  try {
    const { portal } = await AuctionPortalService.addPlayer(req.params.id, assocScope(req), req.body);
    sendSuccess(res, portal, 'Player added');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.delete('/:id/players/:playerId', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const portal = await AuctionPortalService.removePlayer(req.params.id, assocScope(req), req.params.playerId);
    sendSuccess(res, portal, 'Player removed');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.patch('/:id/players/:playerId/approve', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const portal = await AuctionPortalService.approvePlayer(req.params.id, assocScope(req), req.params.playerId);
    sendSuccess(res, portal, 'Player approved');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.patch('/:id/players/:playerId/reject', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const portal = await AuctionPortalService.rejectPlayer(req.params.id, assocScope(req), req.params.playerId);
    sendSuccess(res, portal, 'Player rejected');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.post('/:id/start', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const portal = await AuctionPortalService.startAuction(
      req.params.id,
      assocScope(req),
      req.user!.userId
    );
    sendSuccess(res, portal, 'Auction started');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.post('/:id/pause', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const portal = await AuctionPortalService.pauseAuction(req.params.id, assocScope(req));
    sendSuccess(res, portal, 'Auction paused');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.post('/:id/resume', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const portal = await AuctionPortalService.resumeAuction(req.params.id, assocScope(req));
    sendSuccess(res, portal, 'Auction resumed');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.post('/:id/restart', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const portal = await AuctionPortalService.restartAuction(req.params.id, assocScope(req));
    sendSuccess(res, portal, 'Auction restarted');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.post('/:id/bid', authorize('manager'), validateBody(bidSchema), async (req: AuthRequest, res, next) => {
  try {
    const result = await AuctionPortalService.placeBid(req.params.id, req.user!.userId, req.body.amount);
    sendSuccess(res, result, 'Bid placed');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.post('/:id/skip', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const portal = await AuctionPortalService.skipPlayer(req.params.id, assocScope(req), req.body?.reason);
    sendSuccess(res, portal, 'Player skipped');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.post('/:id/advance', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    await AuctionPortalService.advanceToNextPlayer(req.params.id);
    const portal = await AuctionPortalService.getById(req.params.id, req.user);
    sendSuccess(res, portal, 'Advanced to next player');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.post('/:id/end', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const result = await AuctionPortalService.forceEndAuction(req.params.id, assocScope(req));
    sendSuccess(res, result, 'Auction ended');
  } catch (err) {
    next(err);
  }
});

auctionPortalRouter.post('/:id/convert-to-tournament', authorize('association', 'super_admin'), async (req: AuthRequest, res, next) => {
  try {
    const result = await AuctionPortalService.convertToTournament(
      req.params.id,
      assocScope(req),
      req.body,
      req.user!.role === 'super_admin'
    );
    sendSuccess(res, result, 'Auction converted to tournament successfully');
  } catch (err) {
    next(err);
  }
});
