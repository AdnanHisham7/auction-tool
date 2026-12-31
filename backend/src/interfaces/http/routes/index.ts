import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { TournamentController } from '../controllers/tournament.controller';
import { authenticate, authorize } from '../middlewares/auth.middleware';
import { checkSubscriptionActive } from '../middlewares/subscription.middleware';
import multer from 'multer';

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });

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
import { EnquiryService } from '../../../application/services/enquiry.service';
import { sendSuccess, sendCreated, sendPaginated, sendError } from '../../../utils/response';

enquiryRouter.post('/', async (req, res, next) => {
  try {
    const enquiry = await EnquiryService.create(req.body);
    sendCreated(res, enquiry, 'Enquiry submitted successfully');
  } catch (err) { next(err); }
});

enquiryRouter.get('/', authenticate, authorize('super_admin'), async (req, res, next) => {
  try {
    const { enquiries, total } = await EnquiryService.list({
      status: req.query.status as string,
      portalType: req.query.portalType as string,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
    });
    sendPaginated(res, enquiries, total, Number(req.query.page) || 1, Number(req.query.limit) || 20);
  } catch (err) { next(err); }
});

enquiryRouter.get('/:id', authenticate, authorize('super_admin'), async (req, res, next) => {
  try {
    const enquiry = await EnquiryService.getById(req.params.id);
    sendSuccess(res, enquiry);
  } catch (err) { next(err); }
});

enquiryRouter.patch('/:id', authenticate, authorize('super_admin'), async (req, res, next) => {
  try {
    const enquiry = await EnquiryService.update(req.params.id, req.body);
    sendSuccess(res, enquiry, 'Enquiry updated');
  } catch (err) { next(err); }
});

enquiryRouter.post('/:id/convert', authenticate, authorize('super_admin'), async (req, res, next) => {
  try {
    const result = await EnquiryService.convertToAssociation(
      req.params.id,
      (req as any).user.userId,
      req.body
    );
    sendCreated(res, result, 'Lead converted to association');
  } catch (err) { next(err); }
});

// ---- Pricing Routes ----
export const pricingRouter = Router();
import { PricingService } from '../../../application/services/pricing.service';

pricingRouter.get('/public', async (req, res, next) => {
  try {
    const configs = await PricingService.listPublic();
    sendSuccess(res, configs);
  } catch (err) { next(err); }
});

pricingRouter.get('/', authenticate, authorize('super_admin'), async (req, res, next) => {
  try {
    const configs = await PricingService.listAll();
    sendSuccess(res, configs);
  } catch (err) { next(err); }
});

pricingRouter.put('/:portalType/:cycle', authenticate, authorize('super_admin'), async (req, res, next) => {
  try {
    const config = await PricingService.upsert(
      req.params.portalType as any,
      req.params.cycle as any,
      { ...req.body, updatedBy: (req as any).user.userId }
    );
    sendSuccess(res, config, 'Pricing updated');
  } catch (err) { next(err); }
});

// ---- Subscription Routes ----
export const subscriptionRouter = Router();
import { SubscriptionService } from '../../../application/services/subscription.service';

subscriptionRouter.use(authenticate);

subscriptionRouter.get('/', authorize('super_admin'), async (req, res, next) => {
  try {
    const { subscriptions, total } = await SubscriptionService.listAll(
      Number(req.query.page) || 1,
      Number(req.query.limit) || 20
    );
    sendPaginated(res, subscriptions, total, Number(req.query.page) || 1, Number(req.query.limit) || 20);
  } catch (err) { next(err); }
});

subscriptionRouter.get('/:id', authorize('super_admin', 'association'), async (req, res, next) => {
  try {
    const sub = await SubscriptionService.getById(req.params.id);
    sendSuccess(res, sub);
  } catch (err) { next(err); }
});

