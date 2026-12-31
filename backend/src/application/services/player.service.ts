import crypto from 'crypto';
import { PlayerModel } from '../../infrastructure/database/models/Player.model';
import { TournamentModel } from '../../infrastructure/database/models/Tournament.model';
import { TeamModel } from '../../infrastructure/database/models/Match.model';
import { AuctionModel } from '../../infrastructure/database/models/Auction.model';
import { AppError, paginate } from '../../utils/response';
import { MediaService } from '../../infrastructure/media/cloudinary.service';
import { EmailService } from '../../infrastructure/email/email.service';
import { assertObjectId, escapeRegex } from '../../utils/validation';

interface RegisterPlayerDTO {
  tournamentId: string;
  associationId?: string;
  managerId?: string;
  teamId?: string;
  firstName: string;
  lastName?: string;
  dateOfBirth: string;
  position: string;
  secondaryPositions?: string[];
  category?: string;
  jerseyNumber?: number;
  basePrice?: number;
  nationality?: string;
  bio?: string;
  skills?: {
    pace?: number;
    shooting?: number;
    passing?: number;
    dribbling?: number;
    defending?: number;
    physical?: number;
    overall: number;
  };
  userId?: string;
  email?: string;
  qrRegistered?: boolean;
  registrationStatus?: 'approved' | 'pending' | 'rejected';
}

const calculateCalendarAge = (dob: Date): number => {
  if (Number.isNaN(dob.getTime())) throw new AppError('Invalid dateOfBirth', 400);
  const now = new Date();
  if (dob > now) throw new AppError('Date of birth cannot be in the future', 400);
  let age = now.getUTCFullYear() - dob.getUTCFullYear();
  const m = now.getUTCMonth() - dob.getUTCMonth();
  if (m < 0 || (m === 0 && now.getUTCDate() < dob.getUTCDate())) {
    age--;
  }
  return age;
};

