import crypto from 'crypto';
import mongoose from 'mongoose';
import { AuctionModel, AuctionBidModel } from '../../infrastructure/database/models/Auction.model';
import { PlayerModel } from '../../infrastructure/database/models/Player.model';
import { TeamModel } from '../../infrastructure/database/models/Match.model';
import { TournamentModel, AssociationModel } from '../../infrastructure/database/models/Tournament.model';
import { SubscriptionModel } from '../../infrastructure/database/models/Subscription.model';
import { UserModel } from '../../infrastructure/database/models/User.model';
import { AppError } from '../../utils/response';
import { getSocketServer } from '../../infrastructure/socket/socket.server';
import { assertObjectId } from '../../utils/validation';
import { logger } from '../../utils/logger';

interface CreateAuctionDTO {
  name: string;
  config: {
    baseBidIncrement: number;
    countdownDuration: number;
    maxPlayersPerManager: number;
    minPlayersPerManager: number;
    autoAdvance: boolean;
    unsoldReturnToPool: boolean;
    categoryLimits?: Record<string, number>;
  };
  playerIds: string[];
  managerBudgets: Array<{ managerId: string; teamId: string; budget: number }>;
}

const safeEmit = (auctionId: string, event: string, payload: unknown) => {
  try {
    const io = getSocketServer();
    io.to(`auction:${auctionId}`).emit(event, payload);
  } catch (err) {
    logger.warn(`Socket emit failed for ${event} on ${auctionId}:`, err);
  }
};

const sumCheapestBases = async (
  remainingPlayerIds: mongoose.Types.ObjectId[],
  count: number,
  fallbackPrice: number
): Promise<number> => {
  if (count <= 0) return 0;
  if (remainingPlayerIds.length === 0) return count * fallbackPrice;

  const cheapest = await PlayerModel.find({
    _id: { $in: remainingPlayerIds },
    isDeleted: false,
  })
    .sort({ basePrice: 1 })
    .limit(count)
    .select('basePrice')
    .lean();

  let total = 0;
  for (let i = 0; i < count; i++) {
    total += cheapest[i] !== undefined ? Number(cheapest[i].basePrice ?? 0) : fallbackPrice;
  }
  return total;
};

export class AuctionService {
  private static countdownTimers = new Map<string, NodeJS.Timeout>();
  private static pausedTimeRemaining = new Map<string, number>();
  private static timerGenerations = new Map<string, number>();

