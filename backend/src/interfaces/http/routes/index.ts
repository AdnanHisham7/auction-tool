import { Router } from 'express';
import { AuthController } from '../controllers/auth.controller';
import { TournamentController } from '../controllers/tournament.controller';
import { authenticate, authorize } from '../middlewares/auth.middleware';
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

// ---- Tournament Routes ----
export const tournamentRouter = Router();
tournamentRouter.get('/public', TournamentController.listPublic);
tournamentRouter.get('/slug/:slug', TournamentController.getBySlug);

// ──────────────────────────────────────────────────────────────────────────────
// PUBLIC TOURNAMENT PAGE  (no auth required)
// Accessible at: GET /tournaments/public/:slug
// Returns: full tournament data + matches by stage + group standings + stats
// ──────────────────────────────────────────────────────────────────────────────
import { FixtureService } from '../../../application/services/fixture.service';
import { StatsService } from '../../../application/services/stats.service';
import { TournamentService } from '../../../application/services/tournament.service';
import { sendSuccess } from '../../../utils/response';

tournamentRouter.get('/public/:slug', async (req, res, next) => {
  try {
    const tournament = await TournamentService.getTournamentBySlug(req.params.slug);
    const overview = await FixtureService.getTournamentOverview((tournament as any)._id.toString());

    // Top scorers & assists (public stats)
    const [scorers, assists] = await Promise.all([
      StatsService.getTopScorers((tournament as any)._id.toString(), 10).catch(() => []),
      StatsService.getTopAssists((tournament as any)._id.toString(), 10).catch(() => []),
    ]);

    sendSuccess(res, { ...overview, scorers, assists });
  } catch (err) {
    next(err);
  }
});

tournamentRouter.get('/:id', authenticate, TournamentController.getById);
tournamentRouter.get('/:id/stats', authenticate, TournamentController.getStats);

tournamentRouter.use(authenticate);
tournamentRouter.get('/', authorize('association', 'super_admin'), TournamentController.list);
tournamentRouter.post('/', authorize('association', 'super_admin'), TournamentController.create);
tournamentRouter.patch('/:id', authorize('association', 'super_admin'), TournamentController.update);
tournamentRouter.patch('/:id/status', authorize('association', 'super_admin'), TournamentController.updateStatus);
tournamentRouter.delete('/:id', authorize('association', 'super_admin'), TournamentController.delete);
tournamentRouter.post('/:id/banner', authorize('association', 'super_admin'), upload.single('file'), TournamentController.uploadBanner);
tournamentRouter.post('/:id/logo', authorize('association', 'super_admin'), upload.single('file'), TournamentController.uploadLogo);

// ---- Player Routes ----
export const playerRouter = Router();

import { PlayerService } from '../../../application/services/player.service';
import { sendCreated, sendPaginated } from '../../../utils/response';

playerRouter.get('/verify/:registrationNumber', async (req, res, next) => {
  try {
    const player = await PlayerService.getPlayerByRegistrationNumber(req.params.registrationNumber);
    sendSuccess(res, player);
  } catch (err) { next(err); }
});

playerRouter.post('/qr-register/:slug', async (req, res, next) => {
  try {
    const player = await PlayerService.registerViaQR(req.params.slug, req.body);
    sendCreated(res, player, 'Registration successful');
  } catch (err) { next(err); }
});

playerRouter.use(authenticate);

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

playerRouter.post('/', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const player = await PlayerService.registerPlayer(req.body);
    sendCreated(res, player, 'Player registered');
  } catch (err) { next(err); }
});

playerRouter.patch('/:id', authorize('association', 'super_admin'), async (req, res, next) => {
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

playerRouter.delete('/:id', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    await PlayerService.deletePlayer(req.params.id, (req as any).user.associationId);
    sendSuccess(res, null, 'Player deleted');
  } catch (err) { next(err); }
});

// ---- Auction Routes ----
export const auctionRouter = Router();
import { AuctionService } from '../../../application/services/auction.service';

auctionRouter.use(authenticate);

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
    const results = await AuctionService.getAuctionResults(req.params.id);
    sendSuccess(res, results);
  } catch (err) { next(err); }
});

auctionRouter.get('/:id/bids', async (req, res, next) => {
  try {
    const bids = await AuctionService.getAuctionBidHistory(req.params.id, req.query.playerId as string);
    sendSuccess(res, bids);
  } catch (err) { next(err); }
});

auctionRouter.post('/:id/start', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const auction = await AuctionService.startAuction(req.params.id, (req as any).user.userId);
    sendSuccess(res, auction, 'Auction started');
  } catch (err) { next(err); }
});

auctionRouter.post('/:id/pause', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const auction = await AuctionService.pauseAuction(req.params.id);
    sendSuccess(res, auction, 'Auction paused');
  } catch (err) { next(err); }
});

auctionRouter.post('/:id/resume', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const auction = await AuctionService.resumeAuction(req.params.id);
    sendSuccess(res, auction, 'Auction resumed');
  } catch (err) { next(err); }
});