subscriptionRouter.post('/:id/mark-paid', authorize('super_admin'), async (req, res, next) => {
  try {
    const sub = await SubscriptionService.markPeriodPaid(
      req.params.id,
      Number(req.body.periodIndex),
      {
        paymentDate: new Date(req.body.paymentDate),
        paymentReference: req.body.paymentReference,
        notes: req.body.notes,
        markedPaidBy: (req as any).user.userId,
      }
    );
    sendSuccess(res, sub, 'Period marked as paid');
  } catch (err) { next(err); }
});

subscriptionRouter.post('/:id/add-period', authorize('super_admin'), async (req, res, next) => {
  try {
    const sub = await SubscriptionService.addNextPeriod(req.params.id);
    sendSuccess(res, sub, 'Next period added');
  } catch (err) { next(err); }
});

subscriptionRouter.patch('/:id', authorize('super_admin'), async (req, res, next) => {
  try {
    const sub = await SubscriptionService.update(req.params.id, req.body);
    sendSuccess(res, sub, 'Subscription updated');
  } catch (err) { next(err); }
});

// ---- Admin Stats Routes ----
export const adminRouter = Router();
import { AdminStatsService } from '../../../application/services/admin.stats.service';

adminRouter.use(authenticate);
adminRouter.get('/stats', authorize('super_admin'), async (req, res, next) => {
  try {
    const stats = await AdminStatsService.getDashboardStats();
    sendSuccess(res, stats);
  } catch (err) { next(err); }
});

// ---- Tournament Routes ----
export const tournamentRouter = Router();

import { FixtureService } from '../../../application/services/fixture.service';
import { StatsService } from '../../../application/services/stats.service';
import { TournamentService } from '../../../application/services/tournament.service';

tournamentRouter.get('/public', TournamentController.listPublic);
tournamentRouter.get('/slug/:slug', TournamentController.getBySlug);

tournamentRouter.get('/public/:slug', async (req, res, next) => {
  try {
    const tournament = await TournamentService.getTournamentBySlug(req.params.slug);
    const overview = await FixtureService.getTournamentOverview((tournament as any)._id.toString());
    const { tournament: _tournament, ...overviewData } = overview;

    const [scorers, assists] = await Promise.all([
      StatsService.getTopScorers((tournament as any)._id.toString(), 10).catch(() => []),
      StatsService.getTopAssists((tournament as any)._id.toString(), 10).catch(() => []),
    ]);

    sendSuccess(res, { tournament, ...overviewData, scorers, assists });
  } catch (err) {
    next(err);
  }
});

tournamentRouter.post('/:id/register-team', TournamentController.registerTeam);
tournamentRouter.get('/:id/stats', authenticate, TournamentController.getStats);
tournamentRouter.get('/:id', authenticate, TournamentController.getById);

tournamentRouter.use(authenticate, checkSubscriptionActive);
tournamentRouter.get('/', authorize('association', 'super_admin', 'manager'), TournamentController.list);
tournamentRouter.post('/', authorize('association', 'super_admin'), TournamentController.create);
tournamentRouter.patch('/:id', authorize('association', 'super_admin'), TournamentController.update);
tournamentRouter.patch('/:id/status', authorize('association', 'super_admin'), TournamentController.updateStatus);
tournamentRouter.post('/:id/close-registration', authorize('association', 'super_admin'), TournamentController.closeRegistration);
tournamentRouter.delete('/:id', authorize('association', 'super_admin'), TournamentController.delete);
tournamentRouter.post('/:id/banner', authorize('association', 'super_admin'), upload.single('file'), TournamentController.uploadBanner);
tournamentRouter.post('/:id/logo', authorize('association', 'super_admin'), upload.single('file'), TournamentController.uploadLogo);
tournamentRouter.post('/:id/register-team-inhand', authorize('association', 'super_admin'), TournamentController.registerTeamInHand);
tournamentRouter.patch('/:id/registrations/:registrationId/approve', authorize('association', 'super_admin'), TournamentController.approveRegistration);
tournamentRouter.patch('/:id/registrations/:registrationId/reject', authorize('association', 'super_admin'), TournamentController.rejectRegistration);
tournamentRouter.patch('/:id/registrations/:registrationId/payment', authorize('association', 'super_admin'), TournamentController.markPaymentReceived);