export class PlayerService {
  static async registerPlayer(dto: RegisterPlayerDTO) {
    assertObjectId(dto.tournamentId, 'tournamentId');
    const tournament = await TournamentModel.findOne({
      _id: dto.tournamentId,
      isDeleted: false,
      status: {
        $in: ['draft', 'registration_open', 'registration_closed', 'auction_pending', 'fixture_generation', 'ongoing'],
      },
    });

    if (!tournament) {
      throw new AppError('Tournament not found or player registration is not allowed at this stage', 404);
    }

    const associationId = dto.associationId || tournament.associationId.toString();
    if (associationId !== tournament.associationId.toString()) {
      throw new AppError('Tournament does not belong to your association', 403);
    }

    let resolvedTeamId: string | undefined;

    if (dto.managerId) {
      if (tournament.status === 'ongoing') {
        throw new AppError('Team rosters are locked once the tournament has started.', 400);
      }
      const team = await TeamModel.findOne({
        tournamentId: dto.tournamentId,
        managerId: dto.managerId,
        isDeleted: false,
      });
      if (!team) throw new AppError('Manager does not have a team in this tournament', 404);
      resolvedTeamId = team._id.toString();

      const maxPlayers =
        tournament.squadRules?.maxPlayers ??
        tournament.registrationConstraints?.maxPlayersPerTeam ??
        25;
      const currentCount = await PlayerModel.countDocuments({ teamId: team._id, isDeleted: false });
      if (currentCount >= maxPlayers) {
        throw new AppError(`Team already has the maximum allowed ${maxPlayers} players.`, 400);
      }
    } else if (dto.teamId && !dto.qrRegistered) {
      assertObjectId(dto.teamId, 'teamId');
      const team = await TeamModel.findOne({
        _id: dto.teamId,
        tournamentId: dto.tournamentId,
        isDeleted: false,
      });
      if (!team) throw new AppError('Team not found in this tournament', 404);
      resolvedTeamId = team._id.toString();

      const maxPlayers =
        tournament.squadRules?.maxPlayers ??
        tournament.registrationConstraints?.maxPlayersPerTeam ??
        25;
      const currentCount = await PlayerModel.countDocuments({ teamId: team._id, isDeleted: false });
      if (currentCount >= maxPlayers) {
        throw new AppError(`Team already has the maximum allowed ${maxPlayers} players.`, 400);
      }
    }

    const dob = new Date(dto.dateOfBirth);
    const age = calculateCalendarAge(dob);

    // Enforce tournament registration constraints
    const constraints = tournament.registrationConstraints;
    if (constraints?.minAge !== undefined && age < constraints.minAge) {
      throw new AppError(`Player must be at least ${constraints.minAge} years old`, 400);
    }
    if (constraints?.maxAge !== undefined && age > constraints.maxAge) {
      throw new AppError(`Player must be at most ${constraints.maxAge} years old`, 400);
    }
    if (
      constraints?.allowedNationalities?.length &&
      dto.nationality &&
      !constraints.allowedNationalities.some(
        (n) => n.toLowerCase() === dto.nationality!.trim().toLowerCase()
      )
    ) {
      throw new AppError(`Nationality '${dto.nationality}' is not eligible for this tournament`, 400);
    }

    const basePrice = Number.isFinite(dto.basePrice) ? Math.max(0, Number(dto.basePrice)) : 0;
    const isQr = Boolean(dto.qrRegistered);
    const registrationStatus = isQr ? 'pending' : (dto.registrationStatus || 'approved');
    const auctionEligibility = registrationStatus === 'approved' ? 'eligible' : 'ineligible';

    const registrationNumber = `REG-${Date.now()}-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;

    const player = await PlayerModel.create({
      userId: dto.userId,
      tournamentId: tournament._id,
      associationId: tournament.associationId,
      teamId: resolvedTeamId,
      firstName: dto.firstName.trim(),
      lastName: (dto.lastName || '').trim(),
      dateOfBirth: dob,
      age,
      nationality: dto.nationality?.trim(),
      position: dto.position,
      secondaryPositions: dto.secondaryPositions || [],
      category: dto.category || 'uncategorized',
      jerseyNumber: dto.jerseyNumber,
      basePrice,
      bio: dto.bio?.trim(),
      skills: dto.skills || { overall: 70 },
      registrationNumber,
      qrRegistered: isQr,
      registrationStatus,
      auctionEligibility,
      isActive: true,
      isDeleted: false,
    });

    if (player.teamId) {
      await TeamModel.findOneAndUpdate(
        { _id: player.teamId, players: { $ne: player._id } },
        {
          $addToSet: { players: player._id },
          $inc: { squadSize: 1 },
        }
      );
    }

    if (dto.email) {
      EmailService.sendTournamentRegistrationEmail(
        dto.email,
        dto.firstName,
        tournament.name,
        registrationNumber
      ).catch(() => {});
    }

    return player;
  }

  static async registerViaQR(slug: string, dto: Omit<RegisterPlayerDTO, 'associationId' | 'tournamentId'>) {
    const tournament = await TournamentModel.findOne({
      slug,
      isDeleted: false,
      status: 'registration_open',
      'settings.publicRegistration': true,
    });

    if (!tournament) throw new AppError('Tournament registration is not available', 404);

    const registrationDeadline = new Date(tournament.registrationDeadline);
    if (new Date() > registrationDeadline && !tournament.settings.allowLateRegistration) {
      throw new AppError('Registration deadline has passed', 400);
    }

    return PlayerService.registerPlayer({
      firstName: dto.firstName,
      lastName: dto.lastName,
      dateOfBirth: dto.dateOfBirth,
      position: dto.position,
      secondaryPositions: dto.secondaryPositions,
      category: dto.category,
      jerseyNumber: dto.jerseyNumber,
      basePrice: dto.basePrice ?? 0,
      nationality: dto.nationality,
      bio: dto.bio,
      skills: dto.skills,
      email: dto.email,
      tournamentId: tournament._id.toString(),
      associationId: tournament.associationId.toString(),
      qrRegistered: true,
      registrationStatus: 'pending',
    });
  }

  static async getPlayerById(playerId: string, requester?: { role: string; associationId?: string; userId?: string }) {
    assertObjectId(playerId, 'playerId');
    const player = await PlayerModel.findOne({ _id: playerId, isDeleted: false })
      .populate('teamId', 'name shortName primaryColor logo managerId')
      .lean();

    if (!player) throw new AppError('Player not found', 404);

    if (requester && requester.role !== 'super_admin') {
      const sameAssoc = requester.associationId && player.associationId.toString() === requester.associationId;
      const isOwner = player.userId && player.userId.toString() === requester.userId;
      const isTeamManager =
        player.teamId && (player.teamId as any).managerId?.toString() === requester.userId;
      if (!sameAssoc && !isOwner && !isTeamManager) {
        throw new AppError('Access denied', 403);
      }
    }
    return player;
  }

  static async listPlayers(
    tournamentId: string,
    query: {
      position?: string;
      category?: string;
      auctionEligibility?: string;
      registrationStatus?: string;
      search?: string;
      minPrice?: number;
      maxPrice?: number;
      teamId?: string;
      page?: number;
      limit?: number;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
    },
    associationId?: string
  ) {
    assertObjectId(tournamentId, 'tournamentId');
    const { skip, limit } = paginate(query.page || 1, query.limit || 20);
    const filter: Record<string, unknown> = { tournamentId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    if (query.position) filter.position = query.position;
    if (query.category) filter.category = query.category;
    if (query.auctionEligibility) filter.auctionEligibility = query.auctionEligibility;
    if (query.registrationStatus) filter.registrationStatus = query.registrationStatus;
    if (query.teamId) {
      assertObjectId(query.teamId, 'teamId');
      filter.teamId = query.teamId;
    }
    if (query.search && query.search.trim()) {
      const safe = escapeRegex(query.search.trim());
      filter.$or = [
        { firstName: { $regex: safe, $options: 'i' } },
        { lastName: { $regex: safe, $options: 'i' } },
        { registrationNumber: { $regex: safe, $options: 'i' } },
      ];
    }
    if (query.minPrice !== undefined || query.maxPrice !== undefined) {
      const priceFilter: Record<string, number> = {};
      if (Number.isFinite(query.minPrice)) priceFilter.$gte = Number(query.minPrice);
      if (Number.isFinite(query.maxPrice)) priceFilter.$lte = Number(query.maxPrice);
      if (Object.keys(priceFilter).length) filter.basePrice = priceFilter;
    }

    const allowedSort = new Set(['createdAt', 'firstName', 'basePrice', 'soldPrice', 'category', 'position']);
    const sortField = query.sortBy && allowedSort.has(query.sortBy) ? query.sortBy : 'createdAt';
    const sortOrder = query.sortOrder === 'asc' ? 1 : -1;

    const [players, total] = await Promise.all([
      PlayerModel.find(filter)
        .populate('teamId', 'name shortName primaryColor')
        .sort({ [sortField]: sortOrder })
        .skip(skip)
        .limit(limit)
        .lean(),
      PlayerModel.countDocuments(filter),
    ]);

    return { players, total };
  }

  static async updatePlayer(
    playerId: string,
    associationId: string | undefined,
    updates: Partial<RegisterPlayerDTO>,
    managerUserId?: string
  ) {
    assertObjectId(playerId, 'playerId');
    const filter: any = { _id: playerId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const player = await PlayerModel.findOne(filter);
    if (!player) throw new AppError('Player not found', 404);

    if (managerUserId) {
      if (!player.teamId) throw new AppError('Access denied', 403);
      const team = await TeamModel.findOne({
        _id: player.teamId,
        managerId: managerUserId,
        isDeleted: false,
      }).lean();
      if (!team) throw new AppError('You can only edit players on your own team', 403);
    }

    const allowedFields = [
      'firstName',
      'lastName',
      'dateOfBirth',
      'position',
      'secondaryPositions',
      'category',
      'jerseyNumber',
      'basePrice',
      'nationality',
      'bio',
      'skills',
    ];
    const safeUpdates: Record<string, unknown> = {};
    for (const key of allowedFields) {
      if ((updates as any)[key] !== undefined) safeUpdates[key] = (updates as any)[key];
    }

    if (player.auctionEligibility === 'sold') {
      const allowedSold = new Set(['jerseyNumber', 'bio']);
      const disallowed = Object.keys(safeUpdates).filter((k) => !allowedSold.has(k));
      if (disallowed.length > 0) {
        throw new AppError('Cannot update sold player profile details', 400);
      }
    }

    if (safeUpdates.dateOfBirth) {
      const dob = new Date(safeUpdates.dateOfBirth as string);
      safeUpdates.age = calculateCalendarAge(dob);
      safeUpdates.dateOfBirth = dob;
    }

    return PlayerModel.findByIdAndUpdate(
      playerId,
      { $set: safeUpdates },
      { new: true, runValidators: true }
    );
  }

  static async uploadPlayerPhoto(
    playerId: string,
    file: Buffer,
    requester: { role: string; associationId?: string; userId: string }
  ) {
    assertObjectId(playerId, 'playerId');
    const player = await PlayerModel.findOne({ _id: playerId, isDeleted: false })
      .populate('teamId', 'managerId')
      .lean();
    if (!player) throw new AppError('Player not found', 404);

    if (requester.role !== 'super_admin') {
      const sameAssoc =
        requester.associationId && player.associationId.toString() === requester.associationId;
      const isTeamManager =
        requester.role === 'manager' &&
        (player.teamId as any)?.managerId?.toString() === requester.userId;
      const isOwnPlayer = requester.role === 'player' && player.userId?.toString() === requester.userId;
      if (!(sameAssoc && requester.role === 'association') && !isTeamManager && !isOwnPlayer) {
        throw new AppError('Access denied', 403);
      }
    }

    const result = await MediaService.uploadPlayerPhoto(file, playerId);
    await PlayerModel.findByIdAndUpdate(playerId, { photo: result.url });
    return result.url;
  }

  static async updateAuctionEligibility(
    playerId: string,
    associationId: string | undefined,
    eligibility: string
  ) {
    assertObjectId(playerId, 'playerId');
    const filter: any = { _id: playerId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const player = await PlayerModel.findOne(filter);
    if (!player) throw new AppError('Player not found', 404);

    if (['sold', 'unsold'].includes(player.auctionEligibility)) {
      throw new AppError('Cannot change eligibility of already auctioned player', 400);
    }

    return PlayerModel.findByIdAndUpdate(
      playerId,
      { auctionEligibility: eligibility },
      { new: true, runValidators: true }
    );
  }

  static async updateRegistrationStatus(
    playerId: string,
    associationId: string | undefined,
    registrationStatus: 'approved' | 'pending' | 'rejected'
  ) {
    assertObjectId(playerId, 'playerId');
    const filter: any = { _id: playerId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const player = await PlayerModel.findOne(filter);
    if (!player) throw new AppError('Player not found', 404);

    const updates: Record<string, unknown> = { registrationStatus };
    if (!['sold', 'unsold', 'withdrawn'].includes(player.auctionEligibility)) {
      updates.auctionEligibility = registrationStatus === 'approved' ? 'eligible' : 'ineligible';
    }

    return PlayerModel.findByIdAndUpdate(
      playerId,
      { $set: updates },
      { new: true, runValidators: true }
    );
  }

  static async deletePlayer(playerId: string, associationId: string | undefined) {
    assertObjectId(playerId, 'playerId');
    const filter: any = { _id: playerId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const existing = await PlayerModel.findOne(filter).lean();
    if (!existing) throw new AppError('Player not found', 404);

    if (existing.auctionEligibility === 'sold') {
      throw new AppError('Cannot delete sold player', 400);
    }

    // Prevent deleting players referenced in an active/pending/paused auction
    const activeAuction = await AuctionModel.findOne({
      tournamentId: existing.tournamentId,
      status: { $in: ['pending', 'active', 'paused'] },
      isDeleted: false,
      'playerSlots.playerId': existing._id,
      'playerSlots.status': { $in: ['queued', 'active', 'skipped'] },
    }).lean();
    if (activeAuction) {
      throw new AppError('Cannot delete player while they are queued or active in an auction', 400);
    }

    const deleted = await PlayerModel.findOneAndUpdate(
      { _id: playerId, isDeleted: false, auctionEligibility: { $ne: 'sold' } },
      { $set: { isDeleted: true } },
      { new: true }
    );
    if (!deleted) throw new AppError('Player could not be deleted', 409);

    if (existing.teamId) {
      const updatedTeam = await TeamModel.findOneAndUpdate(
        { _id: existing.teamId, players: existing._id },
        { $pull: { players: existing._id } },
        { new: true }
      );
      if (updatedTeam) {
        await TeamModel.findByIdAndUpdate(existing.teamId, {
          $set: { squadSize: updatedTeam.players.length },
        });
      }
    }
  }

  static async getPlayerByRegistrationNumber(registrationNumber: string) {
    const player = await PlayerModel.findOne({ registrationNumber, isDeleted: false })
      .populate('teamId', 'name shortName primaryColor logo')
      .populate('tournamentId', 'name status')
      .select('firstName lastName registrationNumber registrationStatus position category photo tournamentId teamId')
      .lean();

    if (!player) throw new AppError('Player not found', 404);
    return player;
  }

  static async bulkImportPlayers(
    tournamentId: string,
    associationId: string,
    players: RegisterPlayerDTO[]
  ) {
    assertObjectId(tournamentId, 'tournamentId');
    const tournament = await TournamentModel.findOne({ _id: tournamentId, associationId, isDeleted: false });
    if (!tournament) throw new AppError('Tournament not found', 404);

    const results = { created: 0, failed: 0, errors: [] as string[] };

    for (const playerDto of players) {
      try {
        await PlayerService.registerPlayer({ ...playerDto, tournamentId, associationId });
        results.created++;
      } catch (err: any) {
        results.failed++;
        results.errors.push(`${playerDto.firstName} ${playerDto.lastName || ''}: ${err.message}`);
      }
    }

    return results;
  }

  static async getAuctionEligiblePlayers(tournamentId: string, associationId?: string) {
    assertObjectId(tournamentId, 'tournamentId');
    const filter: any = {
      tournamentId,
      isDeleted: false,
      registrationStatus: 'approved',
      auctionEligibility: 'eligible',
      isActive: true,
    };
    if (associationId) filter.associationId = associationId;

    return PlayerModel.find(filter)
      .sort({ category: 1, basePrice: -1 })
      .lean();
  }

  static async exportPlayersCsv(tournamentId: string, associationId?: string): Promise<string> {
    assertObjectId(tournamentId, 'tournamentId');
    const filter: any = { tournamentId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const players = await PlayerModel.find(filter)
      .populate('teamId', 'name shortName')
      .sort({ createdAt: -1 })
      .lean();

    const csvCell = (val: unknown) => {
      const s = String(val ?? '');
      // Prevent CSV formula injection
      const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s;
      return `"${safe.replace(/"/g, '""')}"`;
    };

    const headers = [
      'Registration Number',
      'First Name',
      'Last Name',
      'Position',
      'Category',
      'Age',
      'Nationality',
      'Base Price',
      'Sold Price',
      'Team',
      'Registration Status',
      'Auction Eligibility',
    ];

    const rows = players.map((p: any) => [
      p.registrationNumber,
      p.firstName,
      p.lastName || '',
      p.position,
      p.category,
      p.age,
      p.nationality || '',
      p.basePrice,
      p.soldPrice ?? '',
      p.teamId?.name || '',
      p.registrationStatus,
      p.auctionEligibility,
    ]);

    return [headers.map(csvCell).join(','), ...rows.map((r) => r.map(csvCell).join(','))].join('\n');
  }
}
