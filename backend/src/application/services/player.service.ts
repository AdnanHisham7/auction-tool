import { PlayerModel } from '../../infrastructure/database/models/Player.model';
import { TournamentModel } from '../../infrastructure/database/models/Tournament.model';
import { AppError, paginate } from '../../utils/response';
import { MediaService } from '../../infrastructure/media/cloudinary.service';
import { EmailService } from '../../infrastructure/email/email.service';
import { QRCodeService } from '../../infrastructure/qr/qr.service';
import crypto from 'crypto';

interface RegisterPlayerDTO {
  tournamentId: string;
  associationId: string;
  firstName: string;
  lastName: string;
  dateOfBirth: string;
  position: string;
  secondaryPositions?: string[];
  category?: string;
  jerseyNumber?: number;
  basePrice: number;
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
}

export class PlayerService {
  static async registerPlayer(dto: RegisterPlayerDTO) {
    const tournament = await TournamentModel.findOne({
      _id: dto.tournamentId,
      isDeleted: false,
      status: { $in: ['registration_open', 'registration_closed', 'auction_pending'] },
    });

    if (!tournament) throw new AppError('Tournament not found or registration is closed', 404);

    const dob = new Date(dto.dateOfBirth);
    const age = Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 60 * 60 * 1000));

    const registrationNumber = `REG-${Date.now()}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;

    const player = await PlayerModel.create({
      ...dto,
      dateOfBirth: dob,
      age,
      registrationNumber,
      qrRegistered: false,
      auctionEligibility: 'eligible',
      skills: dto.skills || { overall: 70 },
      isActive: true,
    });

    // Send email confirmation if email provided (non-blocking)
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

  static async registerViaQR(slug: string, dto: Omit<RegisterPlayerDTO, 'associationId'>) {
    const tournament = await TournamentModel.findOne({
      slug,
      isDeleted: false,
      status: 'registration_open',
      'settings.publicRegistration': true,
    });

    if (!tournament) throw new AppError('Tournament registration is not available', 404);

    const registrationDeadline = new Date(tournament.registrationDeadline);
    if (new Date() > registrationDeadline) {
      if (!tournament.settings.allowLateRegistration) {
        throw new AppError('Registration deadline has passed', 400);
      }
    }

    return PlayerService.registerPlayer({
      ...dto,
      tournamentId: tournament._id.toString(),
      associationId: tournament.associationId.toString(),
    });
  }

  static async getPlayerById(playerId: string) {
    const player = await PlayerModel.findOne({ _id: playerId, isDeleted: false })
      .populate('teamId', 'name shortName primaryColor logo')
      .lean();

    if (!player) throw new AppError('Player not found', 404);
    return player;
  }

  static async listPlayers(
    tournamentId: string,
    query: {
      position?: string;
      category?: string;
      auctionEligibility?: string;
      search?: string;
      minPrice?: number;
      maxPrice?: number;
      teamId?: string;
      page?: number;
      limit?: number;
      sortBy?: string;
      sortOrder?: 'asc' | 'desc';
    }
  ) {
    const { skip, limit } = paginate(query.page || 1, query.limit || 20);
    const filter: Record<string, unknown> = { tournamentId, isDeleted: false };

    if (query.position) filter.position = query.position;
    if (query.category) filter.category = query.category;
    if (query.auctionEligibility) filter.auctionEligibility = query.auctionEligibility;
    if (query.teamId) filter.teamId = query.teamId;
    if (query.search) {
      filter.$or = [
        { firstName: { $regex: query.search, $options: 'i' } },
        { lastName: { $regex: query.search, $options: 'i' } },
        { registrationNumber: { $regex: query.search, $options: 'i' } },
      ];
    }
    if (query.minPrice || query.maxPrice) {
      filter.basePrice = {};
      if (query.minPrice) (filter.basePrice as any).$gte = query.minPrice;
      if (query.maxPrice) (filter.basePrice as any).$lte = query.maxPrice;
    }

    const sortField = query.sortBy || 'createdAt';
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

  static async updatePlayer(playerId: string, associationId: string, updates: Partial<RegisterPlayerDTO>) {
    const player = await PlayerModel.findOne({ _id: playerId, associationId, isDeleted: false });
    if (!player) throw new AppError('Player not found', 404);

    if (player.auctionEligibility === 'sold') {
      const allowedUpdates = ['jerseyNumber', 'bio', 'photo'];
      const updateKeys = Object.keys(updates);
      const hasDisallowedKeys = updateKeys.some((k) => !allowedUpdates.includes(k));
      if (hasDisallowedKeys) throw new AppError('Cannot update sold player profile details', 400);
    }

    let age = player.age;
    if (updates.dateOfBirth) {
      const dob = new Date(updates.dateOfBirth);
      age = Math.floor((Date.now() - dob.getTime()) / (365.25 * 24 * 60 * 60 * 1000));
    }

    const updated = await PlayerModel.findByIdAndUpdate(
      playerId,
      { ...updates, age },
      { new: true, runValidators: true }
    );

    return updated;
  }

  static async uploadPlayerPhoto(playerId: string, file: Buffer) {
    const player = await PlayerModel.findOne({ _id: playerId, isDeleted: false });
    if (!player) throw new AppError('Player not found', 404);

    const result = await MediaService.uploadPlayerPhoto(file, playerId);
    await PlayerModel.findByIdAndUpdate(playerId, { photo: result.url });
    return result.url;
  }

  static async updateAuctionEligibility(
    playerId: string,
    associationId: string,
    eligibility: string
  ) {
    const player = await PlayerModel.findOne({ _id: playerId, associationId, isDeleted: false });
    if (!player) throw new AppError('Player not found', 404);

    if (['sold', 'unsold'].includes(player.auctionEligibility)) {
      throw new AppError('Cannot change eligibility of already auctioned player', 400);
    }

    return PlayerModel.findByIdAndUpdate(
      playerId,
      { auctionEligibility: eligibility },
      { new: true }
    );
  }

  static async deletePlayer(playerId: string, associationId: string) {
    const player = await PlayerModel.findOne({ _id: playerId, associationId, isDeleted: false });
    if (!player) throw new AppError('Player not found', 404);

    if (player.auctionEligibility === 'sold') {
      throw new AppError('Cannot delete sold player', 400);
    }

    await PlayerModel.findByIdAndUpdate(playerId, { isDeleted: true });
  }

  static async getPlayerByRegistrationNumber(registrationNumber: string) {
    const player = await PlayerModel.findOne({ registrationNumber, isDeleted: false })
      .populate('teamId', 'name shortName primaryColor logo')
      .populate('tournamentId', 'name status')
      .lean();

    if (!player) throw new AppError('Player not found', 404);
    return player;
  }

  static async bulkImportPlayers(
    tournamentId: string,
    associationId: string,
    players: RegisterPlayerDTO[]
  ) {
    const tournament = await TournamentModel.findOne({ _id: tournamentId, associationId, isDeleted: false });
    if (!tournament) throw new AppError('Tournament not found', 404);

    const results = { created: 0, failed: 0, errors: [] as string[] };

    for (const playerDto of players) {
      try {
        await PlayerService.registerPlayer({ ...playerDto, tournamentId, associationId });
        results.created++;
      } catch (err: any) {
        results.failed++;
        results.errors.push(`${playerDto.firstName} ${playerDto.lastName}: ${err.message}`);
      }
    }

    return results;
  }

  static async getAuctionEligiblePlayers(tournamentId: string) {
    return PlayerModel.find({
      tournamentId,
      isDeleted: false,
      auctionEligibility: 'eligible',
      isActive: true,
    })
      .sort({ category: 1, basePrice: -1 })
      .lean();
  }
}