// ---- Player Routes ----
export const playerRouter = Router();

import { PlayerService } from '../../../application/services/player.service';

playerRouter.get('/verify/:registrationNumber', async (req, res, next) => {
  try {
    const player = await PlayerService.getPlayerByRegistrationNumber(req.params.registrationNumber);
    sendSuccess(res, player);
  } catch (err) { next(err); }
});

playerRouter.post('/qr-register/:slug', async (req, res, next) => {
  try {
    const player = await PlayerService.registerViaQR(req.params.slug, { ...req.body, registrationStatus: 'pending' });
    sendCreated(res, player, 'Registration submitted for review');
  } catch (err) { next(err); }
});

playerRouter.use(authenticate, checkSubscriptionActive);

playerRouter.get('/tournament/:tournamentId', async (req, res, next) => {
  try {
    const { players, total } = await PlayerService.listPlayers(req.params.tournamentId, {
      position: req.query.position as string,
      category: req.query.category as string,
      auctionEligibility: req.query.auctionEligibility as string,
      search: req.query.search as string,
      minPrice: req.query.minPrice ? Number(req.query.minPrice) : undefined,
      maxPrice: req.query.maxPrice ? Number(req.query.maxPrice) : undefined,
      teamId: req.query.teamId as string,
      registrationStatus: req.query.registrationStatus as string,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
      sortBy: req.query.sortBy as string,
      sortOrder: req.query.sortOrder as 'asc' | 'desc',
    });
    sendPaginated(res, players, total, Number(req.query.page) || 1, Number(req.query.limit) || 20);
  } catch (err) { next(err); }
});

playerRouter.get('/tournament/:tournamentId/eligible', async (req, res, next) => {
  try {
    const players = await PlayerService.getAuctionEligiblePlayers(req.params.tournamentId);
    sendSuccess(res, players);
  } catch (err) { next(err); }
});

playerRouter.get('/:id', async (req, res, next) => {
  try {
    const player = await PlayerService.getPlayerById(req.params.id);
    sendSuccess(res, player);
  } catch (err) { next(err); }
});

playerRouter.post('/', authorize('association', 'super_admin', 'manager'), async (req, res, next) => {
  try {
    const player = await PlayerService.registerPlayer(req.body);
    sendCreated(res, player, 'Player registered');
  } catch (err) { next(err); }
});

playerRouter.patch('/:id', authorize('association', 'super_admin', 'manager'), async (req, res, next) => {
  try {
    const player = await PlayerService.updatePlayer(req.params.id, (req as any).user.associationId, req.body);
    sendSuccess(res, player, 'Player updated');
  } catch (err) { next(err); }
});

playerRouter.post('/:id/photo', upload.single('file'), async (req, res, next) => {
  try {
    if (!req.file) { res.status(400).json({ success: false, message: 'No file' }); return; }
    const url = await PlayerService.uploadPlayerPhoto(req.params.id, req.file.buffer);
    sendSuccess(res, { url }, 'Photo uploaded');
  } catch (err) { next(err); }
});

playerRouter.patch('/:id/eligibility', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const player = await PlayerService.updateAuctionEligibility(req.params.id, (req as any).user.associationId, req.body.eligibility);
    sendSuccess(res, player, 'Eligibility updated');
  } catch (err) { next(err); }
});

playerRouter.patch('/:id/registration-status', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const { PlayerModel } = await import('../../../infrastructure/database/models/Player.model');
    const player = await PlayerModel.findByIdAndUpdate(
      req.params.id,
      { $set: { registrationStatus: req.body.registrationStatus } },
      { new: true }
    );
    if (!player) { res.status(404).json({ success: false, message: 'Player not found' }); return; }
    sendSuccess(res, player, 'Registration status updated');
  } catch (err) { next(err); }
});

playerRouter.delete('/:id', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    await PlayerService.deletePlayer(req.params.id, (req as any).user.associationId);
    sendSuccess(res, null, 'Player deleted');
  } catch (err) { next(err); }
});

