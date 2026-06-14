import { TournamentModel } from '../../infrastructure/database/models/Tournament.model';
import { AssociationModel } from '../../infrastructure/database/models/Tournament.model';
import { TeamModel } from '../../infrastructure/database/models/Match.model';
import { AppError, paginate } from '../../utils/response';
import { CacheService } from '../../config/redis';
import { QRCodeService } from '../../infrastructure/qr/qr.service';
import { MediaService } from '../../infrastructure/media/cloudinary.service';
import mongoose from 'mongoose';

interface CreateTournamentDTO {
  name: string;
  format: string;
  description?: string;
  registrationDeadline: string;
  startDate: string;
  endDate: string;
  venue?: string;
  maxTeams: number;
  entryFee?: number;
  prizePool?: number;
  currency?: string;
  groupConfig?: Record<string, unknown>;
  knockoutConfig?: Record<string, unknown>;
  leagueConfig?: Record<string, unknown>;
  squadRules?: Record<string, unknown>;
  settings?: Record<string, unknown>;
}

interface UpdateTournamentDTO extends Partial<CreateTournamentDTO> {
  status?: string;
}

export class TournamentService {
  static async createTournament(associationId: string, dto: CreateTournamentDTO) {
    const association = await AssociationModel.findById(associationId);
    if (!association) throw new AppError('Association not found', 404);

    let slug = slugify(dto.name, { lower: true, strict: true });
    const existing = await TournamentModel.findOne({ slug });
    if (existing) slug = `${slug}-${Date.now()}`;

    const tournament = await TournamentModel.create({
      ...dto,
      associationId,
      slug,
      status: 'draft',
      registeredTeams: 0,
      registrationDeadline: new Date(dto.registrationDeadline),
      startDate: new Date(dto.startDate),
      endDate: new Date(dto.endDate),
      squadRules: dto.squadRules || { minPlayers: 11, maxPlayers: 25 },
      settings: dto.settings || {
        allowLateRegistration: false,
        requireManagerApproval: true,
        publicRegistration: true,
        showStandings: true,
        showStats: true,
        allowExports: true,
      },
    });

    // Generate QR code
    try {
      const qrUrl = await QRCodeService.generateTournamentQR(tournament._id.toString(), tournament.slug);
      await TournamentModel.findByIdAndUpdate(tournament._id, { qrCodeUrl: qrUrl });
      tournament.qrCodeUrl = qrUrl;
    } catch {
      // QR generation failure is non-critical
    }

    await CacheService.delPattern(`tournaments:assoc:${associationId}:*`);
    return tournament;
  }

  static async updateTournament(tournamentId: string, associationId: string, dto: UpdateTournamentDTO) {
    const tournament = await TournamentModel.findOne({
      _id: tournamentId,
      associationId,
      isDeleted: false,
    });

    if (!tournament) throw new AppError('Tournament not found', 404);

    if (tournament.status === 'completed' || tournament.status === 'cancelled') {
      throw new AppError('Cannot update a completed or cancelled tournament', 400);
    }

    const updated = await TournamentModel.findByIdAndUpdate(
      tournamentId,
      {
        ...dto,
        ...(dto.registrationDeadline && { registrationDeadline: new Date(dto.registrationDeadline) }),
        ...(dto.startDate && { startDate: new Date(dto.startDate) }),
        ...(dto.endDate && { endDate: new Date(dto.endDate) }),
      },
      { new: true, runValidators: true }
    );

    await CacheService.delPattern(`tournament:${tournamentId}:*`);
    await CacheService.delPattern(`tournaments:assoc:${associationId}:*`);
    return updated;
  }

  static async getTournamentById(tournamentId: string) {
    const cacheKey = `tournament:${tournamentId}:detail`;
    const cached = await CacheService.get(cacheKey);
    if (cached) return cached;

    const tournament = await TournamentModel.findOne({ _id: tournamentId, isDeleted: false })
      .populate('associationId', 'name logo country')
      .lean();

    if (!tournament) throw new AppError('Tournament not found', 404);

    await CacheService.set(cacheKey, tournament, 120);
    return tournament;
  }

  static async getTournamentBySlug(slug: string) {
    const tournament = await TournamentModel.findOne({ slug, isDeleted: false })
      .populate('associationId', 'name logo country contactEmail')
      .lean();

    if (!tournament) throw new AppError('Tournament not found', 404);
    return tournament;
  }

  static async listTournaments(
    associationId: string,
    query: { status?: string; format?: string; page?: number; limit?: number; search?: string }
  ) {
    const { skip, limit } = paginate(query.page || 1, query.limit || 10);
    const filter: Record<string, unknown> = { associationId, isDeleted: false };

    if (query.status) filter.status = query.status;
    if (query.format) filter.format = query.format;
    if (query.search) filter.name = { $regex: query.search, $options: 'i' };

    const [tournaments, total] = await Promise.all([
      TournamentModel.find(filter)
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      TournamentModel.countDocuments(filter),
    ]);

    return { tournaments, total };
  }

