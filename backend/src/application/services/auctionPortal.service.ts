import { AuctionPortalModel, IAuctionPortal } from '../../infrastructure/database/models/AuctionPortal.model';
import { AssociationModel } from '../../infrastructure/database/models/Tournament.model';
import { UserModel } from '../../infrastructure/database/models/User.model';
import { AppError } from '../../utils/response';
import { QRCodeService } from '../../infrastructure/qr/qr.service';
import { getSocketServer } from '../../infrastructure/socket/socket.server';
import { logger } from '../../utils/logger';
import mongoose from 'mongoose';
import crypto from 'crypto';

export class AuctionPortalService {
  // ─── CREATE ──────────────────────────────────────────────────────────────
  static async create(associationId: string, dto: {
    name: string;
    description?: string;
    config?: Partial<IAuctionPortal['config']>;
  }) {
    const association = await AssociationModel.findOne({ _id: associationId, isDeleted: false });
    if (!association) throw new AppError('Association not found', 404);
    if (!['auction_only', 'auction_tournament'].includes(association.portalType)) {
      throw new AppError('This association does not have auction portal access.', 403);
    }

    const roomCode = crypto.randomBytes(4).toString('hex').toUpperCase();

    const portal = await AuctionPortalModel.create({
      associationId,
      name: dto.name,
      description: dto.description,
      config: { ...dto.config },
      roomCode,
      status: 'config',
    });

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
  static async getById(portalId: string, associationId?: string) {
    const filter: any = { _id: portalId, isDeleted: false };
    if (associationId) filter.associationId = associationId;
    const portal = await AuctionPortalModel.findOne(filter).lean();
    if (!portal) throw new AppError('Auction portal not found', 404);
    return portal;
  }

  static async list(associationId: string, query: { page?: number; limit?: number }) {
    const page = query.page || 1;
    const limit = query.limit || 10;
    const skip = (page - 1) * limit;
    const [portals, total] = await Promise.all([
      AuctionPortalModel.find({ associationId, isDeleted: false })
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      AuctionPortalModel.countDocuments({ associationId, isDeleted: false }),
    ]);
    return { portals, total };
  }

  // ─── UPDATE CONFIG ───────────────────────────────────────────────────────
  static async updateConfig(portalId: string, associationId: string, dto: {
    name?: string;
    description?: string;
    config?: Partial<IAuctionPortal['config']>;
  }) {
    const portal = await AuctionPortalModel.findOne({ _id: portalId, associationId, isDeleted: false });
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (!['config', 'open'].includes(portal.status)) {
      throw new AppError('Cannot update config after auction has started.', 400);
    }

    const updates: any = {};
    if (dto.name) updates.name = dto.name;
    if (dto.description !== undefined) updates.description = dto.description;
    if (dto.config) {
      for (const [k, v] of Object.entries(dto.config)) {
        updates[`config.${k}`] = v;
      }
    }

    return AuctionPortalModel.findByIdAndUpdate(portalId, { $set: updates }, { new: true });
  }

  // ─── TEAM MANAGEMENT ─────────────────────────────────────────────────────
  static async addTeam(portalId: string, associationId: string, dto: {
    managerName: string;
    managerEmail: string;
    teamName: string;
    budget: number;
  }) {
    const portal = await AuctionPortalModel.findOne({ _id: portalId, associationId, isDeleted: false });
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (!['config', 'open'].includes(portal.status)) throw new AppError('Cannot add teams after auction starts.', 400);

    if (portal.teams.length >= portal.config.maxTeams) {
      throw new AppError(`Maximum ${portal.config.maxTeams} teams allowed.`, 400);
    }

    const emailClean = dto.managerEmail.toLowerCase().trim();

    // 1. Prevent duplicate team registrations by email within the portal
    const duplicate = portal.teams.find(t => t.managerEmail.toLowerCase() === emailClean);
    if (duplicate) throw new AppError('A team with this manager email already exists.', 409);

    // 2. Check if the user account already exists or create a new one
    let manager = await UserModel.findOne({ email: emailClean });
    
    if (!manager) {
      // Generate a temporary random password
      const tempPassword = crypto.randomBytes(8).toString('hex');
      
      // OPTIONAL: If your schema doesn't have a pre-save hook to hash passwords, 
      // wrap this tempPassword in your bcrypt/argon2 hashing function here.
      const hashedPassword = tempPassword; // e.g., await hashPassword(tempPassword);

      manager = await UserModel.create({
        firstName: dto.managerName, // Fixed from 'name'
        lastName: '',               // Optional, but initialized clean
        email: emailClean,
        passwordHash: hashedPassword, // Fixed from 'password'
        role: 'manager',
        associationId: new mongoose.Types.ObjectId(associationId),
        isActive: true,
      });
      
      logger.info(`New manager user account created automatically for: ${emailClean}`);
      // TODO: Trigger email containing tempPassword to the user
    }

    // 3. Construct team object using the newly minted or existing manager account's _id
    const team = {
      managerId: manager._id,
      managerName: dto.managerName,
      managerEmail: emailClean,
      teamName: dto.teamName,
      budget: dto.budget,
    };

    const updated = await AuctionPortalModel.findByIdAndUpdate(
      portalId,
      { $push: { teams: team } },
      { new: true }
    );

    return updated;
  }

  static async removeTeam(portalId: string, associationId: string, teamId: string) {
    const portal = await AuctionPortalModel.findOne({ _id: portalId, associationId, isDeleted: false });
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (!['config', 'open'].includes(portal.status)) throw new AppError('Cannot remove teams after auction starts.', 400);

    return AuctionPortalModel.findByIdAndUpdate(
      portalId,
      { $pull: { teams: { _id: new mongoose.Types.ObjectId(teamId) } } },
      { new: true }
    );
  }

  // ─── PLAYER MANAGEMENT ───────────────────────────────────────────────────
  static async addPlayer(portalId: string, associationId: string, dto: {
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
  }) {
    const portal = await AuctionPortalModel.findOne({ _id: portalId, associationId, isDeleted: false });
    if (!portal) throw new AppError('Auction portal not found', 404);

    if (!['config', 'open'].includes(portal.status)) throw new AppError('Cannot add players after auction starts.', 400);

    const approvedCount = portal.players.filter(p => p.registrationStatus === 'approved').length;
    if (approvedCount >= portal.config.maxPlayersTotal) {
      throw new AppError(`Maximum ${portal.config.maxPlayersTotal} players allowed.`, 400);
    }

    const dob = new Date(dto.dateOfBirth);
    const age = Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
    const registrationNumber = `AP-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const player: any = {
      firstName: dto.firstName,
      lastName: dto.lastName || '',
      dateOfBirth: dob,
      age,
      position: dto.position,
      category: dto.category || 'uncategorized',
      nationality: dto.nationality,
      jerseyNumber: dto.jerseyNumber,
      basePrice: dto.basePrice,
      bio: dto.bio,
      skills: dto.skills || { overall: 70 },
      registrationNumber,
      registrationStatus: dto.qrRegistered ? 'pending' : 'approved',
      qrRegistered: !!dto.qrRegistered,
      auctionStatus: 'queued',
      order: portal.players.length,
    };

    const updated = await AuctionPortalModel.findByIdAndUpdate(
      portalId,
      { $push: { players: player } },
      { new: true }
    );

    return updated;
  }

  // QR player self-registration (public endpoint, no auth)
  static async registerPlayerViaQR(roomCode: string, dto: {
    firstName: string;
    lastName?: string;
    dateOfBirth: string;
    position: string;
    category?: string;
    nationality?: string;
    basePrice?: number;
  }) {
    const portal = await AuctionPortalModel.findOne({ roomCode, status: 'open', isDeleted: false });
    if (!portal) throw new AppError('Auction registration is not currently open', 404);

    const pendingCount = portal.players.filter(p => p.registrationStatus === 'pending').length;
    const approvedCount = portal.players.filter(p => p.registrationStatus === 'approved').length;
    if ((pendingCount + approvedCount) >= portal.config.maxPlayersTotal) {
      throw new AppError('Player limit reached for this auction.', 400);
    }

    return AuctionPortalService.addPlayer(portal._id.toString(), portal.associationId.toString(), {
      ...dto,
      basePrice: dto.basePrice || 0,
      qrRegistered: true,
    });
  }

  static async approvePlayer(portalId: string, associationId: string, playerId: string) {
    const portal = await AuctionPortalModel.findOne({ _id: portalId, associationId, isDeleted: false });
    if (!portal) throw new AppError('Auction portal not found', 404);

    return AuctionPortalModel.findOneAndUpdate(
      { _id: portalId, 'players._id': new mongoose.Types.ObjectId(playerId) },
      { $set: { 'players.$.registrationStatus': 'approved' } },
      { new: true }
    );
  }

  static async rejectPlayer(portalId: string, associationId: string, playerId: string) {
    const portal = await AuctionPortalModel.findOne({ _id: portalId, associationId, isDeleted: false });
    if (!portal) throw new AppError('Auction portal not found', 404);

    return AuctionPortalModel.findOneAndUpdate(
      { _id: portalId, 'players._id': new mongoose.Types.ObjectId(playerId) },
      { $set: { 'players.$.registrationStatus': 'rejected' } },
      { new: true }
    );
  }

  static async removePlayer(portalId: string, associationId: string, playerId: string) {
    const portal = await AuctionPortalModel.findOne({ _id: portalId, associationId, isDeleted: false });
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (!['config', 'open'].includes(portal.status)) throw new AppError('Cannot remove players after auction starts.', 400);

    return AuctionPortalModel.findByIdAndUpdate(
      portalId,
      { $pull: { players: { _id: new mongoose.Types.ObjectId(playerId) } } },
      { new: true }
    );
  }

  // Open registration (makes QR accessible to public players)
  static async openRegistration(portalId: string, associationId: string) {
    const portal = await AuctionPortalModel.findOne({ _id: portalId, associationId, isDeleted: false });
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (portal.status !== 'config') throw new AppError('Already open or past config stage.', 400);
    return AuctionPortalModel.findByIdAndUpdate(portalId, { status: 'open' }, { new: true });
  }

  // Start the auction (validates min players & teams)
  static async startAuction(portalId: string, associationId: string, auctioneerId: string) {
    const portal = await AuctionPortalModel.findOne({ _id: portalId, associationId, isDeleted: false });
    if (!portal) throw new AppError('Auction portal not found', 404);

    if (!['config', 'open'].includes(portal.status)) {
      throw new AppError('Auction already started or finished.', 400);
    }

    const approvedPlayers = portal.players.filter(p => p.registrationStatus === 'approved');
    if (approvedPlayers.length < portal.config.minPlayersToStart) {
      throw new AppError(
        `Need at least ${portal.config.minPlayersToStart} approved players to start. Currently have ${approvedPlayers.length}.`,
        400
      );
    }

    if (portal.teams.length < 2) {
      throw new AppError('Need at least 2 teams to start an auction.', 400);
    }

    // Set order for players
    const orderedPlayers = approvedPlayers.map((p, i) => ({ ...p, order: i }));

    const updated = await AuctionPortalModel.findByIdAndUpdate(
      portalId,
      {
        status: 'active',
        activeRoom: true,
        auctioneerId: new mongoose.Types.ObjectId(auctioneerId),
        currentPlayerIndex: 0,
        startedAt: new Date(),
        $set: { players: portal.players }, // keep rejected/pending as-is
      },
      { new: true }
    );

    return updated;
  }

  static async getResults(portalId: string) {
    const portal = await AuctionPortalModel.findOne({ _id: portalId, isDeleted: false }).lean();
    if (!portal) throw new AppError('Auction portal not found', 404);

    const soldPlayers = portal.players.filter(p => p.auctionStatus === 'sold');
    const unsoldPlayers = portal.players.filter(p => p.auctionStatus === 'unsold');
    const totalRevenue = soldPlayers.reduce((sum, p) => sum + (p.soldPrice || 0), 0);

    return {
      portal,
      summary: {
        totalPlayers: portal.players.filter(p => p.registrationStatus === 'approved').length,
        soldPlayers: soldPlayers.length,
        unsoldPlayers: unsoldPlayers.length,
        totalRevenue,
        totalTeams: portal.teams.length,
      },
      soldPlayers,
      unsoldPlayers,
    };
  }

  // Convert completed auction portal to tournament portal
  static async convertToTournament(portalId: string, associationId: string, dto: {
    tournamentName: string;
    startDate: string;
    endDate: string;
    venue?: string;
    paymentReference?: string;
  }) {
    const portal = await AuctionPortalModel.findOne({ _id: portalId, associationId, isDeleted: false });
    if (!portal) throw new AppError('Auction portal not found', 404);
    if (portal.status !== 'completed') throw new AppError('Auction must be completed before converting.', 400);
    if (portal.convertedTournamentId) throw new AppError('This auction has already been converted to a tournament.', 409);

    const { TournamentModel, AssociationModel: AssocModel } = await import('../../infrastructure/database/models/Tournament.model');
    const { TeamModel } = await import('../../infrastructure/database/models/Match.model');
    const { PlayerModel } = await import('../../infrastructure/database/models/Player.model');
    const { UserModel: UserMdl } = await import('../../infrastructure/database/models/User.model');

    // Create tournament
    const slug = `${portal.name.toLowerCase().replace(/[^a-z0-9]/g, '-')}-${Date.now()}`;
    const newTournament = await TournamentModel.create({
      associationId,
      name: dto.tournamentName || `${portal.name} Tournament`,
      slug,
      format: 'franchise_league',
      status: 'registration_closed',
      registrationDeadline: new Date(),
      startDate: new Date(dto.startDate),
      endDate: new Date(dto.endDate),
      venue: dto.venue,
      maxTeams: portal.teams.length,
      registeredTeams: portal.teams.length,
      squadRules: { minPlayers: portal.config.minPlayersPerManager, maxPlayers: portal.config.maxPlayersPerManager },
      settings: { publicRegistration: false, showStandings: true, allowInHandPayment: false, requirePaymentBeforeApproval: false },
    });

    // Carry over teams and players
    const TEAM_COLORS = [
      '#ef4444','#3b82f6','#22c55e','#f97316','#a855f7',
      '#14b8a6','#eab308','#ec4899','#06b6d4','#84cc16',
    ];
    let colorIdx = 0;

    for (const apTeam of portal.teams) {
      const primary = TEAM_COLORS[colorIdx++ % TEAM_COLORS.length];
      const words = apTeam.teamName.trim().split(/\s+/);
      const shortName = words.length >= 2 ? (words[0][0] + words[words.length - 1][0]).toUpperCase() : apTeam.teamName.slice(0, 3).toUpperCase();

      const team = await TeamModel.create({
        tournamentId: newTournament._id,
        associationId,
        managerId: apTeam.managerId,
        name: apTeam.teamName,
        shortName,
        primaryColor: primary,
        secondaryColor: '#0d0d0d',
        budget: { initial: apTeam.budget, spent: 0, remaining: apTeam.budget },
        squadSize: 0,
        players: [],
        stats: { matchesPlayed: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, points: 0, cleanSheets: 0 },
        isConfirmed: true,
        isDeleted: false,
      });

      // Add acquired players for this team
      const soldToThisTeam = portal.players.filter(
        p => p.auctionStatus === 'sold' && p.soldToManagerId?.toString() === apTeam.managerId.toString()
      );

      for (const ap of soldToThisTeam) {
        const dob = new Date(ap.dateOfBirth);
        const age = Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
        const regNum = `TRN-${newTournament._id}-${ap.registrationNumber}`;

        const player = await PlayerModel.create({
          tournamentId: newTournament._id,
          associationId,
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

        await TeamModel.findByIdAndUpdate(team._id, {
          $addToSet: { players: player._id },
          $inc: { squadSize: 1 },
        });
      }

      // Create manager registration in tournament
      const managerUser = await UserMdl.findById(apTeam.managerId);
      if (managerUser) {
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
    }

    // Mark portal as converted
    await AuctionPortalModel.findByIdAndUpdate(portalId, { convertedTournamentId: newTournament._id });
    await AssocModel.findByIdAndUpdate(associationId, { portalType: 'auction_tournament' });

    return { tournament: newTournament, auctionPortal: portal };
  }
}