// ---- Auction Routes ----
export const auctionRouter = Router();
import { AuctionService } from '../../../application/services/auction.service';

auctionRouter.use(authenticate, checkSubscriptionActive);

auctionRouter.post('/', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const auction = await AuctionService.createAuction(req.body.tournamentId, (req as any).user.associationId, req.body);
    sendCreated(res, auction, 'Auction created');
  } catch (err) { next(err); }
});

auctionRouter.get('/tournament/:tournamentId', async (req, res, next) => {
  try {
    const AuctionModel = (await import('../../../infrastructure/database/models/Auction.model')).AuctionModel;
    const auction = await AuctionModel.findOne({ tournamentId: req.params.tournamentId })
      .populate('playerSlots.playerId', 'firstName lastName position category basePrice photo skills jerseyNumber')
      .populate('managerWallets.managerId', 'firstName lastName email avatar')
      .populate('managerWallets.teamId', 'name shortName primaryColor logo')
      .lean();
    if (!auction) { res.status(404).json({ success: false, message: 'No auction for this tournament' }); return; }
    sendSuccess(res, auction);
  } catch (err) { next(err); }
});

auctionRouter.get('/:id', async (req, res, next) => {
  try {
    const auction = await AuctionService.getAuction(req.params.id);
    sendSuccess(res, auction);
  } catch (err) { next(err); }
});

auctionRouter.get('/:id/results', async (req, res, next) => {
  try {
    const AuctionModel = (await import('../../../infrastructure/database/models/Auction.model')).AuctionModel;
    const auction = await AuctionModel.findById(req.params.id)
      .populate('playerSlots.playerId', 'firstName lastName position category basePrice photo skills jerseyNumber')
      .populate('playerSlots.soldToManagerId', 'firstName lastName email')
      .populate('playerSlots.soldToTeamId', 'name shortName primaryColor logo')
      .populate('managerWallets.managerId', 'firstName lastName email avatar')
      .populate('managerWallets.teamId', 'name shortName primaryColor logo')
      .lean();
    if (!auction) { res.status(404).json({ success: false, message: 'Auction not found' }); return; }
    sendSuccess(res, auction);
  } catch (err) { next(err); }
});

auctionRouter.patch('/:id/config', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const auction = await AuctionService.updateAuctionConfig(req.params.id, (req as any).user.associationId, req.body);
    sendSuccess(res, auction, 'Auction config updated');
  } catch (err) { next(err); }
});

auctionRouter.post('/:id/players', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const auction = await AuctionService.addPlayersToAuction(req.params.id, (req as any).user.associationId, req.body.playerIds);
    sendSuccess(res, auction, 'Players added to auction');
  } catch (err) { next(err); }
});

auctionRouter.post('/:id/managers', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const auction = await AuctionService.setupManagerWallets(req.params.id, (req as any).user.associationId, req.body.managers);
    sendSuccess(res, auction, 'Manager wallets configured');
  } catch (err) { next(err); }
});

auctionRouter.post('/:id/start', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const auction = await AuctionService.startAuction(req.params.id, (req as any).user.associationId, (req as any).user.userId);
    sendSuccess(res, auction, 'Auction started');
  } catch (err) { next(err); }
});

