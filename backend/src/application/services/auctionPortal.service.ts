import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import mongoose from 'mongoose';
import { AuctionPortalModel, IAuctionPortal } from '../../infrastructure/database/models/AuctionPortal.model';
import { AssociationModel, TournamentModel } from '../../infrastructure/database/models/Tournament.model';
import { SubscriptionModel } from '../../infrastructure/database/models/Subscription.model';
import { TeamModel } from '../../infrastructure/database/models/Match.model';
import { PlayerModel } from '../../infrastructure/database/models/Player.model';
import { UserModel } from '../../infrastructure/database/models/User.model';
import { AppError } from '../../utils/response';
import { QRCodeService } from '../../infrastructure/qr/qr.service';
import { EmailService } from '../../infrastructure/email/email.service';
import { AuthService } from './auth.service';
import { getSocketServer } from '../../infrastructure/socket/socket.server';
import { assertObjectId, clampPagination } from '../../utils/validation';
import { logger } from '../../utils/logger';

const safeEmit = (portalId: string, event: string, payload: unknown) => {
  try {
    const io = getSocketServer();
    io.to(`auction:${portalId}`).emit(event, payload);
  } catch (err) {
    logger.warn(`Socket emit failed for ${event} on portal ${portalId}:`, err);
  }
};

const calculateAge = (dob: Date): number => {
  if (Number.isNaN(dob.getTime())) throw new AppError('Invalid dateOfBirth', 400);
  const now = new Date();
  if (dob > now) throw new AppError('Date of birth cannot be in the future', 400);
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) age--;
  return age;
};

export class AuctionPortalService {
  private static countdownTimers = new Map<string, NodeJS.Timeout>();
  private static pausedTimeRemaining = new Map<string, number>();
  private static timerGenerations = new Map<string, number>();

  // ─── CREATE ──────────────────────────────────────────────────────────────
  static async create(
    associationId: string,
    dto: {
      name: string;
      description?: string;
      config?: Partial<IAuctionPortal['config']>;
    }
  ) {
    const association = await AssociationModel.findOne({ _id: associationId, isDeleted: false });
    if (!association) throw new AppError('Association not found', 404);
    if (!['auction_only', 'auction_tournament'].includes(association.portalType)) {
      throw new AppError('This association does not have auction portal access.', 403);
    }

    let portal: any = null;
    let roomCode = '';
    for (let attempt = 0; attempt < 5; attempt++) {
      roomCode = crypto.randomBytes(4).toString('hex').toUpperCase();
      try {
        portal = await AuctionPortalModel.create({
          associationId,
          name: dto.name.trim(),
          description: dto.description?.trim(),
          config: { ...dto.config },
          roomCode,
          status: 'config',
        });
        break;
      } catch (err: any) {
        if (err?.code !== 11000 || attempt === 4) throw err;
      }
    }

    try {
      const qrUrl = await QRCodeService.generateAuctionQR(portal._id.toString(), roomCode);
      await AuctionPortalModel.findByIdAndUpdate(portal._id, { qrCodeUrl: qrUrl });
      portal.qrCodeUrl = qrUrl;
    } catch (e) {
      logger.error('QR generation failed for auction portal:', e);
    }

    return portal;
  }

  // ─── GET ─────────────────────────────────────────────────────────────────
  static async getById(
    portalId: string,
    requester?: { role: string; associationId?: string; userId?: string }
  ): Promise<any> {
    assertObjectId(portalId, 'portalId');
    const portal = await AuctionPortalModel.findOne({ _id: portalId, isDeleted: false }).lean();
    if (!portal) throw new AppError('Auction portal not found', 404);

    if (requester && requester.role !== 'super_admin') {
      const sameAssoc =
        requester.associationId && portal.associationId.toString() === requester.associationId;
      const isParticipant = portal.teams.some(
        (t: any) => t.managerId?.toString() === requester.userId
      );
      if (!sameAssoc && !isParticipant) {
        throw new AppError('Access denied', 403);
      }
      // Redact manager emails & pending/rejected players for non-owner participants
      if (!sameAssoc || requester.role !== 'association') {
        return {
          ...portal,
          teams: portal.teams.map(({ managerEmail: _e, ...rest }: any) => rest),
          players: portal.players.filter((p: any) => p.registrationStatus === 'approved'),
        };
      }
    }
    return portal;
  }

