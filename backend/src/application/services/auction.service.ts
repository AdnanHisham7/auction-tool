import { AuctionModel, AuctionBidModel } from '../../infrastructure/database/models/Auction.model';
import { PlayerModel } from '../../infrastructure/database/models/Player.model';
import { TeamModel } from '../../infrastructure/database/models/Match.model';
import { TournamentModel } from '../../infrastructure/database/models/Tournament.model';
import { AppError } from '../../utils/response';
import { getSocketServer } from '../../infrastructure/socket/socket.server';
import crypto from 'crypto';
import mongoose from 'mongoose';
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

export class AuctionService {
  // Countdown timers stored per auction
  private static countdownTimers = new Map<string, NodeJS.Timeout>();
  // Remaining seconds when a pause happened
  private static pausedTimeRemaining = new Map<string, number>();

  // ─────────────────────────────────────────────────────────────────────────
  // CREATE
  // ─────────────────────────────────────────────────────────────────────────
  static async createAuction(tournamentId: string, associationId: string, dto: CreateAuctionDTO) {
    const tournament = await TournamentModel.findOne({ _id: tournamentId, associationId, isDeleted: false });
    if (!tournament) throw new AppError('Tournament not found', 404);

    // ── Validation: completed auction cannot be replaced ──────────────────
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

    const players = await PlayerModel.find({
      _id: { $in: dto.playerIds },
      tournamentId,
      auctionEligibility: 'eligible',
    });

    if (players.length === 0) throw new AppError('No eligible players found', 400);

    // ── Min-player count validation ───────────────────────────────────────
    const teamCount = dto.managerBudgets.length;
    const minPlayers = dto.config.minPlayersPerManager;
    const totalPlayers = players.length;
    const minRequired = teamCount * minPlayers;

    if (totalPlayers < minRequired) {
      throw new AppError(
        `Not enough players for auction. With ${teamCount} teams and a minimum of ${minPlayers} players each, you need at least ${minRequired} players. You have ${totalPlayers} eligible players.`,
        400
      );
    }

    // ── Budget feasibility check ──────────────────────────────────────────
    // Every manager must be able to buy minPlayersPerManager at base price
    const minPlayerBasePrice = Math.min(...players.map((p) => p.basePrice || 0));
    for (const mb of dto.managerBudgets) {
      const minRequired = minPlayers * minPlayerBasePrice;
      if (mb.budget < minRequired) {
        throw new AppError(
          `Manager budget ₹${mb.budget} is too low. With ${minPlayers} min players at base ₹${minPlayerBasePrice} each, they need at least ₹${minRequired}.`,
          400
        );
      }
    }

    // Delete any active/pending auctions for this tournament before creating new one
    await AuctionModel.updateMany(
      { tournamentId, status: { $in: ['pending', 'active', 'paused'] }, isDeleted: false },
      { isDeleted: true, status: 'cancelled' }
    );

    // Shuffle players for random order
    // const shuffledPlayers = [...players].sort(() => Math.random() - 0.5);

    const roomCode = crypto.randomBytes(4).toString('hex').toUpperCase();

    const auction = await AuctionModel.create({
      tournamentId,
      associationId,
      name: dto.name,
      status: 'pending',
      config: dto.config,
      // playerSlots: shuffledPlayers.map((p, i) => ({
      //   playerId: p._id,
      //   order: i,
      //   status: 'queued',
      // })),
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

    // Link auction to tournament
    await TournamentModel.findByIdAndUpdate(tournamentId, {
      auctionId: auction._id,
      status: 'auction_pending',
    });

    return auction;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // RESTART — wipes existing auction data and starts fresh for same tournament
  // ─────────────────────────────────────────────────────────────────────────
  static async restartAuction(auctionId: string, associationId: string) {
    const auction = await AuctionModel.findOne({ _id: auctionId, associationId });
    if (!auction) throw new AppError('Auction not found', 404);
    if (auction.status === 'completed') {
      throw new AppError(
        'This auction is completed. No further auctions can be run for this tournament.',
        400
      );
    }

    AuctionService.clearCountdown(auctionId);
    AuctionService.pausedTimeRemaining.delete(auctionId);

    // Re-shuffle players and reset all slots
    const shuffledSlots = [...auction.playerSlots]
      // .sort(() => Math.random() - 0.5)
      .map((s, i) => ({
        ...s.toObject?.() ?? s,
        order: i,
        status: 'queued',
        soldPrice: undefined,
        soldToManagerId: undefined,
        soldToTeamId: undefined,
        unsoldReason: undefined,
        startedAt: undefined,
        completedAt: undefined,
      }));

    // Reset player eligibility for previously sold players
    const soldPlayerIds = auction.playerSlots
      .filter((s: any) => s.status === 'sold')
      .map((s: any) => s.playerId);
    if (soldPlayerIds.length > 0) {
      await PlayerModel.updateMany(
        { _id: { $in: soldPlayerIds } },
        { auctionEligibility: 'eligible', soldPrice: undefined, soldToManagerId: undefined, teamId: undefined }
      );
      // Remove players from teams
      const teamIds = [...new Set(auction.managerWallets.map((w: any) => w.teamId.toString()))];
      await TeamModel.updateMany(
        { _id: { $in: teamIds } },
        { $pull: { players: { $in: soldPlayerIds } }, 'budget.spent': 0 }
      );
    }

    // Reset wallets
    const resetWallets = auction.managerWallets.map((w: any) => ({
      ...w.toObject?.() ?? w,
      remainingBudget: w.initialBudget,
      amountSpent: 0,
      playersAcquired: 0,
    }));

    const roomCode = crypto.randomBytes(4).toString('hex').toUpperCase();

    await AuctionModel.findByIdAndUpdate(auctionId, {
      $set: {
        status: 'pending',
        playerSlots: shuffledSlots,
        managerWallets: resetWallets,
        currentPlayerIndex: 0,
        activeRoom: false,
        roomCode,
        totalBids: 0,
        isSecondRound: false,
      },
      $unset: {
        currentHighestBid: '',
        currentHighestBidderId: '',
        currentBidderName: '',
        currentPlayerBasePrice: '',
        countdownEndsAt: '',
        startedAt: '',
        completedAt: '',
        auctioneerId: '',
      },
    });

    // Delete all bid history for this auction
    await AuctionBidModel.deleteMany({ auctionId });

    await TournamentModel.findByIdAndUpdate(auction.tournamentId, {
      status: 'auction_pending',
    });

    const io = getSocketServer();
    io.to(`auction:${auctionId}`).emit('auction:restarted', {
      auctionId,
      message: 'Auction has been restarted.',
    });

    return AuctionService.getAuction(auctionId);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // GET
  // ─────────────────────────────────────────────────────────────────────────
  static async getAuction(auctionId: string) {
    const auction = await AuctionModel.findById(auctionId)
      .populate('playerSlots.playerId', 'firstName lastName position category basePrice photo skills jerseyNumber')
      .populate('managerWallets.managerId', 'firstName lastName email avatar')
      .populate('managerWallets.teamId', 'name shortName primaryColor logo')
      .populate('playerSlots.soldToManagerId', 'firstName lastName')
      .populate('currentHighestBidderId', 'firstName lastName')
      .lean();

    if (!auction) throw new AppError('Auction not found', 404);
    return auction;
  }

  // ─────────────────────────────────────────────────────────────────────────
  // START
  // ─────────────────────────────────────────────────────────────────────────
  static async startAuction(auctionId: string, auctioneerId: string) {
    const auction = await AuctionModel.findById(auctionId);
    if (!auction) throw new AppError('Auction not found', 404);
    if (auction.status !== 'pending') throw new AppError(`Cannot start auction in ${auction.status} state`, 400);

    await AuctionModel.findByIdAndUpdate(
      auctionId,
      {
        status: 'active',
        activeRoom: true,
        auctioneerId,
        startedAt: new Date(),
        currentPlayerIndex: 0,
      },
      { new: true }
    );

    await TournamentModel.findByIdAndUpdate(auction.tournamentId, { status: 'auction_active' });
    await AuctionService.activateCurrentPlayer(auctionId);

    const io = getSocketServer();
    io.to(`auction:${auctionId}`).emit('auction:start', {
      auctionId,
      status: 'active',
      message: 'Auction has started!',
    });

    return AuctionService.getAuction(auctionId);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // PAUSE — stores remaining seconds precisely
  // ─────────────────────────────────────────────────────────────────────────
  static async pauseAuction(auctionId: string) {
    const auction = await AuctionModel.findById(auctionId);
    if (!auction) throw new AppError('Auction not found', 404);
    if (auction.status !== 'active') throw new AppError('Auction is not active', 400);

    // Capture remaining time before clearing timer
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
      status: 'paused',
      countdownEndsAt: undefined,
    });

    const io = getSocketServer();
    io.to(`auction:${auctionId}`).emit('auction:pause', {
      auctionId,
      status: 'paused',
      remainingSeconds,
    });

    return AuctionService.getAuction(auctionId);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // RESUME — restores the exact remaining seconds
  // ─────────────────────────────────────────────────────────────────────────
  static async resumeAuction(auctionId: string) {
    const auction = await AuctionModel.findById(auctionId);
    if (!auction) throw new AppError('Auction not found', 404);
    if (auction.status !== 'paused') throw new AppError('Auction is not paused', 400);

    await AuctionModel.findByIdAndUpdate(auctionId, { status: 'active' });

    // Resume with stored remaining time (or full duration as fallback)
    const remaining = AuctionService.pausedTimeRemaining.get(auctionId) ?? auction.config.countdownDuration;
    AuctionService.pausedTimeRemaining.delete(auctionId);

    const currentSlot = auction.playerSlots[auction.currentPlayerIndex];
    if (currentSlot?.status === 'active') {
      await AuctionService.startCountdown(auctionId, remaining);
    }

    const io = getSocketServer();
    io.to(`auction:${auctionId}`).emit('auction:resume', { auctionId, status: 'active' });

    return AuctionService.getAuction(auctionId);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // PLACE BID — with budget guard ensuring min-player affordability
  // ─────────────────────────────────────────────────────────────────────────
  static async placeBid(auctionId: string, managerId: string, amount: number) {
    const auction = await AuctionModel.findById(auctionId);
    if (!auction) throw new AppError('Auction not found', 404);
    if (auction.status !== 'active') throw new AppError('Auction is not active', 400);

    const currentSlot = auction.playerSlots[auction.currentPlayerIndex];
    if (!currentSlot || currentSlot.status !== 'active') {
      throw new AppError('No active player for bidding', 400);
    }

    const wallet = auction.managerWallets.find((w) => w.managerId.toString() === managerId);
    if (!wallet) throw new AppError('Manager not found in auction', 403);

    // Validate bid amount.
    // Use currentPlayerBasePrice (stored on auction doc when player was activated via $set)
    // as the floor — never re-derive from currentHighestBid of previous player.
    const playerFloor = (auction as any).currentPlayerBasePrice || 0;
    const minBid = auction.currentHighestBid
      ? auction.currentHighestBid + auction.config.baseBidIncrement
      : playerFloor;

    if (amount < minBid) {
      throw new AppError(`Minimum bid is ₹${minBid}`, 400);
    }

    // Check wallet balance
    if (amount > wallet.remainingBudget) {
      throw new AppError('Insufficient budget', 400);
    }

    // ── Budget guard: ensure manager can still afford min remaining players ──
    const playersStillNeeded = Math.max(
      0,
      auction.config.minPlayersPerManager - wallet.playersAcquired - 1 // -1 because they're buying this one
    );

    if (playersStillNeeded > 0) {
      // Find the min base price among remaining queued/active players (excluding current)
      const remainingSlots = auction.playerSlots.filter(
        (s: any, i: number) =>
          i !== auction.currentPlayerIndex &&
          (s.status === 'queued' || s.status === 'skipped')
      );
      const remainingPlayerIds = remainingSlots.map((s: any) => s.playerId);
      let minBasePrice = auction.config.baseBidIncrement; // safe default
      if (remainingPlayerIds.length > 0) {
        const cheapest = await PlayerModel.findOne({ _id: { $in: remainingPlayerIds } })
          .sort({ basePrice: 1 })
          .select('basePrice')
          .lean();
        if (cheapest?.basePrice) minBasePrice = cheapest.basePrice;
      }

      const budgetAfterBid = wallet.remainingBudget - amount;
      const minBudgetNeeded = playersStillNeeded * minBasePrice;

      if (budgetAfterBid < minBudgetNeeded) {
        throw new AppError(
          `Bid blocked: after this bid you'd have ₹${budgetAfterBid} left but still need ${playersStillNeeded} more player(s) at minimum ₹${minBasePrice} each (₹${minBudgetNeeded} needed). Keep at least ₹${minBudgetNeeded} in reserve.`,
          400
        );
      }
    }

    // Check max players
    if (wallet.playersAcquired >= auction.config.maxPlayersPerManager) {
      throw new AppError('Maximum player limit reached', 400);
    }

    const player = await PlayerModel.findById(currentSlot.playerId);
    if (!player) throw new AppError('Player not found', 404);

    // Check category limits
    if (auction.config.categoryLimits && player.category) {
      const limit =
        auction.config.categoryLimits.get?.(player.category) ||
        (auction.config.categoryLimits as any)[player.category];
      if (limit !== undefined) {
        const acquiredInCategory = await PlayerModel.countDocuments({
          tournamentId: auction.tournamentId,
          teamId: wallet.teamId,
          category: player.category,
        });
        if (acquiredInCategory >= limit) {
          throw new AppError(`Category ${player.category} limit reached`, 400);
        }
      }
    }

    const bidder = await mongoose.model('User').findById(managerId).select('firstName lastName');
    const bidderName = bidder ? `${bidder.firstName} ${bidder.lastName}` : 'Unknown';

    // Fetch team name so all clients can show "Team — Manager" in bid history
    const team = await TeamModel.findById(wallet.teamId).select('name shortName').lean();
    const teamName = (team as any)?.name || (team as any)?.shortName || '';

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

    await AuctionModel.findByIdAndUpdate(auctionId, {
      currentHighestBid: amount,
      currentHighestBidderId: managerId,
      currentBidderName: bidderName,
      currentBidderTeamName: teamName,
      $inc: { totalBids: 1 },
    });

    // Reset countdown to full duration on each bid
    AuctionService.clearCountdown(auctionId);
    await AuctionService.startCountdown(auctionId, auction.config.countdownDuration);

    const io = getSocketServer();
    io.to(`auction:${auctionId}`).emit('auction:bid', {
      auctionId,
      playerId: currentSlot.playerId.toString(),
      managerId,
      managerName: bidderName,
      teamName,
      amount,
      nextMinBid: amount + auction.config.baseBidIncrement,
      timestamp: new Date(),
    });

    return { success: true, amount, nextMinBid: amount + auction.config.baseBidIncrement };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // MARK PLAYER SOLD
  // ─────────────────────────────────────────────────────────────────────────
  static async markPlayerSold(auctionId: string) {
    const auction = await AuctionModel.findById(auctionId);
    if (!auction) throw new AppError('Auction not found', 404);

    const currentSlot = auction.playerSlots[auction.currentPlayerIndex];
    if (!currentSlot) throw new AppError('No current player', 400);

    if (!auction.currentHighestBidderId || !auction.currentHighestBid) {
      return AuctionService.markPlayerSkipped(auctionId, 'No bids received');
    }

    AuctionService.clearCountdown(auctionId);

    const finalPrice = auction.currentHighestBid;
    const buyerId = auction.currentHighestBidderId;

    const slotUpdate: Record<string, unknown> = {};
    slotUpdate[`playerSlots.${auction.currentPlayerIndex}.status`] = 'sold';
    slotUpdate[`playerSlots.${auction.currentPlayerIndex}.soldPrice`] = finalPrice;
    slotUpdate[`playerSlots.${auction.currentPlayerIndex}.soldToManagerId`] = buyerId;
    slotUpdate[`playerSlots.${auction.currentPlayerIndex}.completedAt`] = new Date();

    const walletIndex = auction.managerWallets.findIndex(
      (w) => w.managerId.toString() === buyerId.toString()
    );
    if (walletIndex >= 0) {
      slotUpdate[`managerWallets.${walletIndex}.remainingBudget`] =
        auction.managerWallets[walletIndex].remainingBudget - finalPrice;
      slotUpdate[`managerWallets.${walletIndex}.amountSpent`] =
        auction.managerWallets[walletIndex].amountSpent + finalPrice;
      slotUpdate[`managerWallets.${walletIndex}.playersAcquired`] =
        auction.managerWallets[walletIndex].playersAcquired + 1;
    }

    await AuctionModel.findByIdAndUpdate(auctionId, {
      $set: slotUpdate,
      $unset: {
        currentHighestBid: '',
        currentHighestBidderId: '',
        currentBidderName: '',
        currentPlayerBasePrice: '',
        countdownEndsAt: '',
      },
    });

    const wallet = auction.managerWallets[walletIndex];
    await PlayerModel.findByIdAndUpdate(currentSlot.playerId, {
      auctionEligibility: 'sold',
      soldPrice: finalPrice,
      soldToManagerId: buyerId,
      teamId: wallet?.teamId,
    });

    if (wallet?.teamId) {
      await TeamModel.findByIdAndUpdate(wallet.teamId, {
        $addToSet: { players: currentSlot.playerId },
        $inc: { squadSize: 1, 'budget.spent': finalPrice, 'budget.remaining': -finalPrice },
      });
    }

    const io = getSocketServer();
    io.to(`auction:${auctionId}`).emit('auction:playerSold', {
      auctionId,
      playerId: currentSlot.playerId.toString(),
      soldPrice: finalPrice,
      soldToManagerId: buyerId.toString(),
      soldToManagerName: auction.currentBidderName,
    });

    if (auction.config.autoAdvance) {
      await AuctionService.advanceToNextPlayer(auctionId);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // MARK PLAYER SKIPPED (goes to 2nd round)
  // ─────────────────────────────────────────────────────────────────────────
  static async markPlayerSkipped(auctionId: string, reason = 'Skipped') {
    const auction = await AuctionModel.findById(auctionId);
    if (!auction) throw new AppError('Auction not found', 404);

    AuctionService.clearCountdown(auctionId);

    const currentIndex = auction.currentPlayerIndex;
    const slotUpdate: Record<string, unknown> = {};
    slotUpdate[`playerSlots.${currentIndex}.status`] = 'skipped';
    slotUpdate[`playerSlots.${currentIndex}.unsoldReason`] = reason;

    await AuctionModel.findByIdAndUpdate(auctionId, {
      $set: slotUpdate,
      $unset: {
        currentHighestBid: '',
        currentHighestBidderId: '',
        currentBidderName: '',
        currentPlayerBasePrice: '',
        countdownEndsAt: '',
      },
    });

    const io = getSocketServer();
    io.to(`auction:${auctionId}`).emit('auction:playerSkipped', {
      auctionId,
      playerId: auction.playerSlots[currentIndex].playerId.toString(),
      reason,
    });

    if (auction.config.autoAdvance) {
      await AuctionService.advanceToNextPlayer(auctionId);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // MARK PLAYER PERMANENTLY UNSOLD
  // ─────────────────────────────────────────────────────────────────────────
  static async markPlayerUnsold(auctionId: string, reason = 'No bids') {
    const auction = await AuctionModel.findById(auctionId);
    if (!auction) throw new AppError('Auction not found', 404);

    AuctionService.clearCountdown(auctionId);

    const currentIndex = auction.currentPlayerIndex;
    const slotUpdate: Record<string, unknown> = {};
    slotUpdate[`playerSlots.${currentIndex}.status`] = 'unsold';
    slotUpdate[`playerSlots.${currentIndex}.unsoldReason`] = reason;
    slotUpdate[`playerSlots.${currentIndex}.completedAt`] = new Date();

    await AuctionModel.findByIdAndUpdate(auctionId, {
      $set: slotUpdate,
      $unset: {
        currentHighestBid: '',
        currentHighestBidderId: '',
        currentBidderName: '',
        currentPlayerBasePrice: '',
        countdownEndsAt: '',
      },
    });

    await PlayerModel.findByIdAndUpdate(auction.playerSlots[currentIndex].playerId, {
      auctionEligibility: 'unsold',
    });

    const io = getSocketServer();
    io.to(`auction:${auctionId}`).emit('auction:playerUnsold', {
      auctionId,
      playerId: auction.playerSlots[currentIndex].playerId.toString(),
      reason,
    });

    if (auction.config.autoAdvance) {
      await AuctionService.advanceToNextPlayer(auctionId);
    }
  }

  // ─────────────────────────────────────────────────────────────────────────
  // ADVANCE TO NEXT PLAYER
  // ─────────────────────────────────────────────────────────────────────────
  static async advanceToNextPlayer(auctionId: string) {
    const auction = await AuctionModel.findById(auctionId);
    if (!auction) return;

    const slots = auction.playerSlots;
    const currentIndex = auction.currentPlayerIndex;

    // Find next queued slot after current index
    let nextIndex = currentIndex + 1;
    while (nextIndex < slots.length && slots[nextIndex].status !== 'queued') {
      nextIndex++;
    }

    if (nextIndex < slots.length) {
      await AuctionModel.findByIdAndUpdate(auctionId, { currentPlayerIndex: nextIndex });
      await AuctionService.activateCurrentPlayer(auctionId);
      return;
    }

    // No more first-round queued players
    if ((auction as any).isSecondRound) {
      await AuctionService.completeAuction(auctionId);
      return;
    }

    // Collect skipped players for second round
    const skippedIndices = slots
      .map((s: any, i: number) => ({ s, i }))
      .filter(({ s }: { s: any }) => s.status === 'skipped')
      .map(({ i }: { i: number }) => i);

    if (skippedIndices.length === 0) {
      await AuctionService.completeAuction(auctionId);
      return;
    }

    const resetUpdate: Record<string, unknown> = { isSecondRound: true };
    for (const idx of skippedIndices) {
      resetUpdate[`playerSlots.${idx}.status`] = 'queued';
      resetUpdate[`playerSlots.${idx}.unsoldReason`] = undefined;
    }

    const firstSecondRoundIndex = skippedIndices[0];
    resetUpdate['currentPlayerIndex'] = firstSecondRoundIndex;

    await AuctionModel.findByIdAndUpdate(auctionId, { $set: resetUpdate });

    const io = getSocketServer();
    io.to(`auction:${auctionId}`).emit('auction:secondRound', {
      auctionId,
      message: `Second round starting — ${skippedIndices.length} player(s) get another chance!`,
      skippedCount: skippedIndices.length,
    });

    await AuctionService.activateCurrentPlayer(auctionId);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // ACTIVATE CURRENT PLAYER — resets bid to player's own base price
  // ─────────────────────────────────────────────────────────────────────────
  static async activateCurrentPlayer(auctionId: string) {
    const auction = await AuctionModel.findById(auctionId);
    if (!auction || auction.status !== 'active') return;

    const currentIndex = auction.currentPlayerIndex;
    const currentSlot = auction.playerSlots[currentIndex];
    if (!currentSlot) return;

    // Fetch this player's base price — this becomes the new bid floor
    const player = await PlayerModel.findById(currentSlot.playerId)
      .select('firstName lastName position category basePrice photo skills jerseyNumber')
      .lean();

    const playerBasePrice = player?.basePrice || 0;

    // CRITICAL FIX: use $unset to truly remove fields from MongoDB.
    // Passing `undefined` in a plain update object is silently ignored by Mongoose,
    // leaving the previous player's bid/bidder data in the document.
    // This caused: (a) wrong minBid shown to next player, (b) ghost bidder causing
    // no-bid players to be "sold" to the previous round's highest bidder.
    await AuctionModel.findByIdAndUpdate(auctionId, {
      $set: {
        [`playerSlots.${currentIndex}.status`]: 'active',
        [`playerSlots.${currentIndex}.startedAt`]: new Date(),
        currentPlayerBasePrice: playerBasePrice,
      },
      $unset: {
        currentHighestBid: '',
        currentHighestBidderId: '',
        currentBidderName: '',
        countdownEndsAt: '',
      },
    });

    const io = getSocketServer();
    io.to(`auction:${auctionId}`).emit('auction:playerActivated', {
      auctionId,
      playerIndex: currentIndex,
      player,
      basePrice: playerBasePrice,
      totalPlayers: auction.playerSlots.length,
      isSecondRound: (auction as any).isSecondRound || false,
    });

    await AuctionService.startCountdown(auctionId, auction.config.countdownDuration);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // COUNTDOWN
  // ─────────────────────────────────────────────────────────────────────────
  // We store the player ID that each timer was started for, so we can guard against
  // a stale timer from a previous player firing after the auction moves on.
  private static countdownPlayerIds = new Map<string, string>();

  static async startCountdown(auctionId: string, duration: number) {
    AuctionService.clearCountdown(auctionId);

    // Capture which player this timer belongs to
    const auction = await AuctionModel.findById(auctionId).lean();
    if (!auction) return;
    const currentSlotForTimer = (auction as any).playerSlots[(auction as any).currentPlayerIndex];
    const timerPlayerId = currentSlotForTimer?.playerId?.toString() || '';
    AuctionService.countdownPlayerIds.set(auctionId, timerPlayerId);

    const endsAt = new Date(Date.now() + duration * 1000);
    await AuctionModel.findByIdAndUpdate(auctionId, {
      $set: { countdownEndsAt: endsAt },
    });

    const io = getSocketServer();
    io.to(`auction:${auctionId}`).emit('auction:countdown', {
      auctionId,
      endsAt: endsAt.toISOString(),
      duration,
    });

    const timer = setTimeout(async () => {
      try {
        const freshAuction = await AuctionModel.findById(auctionId);
        if (!freshAuction || freshAuction.status !== 'active') return;

        const currentIndex = freshAuction.currentPlayerIndex;
        const currentSlot = freshAuction.playerSlots[currentIndex];
        if (currentSlot?.status !== 'active') return;

        // CRITICAL GUARD: if the player has changed since this timer was created,
        // this is a ghost timer — discard it silently.
        const expectedPlayerId = AuctionService.countdownPlayerIds.get(auctionId);
        const actualPlayerId = currentSlot.playerId?.toString();
        if (expectedPlayerId && actualPlayerId && expectedPlayerId !== actualPlayerId) {
          logger.warn(`Ghost timer discarded for auction ${auctionId}: expected player ${expectedPlayerId}, got ${actualPlayerId}`);
          return;
        }

        // Double-check there is truly no bidder (not stale data from previous player)
        const hasBid = !!(freshAuction as any).currentHighestBidderId && !!(freshAuction as any).currentHighestBid;

        if (hasBid) {
          await AuctionService.markPlayerSold(auctionId);
        } else {
          if ((freshAuction as any).isSecondRound) {
            await AuctionService.markPlayerUnsold(auctionId, 'No bids in second round');
          } else {
            // First round with no bids → goes to 2nd round, NOT sold to anyone
            await AuctionService.markPlayerSkipped(auctionId, 'Time up — no bids');
          }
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
    // Always clear the player ID guard too
    AuctionService.countdownPlayerIds.delete(auctionId);
  }

  // ─────────────────────────────────────────────────────────────────────────
  // COMPLETE AUCTION
  // ─────────────────────────────────────────────────────────────────────────
  static async completeAuction(auctionId: string) {
    AuctionService.clearCountdown(auctionId);
    AuctionService.pausedTimeRemaining.delete(auctionId);

    await AuctionModel.findByIdAndUpdate(auctionId, {
      status: 'completed',
      activeRoom: false,
      completedAt: new Date(),
    });

    const auction = await AuctionModel.findById(auctionId);
    if (auction) {
      const teamsWithPlayers = auction.managerWallets
        .filter((w: any) => w.playersAcquired > 0)
        .map((w: any) => w.teamId);

      if (teamsWithPlayers.length > 0) {
        await TeamModel.updateMany({ _id: { $in: teamsWithPlayers } }, { isConfirmed: true });
      }

      await TournamentModel.findByIdAndUpdate(auction.tournamentId, {
        status: 'fixture_generation',
      });
    }

    const io = getSocketServer();
    io.to(`auction:${auctionId}`).emit('auction:completed', {
      auctionId,
      message: 'Auction completed! All players have been processed.',
    });
  }

  // ─────────────────────────────────────────────────────────────────────────
  // FORCE END
  // ─────────────────────────────────────────────────────────────────────────
  static async forceEndAuction(auctionId: string) {
    const auction = await AuctionModel.findById(auctionId);
    if (!auction) throw new AppError('Auction not found', 404);
    // if (!['active', 'paused'].includes(auction.status)) {
    //   throw new AppError('Auction is not in an active or paused state', 400);
    // }

    AuctionService.clearCountdown(auctionId);

    const slotUpdate: Record<string, unknown> = {};
    auction.playerSlots.forEach((slot: any, idx: number) => {
      if (['queued', 'active', 'skipped'].includes(slot.status)) {
        slotUpdate[`playerSlots.${idx}.status`] = 'unsold';
        slotUpdate[`playerSlots.${idx}.unsoldReason`] = 'Auction ended by auctioneer';
        slotUpdate[`playerSlots.${idx}.completedAt`] = new Date();
      }
    });

    await AuctionModel.findByIdAndUpdate(auctionId, { $set: slotUpdate });

    const remainingPlayerIds = auction.playerSlots
      .filter((s: any) => ['queued', 'active', 'skipped'].includes(s.status))
      .map((s: any) => s.playerId);

    if (remainingPlayerIds.length > 0) {
      await PlayerModel.updateMany(
        { _id: { $in: remainingPlayerIds } },
        { auctionEligibility: 'unsold' }
      );
    }

    await AuctionService.completeAuction(auctionId);
    return { endedPlayers: remainingPlayerIds.length };
  }

  // ─────────────────────────────────────────────────────────────────────────
  // QUERIES
  // ─────────────────────────────────────────────────────────────────────────
  static async getAuctionBidHistory(auctionId: string, playerId?: string) {
    const filter: Record<string, unknown> = { auctionId };
    if (playerId) filter.playerId = playerId;

    return AuctionBidModel.find(filter)
      .sort({ timestamp: -1 })
      .populate('managerId', 'firstName lastName avatar')
      .populate('playerId', 'firstName lastName position category')
      .limit(100)
      .lean();
  }

  static async getAuctionResults(auctionId: string) {
    const auction = await AuctionModel.findById(auctionId)
      .populate('playerSlots.playerId', 'firstName lastName position category photo basePrice jerseyNumber')
      .populate('playerSlots.soldToManagerId', 'firstName lastName')
      .populate('managerWallets.managerId', 'firstName lastName avatar')
      .populate('managerWallets.teamId', 'name shortName primaryColor')
      .lean();

    if (!auction) throw new AppError('Auction not found', 404);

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

  static async skipPlayer(auctionId: string, reason?: string) {
    const auction = await AuctionModel.findById(auctionId);
    if (!auction) throw new AppError('Auction not active', 400);

    if ((auction as any).isSecondRound) {
      await AuctionService.markPlayerUnsold(auctionId, reason || 'Skipped by auctioneer in second round');
    } else {
      await AuctionService.markPlayerSkipped(auctionId, reason || 'Skipped by auctioneer');
    }
  }

  static async withdrawPlayer(auctionId: string, playerId: string) {
    const auction = await AuctionModel.findById(auctionId);
    if (!auction) throw new AppError('Auction not found', 404);

    const slotIndex = auction.playerSlots.findIndex(
      (s) => s.playerId.toString() === playerId && s.status === 'queued'
    );

    if (slotIndex < 0) throw new AppError('Player not found or not in queue', 404);

    await AuctionModel.findByIdAndUpdate(auctionId, {
      [`playerSlots.${slotIndex}.status`]: 'withdrawn',
    });

    await PlayerModel.findByIdAndUpdate(playerId, { auctionEligibility: 'withdrawn' });
  }
}