auctionRouter.post('/:id/convert-to-tournament', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const { AuctionModel } = await import('../../../infrastructure/database/models/Auction.model');
    const { TournamentModel, AssociationModel } = await import('../../../infrastructure/database/models/Tournament.model');
    const { PricingConfigModel } = await import('../../../infrastructure/database/models/PricingConfig.model');
    const { UserModel } = await import('../../../infrastructure/database/models/User.model');

    const auction = await AuctionModel.findById(req.params.id)
      .populate('managerWallets.teamId')
      .populate('playerSlots.playerId')
      .populate('playerSlots.soldToManagerId')
      .populate('playerSlots.soldToTeamId');

    if (!auction) { res.status(404).json({ success: false, message: 'Auction not found' }); return; }
    if (auction.status !== 'completed') { res.status(400).json({ success: false, message: 'Auction not completed' }); return; }
    if (auction.convertedTournamentId) { res.status(400).json({ success: false, message: 'Auction already converted' }); return; }

    const pricing = await PricingConfigModel.findOne({ portalType: 'auction_upgrade', cycle: 'monthly', isActive: true });
    const upgradeAmount = pricing?.amount ?? 0;

    const sourceTournament = await TournamentModel.findById(auction.tournamentId);
    if (!sourceTournament) { res.status(404).json({ success: false, message: 'Source tournament not found' }); return; }

    const tournamentSlug = `${sourceTournament.slug}-tournament-${Date.now()}`;
    const newTournament = await TournamentModel.create({
      associationId: auction.associationId,
      name: `${sourceTournament.name} Tournament`,
      slug: tournamentSlug,
      format: 'franchise_league',
      status: 'registration_closed',
      registrationDeadline: new Date(),
      startDate: new Date(),
      endDate: new Date(Date.now() + 90 * 24 * 60 * 60 * 1000),
      maxTeams: auction.managerWallets.length,
      squadRules: { minPlayers: 11, maxPlayers: 25 },
      settings: { publicRegistration: false, showStandings: true, allowInHandPayment: false, requirePaymentBeforeApproval: false },
    });

    await AuctionModel.findByIdAndUpdate(req.params.id, { convertedTournamentId: newTournament._id });

    await AssociationModel.findByIdAndUpdate(auction.associationId, { portalType: 'auction_tournament' });

    const assocUser = await UserModel.findOne({ associationId: auction.associationId, role: 'association' });
    if (assocUser) {
      const { SubscriptionModel } = await import('../../../infrastructure/database/models/Subscription.model');
      await SubscriptionModel.findOneAndUpdate(
        { associationId: auction.associationId },
        { $set: { portalType: 'auction_tournament' } }
      );
    }

    sendSuccess(res, { tournament: newTournament, upgradeAmount, paymentReference: req.body.paymentReference }, 'Auction converted to tournament');
  } catch (err) { next(err); }
});

// ---- Fixture Routes ----
export const fixtureRouter = Router();

fixtureRouter.get('/tournament/:tournamentId', async (req, res, next) => {
  try {
    const matches = await FixtureService.getFixtures(req.params.tournamentId, {
      stage: req.query.stage as string,
      status: req.query.status as string,
      teamId: req.query.teamId as string,
      groupId: req.query.groupId as string,
    });
    console.log(matches)
    sendSuccess(res, matches);
  } catch (err) { next(err); }
});

fixtureRouter.get('/tournament/:tournamentId/standings', async (req, res, next) => {
  try {
    const standings = await FixtureService.getStandings(req.params.tournamentId, req.query.groupId as string);
    sendSuccess(res, standings);
  } catch (err) { next(err); }
});

fixtureRouter.get('/tournament/:tournamentId/overview', async (req, res, next) => {
  try {
    const overview = await FixtureService.getTournamentOverview(req.params.tournamentId);
    sendSuccess(res, overview);
  } catch (err) { next(err); }
});

fixtureRouter.get('/:id/players', async (req, res, next) => {
  try {
    const data = await FixtureService.getPlayersForMatch(req.params.id);
    sendSuccess(res, data);
  } catch (err) { next(err); }
});

fixtureRouter.use(authenticate, checkSubscriptionActive);

fixtureRouter.post('/generate/group-stage', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const matches = await FixtureService.generateGroupStageFixtures({
      tournamentId: req.body.tournamentId,
      associationId: (req as any).user.associationId,
      startDate: new Date(req.body.startDate),
      defaultVenue: req.body.defaultVenue,
      matchTimeSlots: req.body.matchTimeSlots,
    });
    sendCreated(res, matches, `${matches.length} fixtures generated`);
  } catch (err) { next(err); }
});