  static async listPublicTournaments(query: {
    status?: string;
    format?: string;
    page?: number;
    limit?: number;
    search?: string;
  }) {
    const { skip, limit } = paginate(query.page || 1, query.limit || 12);
    const filter: Record<string, unknown> = {
      isDeleted: false,
      'settings.publicRegistration': true,
      // status: { $in: ['registration_open', 'ongoing', 'completed'] },
    };

    if (query.status) filter.status = query.status;
    if (query.format) filter.format = query.format;
    if (query.search) filter.name = { $regex: query.search, $options: 'i' };

    const [tournaments, total] = await Promise.all([
      TournamentModel.find(filter)
        .populate('associationId', 'name logo country')
        .sort({ startDate: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      TournamentModel.countDocuments(filter),
    ]);

    return { tournaments, total };
  }

  static async updateStatus(tournamentId: string, associationId: string, status: string) {
    const tournament = await TournamentModel.findOne({ _id: tournamentId, associationId, isDeleted: false });
    if (!tournament) throw new AppError('Tournament not found', 404);

    const validTransitions: Record<string, string[]> = {
      draft: ['registration_open', 'cancelled'],
      registration_open: ['registration_closed', 'cancelled'],
      registration_closed: ['auction_pending', 'fixture_generation', 'cancelled'],
      auction_pending: ['auction_active', 'cancelled'],
      auction_active: ['fixture_generation', 'cancelled'],
      fixture_generation: ['ongoing', 'cancelled'],
      ongoing: ['completed', 'cancelled'],
    };

    const allowed = validTransitions[tournament.status] || [];
    if (!allowed.includes(status)) {
      throw new AppError(`Cannot transition from ${tournament.status} to ${status}`, 400);
    }

    const updated = await TournamentModel.findByIdAndUpdate(
      tournamentId,
      { status },
      { new: true }
    );

    await CacheService.delPattern(`tournament:${tournamentId}:*`);
    return updated;
  }

  static async deleteTournament(tournamentId: string, associationId: string) {
    const tournament = await TournamentModel.findOne({ _id: tournamentId, associationId, isDeleted: false });
    if (!tournament) throw new AppError('Tournament not found', 404);

    if (['ongoing', 'auction_active'].includes(tournament.status)) {
      throw new AppError('Cannot delete an active tournament', 400);
    }

    await TournamentModel.findByIdAndUpdate(tournamentId, { isDeleted: true });
    await CacheService.delPattern(`tournament:${tournamentId}:*`);
  }

  static async uploadBanner(tournamentId: string, associationId: string, file: Buffer) {
    const tournament = await TournamentModel.findOne({ _id: tournamentId, associationId, isDeleted: false });
    if (!tournament) throw new AppError('Tournament not found', 404);

    const result = await MediaService.uploadTournamentBanner(file, tournamentId);
    await TournamentModel.findByIdAndUpdate(tournamentId, { banner: result.url });
    await CacheService.del(`tournament:${tournamentId}:detail`);
    return result.url;
  }

  static async uploadLogo(tournamentId: string, associationId: string, file: Buffer) {
    const tournament = await TournamentModel.findOne({ _id: tournamentId, associationId, isDeleted: false });
    if (!tournament) throw new AppError('Tournament not found', 404);

    const result = await MediaService.uploadTournamentLogo(file, tournamentId);
    await TournamentModel.findByIdAndUpdate(tournamentId, { logo: result.url });
    await CacheService.del(`tournament:${tournamentId}:detail`);
    return result.url;
  }

  static async getTournamentStats(tournamentId: string) {
    const [tournament, teamCount, playerCount] = await Promise.all([
      TournamentModel.findById(tournamentId).lean(),
      TeamModel.countDocuments({ tournamentId, isDeleted: false }),
      mongoose.model('Player').countDocuments({ tournamentId, isDeleted: false }),
    ]);

    if (!tournament) throw new AppError('Tournament not found', 404);

    return {
      tournament,
      stats: {
        totalTeams: teamCount,
        totalPlayers: playerCount,
        registeredTeams: tournament.registeredTeams,
        maxTeams: tournament.maxTeams,
      },
    };
  }
}

// Simple slugify helper if package isn't available
function slugify(str: string, opts: { lower?: boolean; strict?: boolean }): string {
  let s = str;
  if (opts.lower) s = s.toLowerCase();
  if (opts.strict) s = s.replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').trim();
  return s;
}