auctionRouter.post('/:id/bid', authorize('manager'), async (req, res, next) => {
  try {
    const result = await AuctionService.placeBid(req.params.id, (req as any).user.userId, Number(req.body.amount));
    sendSuccess(res, result, 'Bid placed');
  } catch (err) { next(err); }
});

auctionRouter.post('/:id/skip', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    await AuctionService.skipPlayer(req.params.id, req.body.reason);
    sendSuccess(res, null, 'Player skipped');
  } catch (err) { next(err); }
});

auctionRouter.post('/:id/end', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const result = await AuctionService.forceEndAuction(req.params.id);
    sendSuccess(res, result, 'Auction ended');
  } catch (err) { next(err); }
});

auctionRouter.post('/:id/withdraw/:playerId', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    await AuctionService.withdrawPlayer(req.params.id, req.params.playerId);
    sendSuccess(res, null, 'Player withdrawn');
  } catch (err) { next(err); }
});

auctionRouter.post('/:id/restart', authorize('association', 'super_admin'), async (req, res, next) => {
  try {
    const updated = await AuctionService.restartAuction(req.params.id, (req as any).user.associationId);
    sendSuccess(res, updated, 'Auction restarted');
  } catch (err) { next(err); }
});

// ---- Fixture Routes ----
export const fixtureRouter = Router();

// ──────────────────────────────────────────────────────────────────────────────
// PUBLIC routes (no auth)
// ──────────────────────────────────────────────────────────────────────────────

fixtureRouter.get('/tournament/:tournamentId', async (req, res, next) => {
  try {
    const result = await FixtureService.getFixtures(req.params.tournamentId, {
      stage: req.query.stage as string,
      status: req.query.status as string,
      teamId: req.query.teamId as string,
      page: Number(req.query.page) || 1,
      limit: Number(req.query.limit) || 20,
      matchday: req.query.matchday ? Number(req.query.matchday) : undefined,
    });
    sendPaginated(res, result.matches, result.total, result.page, result.limit);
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

// ──────────────────────────────────────────────────────────────────────────────
// PLAYERS FOR A MATCH (for event entry — fetch real players instead of free text)
// No auth — scorers/admins use the admin UI anyway, but kept open so scorer role can use it
// ──────────────────────────────────────────────────────────────────────────────

fixtureRouter.get('/:id/players', async (req, res, next) => {
  try {
    const data = await FixtureService.getPlayersForMatch(req.params.id);
    sendSuccess(res, data);
  } catch (err) { next(err); }
});

// ──────────────────────────────────────────────────────────────────────────────
// PROTECTED routes
// ──────────────────────────────────────────────────────────────────────────────

fixtureRouter.use(authenticate);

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

/**
 * POST /fixtures/generate/knockout
 * Body:
 *   - tournamentId, stage, startDate, defaultVenue
 *   - teamIds?: string[]            — for direct pairing
 *   - crossPairings?: Array<{       — for group_knockout cross-pairing
 *       homeGroup, homeRank,
 *       awayGroup, awayRank
 *     }>
 */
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

/**
 * POST /fixtures/generate/tbd
 * Creates placeholder "TBD" knockout matches (structure defined before participants known)
 * Body:
 *   - tournamentId, stage, startDate, defaultVenue
 *   - slots: Array<{ homeSlotDesc, awaySlotDesc, homeGroupId?, homeRank?, awayGroupId?, awayRank? }>
 */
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

/**
 * POST /fixtures/tournament/:tournamentId/resolve-tbd
 * Resolves TBD matches after group stage is complete.
 */
/**
 * POST /fixtures/tournament/:tournamentId/resolve-tbd
 * Body: { stage?: 'semi_final' | 'final' | ... }
 * If stage is provided, only TBD matches for that stage are resolved.
 * Validates that all non-TBD prerequisite-stage matches are completed first.
 */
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
    const match = await FixtureService.addMatchEvent(
      req.params.id,
      (req as any).user.associationId,
      req.body
    );
    sendSuccess(res, match, 'Event added');
  } catch (err) { next(err); }
});

fixtureRouter.patch('/:id/events/:eventId', authorize('association', 'super_admin', 'scorer'), async (req, res, next) => {
  try {
    const match = await FixtureService.editMatchEvent(
      req.params.id,
      (req as any).user.associationId,
      req.params.eventId,
      req.body
    );
    sendSuccess(res, match, 'Event updated');
  } catch (err) { next(err); }
});

fixtureRouter.delete('/:id/events/:eventId', authorize('association', 'super_admin', 'scorer'), async (req, res, next) => {
  try {
    const match = await FixtureService.deleteMatchEvent(
      req.params.id,
      (req as any).user.associationId,
      req.params.eventId
    );
    sendSuccess(res, match, 'Event deleted');
  } catch (err) { next(err); }
});

// ── Complete match (final details only, events already stored) ─────────────────

fixtureRouter.patch('/:id/complete', authorize('association', 'super_admin', 'scorer'), async (req, res, next) => {
  try {
    const match = await FixtureService.completeMatch(
      req.params.id,
      (req as any).user.associationId,
      req.body
    );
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
    const match = await FixtureService.rescheduleMatch(
      req.params.id, (req as any).user.associationId, new Date(req.body.newDate), req.body.reason
    );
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