fixtureRouter.post('/generate/league', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const matches = await FixtureService.generateLeagueFixtures({
      tournamentId: req.body.tournamentId,
      associationId: (req as any).user.associationId,
      startDate: new Date(req.body.startDate),
      defaultVenue: req.body.defaultVenue,
    });
    sendCreated(res, matches, `${matches.length} fixtures generated`);
  } catch (err) { next(err); }
});

fixtureRouter.post('/generate/knockout', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const matches = await FixtureService.generateKnockoutFixtures({
      tournamentId: req.body.tournamentId,
      associationId: (req as any).user.associationId,
      stage: req.body.stage,
      startDate: new Date(req.body.startDate),
      defaultVenue: req.body.defaultVenue,
      teamIds: req.body.teamIds,
      crossPairings: req.body.crossPairings,
    });
    sendCreated(res, matches, `${matches.length} knockout fixtures generated`);
  } catch (err) { next(err); }
});

fixtureRouter.post('/generate/tbd', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const matches = await FixtureService.generateTBDKnockout({
      tournamentId: req.body.tournamentId,
      associationId: (req as any).user.associationId,
      stage: req.body.stage,
      startDate: new Date(req.body.startDate),
      defaultVenue: req.body.defaultVenue,
      slots: req.body.slots,
    });
    sendCreated(res, matches, `${matches.length} TBD fixtures created`);
  } catch (err) { next(err); }
});

fixtureRouter.post('/tournament/:tournamentId/resolve-tbd', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const stage: string | undefined = req.body.stage || undefined;
    const resolved = await FixtureService.resolveTBDMatches(
      req.params.tournamentId,
      (req as any).user.associationId,
      stage
    );
    const label = stage ? stage.replace(/_/g, ' ') : 'TBD';
    sendSuccess(res, resolved, `${resolved.length} ${label} match(es) resolved`);
  } catch (err) { next(err); }
});

fixtureRouter.patch('/:id/result', authorize('association', 'super_admin', 'scorer'), async (req, res, next) => {
  try {
    const match = await FixtureService.updateMatchResult(req.params.id, (req as any).user.associationId, req.body);
    sendSuccess(res, match, 'Result updated');
  } catch (err) { next(err); }
});

fixtureRouter.post('/:id/events', authorize('association', 'super_admin', 'scorer'), async (req, res, next) => {
  try {
    const match = await FixtureService.addMatchEvent(req.params.id, (req as any).user.associationId, req.body);
    sendSuccess(res, match, 'Event added');
  } catch (err) { next(err); }
});

fixtureRouter.patch('/:id/events/:eventId', authorize('association', 'super_admin', 'scorer'), async (req, res, next) => {
  try {
    const match = await FixtureService.editMatchEvent(req.params.id, (req as any).user.associationId, req.params.eventId, req.body);
    sendSuccess(res, match, 'Event updated');
  } catch (err) { next(err); }
});

fixtureRouter.delete('/:id/events/:eventId', authorize('association', 'super_admin', 'scorer'), async (req, res, next) => {
  try {
    const match = await FixtureService.deleteMatchEvent(req.params.id, (req as any).user.associationId, req.params.eventId);
    sendSuccess(res, match, 'Event deleted');
  } catch (err) { next(err); }
});

fixtureRouter.patch('/:id/complete', authorize('association', 'super_admin', 'scorer'), async (req, res, next) => {
  try {
    const match = await FixtureService.completeMatch(req.params.id, (req as any).user.associationId, req.body);
    sendSuccess(res, match, 'Match completed');
  } catch (err) { next(err); }
});

fixtureRouter.patch('/:id/live', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const match = await FixtureService.setMatchLive(req.params.id, (req as any).user.associationId);
    sendSuccess(res, match, 'Match set to live');
  } catch (err) { next(err); }
});

fixtureRouter.patch('/:id/reschedule', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const match = await FixtureService.rescheduleMatch(req.params.id, (req as any).user.associationId, new Date(req.body.newDate), req.body.reason);
    sendSuccess(res, match, 'Match rescheduled');
  } catch (err) { next(err); }
});