  static async list(associationId: string | undefined, query: { page?: number; limit?: number }) {
    const { page, limit, skip } = clampPagination(query.page, query.limit, 10);
    const filter: any = { isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const [portals, total] = await Promise.all([
      AuctionPortalModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(limit).lean(),
      AuctionPortalModel.countDocuments(filter),
    ]);
    return { portals, total, page, limit };
  }

  // ─── UPDATE CONFIG ───────────────────────────────────────────────────────
  static async updateConfig(
    portalId: string,
    associationId: string | undefined,
    dto: {
      name?: string;
      description?: string;
      config?: Partial<IAuctionPortal['config']>;
    }
  ) {
    assertObjectId(portalId, 'portalId');
    const filter: any = { _id: portalId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const portal = await AuctionPortalModel.findOne(filter);
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (!['config', 'open'].includes(portal.status)) {
      throw new AppError('Cannot update config after auction has started.', 400);
    }

    const updates: Record<string, unknown> = {};
    if (dto.name) updates.name = dto.name.trim();
    if (dto.description !== undefined) updates.description = dto.description.trim();
    if (dto.config) {
      const merged = { ...portal.config, ...dto.config };
      if (merged.minPlayersPerManager > merged.maxPlayersPerManager) {
        throw new AppError('minPlayersPerManager cannot exceed maxPlayersPerManager', 400);
      }
      if (merged.baseBidIncrement <= 0) {
        throw new AppError('baseBidIncrement must be positive', 400);
      }
      if (merged.countdownDuration < 5) {
        throw new AppError('countdownDuration must be at least 5 seconds', 400);
      }
      for (const [k, v] of Object.entries(dto.config)) {
        if (v !== undefined) updates[`config.${k}`] = v;
      }
    }

    return AuctionPortalModel.findByIdAndUpdate(portalId, { $set: updates }, { new: true });
  }

  // ─── TEAM MANAGEMENT ─────────────────────────────────────────────────────
  static async addTeam(
    portalId: string,
    associationId: string | undefined,
    dto: {
      managerName: string;
      managerEmail: string;
      teamName: string;
      budget: number;
    }
  ) {
    assertObjectId(portalId, 'portalId');
    if (!Number.isFinite(dto.budget) || dto.budget <= 0) {
      throw new AppError('Team budget must be a positive number', 400);
    }

    const filter: any = { _id: portalId, isDeleted: false };
    if (associationId) filter.associationId = associationId;
    const portal = await AuctionPortalModel.findOne(filter);
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (!['config', 'open'].includes(portal.status)) {
      throw new AppError('Cannot add teams after auction starts.', 400);
    }
    if (portal.teams.length >= portal.config.maxTeams) {
      throw new AppError(`Maximum ${portal.config.maxTeams} teams allowed.`, 400);
    }

    const emailClean = dto.managerEmail.toLowerCase().trim();
    if (portal.teams.some((t) => t.managerEmail.toLowerCase() === emailClean)) {
      throw new AppError('A team with this manager email already exists.', 409);
    }

    const resolvedAssocId = portal.associationId.toString();
    let manager = await UserModel.findOne({ email: emailClean });

    if (manager) {
      if (manager.role !== 'manager') {
        throw new AppError('This email belongs to a non-manager account and cannot be assigned.', 409);
      }
      if (!manager.isActive) {
        throw new AppError('This manager account is deactivated.', 403);
      }
      if (manager.associationId && manager.associationId.toString() !== resolvedAssocId) {
        throw new AppError('This manager belongs to another association.', 403);
      }
    } else {
      // Hash cryptographically random password (never store plaintext) + send setup link
      const randomSecret = crypto.randomBytes(32).toString('hex');
      const passwordHash = await bcrypt.hash(randomSecret, 12);

      manager = await UserModel.create({
        firstName: dto.managerName.trim(),
        lastName: '',
        email: emailClean,
        passwordHash,
        role: 'manager',
        associationId: portal.associationId,
        isActive: true,
        isEmailVerified: false,
      });

      AuthService.createPasswordSetupToken(manager._id.toString(), 24)
        .then((token) => EmailService.sendPasswordSetupEmail(emailClean, dto.managerName.trim(), token))
        .catch((err) => logger.warn('Failed to send portal manager setup email:', err));
    }

    const words = dto.teamName.trim().split(/\s+/);
    const shortName =
      words.length >= 2
        ? (words[0][0] + words[words.length - 1][0]).toUpperCase()
        : dto.teamName.trim().slice(0, 3).toUpperCase();

    const team = {
      managerId: manager._id,
      managerName: dto.managerName.trim(),
      managerEmail: emailClean,
      teamName: dto.teamName.trim(),
      shortName,
      budget: dto.budget,
      initialBudget: dto.budget,
      remainingBudget: dto.budget,
      amountSpent: 0,
      playersAcquired: 0,
    };

    return AuctionPortalModel.findOneAndUpdate(
      { _id: portalId, isDeleted: false, status: { $in: ['config', 'open'] } },
      { $push: { teams: team } },
      { new: true }
    );
  }

  static async removeTeam(portalId: string, associationId: string | undefined, teamId: string) {
    assertObjectId(portalId, 'portalId');
    assertObjectId(teamId, 'teamId');
    const filter: any = { _id: portalId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const portal = await AuctionPortalModel.findOne(filter);
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (!['config', 'open'].includes(portal.status)) {
      throw new AppError('Cannot remove teams after auction starts.', 400);
    }

    return AuctionPortalModel.findByIdAndUpdate(
      portalId,
      { $pull: { teams: { _id: new mongoose.Types.ObjectId(teamId) } } },
      { new: true }
    );
  }

  // ─── PLAYER MANAGEMENT ───────────────────────────────────────────────────
  static async addPlayer(
    portalId: string,
    associationId: string | undefined,
    dto: {
      firstName: string;
      lastName?: string;
      dateOfBirth: string;
      position: string;
      category?: string;
      nationality?: string;
      jerseyNumber?: number;
      basePrice: number;
      bio?: string;
      skills?: any;
      qrRegistered?: boolean;
    }
  ) {
    assertObjectId(portalId, 'portalId');
    const basePrice = Number.isFinite(dto.basePrice) ? Number(dto.basePrice) : 0;
    if (basePrice < 0) throw new AppError('Base price cannot be negative', 400);

    const filter: any = { _id: portalId, isDeleted: false };
    if (associationId) filter.associationId = associationId;
    const portal = await AuctionPortalModel.findOne(filter);
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (!['config', 'open'].includes(portal.status)) {
      throw new AppError('Cannot add players after auction starts.', 400);
    }

    const activeCount = portal.players.filter((p) => p.registrationStatus !== 'rejected').length;
    if (activeCount >= portal.config.maxPlayersTotal) {
      throw new AppError(`Maximum ${portal.config.maxPlayersTotal} players allowed.`, 400);
    }

    const dob = new Date(dto.dateOfBirth);
    const age = calculateAge(dob);

    // Prevent duplicate name + DOB in the same portal
    const fullName = `${dto.firstName.trim()} ${(dto.lastName || '').trim()}`.toLowerCase();
    const isDuplicate = portal.players.some(
      (p) =>
        p.registrationStatus !== 'rejected' &&
        `${p.firstName} ${p.lastName || ''}`.trim().toLowerCase() === fullName &&
        new Date(p.dateOfBirth).toISOString().slice(0, 10) === dob.toISOString().slice(0, 10)
    );
    if (isDuplicate) {
      throw new AppError('A player with the same name and date of birth is already registered.', 409);
    }

    const registrationNumber = `AP-${Date.now()}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

    const player: any = {
      firstName: dto.firstName.trim(),
      lastName: (dto.lastName || '').trim(),
      dateOfBirth: dob,
      age,
      position: dto.position,
      category: dto.category || 'uncategorized',
      nationality: dto.nationality?.trim(),
      jerseyNumber: dto.jerseyNumber,
      basePrice,
      bio: dto.bio?.trim(),
      skills: dto.skills || { overall: 70 },
      registrationNumber,
      registrationStatus: dto.qrRegistered ? 'pending' : 'approved',
      qrRegistered: Boolean(dto.qrRegistered),
      auctionStatus: 'queued',
      order: portal.players.length,
    };

    const updated = await AuctionPortalModel.findOneAndUpdate(
      { _id: portalId, isDeleted: false, status: { $in: ['config', 'open'] } },
      { $push: { players: player } },
      { new: true }
    );

    if (!updated) throw new AppError('Auction portal registration closed', 400);

    return {
      portal: updated,
      registration: {
        registrationNumber,
        registrationStatus: player.registrationStatus,
        firstName: player.firstName,
        lastName: player.lastName,
        position: player.position,
      },
    };
  }

  static async registerPlayerViaQR(
    roomCode: string,
    dto: {
      firstName: string;
      lastName?: string;
      dateOfBirth: string;
      position: string;
      category?: string;
      nationality?: string;
      basePrice?: number;
    }
  ) {
    const portal = await AuctionPortalModel.findOne({ roomCode: roomCode.toUpperCase(), status: 'open', isDeleted: false });
    if (!portal) throw new AppError('Auction registration is not currently open', 404);

    const { registration } = await AuctionPortalService.addPlayer(
      portal._id.toString(),
      portal.associationId.toString(),
      {
        firstName: dto.firstName,
        lastName: dto.lastName,
        dateOfBirth: dto.dateOfBirth,
        position: dto.position,
        category: dto.category,
        nationality: dto.nationality,
        basePrice: dto.basePrice ?? 0,
        qrRegistered: true,
      }
    );

    // Return minimal confirmation only (never leak full portal PII / budgets publicly)
    return registration;
  }

  static async approvePlayer(portalId: string, associationId: string | undefined, playerId: string) {
    assertObjectId(portalId, 'portalId');
    assertObjectId(playerId, 'playerId');
    const filter: any = { _id: portalId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const portal = await AuctionPortalModel.findOne(filter);
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (!['config', 'open'].includes(portal.status)) {
      throw new AppError('Cannot approve players after auction has started.', 400);
    }

    const approvedCount = portal.players.filter((p) => p.registrationStatus === 'approved').length;
    const target = portal.players.find((p: any) => p._id?.toString() === playerId);
    if (!target) throw new AppError('Player not found', 404);
    if (target.registrationStatus !== 'approved' && approvedCount >= portal.config.maxPlayersTotal) {
      throw new AppError(`Maximum ${portal.config.maxPlayersTotal} approved players reached.`, 400);
    }

    return AuctionPortalModel.findOneAndUpdate(
      { _id: portalId, 'players._id': new mongoose.Types.ObjectId(playerId) },
      { $set: { 'players.$.registrationStatus': 'approved' } },
      { new: true }
    );
  }

  static async rejectPlayer(portalId: string, associationId: string | undefined, playerId: string) {
    assertObjectId(portalId, 'portalId');
    assertObjectId(playerId, 'playerId');
    const filter: any = { _id: portalId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const portal = await AuctionPortalModel.findOne(filter);
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (!['config', 'open'].includes(portal.status)) {
      throw new AppError('Cannot reject players after auction has started.', 400);
    }

    return AuctionPortalModel.findOneAndUpdate(
      { _id: portalId, 'players._id': new mongoose.Types.ObjectId(playerId) },
      { $set: { 'players.$.registrationStatus': 'rejected' } },
      { new: true }
    );
  }

  static async removePlayer(portalId: string, associationId: string | undefined, playerId: string) {
    assertObjectId(portalId, 'portalId');
    assertObjectId(playerId, 'playerId');
    const filter: any = { _id: portalId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const portal = await AuctionPortalModel.findOne(filter);
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (!['config', 'open'].includes(portal.status)) {
      throw new AppError('Cannot remove players after auction starts.', 400);
    }

    return AuctionPortalModel.findByIdAndUpdate(
      portalId,
      { $pull: { players: { _id: new mongoose.Types.ObjectId(playerId) } } },
      { new: true }
    );
  }

  static async openRegistration(portalId: string, associationId: string | undefined) {
    assertObjectId(portalId, 'portalId');
    const filter: any = { _id: portalId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const portal = await AuctionPortalModel.findOne(filter);
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (portal.status !== 'config') throw new AppError('Already open or past config stage.', 400);
    return AuctionPortalModel.findByIdAndUpdate(portalId, { status: 'open' }, { new: true });
  }

  // ─── LIVE AUCTION ENGINE FOR STANDALONE PORTALS ──────────────────────────
  static async startAuction(
    portalId: string,
    associationId: string | undefined,
    auctioneerId: string
  ): Promise<any> {
    assertObjectId(portalId, 'portalId');
    const filter: any = { _id: portalId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const portal = await AuctionPortalModel.findOne(filter);
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (!['config', 'open'].includes(portal.status)) {
      throw new AppError('Auction already started or finished.', 400);
    }

    const approvedPlayers = portal.players.filter((p) => p.registrationStatus === 'approved');
    if (approvedPlayers.length < portal.config.minPlayersToStart) {
      throw new AppError(
        `Need at least ${portal.config.minPlayersToStart} approved players to start. Currently have ${approvedPlayers.length}.`,
        400
      );
    }
    if (portal.teams.length < 2) {
      throw new AppError('Need at least 2 teams to start an auction.', 400);
    }
    const minRequired = portal.teams.length * portal.config.minPlayersPerManager;
    if (approvedPlayers.length < minRequired) {
      throw new AppError(
        `Need at least ${minRequired} approved players for ${portal.teams.length} teams.`,
        400
      );
    }

    const sortedBases = approvedPlayers.map((p) => Number(p.basePrice ?? 0)).sort((a, b) => a - b);
    const minBudgetNeeded = sortedBases
      .slice(0, portal.config.minPlayersPerManager)
      .reduce((s, v) => s + v, 0);
    for (const t of portal.teams) {
      if (t.budget < minBudgetNeeded) {
        throw new AppError(
          `Team ${t.teamName} budget ₹${t.budget} is too low (needs at least ₹${minBudgetNeeded}).`,
          400
        );
      }
    }

    // Reorder so approved players come first with contiguous order indices
    const otherPlayers = portal.players.filter((p) => p.registrationStatus !== 'approved');
    let orderIdx = 0;
    const updatedPlayers = [
      ...approvedPlayers.map((p: any) => ({ ...(p.toObject?.() ?? p), order: orderIdx++, auctionStatus: 'queued' })),
      ...otherPlayers.map((p: any) => ({ ...(p.toObject?.() ?? p), order: orderIdx++ })),
    ];

    const initializedTeams = portal.teams.map((t: any) => ({
      ...(t.toObject?.() ?? t),
      initialBudget: t.budget,
      remainingBudget: t.budget,
      amountSpent: 0,
      playersAcquired: 0,
    }));

    const updated = await AuctionPortalModel.findByIdAndUpdate(
      portalId,
      {
        $set: {
          status: 'active',
          activeRoom: true,
          auctioneerId: new mongoose.Types.ObjectId(auctioneerId),
          currentPlayerIndex: 0,
          startedAt: new Date(),
          isSecondRound: false,
          players: updatedPlayers,
          teams: initializedTeams,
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

    safeEmit(portalId, 'auction:start', {
      auctionId: portalId,
      status: 'active',
      message: 'Auction has started!',
    });

    await AuctionPortalService.activateCurrentPlayer(portalId);
    return AuctionPortalService.getById(portalId);
  }

  static async activateCurrentPlayer(portalId: string) {
    const portal = await AuctionPortalModel.findOne({ _id: portalId, isDeleted: false });
    if (!portal || portal.status !== 'active') return;

    let idx = portal.currentPlayerIndex;
    while (
      idx < portal.players.length &&
      (portal.players[idx].registrationStatus !== 'approved' || portal.players[idx].auctionStatus !== 'queued')
    ) {
      idx++;
    }
    if (idx >= portal.players.length) {
      await AuctionPortalService.completeAuction(portalId);
      return;
    }

    const player = portal.players[idx];
    const basePrice = Number(player.basePrice ?? 0);

    await AuctionPortalModel.findByIdAndUpdate(portalId, {
      $set: {
        currentPlayerIndex: idx,
        [`players.${idx}.auctionStatus`]: 'active',
        currentPlayerBasePrice: basePrice,
      },
      $unset: {
        currentHighestBid: 1,
        currentHighestBidderId: 1,
        currentBidderName: 1,
        currentBidderTeamName: 1,
        countdownEndsAt: 1,
      },
    });

    safeEmit(portalId, 'auction:playerActivated', {
      auctionId: portalId,
      playerIndex: idx,
      player,
      basePrice,
      totalPlayers: portal.players.filter((p) => p.registrationStatus === 'approved').length,
      isSecondRound: portal.isSecondRound || false,
    });

    await AuctionPortalService.startCountdown(portalId, portal.config.countdownDuration);
  }

  static async startCountdown(portalId: string, duration: number) {
    AuctionPortalService.clearCountdown(portalId);
    const generation = (AuctionPortalService.timerGenerations.get(portalId) || 0) + 1;
    AuctionPortalService.timerGenerations.set(portalId, generation);

    const portal = await AuctionPortalModel.findOne({ _id: portalId, isDeleted: false }).lean();
    if (!portal || AuctionPortalService.timerGenerations.get(portalId) !== generation) return;
    const expectedPlayerId = portal.players[portal.currentPlayerIndex]?._id?.toString() || '';

    const endsAt = new Date(Date.now() + duration * 1000);
    await AuctionPortalModel.findByIdAndUpdate(portalId, { $set: { countdownEndsAt: endsAt } });
    if (AuctionPortalService.timerGenerations.get(portalId) !== generation) return;

    safeEmit(portalId, 'auction:countdown', { auctionId: portalId, endsAt: endsAt.toISOString(), duration });

    const timer = setTimeout(async () => {
      try {
        if (AuctionPortalService.timerGenerations.get(portalId) !== generation) return;
        const fresh = await AuctionPortalModel.findOne({ _id: portalId, isDeleted: false });
        if (!fresh || fresh.status !== 'active') return;
        const cur = fresh.players[fresh.currentPlayerIndex];
        if (!cur || cur.auctionStatus !== 'active' || cur._id?.toString() !== expectedPlayerId) return;

        const hasBid =
          Boolean(fresh.currentHighestBidderId) &&
          fresh.currentHighestBid !== undefined &&
          fresh.currentHighestBid !== null;

        if (hasBid) {
          await AuctionPortalService.markPlayerSold(portalId);
        } else if (fresh.isSecondRound || !fresh.config.unsoldReturnToPool) {
          await AuctionPortalService.markPlayerUnsold(portalId, 'Time up — no bids');
        } else {
          await AuctionPortalService.markPlayerSkipped(portalId, 'Time up — no bids');
        }
      } catch (err) {
        logger.error('Portal countdown error:', err);
      }
    }, duration * 1000);

    AuctionPortalService.countdownTimers.set(portalId, timer);
  }

  static clearCountdown(portalId: string) {
    const t = AuctionPortalService.countdownTimers.get(portalId);
    if (t) {
      clearTimeout(t);
      AuctionPortalService.countdownTimers.delete(portalId);
    }
    AuctionPortalService.timerGenerations.set(
      portalId,
      (AuctionPortalService.timerGenerations.get(portalId) || 0) + 1
    );
  }

  static async placeBid(portalId: string, managerId: string, amount: number) {
    assertObjectId(portalId, 'portalId');
    if (!Number.isFinite(amount) || !Number.isInteger(amount) || amount < 0) {
      throw new AppError('Bid amount must be a non-negative integer', 400);
    }

    const portal = await AuctionPortalModel.findOne({ _id: portalId, isDeleted: false });
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (portal.status !== 'active') throw new AppError('Auction is not active', 400);

    const idx = portal.currentPlayerIndex;
    const player = portal.players[idx];
    if (!player || player.auctionStatus !== 'active') {
      throw new AppError('No active player for bidding', 400);
    }

    const team = portal.teams.find((t) => t.managerId.toString() === managerId);
    if (!team) throw new AppError('Manager not found in auction portal', 403);
    if (portal.currentHighestBidderId?.toString() === managerId) {
      throw new AppError('You are already the highest bidder', 400);
    }

    const baseFloor = Number(portal.currentPlayerBasePrice ?? player.basePrice ?? 0);
    const hasBid = portal.currentHighestBid !== undefined && portal.currentHighestBid !== null;
    const minBid = hasBid ? portal.currentHighestBid! + portal.config.baseBidIncrement : baseFloor;
    if (amount < minBid) throw new AppError(`Minimum bid is ₹${minBid}`, 400);

    const remaining = team.remainingBudget ?? team.budget;
    if (amount > remaining) throw new AppError('Insufficient budget', 400);
    if ((team.playersAcquired ?? 0) >= portal.config.maxPlayersPerManager) {
      throw new AppError('Maximum player limit reached', 400);
    }

    const stillNeeded = Math.max(0, portal.config.minPlayersPerManager - (team.playersAcquired ?? 0) - 1);
    if (stillNeeded > 0) {
      const remBases = portal.players
        .filter((p, i) => i !== idx && p.registrationStatus === 'approved' && ['queued', 'skipped'].includes(p.auctionStatus))
        .map((p) => Number(p.basePrice ?? 0))
        .sort((a, b) => a - b);
      let reserve = 0;
      for (let i = 0; i < stillNeeded; i++) {
        reserve += remBases[i] !== undefined ? remBases[i] : portal.config.baseBidIncrement;
      }
      if (remaining - amount < reserve) {
        throw new AppError(`Bid blocked: keep at least ₹${reserve} in reserve for ${stillNeeded} remaining player(s).`, 400);
      }
    }

    const updated = await AuctionPortalModel.findOneAndUpdate(
      {
        _id: portalId,
        status: 'active',
        currentPlayerIndex: idx,
        [`players.${idx}.auctionStatus`]: 'active',
        $or: [
          { currentHighestBid: { $exists: false } },
          { currentHighestBid: null },
          { currentHighestBid: { $lte: amount - portal.config.baseBidIncrement } },
        ],
      },
      {
        $set: {
          currentHighestBid: amount,
          currentHighestBidderId: new mongoose.Types.ObjectId(managerId),
          currentBidderName: team.managerName,
          currentBidderTeamName: team.teamName,
        },
        $inc: { totalBids: 1 },
        $push: {
          bids: {
            $each: [
              {
                playerId: player._id,
                managerId: new mongoose.Types.ObjectId(managerId),
                managerName: team.managerName,
                teamId: team._id,
                teamName: team.teamName,
                amount,
                timestamp: new Date(),
              },
            ],
            $slice: -200,
          },
        },
      },
      { new: true }
    );
    if (!updated) throw new AppError('Higher bid already placed or round changed.', 409);

    AuctionPortalService.clearCountdown(portalId);
    await AuctionPortalService.startCountdown(portalId, portal.config.countdownDuration);

    const nextMinBid = amount + portal.config.baseBidIncrement;
    safeEmit(portalId, 'auction:bid', {
      auctionId: portalId,
      playerId: player._id?.toString(),
      managerId,
      managerName: team.managerName,
      teamName: team.teamName,
      amount,
      nextMinBid,
      timestamp: new Date(),
    });
    return { success: true, amount, nextMinBid };
  }

  static async markPlayerSold(portalId: string) {
    const portal = await AuctionPortalModel.findOne({ _id: portalId, isDeleted: false });
    if (!portal) return;
    const idx = portal.currentPlayerIndex;
    const player = portal.players[idx];
    if (!player || player.auctionStatus !== 'active') return;

    if (!portal.currentHighestBidderId || portal.currentHighestBid == null) {
      return AuctionPortalService.markPlayerSkipped(portalId, 'No bids received');
    }
    AuctionPortalService.clearCountdown(portalId);

    const price = portal.currentHighestBid;
    const buyerId = portal.currentHighestBidderId;
    const teamIdx = portal.teams.findIndex((t) => t.managerId.toString() === buyerId.toString());
    if (teamIdx < 0) return;
    const team = portal.teams[teamIdx];

    const updated = await AuctionPortalModel.findOneAndUpdate(
      { _id: portalId, currentPlayerIndex: idx, [`players.${idx}.auctionStatus`]: 'active' },
      {
        $set: {
          [`players.${idx}.auctionStatus`]: 'sold',
          [`players.${idx}.soldPrice`]: price,
          [`players.${idx}.soldToManagerId`]: buyerId,
          [`players.${idx}.soldToManagerName`]: team.managerName,
          [`players.${idx}.soldToTeamId`]: team._id,
          [`players.${idx}.soldToTeamName`]: team.teamName,
        },
        $inc: {
          [`teams.${teamIdx}.remainingBudget`]: -price,
          [`teams.${teamIdx}.amountSpent`]: price,
          [`teams.${teamIdx}.playersAcquired`]: 1,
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

    safeEmit(portalId, 'auction:playerSold', {
      auctionId: portalId,
      playerId: player._id?.toString(),
      soldPrice: price,
      soldToManagerId: buyerId.toString(),
      soldToManagerName: team.managerName,
      soldToTeamName: team.teamName,
    });

    if (portal.config.autoAdvance) {
      await AuctionPortalService.advanceToNextPlayer(portalId);
    }
  }

  static async markPlayerSkipped(portalId: string, reason = 'Skipped') {
    const portal = await AuctionPortalModel.findOne({ _id: portalId, isDeleted: false });
    if (!portal) return;
    const idx = portal.currentPlayerIndex;
    const player = portal.players[idx];
    if (!player || player.auctionStatus !== 'active') return;
    AuctionPortalService.clearCountdown(portalId);

    const updated = await AuctionPortalModel.findOneAndUpdate(
      { _id: portalId, currentPlayerIndex: idx, [`players.${idx}.auctionStatus`]: 'active' },
      {
        $set: { [`players.${idx}.auctionStatus`]: 'skipped', [`players.${idx}.unsoldReason`]: reason },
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

    safeEmit(portalId, 'auction:playerSkipped', { auctionId: portalId, playerId: player._id?.toString(), reason });
    if (portal.config.autoAdvance) await AuctionPortalService.advanceToNextPlayer(portalId);
  }

  static async markPlayerUnsold(portalId: string, reason = 'No bids') {
    const portal = await AuctionPortalModel.findOne({ _id: portalId, isDeleted: false });
    if (!portal) return;
    const idx = portal.currentPlayerIndex;
    const player = portal.players[idx];
    if (!player || player.auctionStatus !== 'active') return;
    AuctionPortalService.clearCountdown(portalId);

    const updated = await AuctionPortalModel.findOneAndUpdate(
      { _id: portalId, currentPlayerIndex: idx, [`players.${idx}.auctionStatus`]: 'active' },
      {
        $set: { [`players.${idx}.auctionStatus`]: 'unsold', [`players.${idx}.unsoldReason`]: reason },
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

    safeEmit(portalId, 'auction:playerUnsold', { auctionId: portalId, playerId: player._id?.toString(), reason });
    if (portal.config.autoAdvance) await AuctionPortalService.advanceToNextPlayer(portalId);
  }

  static async advanceToNextPlayer(portalId: string) {
    const portal = await AuctionPortalModel.findOne({ _id: portalId, isDeleted: false });
    if (!portal || portal.status !== 'active') return;

    let nextIdx = portal.currentPlayerIndex + 1;
    while (
      nextIdx < portal.players.length &&
      (portal.players[nextIdx].registrationStatus !== 'approved' || portal.players[nextIdx].auctionStatus !== 'queued')
    ) {
      nextIdx++;
    }
    if (nextIdx < portal.players.length) {
      await AuctionPortalModel.findByIdAndUpdate(portalId, { currentPlayerIndex: nextIdx });
      await AuctionPortalService.activateCurrentPlayer(portalId);
      return;
    }

    if (portal.isSecondRound || !portal.config.unsoldReturnToPool) {
      await AuctionPortalService.completeAuction(portalId);
      return;
    }

    const skippedIndices = portal.players
      .map((p, i) => ({ p, i }))
      .filter(({ p }) => p.registrationStatus === 'approved' && p.auctionStatus === 'skipped')
      .map(({ i }) => i);
    if (skippedIndices.length === 0) {
      await AuctionPortalService.completeAuction(portalId);
      return;
    }

    const setUpdate: Record<string, unknown> = { isSecondRound: true, currentPlayerIndex: skippedIndices[0] };
    const unsetUpdate: Record<string, unknown> = {};
    for (const i of skippedIndices) {
      setUpdate[`players.${i}.auctionStatus`] = 'queued';
      unsetUpdate[`players.${i}.unsoldReason`] = 1;
    }
    await AuctionPortalModel.findByIdAndUpdate(portalId, { $set: setUpdate, $unset: unsetUpdate });
    safeEmit(portalId, 'auction:secondRound', {
      auctionId: portalId,
      message: `Second round starting — ${skippedIndices.length} player(s) get another chance!`,
      skippedCount: skippedIndices.length,
    });
    await AuctionPortalService.activateCurrentPlayer(portalId);
  }

  static async pauseAuction(portalId: string, associationId?: string): Promise<any> {
    assertObjectId(portalId, 'portalId');
    const filter: any = { _id: portalId, isDeleted: false };
    if (associationId) filter.associationId = associationId;
    const portal = await AuctionPortalModel.findOne(filter);
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (portal.status !== 'active') throw new AppError('Auction is not active', 400);

    const remainingSeconds = portal.countdownEndsAt
      ? Math.max(1, Math.ceil((new Date(portal.countdownEndsAt).getTime() - Date.now()) / 1000))
      : portal.config.countdownDuration;
    AuctionPortalService.clearCountdown(portalId);
    AuctionPortalService.pausedTimeRemaining.set(portalId, remainingSeconds);
    await AuctionPortalModel.findByIdAndUpdate(portalId, { $set: { status: 'paused' }, $unset: { countdownEndsAt: 1 } });
    safeEmit(portalId, 'auction:pause', { auctionId: portalId, status: 'paused', remainingSeconds });
    return AuctionPortalService.getById(portalId);
  }

  static async resumeAuction(portalId: string, associationId?: string): Promise<any> {
    assertObjectId(portalId, 'portalId');
    const filter: any = { _id: portalId, isDeleted: false, status: 'paused' };
    if (associationId) filter.associationId = associationId;
    const portal = await AuctionPortalModel.findOneAndUpdate(filter, { $set: { status: 'active' } }, { new: true });
    if (!portal) throw new AppError('Auction portal not found or not paused', 400);

    const remaining = AuctionPortalService.pausedTimeRemaining.get(portalId) ?? portal.config.countdownDuration;
    AuctionPortalService.pausedTimeRemaining.delete(portalId);
    if (portal.players[portal.currentPlayerIndex]?.auctionStatus === 'active') {
      await AuctionPortalService.startCountdown(portalId, remaining);
    }
    safeEmit(portalId, 'auction:resume', { auctionId: portalId, status: 'active' });
    return AuctionPortalService.getById(portalId);
  }

  static async skipPlayer(portalId: string, associationId?: string, reason?: string): Promise<any> {
    assertObjectId(portalId, 'portalId');
    const filter: any = { _id: portalId, isDeleted: false };
    if (associationId) filter.associationId = associationId;
    const portal = await AuctionPortalModel.findOne(filter);
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (portal.status !== 'active') throw new AppError('Auction is not active', 400);

    if (portal.isSecondRound || !portal.config.unsoldReturnToPool) {
      await AuctionPortalService.markPlayerUnsold(portalId, reason || 'Skipped by auctioneer');
    } else {
      await AuctionPortalService.markPlayerSkipped(portalId, reason || 'Skipped by auctioneer');
    }
    return AuctionPortalService.getById(portalId);
  }

  static async completeAuction(portalId: string) {
    AuctionPortalService.clearCountdown(portalId);
    AuctionPortalService.pausedTimeRemaining.delete(portalId);
    const updated = await AuctionPortalModel.findOneAndUpdate(
      { _id: portalId, isDeleted: false, status: { $ne: 'completed' } },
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
      }
    );
    if (!updated) return;
    safeEmit(portalId, 'auction:completed', { auctionId: portalId, message: 'Auction completed!' });
  }

  static async forceEndAuction(portalId: string, associationId?: string) {
    assertObjectId(portalId, 'portalId');
    const filter: any = { _id: portalId, isDeleted: false };
    if (associationId) filter.associationId = associationId;
    const portal = await AuctionPortalModel.findOne(filter);
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (!['active', 'paused'].includes(portal.status)) {
      throw new AppError('Auction is not active or paused', 400);
    }

    AuctionPortalService.clearCountdown(portalId);
    const updates: Record<string, unknown> = {};
    let endedCount = 0;
    portal.players.forEach((p, idx) => {
      if (p.registrationStatus === 'approved' && ['queued', 'active', 'skipped'].includes(p.auctionStatus)) {
        updates[`players.${idx}.auctionStatus`] = 'unsold';
        updates[`players.${idx}.unsoldReason`] = 'Auction ended by auctioneer';
        endedCount++;
      }
    });
    if (Object.keys(updates).length > 0) {
      await AuctionPortalModel.findByIdAndUpdate(portalId, { $set: updates });
    }
    await AuctionPortalService.completeAuction(portalId);
    return { endedPlayers: endedCount };
  }

  static async restartAuction(portalId: string, associationId?: string): Promise<any> {
    assertObjectId(portalId, 'portalId');
    const filter: any = { _id: portalId, isDeleted: false };
    if (associationId) filter.associationId = associationId;
    const portal = await AuctionPortalModel.findOne(filter);
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (portal.status === 'completed') throw new AppError('Completed auctions cannot be restarted', 400);

    AuctionPortalService.clearCountdown(portalId);
    AuctionPortalService.pausedTimeRemaining.delete(portalId);

    const resetPlayers = portal.players.map((p: any) => ({
      ...(p.toObject?.() ?? p),
      auctionStatus: 'queued',
      soldPrice: undefined,
      soldToManagerId: undefined,
      soldToManagerName: undefined,
      soldToTeamId: undefined,
      soldToTeamName: undefined,
      unsoldReason: undefined,
    }));
    const resetTeams = portal.teams.map((t: any) => ({
      ...(t.toObject?.() ?? t),
      initialBudget: t.budget,
      remainingBudget: t.budget,
      amountSpent: 0,
      playersAcquired: 0,
    }));

    await AuctionPortalModel.findByIdAndUpdate(portalId, {
      $set: {
        status: 'open',
        activeRoom: false,
        currentPlayerIndex: 0,
        totalBids: 0,
        isSecondRound: false,
        bids: [],
        players: resetPlayers,
        teams: resetTeams,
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
      },
    });
    safeEmit(portalId, 'auction:restarted', { auctionId: portalId, message: 'Auction restarted.' });
    return AuctionPortalService.getById(portalId);
  }

  static async getBidHistory(portalId: string, requester?: { role: string; associationId?: string; userId?: string }) {
    const portal = await AuctionPortalService.getById(portalId, requester);
    return [...((portal as any).bids || [])].reverse().slice(0, 100);
  }

  static async getResults(
    portalId: string,
    requester?: { role: string; associationId?: string; userId?: string }
  ) {
    const portal: any = await AuctionPortalService.getById(portalId, requester);
    const approved = (portal.players || []).filter((p: any) => p.registrationStatus === 'approved');
    const soldPlayers = approved.filter((p: any) => p.auctionStatus === 'sold');
    const unsoldPlayers = approved.filter((p: any) => p.auctionStatus === 'unsold');
    const totalRevenue = soldPlayers.reduce((sum: number, p: any) => sum + (p.soldPrice || 0), 0);

    return {
      portal,
      summary: {
        totalPlayers: approved.length,
        soldPlayers: soldPlayers.length,
        unsoldPlayers: unsoldPlayers.length,
        totalRevenue,
        totalBids: portal.totalBids || 0,
        totalTeams: (portal.teams || []).length,
      },
      soldPlayers,
      unsoldPlayers,
    };
  }

  // ─── CONVERT TO TOURNAMENT (atomic claim + accurate budget carry-over) ──
  static async convertToTournament(
    portalId: string,
    associationId: string | undefined,
    dto: {
      tournamentName?: string;
      startDate: string;
      endDate: string;
      venue?: string;
      paymentReference?: string;
    },
    isSuperAdmin = false
  ) {
    assertObjectId(portalId, 'portalId');
    const filter: any = { _id: portalId, isDeleted: false };
    if (!isSuperAdmin && associationId) filter.associationId = associationId;

    const portal = await AuctionPortalModel.findOne(filter);
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (portal.status !== 'completed') {
      throw new AppError('Auction must be completed before converting.', 400);
    }
    if (portal.convertedTournamentId) {
      throw new AppError('This auction has already been converted to a tournament.', 409);
    }

    // Reserve conversion slot atomically using a placeholder ObjectId
    const reservedTournamentId = new mongoose.Types.ObjectId();
    const claimed = await AuctionPortalModel.findOneAndUpdate(
      { _id: portalId, status: 'completed', convertedTournamentId: { $exists: false } },
      { $set: { convertedTournamentId: reservedTournamentId } },
      { new: true }
    );
    if (!claimed) {
      throw new AppError('This auction is already being converted or has been converted.', 409);
    }

    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime()) || endDate <= startDate) {
      await AuctionPortalModel.findByIdAndUpdate(portalId, { $unset: { convertedTournamentId: 1 } });
      throw new AppError('Valid startDate and endDate (end > start) are required.', 400);
    }

    const createdTeamIds: mongoose.Types.ObjectId[] = [];
    const createdPlayerIds: mongoose.Types.ObjectId[] = [];
    let newTournament: any = null;

    try {
      const slug = `${portal.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now()}`;
      newTournament = await TournamentModel.create({
        _id: reservedTournamentId,
        associationId: portal.associationId,
        name: dto.tournamentName || `${portal.name} Tournament`,
        slug,
        format: 'franchise_league',
        status: 'registration_closed',
        registrationDeadline: new Date(),
        startDate,
        endDate,
        venue: dto.venue,
        maxTeams: portal.teams.length,
        registeredTeams: portal.teams.length,
        squadRules: {
          minPlayers: portal.config.minPlayersPerManager,
          maxPlayers: portal.config.maxPlayersPerManager,
        },
        settings: {
          publicRegistration: false,
          showStandings: true,
          showStats: true,
          allowInHandPayment: false,
          requirePaymentBeforeApproval: false,
        },
      });

      const TEAM_COLORS = [
        '#ef4444', '#3b82f6', '#22c55e', '#f97316', '#a855f7',
        '#14b8a6', '#eab308', '#ec4899', '#06b6d4', '#84cc16',
      ];
      let colorIdx = 0;

      for (const apTeam of portal.teams) {
        const primary = TEAM_COLORS[colorIdx++ % TEAM_COLORS.length];
        const words = apTeam.teamName.trim().split(/\s+/);
        const shortName =
          words.length >= 2
            ? (words[0][0] + words[words.length - 1][0]).toUpperCase()
            : apTeam.teamName.slice(0, 3).toUpperCase();

        const soldToThisTeam = portal.players.filter(
          (p) =>
            p.auctionStatus === 'sold' &&
            p.soldToManagerId?.toString() === apTeam.managerId.toString()
        );
        const actualSpent = soldToThisTeam.reduce((s, p) => s + Number(p.soldPrice || 0), 0);

        const team = await TeamModel.create({
          tournamentId: newTournament._id,
          associationId: portal.associationId,
          managerId: apTeam.managerId,
          name: apTeam.teamName,
          shortName,
          primaryColor: primary,
          secondaryColor: '#0d0d0d',
          budget: {
            initial: apTeam.initialBudget ?? apTeam.budget,
            spent: actualSpent,
            remaining: Math.max(0, (apTeam.initialBudget ?? apTeam.budget) - actualSpent),
          },
          squadSize: 0,
          players: [],
          isConfirmed: true,
          isDeleted: false,
        });
        createdTeamIds.push(team._id as mongoose.Types.ObjectId);

        const playerIdsForTeam: mongoose.Types.ObjectId[] = [];
        for (const ap of soldToThisTeam) {
          const dob = new Date(ap.dateOfBirth);
          const age = calculateAge(dob);
          const regNum = `TRN-${String(newTournament._id).slice(-6)}-${ap.registrationNumber}`;

          const player = await PlayerModel.create({
            tournamentId: newTournament._id,
            associationId: portal.associationId,
            teamId: team._id,
            firstName: ap.firstName,
            lastName: ap.lastName,
            dateOfBirth: dob,
            age,
            position: ap.position,
            category: ap.category,
            nationality: ap.nationality,
            jerseyNumber: ap.jerseyNumber,
            photo: ap.photo,
            basePrice: ap.basePrice,
            bio: ap.bio,
            skills: ap.skills || { overall: 70 },
            registrationNumber: regNum,
            registrationStatus: 'approved',
            qrRegistered: false,
            auctionEligibility: 'sold',
            soldPrice: ap.soldPrice,
            soldToManagerId: apTeam.managerId,
            isActive: true,
            isDeleted: false,
          });
          createdPlayerIds.push(player._id as mongoose.Types.ObjectId);
          playerIdsForTeam.push(player._id as mongoose.Types.ObjectId);
        }

        await TeamModel.findByIdAndUpdate(team._id, {
          $set: { players: playerIdsForTeam, squadSize: playerIdsForTeam.length },
        });

        await TournamentModel.findByIdAndUpdate(newTournament._id, {
          $push: {
            teamRegistrations: {
              managerId: apTeam.managerId,
              teamId: team._id,
              teamName: apTeam.teamName,
              managerName: apTeam.managerName,
              managerEmail: apTeam.managerEmail,
              paymentMethod: 'in_hand',
              paymentStatus: 'paid',
              paymentAmount: 0,
              status: 'approved',
              approvedAt: new Date(),
              createdAt: new Date(),
            },
          },
        });
      }

      if (isSuperAdmin) {
        await AssociationModel.findByIdAndUpdate(portal.associationId, {
          portalType: 'auction_tournament',
        });
        await SubscriptionModel.findOneAndUpdate(
          { associationId: portal.associationId },
          { portalType: 'auction_tournament' },
          { sort: { updatedAt: -1, createdAt: -1 } }
        );
      }

      return { tournament: newTournament, auctionPortal: claimed };
    } catch (err) {
      // Roll back created documents on failure
      if (createdPlayerIds.length) await PlayerModel.deleteMany({ _id: { $in: createdPlayerIds } });
      if (createdTeamIds.length) await TeamModel.deleteMany({ _id: { $in: createdTeamIds } });
      if (newTournament) await TournamentModel.findByIdAndDelete(newTournament._id);
      await AuctionPortalModel.findByIdAndUpdate(portalId, { $unset: { convertedTournamentId: 1 } });
      throw err;
    }
  }
}