  private static validateConfig(config: Partial<CreateAuctionDTO['config']>) {
    if (config.baseBidIncrement !== undefined && (!Number.isFinite(config.baseBidIncrement) || config.baseBidIncrement <= 0)) {
      throw new AppError('baseBidIncrement must be a positive number', 400);
    }
    if (config.countdownDuration !== undefined && (!Number.isFinite(config.countdownDuration) || config.countdownDuration < 5)) {
      throw new AppError('countdownDuration must be at least 5 seconds', 400);
    }
    if (
      config.minPlayersPerManager !== undefined &&
      config.maxPlayersPerManager !== undefined &&
      config.minPlayersPerManager > config.maxPlayersPerManager
    ) {
      throw new AppError('minPlayersPerManager cannot exceed maxPlayersPerManager', 400);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // CREATE
  // ─────────────────────────────────────────────────────────────────────────
  static async createAuction(
    tournamentId: string,
    associationId: string | undefined,
    dto: CreateAuctionDTO
  ) {
    assertObjectId(tournamentId, 'tournamentId');
    const tournamentFilter: any = { _id: tournamentId, isDeleted: false };
    if (associationId) tournamentFilter.associationId = associationId;

    const tournament = await TournamentModel.findOne(tournamentFilter);
    if (!tournament) throw new AppError('Tournament not found', 404);
    const resolvedAssocId = tournament.associationId.toString();

    AuctionService.validateConfig(dto.config);

    if (!dto.managerBudgets || dto.managerBudgets.length < 2) {
      throw new AppError('At least 2 manager teams are required for an auction', 400);
    }

    const seenManagers = new Set<string>();
    const seenTeams = new Set<string>();
    for (const mb of dto.managerBudgets) {
      assertObjectId(mb.managerId, 'managerId');
      assertObjectId(mb.teamId, 'teamId');
      if (!Number.isFinite(mb.budget) || mb.budget <= 0) {
        throw new AppError('Each manager budget must be a positive number', 400);
      }
      if (seenManagers.has(mb.managerId)) {
        throw new AppError('Duplicate manager in managerBudgets', 400);
      }
      if (seenTeams.has(mb.teamId)) {
        throw new AppError('Duplicate team in managerBudgets', 400);
      }
      seenManagers.add(mb.managerId);
      seenTeams.add(mb.teamId);
    }

    // Verify all teams belong to this tournament and match their managers
    const teams = await TeamModel.find({
      _id: { $in: dto.managerBudgets.map((mb) => mb.teamId) },
      tournamentId,
      isDeleted: false,
    }).lean();
    if (teams.length !== dto.managerBudgets.length) {
      throw new AppError('One or more teams do not belong to this tournament', 400);
    }
    const teamMap = new Map(teams.map((t) => [t._id.toString(), t]));
    for (const mb of dto.managerBudgets) {
      const t = teamMap.get(mb.teamId);
      if (!t || t.managerId.toString() !== mb.managerId) {
        throw new AppError(`Team ${t?.name || mb.teamId} does not match the specified manager`, 400);
      }
    }

    const existingCompleted = await AuctionModel.findOne({
      tournamentId,
      status: 'completed',
      isDeleted: false,
    });
    if (existingCompleted) {
      throw new AppError(
        'This tournament already has a completed auction. The next stage is fixture generation.',
        400
      );
    }

    const uniquePlayerIds = [...new Set(dto.playerIds)];
    const players = await PlayerModel.find({
      _id: { $in: uniquePlayerIds },
      tournamentId,
      isDeleted: false,
      registrationStatus: 'approved',
      auctionEligibility: 'eligible',
    });

    if (players.length === 0) throw new AppError('No approved, eligible players found', 400);

    const teamCount = dto.managerBudgets.length;
    const minPlayers = dto.config.minPlayersPerManager;
    const minRequired = teamCount * minPlayers;
    if (players.length < minRequired) {
      throw new AppError(
        `Not enough players for auction. With ${teamCount} teams and a minimum of ${minPlayers} players each, you need at least ${minRequired} players. You have ${players.length}.`,
        400
      );
    }

    // Feasibility check using sum of cheapest distinct players
    const sortedBases = players.map((p) => Number(p.basePrice ?? 0)).sort((a, b) => a - b);
    const minBudgetRequired = sortedBases.slice(0, minPlayers).reduce((s, v) => s + v, 0);
    for (const mb of dto.managerBudgets) {
      if (mb.budget < minBudgetRequired) {
        throw new AppError(
          `Manager budget ₹${mb.budget} is too low. At least ₹${minBudgetRequired} is needed to acquire ${minPlayers} players at base prices.`,
          400
        );
      }
    }

    // Cancel and clean up any prior pending/active/paused auctions
    const priors = await AuctionModel.find({
      tournamentId,
      status: { $in: ['pending', 'active', 'paused'] },
      isDeleted: false,
    }).lean();
    for (const p of priors) {
      AuctionService.clearCountdown(p._id.toString());
      AuctionService.pausedTimeRemaining.delete(p._id.toString());
    }
    if (priors.length > 0) {
      await AuctionModel.updateMany(
        { _id: { $in: priors.map((p) => p._id) } },
        { isDeleted: true, status: 'cancelled' }
      );
    }

    const roomCode = crypto.randomBytes(4).toString('hex').toUpperCase();

    const auction = await AuctionModel.create({
      tournamentId,
      associationId: resolvedAssocId,
      name: dto.name,
      status: 'pending',
      config: dto.config,
      playerSlots: players.map((p, i) => ({
        playerId: p._id,
        order: i,
        status: 'queued',
      })),
      managerWallets: dto.managerBudgets.map((mb) => ({
        managerId: mb.managerId,
        teamId: mb.teamId,
        initialBudget: mb.budget,
        remainingBudget: mb.budget,
        amountSpent: 0,
        playersAcquired: 0,
      })),
      currentPlayerIndex: 0,
      activeRoom: false,
      roomCode,
      totalBids: 0,
      isSecondRound: false,
    });

    // Initialize Team.budget to match auction budgets so deductions never go negative
    await Promise.all(
      dto.managerBudgets.map((mb) =>
        TeamModel.findByIdAndUpdate(mb.teamId, {
          $set: {
            budget: {
              initial: mb.budget,
              spent: 0,
              remaining: mb.budget,
            },
          },
        })
      )
    );

    await TournamentModel.findByIdAndUpdate(tournamentId, {
      auctionId: auction._id,
      status: 'auction_pending',
    });

    return auction;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // CONFIG / PLAYERS / WALLETS (pending auctions only)
  // ─────────────────────────────────────────────────────────────────────────
  static async updateAuctionConfig(
    auctionId: string,
    associationId: string | undefined,
    configUpdates: Partial<CreateAuctionDTO['config']>
  ) {
    assertObjectId(auctionId, 'auctionId');
    const filter: any = { _id: auctionId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const auction = await AuctionModel.findOne(filter);
    if (!auction) throw new AppError('Auction not found', 404);
    if (auction.status !== 'pending') {
      throw new AppError('Config can only be updated before the auction starts', 400);
    }

    AuctionService.validateConfig({
      baseBidIncrement: configUpdates.baseBidIncrement ?? auction.config.baseBidIncrement,
      countdownDuration: configUpdates.countdownDuration ?? auction.config.countdownDuration,
      minPlayersPerManager: configUpdates.minPlayersPerManager ?? auction.config.minPlayersPerManager,
      maxPlayersPerManager: configUpdates.maxPlayersPerManager ?? auction.config.maxPlayersPerManager,
    });

    const updates: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(configUpdates)) {
      if (v !== undefined) updates[`config.${k}`] = v;
    }

    return AuctionModel.findByIdAndUpdate(auctionId, { $set: updates }, { new: true });
  }

  static async addPlayersToAuction(
    auctionId: string,
    associationId: string | undefined,
    playerIds: string[]
  ) {
    assertObjectId(auctionId, 'auctionId');
    const filter: any = { _id: auctionId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const auction = await AuctionModel.findOne(filter);
    if (!auction) throw new AppError('Auction not found', 404);
    if (auction.status !== 'pending') {
      throw new AppError('Players can only be added before the auction starts', 400);
    }

    const existingIds = new Set(auction.playerSlots.map((s) => s.playerId.toString()));
    const candidates = [...new Set(playerIds)].filter((id) => !existingIds.has(id));
    if (candidates.length === 0) return AuctionService.getAuction(auctionId);

    const players = await PlayerModel.find({
      _id: { $in: candidates },
      tournamentId: auction.tournamentId,
      isDeleted: false,
      registrationStatus: 'approved',
      auctionEligibility: 'eligible',
    }).lean();

    if (players.length === 0) throw new AppError('No eligible players found to add', 400);

    const startOrder = auction.playerSlots.length;
    const newSlots = players.map((p, i) => ({
      playerId: p._id,
      order: startOrder + i,
      status: 'queued' as const,
    }));

    await AuctionModel.findByIdAndUpdate(auctionId, {
      $push: { playerSlots: { $each: newSlots } },
    });

    return AuctionService.getAuction(auctionId);
  }

  static async setupManagerWallets(
    auctionId: string,
    associationId: string | undefined,
    managerBudgets: Array<{ managerId: string; teamId: string; budget: number }>
  ) {
    assertObjectId(auctionId, 'auctionId');
    const filter: any = { _id: auctionId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const auction = await AuctionModel.findOne(filter);
    if (!auction) throw new AppError('Auction not found', 404);
    if (auction.status !== 'pending') {
      throw new AppError('Manager wallets can only be configured before the auction starts', 400);
    }
    if (managerBudgets.length < 2) {
      throw new AppError('At least 2 manager teams are required', 400);
    }

    const wallets = managerBudgets.map((mb) => {
      assertObjectId(mb.managerId, 'managerId');
      assertObjectId(mb.teamId, 'teamId');
      if (!Number.isFinite(mb.budget) || mb.budget <= 0) {
        throw new AppError('Each budget must be positive', 400);
      }
      return {
        managerId: new mongoose.Types.ObjectId(mb.managerId),
        teamId: new mongoose.Types.ObjectId(mb.teamId),
        initialBudget: mb.budget,
        remainingBudget: mb.budget,
        amountSpent: 0,
        playersAcquired: 0,
      };
    });

    await AuctionModel.findByIdAndUpdate(auctionId, { $set: { managerWallets: wallets } });
    await Promise.all(
      wallets.map((w) =>
        TeamModel.findOneAndUpdate(
          { _id: w.teamId, tournamentId: auction.tournamentId, isDeleted: false },
          { $set: { budget: { initial: w.initialBudget, spent: 0, remaining: w.initialBudget } } }
        )
      )
    );

    return AuctionService.getAuction(auctionId);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // RESTART
  // ─────────────────────────────────────────────────────────────────────────
  static async restartAuction(auctionId: string, associationId: string | undefined) {
    assertObjectId(auctionId, 'auctionId');
    const filter: any = { _id: auctionId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const auction = await AuctionModel.findOne(filter);
    if (!auction) throw new AppError('Auction not found', 404);
    if (auction.status === 'completed') {
      throw new AppError('This auction is completed and cannot be restarted.', 400);
    }

    AuctionService.clearCountdown(auctionId);
    AuctionService.pausedTimeRemaining.delete(auctionId);

    // Refund teams accurately for sold players in this auction
    const soldSlots = auction.playerSlots.filter((s: any) => s.status === 'sold');
    const affectedPlayerIds = auction.playerSlots
      .filter((s: any) => ['sold', 'unsold', 'withdrawn'].includes(s.status))
      .map((s: any) => s.playerId);

    const teamRefunds = new Map<string, { playerIds: mongoose.Types.ObjectId[]; amount: number }>();
    for (const s of soldSlots) {
      const wallet = auction.managerWallets.find(
        (w: any) =>
          (s.soldToTeamId && w.teamId.toString() === s.soldToTeamId.toString()) ||
          (s.soldToManagerId && w.managerId.toString() === s.soldToManagerId.toString())
      );
      const tId = wallet?.teamId?.toString();
      if (!tId) continue;
      const entry = teamRefunds.get(tId) || { playerIds: [], amount: 0 };
      entry.playerIds.push(s.playerId);
      entry.amount += Number(s.soldPrice || 0);
      teamRefunds.set(tId, entry);
    }

    if (affectedPlayerIds.length > 0) {
      await PlayerModel.updateMany(
        { _id: { $in: affectedPlayerIds } },
        {
          $set: { auctionEligibility: 'eligible' },
          $unset: { soldPrice: 1, soldToManagerId: 1, teamId: 1 },
        }
      );
    }

    for (const w of auction.managerWallets) {
      const refund = teamRefunds.get(w.teamId.toString());
      if (refund && refund.playerIds.length > 0) {
        const team = await TeamModel.findOneAndUpdate(
          { _id: w.teamId },
          {
            $pull: { players: { $in: refund.playerIds } },
            $set: {
              'budget.initial': w.initialBudget,
              'budget.spent': 0,
              'budget.remaining': w.initialBudget,
            },
          },
          { new: true }
        );
        if (team) {
          await TeamModel.findByIdAndUpdate(team._id, { $set: { squadSize: team.players.length } });
        }
      } else {
        await TeamModel.findByIdAndUpdate(w.teamId, {
          $set: {
            'budget.initial': w.initialBudget,
            'budget.spent': 0,
            'budget.remaining': w.initialBudget,
          },
        });
      }
    }

    const resetSlots = auction.playerSlots.map((s: any, i: number) => ({
      playerId: s.playerId,
      order: i,
      status: 'queued',
    }));

    const resetWallets = auction.managerWallets.map((w: any) => ({
      managerId: w.managerId,
      teamId: w.teamId,
      initialBudget: w.initialBudget,
      remainingBudget: w.initialBudget,
      amountSpent: 0,
      playersAcquired: 0,
    }));

    const roomCode = crypto.randomBytes(4).toString('hex').toUpperCase();

    await AuctionModel.findByIdAndUpdate(auctionId, {
      $set: {
        status: 'pending',
        playerSlots: resetSlots,
        managerWallets: resetWallets,
        currentPlayerIndex: 0,
        activeRoom: false,
        roomCode,
        totalBids: 0,
        isSecondRound: false,
      },
      $unset: {
        currentHighestBid: 1,
        currentHighestBidderId: 1,
        currentBidderName: 1,
        currentBidderTeamName: 1,
        currentPlayerBasePrice: 1,
        countdownEndsAt: 1,
        startedAt: 1,
        completedAt: 1,
        auctioneerId: 1,
      },
    });

    await AuctionBidModel.deleteMany({ auctionId });
    await TournamentModel.findByIdAndUpdate(auction.tournamentId, { status: 'auction_pending' });

    safeEmit(auctionId, 'auction:restarted', {
      auctionId,
      message: 'Auction has been restarted.',
    });

    return AuctionService.getAuction(auctionId);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // GET
  // ─────────────────────────────────────────────────────────────────────────
  static async getAuction(auctionId: string, requester?: { role: string; associationId?: string; userId?: string }) {
    assertObjectId(auctionId, 'auctionId');
    const auction = await AuctionModel.findOne({ _id: auctionId, isDeleted: false })
      .populate('playerSlots.playerId', 'firstName lastName position category basePrice photo skills jerseyNumber')
      .populate('managerWallets.managerId', 'firstName lastName avatar')
      .populate('managerWallets.teamId', 'name shortName primaryColor logo')
      .populate('playerSlots.soldToManagerId', 'firstName lastName')
      .populate('currentHighestBidderId', 'firstName lastName')
      .lean();

    if (!auction) throw new AppError('Auction not found', 404);

    if (requester && requester.role !== 'super_admin') {
      const sameAssoc =
        requester.associationId && auction.associationId.toString() === requester.associationId;
      const isParticipant = auction.managerWallets.some(
        (w: any) =>
          (w.managerId?._id?.toString() || w.managerId?.toString()) === requester.userId
      );
      if (!sameAssoc && !isParticipant) {
        throw new AppError('Access denied', 403);
      }
    }

    return auction;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // START
  // ─────────────────────────────────────────────────────────────────────────
  static async startAuction(
    auctionId: string,
    associationId: string | undefined,
    auctioneerId: string
  ) {
    assertObjectId(auctionId, 'auctionId');
    const filter: any = { _id: auctionId, isDeleted: false, status: 'pending' };
    if (associationId) filter.associationId = associationId;

    const updated = await AuctionModel.findOneAndUpdate(
      filter,
      {
        $set: {
          status: 'active',
          activeRoom: true,
          auctioneerId,
          startedAt: new Date(),
          currentPlayerIndex: 0,
        },
      },
      { new: true }
    );

    if (!updated) {
      const existing = await AuctionModel.findOne({ _id: auctionId, isDeleted: false });
      if (!existing) throw new AppError('Auction not found', 404);
      throw new AppError(`Cannot start auction in ${existing.status} state`, 400);
    }

    await TournamentModel.findByIdAndUpdate(updated.tournamentId, { status: 'auction_active' });

    safeEmit(auctionId, 'auction:start', {
      auctionId,
      status: 'active',
      message: 'Auction has started!',
    });

    await AuctionService.activateCurrentPlayer(auctionId);

    return AuctionService.getAuction(auctionId);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // PAUSE / RESUME
  // ─────────────────────────────────────────────────────────────────────────
  static async pauseAuction(auctionId: string, associationId?: string) {
    assertObjectId(auctionId, 'auctionId');
    const filter: any = { _id: auctionId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const auction = await AuctionModel.findOne(filter);
    if (!auction) throw new AppError('Auction not found', 404);
    if (auction.status !== 'active') throw new AppError('Auction is not active', 400);

    let remainingSeconds = auction.config.countdownDuration;
    if (auction.countdownEndsAt) {
      remainingSeconds = Math.max(
        1,
        Math.ceil((new Date(auction.countdownEndsAt).getTime() - Date.now()) / 1000)
      );
    }

    AuctionService.clearCountdown(auctionId);
    AuctionService.pausedTimeRemaining.set(auctionId, remainingSeconds);

    await AuctionModel.findByIdAndUpdate(auctionId, {
      $set: { status: 'paused' },
      $unset: { countdownEndsAt: 1 },
    });

    safeEmit(auctionId, 'auction:pause', {
      auctionId,
      status: 'paused',
      remainingSeconds,
    });

    return AuctionService.getAuction(auctionId);
  }

  static async resumeAuction(auctionId: string, associationId?: string) {
    assertObjectId(auctionId, 'auctionId');
    const filter: any = { _id: auctionId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const auction = await AuctionModel.findOneAndUpdate(
      { ...filter, status: 'paused' },
      { $set: { status: 'active' } },
      { new: true }
    );
    if (!auction) throw new AppError('Auction not found or not paused', 400);

    const remaining =
      AuctionService.pausedTimeRemaining.get(auctionId) ?? auction.config.countdownDuration;
    AuctionService.pausedTimeRemaining.delete(auctionId);

    const currentSlot = auction.playerSlots[auction.currentPlayerIndex];
    if (currentSlot?.status === 'active') {
      await AuctionService.startCountdown(auctionId, remaining);
    }

    safeEmit(auctionId, 'auction:resume', { auctionId, status: 'active' });

    return AuctionService.getAuction(auctionId);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // PLACE BID (atomic conditional guard + strict validation)
  // ─────────────────────────────────────────────────────────────────────────
  static async placeBid(auctionId: string, managerId: string, amount: number) {
    assertObjectId(auctionId, 'auctionId');
    if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount < 0) {
      throw new AppError('Bid amount must be a non-negative integer', 400);
    }

    const auction = await AuctionModel.findOne({ _id: auctionId, isDeleted: false });
    if (!auction) throw new AppError('Auction not found', 404);
    if (auction.status !== 'active') throw new AppError('Auction is not active', 400);

    const currentIndex = auction.currentPlayerIndex;
    const currentSlot = auction.playerSlots[currentIndex];
    if (!currentSlot || currentSlot.status !== 'active') {
      throw new AppError('No active player for bidding', 400);
    }

    const wallet = auction.managerWallets.find((w) => w.managerId.toString() === managerId);
    if (!wallet) throw new AppError('Manager not found in auction', 403);

    if (auction.currentHighestBidderId?.toString() === managerId) {
      throw new AppError('You are already the highest bidder', 400);
    }

    const playerFloor = Number(auction.currentPlayerBasePrice ?? 0);
    const hasExistingBid = auction.currentHighestBid !== undefined && auction.currentHighestBid !== null;
    const minBid = hasExistingBid
      ? auction.currentHighestBid! + auction.config.baseBidIncrement
      : playerFloor;

    if (amount < minBid) {
      throw new AppError(`Minimum bid is ₹${minBid}`, 400);
    }

    if (amount > wallet.remainingBudget) {
      throw new AppError('Insufficient budget', 400);
    }

    if (wallet.playersAcquired >= auction.config.maxPlayersPerManager) {
      throw new AppError('Maximum player limit reached', 400);
    }

    // Reserve enough for the N cheapest distinct remaining players
    const playersStillNeeded = Math.max(
      0,
      auction.config.minPlayersPerManager - wallet.playersAcquired - 1
    );
    if (playersStillNeeded > 0) {
      const remainingPlayerIds = auction.playerSlots
        .filter(
          (s: any, i: number) =>
            i !== currentIndex && (s.status === 'queued' || s.status === 'skipped')
        )
        .map((s: any) => s.playerId);

      const minBudgetNeeded = await sumCheapestBases(
        remainingPlayerIds,
        playersStillNeeded,
        auction.config.baseBidIncrement
      );
      const budgetAfterBid = wallet.remainingBudget - amount;
      if (budgetAfterBid < minBudgetNeeded) {
        throw new AppError(
          `Bid blocked: after this bid you would have ₹${budgetAfterBid} left, but you need at least ₹${minBudgetNeeded} in reserve for ${playersStillNeeded} remaining player(s).`,
          400
        );
      }
    }

    const player = await PlayerModel.findOne({ _id: currentSlot.playerId, isDeleted: false });
    if (!player) throw new AppError('Player not found', 404);

    if (auction.config.categoryLimits && player.category) {
      const mapVal = auction.config.categoryLimits.get?.(player.category);
      const objVal = (auction.config.categoryLimits as any)[player.category];
      const limit = mapVal ?? objVal;
      if (limit !== undefined && limit !== null) {
        const acquiredInCategory = await PlayerModel.countDocuments({
          tournamentId: auction.tournamentId,
          teamId: wallet.teamId,
          category: player.category,
          isDeleted: false,
        });
        if (acquiredInCategory >= limit) {
          throw new AppError(`Category ${player.category} limit reached`, 400);
        }
      }
    }

    const [bidder, team] = await Promise.all([
      UserModel.findById(managerId).select('firstName lastName').lean(),
      TeamModel.findById(wallet.teamId).select('name shortName').lean(),
    ]);
    const bidderName = bidder ? `${bidder.firstName} ${bidder.lastName || ''}`.trim() : 'Unknown';
    const teamName = team?.name || team?.shortName || '';

    // Atomic conditional update to prevent concurrent lower/ghost bids
    const atomicFilter: any = {
      _id: auctionId,
      status: 'active',
      currentPlayerIndex: currentIndex,
      [`playerSlots.${currentIndex}.status`]: 'active',
      $or: [
        { currentHighestBid: { $exists: false } },
        { currentHighestBid: null },
        { currentHighestBid: { $lte: amount - auction.config.baseBidIncrement } },
      ],
    };

    const updated = await AuctionModel.findOneAndUpdate(
      atomicFilter,
      {
        $set: {
          currentHighestBid: amount,
          currentHighestBidderId: managerId,
          currentBidderName: bidderName,
          currentBidderTeamName: teamName,
        },
        $inc: { totalBids: 1 },
      },
      { new: true }
    );

    if (!updated) {
      throw new AppError('Another higher bid was just placed or the round changed. Please retry.', 409);
    }

    await AuctionBidModel.create({
      auctionId,
      playerId: currentSlot.playerId,
      managerId,
      managerName: bidderName,
      teamId: wallet.teamId,
      teamName,
      amount,
      isValid: true,
    });

    AuctionService.clearCountdown(auctionId);
    await AuctionService.startCountdown(auctionId, auction.config.countdownDuration);

    const nextMinBid = amount + auction.config.baseBidIncrement;
    safeEmit(auctionId, 'auction:bid', {
      auctionId,
      playerId: currentSlot.playerId.toString(),
      managerId,
      managerName: bidderName,
      teamName,
      amount,
      nextMinBid,
      timestamp: new Date(),
    });

    return { success: true, amount, nextMinBid };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // MARK PLAYER SOLD (atomic state transition)
  // ─────────────────────────────────────────────────────────────────────────
  static async markPlayerSold(auctionId: string) {
    assertObjectId(auctionId, 'auctionId');
    const auction = await AuctionModel.findOne({ _id: auctionId, isDeleted: false });
    if (!auction) throw new AppError('Auction not found', 404);

    const currentIndex = auction.currentPlayerIndex;
    const currentSlot = auction.playerSlots[currentIndex];
    if (!currentSlot || currentSlot.status !== 'active') return;

    const hasBid =
      Boolean(auction.currentHighestBidderId) &&
      auction.currentHighestBid !== undefined &&
      auction.currentHighestBid !== null;

    if (!hasBid) {
      return AuctionService.markPlayerSkipped(auctionId, 'No bids received');
    }

    AuctionService.clearCountdown(auctionId);

    const finalPrice = auction.currentHighestBid!;
    const buyerId = auction.currentHighestBidderId!;
    const walletIndex = auction.managerWallets.findIndex(
      (w) => w.managerId.toString() === buyerId.toString()
    );
    if (walletIndex < 0) {
      throw new AppError('Winning manager wallet not found', 500);
    }
    const wallet = auction.managerWallets[walletIndex];

    const soldUpdate = await AuctionModel.findOneAndUpdate(
      {
        _id: auctionId,
        currentPlayerIndex: currentIndex,
        [`playerSlots.${currentIndex}.status`]: 'active',
      },
      {
        $set: {
          [`playerSlots.${currentIndex}.status`]: 'sold',
          [`playerSlots.${currentIndex}.soldPrice`]: finalPrice,
          [`playerSlots.${currentIndex}.soldToManagerId`]: buyerId,
          [`playerSlots.${currentIndex}.soldToTeamId`]: wallet.teamId,
          [`playerSlots.${currentIndex}.completedAt`]: new Date(),
        },
        $inc: {
          [`managerWallets.${walletIndex}.remainingBudget`]: -finalPrice,
          [`managerWallets.${walletIndex}.amountSpent`]: finalPrice,
          [`managerWallets.${walletIndex}.playersAcquired`]: 1,
        },
        $unset: {
          currentHighestBid: 1,
          currentHighestBidderId: 1,
          currentBidderName: 1,
          currentBidderTeamName: 1,
          currentPlayerBasePrice: 1,
          countdownEndsAt: 1,
        },
      },
      { new: true }
    );

    if (!soldUpdate) return; // Already processed concurrently

    await PlayerModel.findByIdAndUpdate(currentSlot.playerId, {
      $set: {
        auctionEligibility: 'sold',
        soldPrice: finalPrice,
        soldToManagerId: buyerId,
        teamId: wallet.teamId,
      },
    });

    const updatedTeam = await TeamModel.findOneAndUpdate(
      { _id: wallet.teamId, players: { $ne: currentSlot.playerId } },
      {
        $addToSet: { players: currentSlot.playerId },
        $inc: { 'budget.spent': finalPrice, 'budget.remaining': -finalPrice },
      },
      { new: true }
    );
    if (updatedTeam) {
      await TeamModel.findByIdAndUpdate(updatedTeam._id, {
        $set: { squadSize: updatedTeam.players.length },
      });
    }

    safeEmit(auctionId, 'auction:playerSold', {
      auctionId,
      playerId: currentSlot.playerId.toString(),
      soldPrice: finalPrice,
      soldToManagerId: buyerId.toString(),
      soldToManagerName: auction.currentBidderName,
      soldToTeamName: auction.currentBidderTeamName,
    });

    if (auction.config.autoAdvance) {
      await AuctionService.advanceToNextPlayer(auctionId);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // SKIPPED / UNSOLD
  // ─────────────────────────────────────────────────────────────────────────
  static async markPlayerSkipped(auctionId: string, reason = 'Skipped') {
    const auction = await AuctionModel.findOne({ _id: auctionId, isDeleted: false });
    if (!auction) throw new AppError('Auction not found', 404);

    const currentIndex = auction.currentPlayerIndex;
    const currentSlot = auction.playerSlots[currentIndex];
    if (!currentSlot || currentSlot.status !== 'active') return;

    AuctionService.clearCountdown(auctionId);

    const updated = await AuctionModel.findOneAndUpdate(
      {
        _id: auctionId,
        currentPlayerIndex: currentIndex,
        [`playerSlots.${currentIndex}.status`]: 'active',
      },
      {
        $set: {
          [`playerSlots.${currentIndex}.status`]: 'skipped',
          [`playerSlots.${currentIndex}.unsoldReason`]: reason,
        },
        $unset: {
          currentHighestBid: 1,
          currentHighestBidderId: 1,
          currentBidderName: 1,
          currentBidderTeamName: 1,
          currentPlayerBasePrice: 1,
          countdownEndsAt: 1,
        },
      }
    );
    if (!updated) return;

    safeEmit(auctionId, 'auction:playerSkipped', {
      auctionId,
      playerId: currentSlot.playerId.toString(),
      reason,
    });

    if (auction.config.autoAdvance) {
      await AuctionService.advanceToNextPlayer(auctionId);
    }
  }

  static async markPlayerUnsold(auctionId: string, reason = 'No bids') {
    const auction = await AuctionModel.findOne({ _id: auctionId, isDeleted: false });
    if (!auction) throw new AppError('Auction not found', 404);

    const currentIndex = auction.currentPlayerIndex;
    const currentSlot = auction.playerSlots[currentIndex];
    if (!currentSlot || currentSlot.status !== 'active') return;

    AuctionService.clearCountdown(auctionId);

    const updated = await AuctionModel.findOneAndUpdate(
      {
        _id: auctionId,
        currentPlayerIndex: currentIndex,
        [`playerSlots.${currentIndex}.status`]: 'active',
      },
      {
        $set: {
          [`playerSlots.${currentIndex}.status`]: 'unsold',
          [`playerSlots.${currentIndex}.unsoldReason`]: reason,
          [`playerSlots.${currentIndex}.completedAt`]: new Date(),
        },
        $unset: {
          currentHighestBid: 1,
          currentHighestBidderId: 1,
          currentBidderName: 1,
          currentBidderTeamName: 1,
          currentPlayerBasePrice: 1,
          countdownEndsAt: 1,
        },
      }
    );
    if (!updated) return;

    await PlayerModel.findByIdAndUpdate(currentSlot.playerId, {
      $set: { auctionEligibility: 'unsold' },
    });

    safeEmit(auctionId, 'auction:playerUnsold', {
      auctionId,
      playerId: currentSlot.playerId.toString(),
      reason,
    });

    if (auction.config.autoAdvance) {
      await AuctionService.advanceToNextPlayer(auctionId);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // ADVANCE
  // ─────────────────────────────────────────────────────────────────────────
  static async advanceToNextPlayer(auctionId: string) {
    const auction = await AuctionModel.findOne({ _id: auctionId, isDeleted: false });
    if (!auction || auction.status !== 'active') return;

    const slots = auction.playerSlots;
    let nextIndex = auction.currentPlayerIndex + 1;
    while (nextIndex < slots.length && slots[nextIndex].status !== 'queued') {
      nextIndex++;
    }

    if (nextIndex < slots.length) {
      await AuctionModel.findByIdAndUpdate(auctionId, { currentPlayerIndex: nextIndex });
      await AuctionService.activateCurrentPlayer(auctionId);
      return;
    }

    if (auction.isSecondRound || !auction.config.unsoldReturnToPool) {
      await AuctionService.completeAuction(auctionId);
      return;
    }

    const skippedIndices = slots
      .map((s: any, i: number) => ({ s, i }))
      .filter(({ s }) => s.status === 'skipped')
      .map(({ i }) => i);

    if (skippedIndices.length === 0) {
      await AuctionService.completeAuction(auctionId);
      return;
    }

    const setUpdate: Record<string, unknown> = {
      isSecondRound: true,
      currentPlayerIndex: skippedIndices[0],
    };
    const unsetUpdate: Record<string, unknown> = {};
    for (const idx of skippedIndices) {
      setUpdate[`playerSlots.${idx}.status`] = 'queued';
      unsetUpdate[`playerSlots.${idx}.unsoldReason`] = 1;
    }

    await AuctionModel.findByIdAndUpdate(auctionId, { $set: setUpdate, $unset: unsetUpdate });

    safeEmit(auctionId, 'auction:secondRound', {
      auctionId,
      message: `Second round starting — ${skippedIndices.length} player(s) get another chance!`,
      skippedCount: skippedIndices.length,
    });

    await AuctionService.activateCurrentPlayer(auctionId);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // ACTIVATE CURRENT PLAYER
  // ─────────────────────────────────────────────────────────────────────────
  static async activateCurrentPlayer(auctionId: string) {
    const auction = await AuctionModel.findOne({ _id: auctionId, isDeleted: false });
    if (!auction || auction.status !== 'active') return;

    let currentIndex = auction.currentPlayerIndex;
    while (
      currentIndex < auction.playerSlots.length &&
      auction.playerSlots[currentIndex].status !== 'queued'
    ) {
      currentIndex++;
    }
    if (currentIndex >= auction.playerSlots.length) {
      await AuctionService.completeAuction(auctionId);
      return;
    }

    const currentSlot = auction.playerSlots[currentIndex];
    const player = await PlayerModel.findOne({ _id: currentSlot.playerId, isDeleted: false })
      .select('firstName lastName position category basePrice photo skills jerseyNumber')
      .lean();

    if (!player) {
      await AuctionModel.findByIdAndUpdate(auctionId, {
        $set: { [`playerSlots.${currentIndex}.status`]: 'unavailable', currentPlayerIndex: currentIndex },
      });
      await AuctionService.advanceToNextPlayer(auctionId);
      return;
    }

    const playerBasePrice = Number(player.basePrice ?? 0);

    await AuctionModel.findByIdAndUpdate(auctionId, {
      $set: {
        currentPlayerIndex: currentIndex,
        [`playerSlots.${currentIndex}.status`]: 'active',
        [`playerSlots.${currentIndex}.startedAt`]: new Date(),
        currentPlayerBasePrice: playerBasePrice,
      },
      $unset: {
        currentHighestBid: 1,
        currentHighestBidderId: 1,
        currentBidderName: 1,
        currentBidderTeamName: 1,
        countdownEndsAt: 1,
      },
    });

    safeEmit(auctionId, 'auction:playerActivated', {
      auctionId,
      playerIndex: currentIndex,
      player,
      basePrice: playerBasePrice,
      totalPlayers: auction.playerSlots.length,
      isSecondRound: auction.isSecondRound || false,
    });

    await AuctionService.startCountdown(auctionId, auction.config.countdownDuration);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // COUNTDOWN (generation-guarded against stale async timers)
  // ─────────────────────────────────────────────────────────────────────────
  static async startCountdown(auctionId: string, duration: number) {
    AuctionService.clearCountdown(auctionId);
    const generation = (AuctionService.timerGenerations.get(auctionId) || 0) + 1;
    AuctionService.timerGenerations.set(auctionId, generation);

    const auction = await AuctionModel.findOne({ _id: auctionId, isDeleted: false }).lean();
    if (!auction || AuctionService.timerGenerations.get(auctionId) !== generation) return;

    const currentSlotForTimer = auction.playerSlots[auction.currentPlayerIndex];
    const timerPlayerId = currentSlotForTimer?.playerId?.toString() || '';

    const endsAt = new Date(Date.now() + duration * 1000);
    await AuctionModel.findByIdAndUpdate(auctionId, {
      $set: { countdownEndsAt: endsAt },
    });

    if (AuctionService.timerGenerations.get(auctionId) !== generation) return;

    safeEmit(auctionId, 'auction:countdown', {
      auctionId,
      endsAt: endsAt.toISOString(),
      duration,
    });

    const timer = setTimeout(async () => {
      try {
        if (AuctionService.timerGenerations.get(auctionId) !== generation) return;
        const freshAuction = await AuctionModel.findOne({ _id: auctionId, isDeleted: false });
        if (!freshAuction || freshAuction.status !== 'active') return;

        const currentSlot = freshAuction.playerSlots[freshAuction.currentPlayerIndex];
        if (!currentSlot || currentSlot.status !== 'active') return;
        if (currentSlot.playerId.toString() !== timerPlayerId) return;

        const hasBid =
          Boolean(freshAuction.currentHighestBidderId) &&
          freshAuction.currentHighestBid !== undefined &&
          freshAuction.currentHighestBid !== null;

        if (hasBid) {
          await AuctionService.markPlayerSold(auctionId);
        } else if (freshAuction.isSecondRound || !freshAuction.config.unsoldReturnToPool) {
          await AuctionService.markPlayerUnsold(auctionId, 'Time up — no bids');
        } else {
          await AuctionService.markPlayerSkipped(auctionId, 'Time up — no bids');
        }
      } catch (err) {
        logger.error('Countdown timer error:', err);
      }
    }, duration * 1000);

    AuctionService.countdownTimers.set(auctionId, timer);
  }

  static clearCountdown(auctionId: string) {
    const timer = AuctionService.countdownTimers.get(auctionId);
    if (timer) {
      clearTimeout(timer);
      AuctionService.countdownTimers.delete(auctionId);
    }
    AuctionService.timerGenerations.set(
      auctionId,
      (AuctionService.timerGenerations.get(auctionId) || 0) + 1
    );
  }

  // ─────────────────────────────────────────────────────────────────────────
  // COMPLETE / FORCE END
  // ─────────────────────────────────────────────────────────────────────────
  static async completeAuction(auctionId: string) {
    AuctionService.clearCountdown(auctionId);
    AuctionService.pausedTimeRemaining.delete(auctionId);

    const auction = await AuctionModel.findOneAndUpdate(
      { _id: auctionId, isDeleted: false, status: { $ne: 'completed' } },
      {
        $set: { status: 'completed', activeRoom: false, completedAt: new Date() },
        $unset: {
          currentHighestBid: 1,
          currentHighestBidderId: 1,
          currentBidderName: 1,
          currentBidderTeamName: 1,
          currentPlayerBasePrice: 1,
          countdownEndsAt: 1,
        },
      },
      { new: true }
    );
    if (!auction) return;

    const teamsWithPlayers = auction.managerWallets
      .filter((w: any) => w.playersAcquired > 0)
      .map((w: any) => w.teamId);

    if (teamsWithPlayers.length > 0) {
      await TeamModel.updateMany({ _id: { $in: teamsWithPlayers } }, { isConfirmed: true });
    }

    await TournamentModel.findByIdAndUpdate(auction.tournamentId, {
      status: 'fixture_generation',
    });

    safeEmit(auctionId, 'auction:completed', {
      auctionId,
      message: 'Auction completed! All players have been processed.',
    });
  }

  static async forceEndAuction(auctionId: string, associationId?: string) {
    assertObjectId(auctionId, 'auctionId');
    const filter: any = { _id: auctionId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const auction = await AuctionModel.findOne(filter);
    if (!auction) throw new AppError('Auction not found', 404);
    if (!['active', 'paused'].includes(auction.status)) {
      throw new AppError('Auction is not in an active or paused state', 400);
    }

    AuctionService.clearCountdown(auctionId);

    const slotUpdate: Record<string, unknown> = {};
    const remainingPlayerIds: mongoose.Types.ObjectId[] = [];
    auction.playerSlots.forEach((slot: any, idx: number) => {
      if (['queued', 'active', 'skipped'].includes(slot.status)) {
        slotUpdate[`playerSlots.${idx}.status`] = 'unsold';
        slotUpdate[`playerSlots.${idx}.unsoldReason`] = 'Auction ended by auctioneer';
        slotUpdate[`playerSlots.${idx}.completedAt`] = new Date();
        remainingPlayerIds.push(slot.playerId);
      }
    });

    if (Object.keys(slotUpdate).length > 0) {
      await AuctionModel.findByIdAndUpdate(auctionId, { $set: slotUpdate });
    }
    if (remainingPlayerIds.length > 0) {
      await PlayerModel.updateMany(
        { _id: { $in: remainingPlayerIds } },
        { $set: { auctionEligibility: 'unsold' } }
      );
    }

    await AuctionService.completeAuction(auctionId);
    return { endedPlayers: remainingPlayerIds.length };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // SKIP / WITHDRAW
  // ─────────────────────────────────────────────────────────────────────────
  static async skipPlayer(auctionId: string, associationId?: string, reason?: string) {
    assertObjectId(auctionId, 'auctionId');
    const filter: any = { _id: auctionId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const auction = await AuctionModel.findOne(filter);
    if (!auction) throw new AppError('Auction not found', 404);
    if (auction.status !== 'active') throw new AppError('Auction is not active', 400);

    if (auction.isSecondRound || !auction.config.unsoldReturnToPool) {
      await AuctionService.markPlayerUnsold(
        auctionId,
        reason || 'Skipped by auctioneer'
      );
    } else {
      await AuctionService.markPlayerSkipped(
        auctionId,
        reason || 'Skipped by auctioneer'
      );
    }
    return AuctionService.getAuction(auctionId);
  }

  static async withdrawPlayer(auctionId: string, playerId: string, associationId?: string) {
    assertObjectId(auctionId, 'auctionId');
    assertObjectId(playerId, 'playerId');
    const filter: any = { _id: auctionId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const auction = await AuctionModel.findOne(filter);
    if (!auction) throw new AppError('Auction not found', 404);
    if (!['pending', 'active', 'paused'].includes(auction.status)) {
      throw new AppError('Cannot withdraw player from completed/cancelled auction', 400);
    }

    const slotIndex = auction.playerSlots.findIndex(
      (s) => s.playerId.toString() === playerId && s.status === 'queued'
    );
    if (slotIndex < 0) throw new AppError('Player not found or not in queue', 404);

    await AuctionModel.findByIdAndUpdate(auctionId, {
      $set: { [`playerSlots.${slotIndex}.status`]: 'withdrawn' },
    });

    await PlayerModel.findByIdAndUpdate(playerId, {
      $set: { auctionEligibility: 'withdrawn' },
    });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // QUERIES & CONVERSION
  // ─────────────────────────────────────────────────────────────────────────
  static async getAuctionBidHistory(
    auctionId: string,
    playerId?: string,
    requester?: { role: string; associationId?: string; userId?: string }
  ) {
    await AuctionService.getAuction(auctionId, requester);
    const filter: Record<string, unknown> = { auctionId };
    if (playerId) {
      assertObjectId(playerId, 'playerId');
      filter.playerId = playerId;
    }

    return AuctionBidModel.find(filter)
      .sort({ timestamp: -1 })
      .populate('managerId', 'firstName lastName avatar')
      .populate('playerId', 'firstName lastName position category')
      .limit(100)
      .lean();
  }

  static async getAuctionResults(
    auctionId: string,
    requester?: { role: string; associationId?: string; userId?: string }
  ) {
    assertObjectId(auctionId, 'auctionId');
    const auction = await AuctionModel.findOne({ _id: auctionId, isDeleted: false })
      .populate('playerSlots.playerId', 'firstName lastName position category photo basePrice jerseyNumber')
      .populate('playerSlots.soldToManagerId', 'firstName lastName')
      .populate('playerSlots.soldToTeamId', 'name shortName primaryColor')
      .populate('managerWallets.managerId', 'firstName lastName avatar')
      .populate('managerWallets.teamId', 'name shortName primaryColor')
      .lean();

    if (!auction) throw new AppError('Auction not found', 404);

    if (requester && requester.role !== 'super_admin') {
      const sameAssoc =
        requester.associationId && auction.associationId.toString() === requester.associationId;
      const isParticipant = auction.managerWallets.some(
        (w: any) =>
          (w.managerId?._id?.toString() || w.managerId?.toString()) === requester.userId
      );
      if (!sameAssoc && !isParticipant) {
        throw new AppError('Access denied', 403);
      }
    }

    const sold = auction.playerSlots.filter((s: any) => s.status === 'sold');
    const unsold = auction.playerSlots.filter((s: any) => s.status === 'unsold');
    const skipped = auction.playerSlots.filter((s: any) => s.status === 'skipped');
    const totalRevenue = sold.reduce((sum: number, s: any) => sum + (s.soldPrice || 0), 0);

    return {
      auction,
      summary: {
        totalPlayers: auction.playerSlots.length,
        soldPlayers: sold.length,
        unsoldPlayers: unsold.length,
        skippedPlayers: skipped.length,
        totalRevenue,
        totalBids: auction.totalBids,
      },
      soldPlayers: sold,
      unsoldPlayers: unsold,
      skippedPlayers: skipped,
    };
  }

  static async convertToTournament(
    auctionId: string,
    associationId: string | undefined,
    userRole: string
  ) {
    assertObjectId(auctionId, 'auctionId');
    const filter: any = {
      _id: auctionId,
      isDeleted: false,
      status: 'completed',
      convertedTournamentId: { $exists: false },
    };
    if (userRole !== 'super_admin') {
      if (!associationId) throw new AppError('Association scope required', 403);
      filter.associationId = associationId;
    }

    // Check existing auction first for accurate error messages
    const existing = await AuctionModel.findOne({
      _id: auctionId,
      isDeleted: false,
      ...(userRole !== 'super_admin' && associationId ? { associationId } : {}),
    }).lean();
    if (!existing) throw new AppError('Auction not found', 404);
    if (existing.status !== 'completed') {
      throw new AppError('Only completed auctions can be converted', 400);
    }
    if (existing.convertedTournamentId) {
      throw new AppError('This auction has already been converted', 409);
    }

    // Note: actual portalType/subscription upgrades require super_admin verification
    if (userRole === 'super_admin') {
      await AssociationModel.findByIdAndUpdate(existing.associationId, {
        portalType: 'auction_tournament',
      });
      await SubscriptionModel.findOneAndUpdate(
        { associationId: existing.associationId },
        { portalType: 'auction_tournament' },
        { sort: { updatedAt: -1, createdAt: -1 } }
      );
    }

    const updated = await AuctionModel.findOneAndUpdate(
      filter,
      { $set: { convertedTournamentId: existing.tournamentId } },
      { new: true }
    );
    if (!updated) throw new AppError('Auction was already converted', 409);

    return {
      auctionId: updated._id,
      tournamentId: existing.tournamentId,
      message: 'Auction linked to tournament workflow.',
    };
  }
}