// ---- Stats Routes ----
export const statsRouter = Router();

statsRouter.get('/tournament/:tournamentId/scorers', async (req, res, next) => {
  try {
    const data = await StatsService.getTopScorers(req.params.tournamentId, Number(req.query.limit) || 10);
    sendSuccess(res, data);
  } catch (err) { next(err); }
});

statsRouter.get('/tournament/:tournamentId/assists', async (req, res, next) => {
  try {
    const data = await StatsService.getTopAssists(req.params.tournamentId, Number(req.query.limit) || 10);
    sendSuccess(res, data);
  } catch (err) { next(err); }
});

statsRouter.get('/tournament/:tournamentId/awards', async (req, res, next) => {
  try {
    const awards = await StatsService.getTournamentAwards(req.params.tournamentId);
    sendSuccess(res, awards);
  } catch (err) { next(err); }
});

statsRouter.get('/tournament/:tournamentId/overview', async (req, res, next) => {
  try {
    const overview = await StatsService.getTournamentOverview(req.params.tournamentId);
    sendSuccess(res, overview);
  } catch (err) { next(err); }
});

statsRouter.get('/player/:playerId/tournament/:tournamentId', async (req, res, next) => {
  try {
    const stats = await StatsService.getPlayerStats(req.params.playerId, req.params.tournamentId);
    sendSuccess(res, stats);
  } catch (err) { next(err); }
});

statsRouter.get('/team/:teamId', async (req, res, next) => {
  try {
    const stats = await StatsService.getTeamStats(req.params.teamId);
    sendSuccess(res, stats);
  } catch (err) { next(err); }
});

// ---- Tournament: Start Tournament Route ----
tournamentRouter.post('/:id/start', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const { TournamentService: TS } = await import('../../../application/services/tournament.service');
    const result = await TS.startTournament(req.params.id, (req as any).user.associationId);
    sendSuccess(res, result, 'Tournament started');
  } catch (err) { next(err); }
});

// ---- Manager: Add Player to Own Team ----
// POST /players/my-team — manager adds a player directly to their own team in a tournament
playerRouter.post('/my-team', authorize('manager'), async (req, res, next) => {
  try {
    const managerId = (req as any).user.userId;
    const player = await PlayerService.registerPlayer({
      ...req.body,
      managerId,
    });
    sendCreated(res, player, 'Player added to team');
  } catch (err) { next(err); }
});

// ---- Manager: List players in their own team ----
playerRouter.get('/my-team/:tournamentId', authorize('manager'), async (req, res, next) => {
  try {
    const { TeamModel: TM } = await import('../../../infrastructure/database/models/Match.model');
    const { PlayerModel: PM } = await import('../../../infrastructure/database/models/Player.model');
    const managerId = (req as any).user.userId;
    const team = await TM.findOne({ tournamentId: req.params.tournamentId, managerId, isDeleted: false }).lean();
    if (!team) { res.status(404).json({ success: false, message: 'Team not found for this manager' }); return; }
    const players = await PM.find({ teamId: team._id, isDeleted: false }).lean();
    sendSuccess(res, { team, players });
  } catch (err) { next(err); }
});

// ---- Auction Portal Routes (standalone, no tournament required) ----
export const auctionPortalRouter = Router();
import { AuctionPortalService } from '../../../application/services/auctionPortal.service';

// Public: QR player self-registration
auctionPortalRouter.post('/qr-register/:roomCode', async (req, res, next) => {
  try {
    const portal = await AuctionPortalService.registerPlayerViaQR(req.params.roomCode, req.body);
    sendCreated(res, portal, 'Registration submitted for review');
  } catch (err) { next(err); }
});

auctionPortalRouter.use(authenticate, checkSubscriptionActive);

// List portals for this association
auctionPortalRouter.get('/', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const associationId = (req as any).user.associationId;
    const { portals, total } = await AuctionPortalService.list(associationId, {
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 10,
    });
    sendPaginated(res, portals, total, Number(req.query.page) || 1, Number(req.query.limit) || 10);
  } catch (err) { next(err); }
});

// Create new auction portal
auctionPortalRouter.post('/', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const associationId = (req as any).user.associationId;
    const portal = await AuctionPortalService.create(associationId, req.body);
    sendCreated(res, portal, 'Auction portal created');
  } catch (err) { next(err); }
});

// Get single portal
auctionPortalRouter.get('/:id', async (req, res, next) => {
  try {
    const associationId = (req as any).user.role === 'super_admin' ? undefined : (req as any).user.associationId;
    const portal = await AuctionPortalService.getById(req.params.id, associationId);
    sendSuccess(res, portal);
  } catch (err) { next(err); }
});

// Update config
auctionPortalRouter.patch('/:id/config', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const associationId = (req as any).user.associationId;
    const portal = await AuctionPortalService.updateConfig(req.params.id, associationId, req.body);
    sendSuccess(res, portal, 'Config updated');
  } catch (err) { next(err); }
});

// Open registration (QR accessible)
auctionPortalRouter.post('/:id/open-registration', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const portal = await AuctionPortalService.openRegistration(req.params.id, (req as any).user.associationId);
    sendSuccess(res, portal, 'Registration opened');
  } catch (err) { next(err); }
});

// Add team (manager) to portal
auctionPortalRouter.post('/:id/teams', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    console.log(req.params.id, (req as any).user.associationId, req.body)
    const portal = await AuctionPortalService.addTeam(req.params.id, (req as any).user.associationId, req.body);
    sendSuccess(res, portal, 'Team added');
  } catch (err) { next(err); }
});

// Remove team from portal
auctionPortalRouter.delete('/:id/teams/:teamId', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const portal = await AuctionPortalService.removeTeam(req.params.id, (req as any).user.associationId, req.params.teamId);
    sendSuccess(res, portal, 'Team removed');
  } catch (err) { next(err); }
});

// Add player to portal (association side)
auctionPortalRouter.post('/:id/players', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const portal = await AuctionPortalService.addPlayer(req.params.id, (req as any).user.associationId, req.body);
    sendSuccess(res, portal, 'Player added');
  } catch (err) { next(err); }
});

// Remove player from portal
auctionPortalRouter.delete('/:id/players/:playerId', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const portal = await AuctionPortalService.removePlayer(req.params.id, (req as any).user.associationId, req.params.playerId);
    sendSuccess(res, portal, 'Player removed');
  } catch (err) { next(err); }
});

// Approve QR-registered player
auctionPortalRouter.patch('/:id/players/:playerId/approve', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const portal = await AuctionPortalService.approvePlayer(req.params.id, (req as any).user.associationId, req.params.playerId);
    sendSuccess(res, portal, 'Player approved');
  } catch (err) { next(err); }
});

// Reject QR-registered player
auctionPortalRouter.patch('/:id/players/:playerId/reject', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const portal = await AuctionPortalService.rejectPlayer(req.params.id, (req as any).user.associationId, req.params.playerId);
    sendSuccess(res, portal, 'Player rejected');
  } catch (err) { next(err); }
});

// Start auction
auctionPortalRouter.post('/:id/start', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const portal = await AuctionPortalService.startAuction(
      req.params.id,
      (req as any).user.associationId,
      (req as any).user.userId
    );
    sendSuccess(res, portal, 'Auction started');
  } catch (err) { next(err); }
});

// Get results
auctionPortalRouter.get('/:id/results', async (req, res, next) => {
  try {
    const results = await AuctionPortalService.getResults(req.params.id);
    sendSuccess(res, results);
  } catch (err) { next(err); }
});

// Convert completed auction to tournament
auctionPortalRouter.post('/:id/convert-to-tournament', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const result = await AuctionPortalService.convertToTournament(
      req.params.id,
      (req as any).user.associationId,
      req.body
    );
    sendSuccess(res, result, 'Auction converted to tournament successfully');
  } catch (err) { next(err); }
});
