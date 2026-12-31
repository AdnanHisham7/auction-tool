import bcrypt from 'bcryptjs';
import crypto from 'crypto';
import mongoose from 'mongoose';
import { TournamentModel, AssociationModel } from '../../infrastructure/database/models/Tournament.model';
import { TeamModel, MatchModel, NotificationModel } from '../../infrastructure/database/models/Match.model';
import { PlayerModel } from '../../infrastructure/database/models/Player.model';
import { AuctionModel } from '../../infrastructure/database/models/Auction.model';
import { UserModel } from '../../infrastructure/database/models/User.model';
import { AppError, paginate } from '../../utils/response';
import { CacheService } from '../../config/redis';
import { QRCodeService } from '../../infrastructure/qr/qr.service';
import { MediaService } from '../../infrastructure/media/cloudinary.service';
import { EmailService } from '../../infrastructure/email/email.service';
import { AuthService } from './auth.service';
import { assertObjectId, escapeRegex } from '../../utils/validation';
import { logger } from '../../utils/logger';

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
  registrationConstraints?: {
    minPlayersPerTeam?: number;
    maxPlayersPerTeam?: number;
    minAge?: number;
    maxAge?: number;
    ageMin?: number;
    ageMax?: number;
    allowedNationalities?: string[];
    notes?: string;
  };
  groupConfig?: Record<string, unknown>;
  knockoutConfig?: Record<string, unknown>;
  leagueConfig?: Record<string, unknown>;
  squadRules?: { minPlayers?: number; maxPlayers?: number };
  settings?: Record<string, unknown>;
}

interface UpdateTournamentDTO extends Partial<CreateTournamentDTO> {}

interface PublicTeamRegistrationDTO {
  teamName: string;
  managerName: string;
  managerEmail: string;
  managerPhone?: string;
  password: string;
  paymentReference?: string;
}

interface InHandTeamRegistrationDTO {
  teamName: string;
  managerName: string;
  managerEmail: string;
  managerPhone?: string;
  password?: string;
}

function validateTournamentDates(
  registrationDeadline: Date,
  startDate: Date,
  endDate: Date,
  checkDeadlineFuture = true
) {
  if (
    Number.isNaN(registrationDeadline.getTime()) ||
    Number.isNaN(startDate.getTime()) ||
    Number.isNaN(endDate.getTime())
  ) {
    throw new AppError('Invalid tournament date(s)', 400);
  }
  const now = new Date();
  now.setSeconds(0, 0);

  if (checkDeadlineFuture && registrationDeadline <= now) {
    throw new AppError('Registration deadline must be in the future', 400);
  }
  if (startDate <= registrationDeadline) {
    throw new AppError('Start date must be after registration deadline', 400);
  }
  if (endDate <= startDate) {
    throw new AppError('End date must be after start date', 400);
  }
}

function slugify(str: string): string {
  return str
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, '')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .trim();
}

const TEAM_COLORS = [
  { primary: '#ef4444', secondary: '#1a0505' },
  { primary: '#3b82f6', secondary: '#040d1a' },
  { primary: '#22c55e', secondary: '#021009' },
  { primary: '#f97316', secondary: '#1a0800' },
  { primary: '#a855f7', secondary: '#0d0316' },
  { primary: '#14b8a6', secondary: '#011614' },
  { primary: '#eab308', secondary: '#191200' },
  { primary: '#ec4899', secondary: '#1a0110' },
  { primary: '#06b6d4', secondary: '#00131a' },
  { primary: '#84cc16', secondary: '#0c1600' },
  { primary: '#f43f5e', secondary: '#1a0108' },
  { primary: '#8b5cf6', secondary: '#0c0318' },
  { primary: '#10b981', secondary: '#011510' },
  { primary: '#fb923c', secondary: '#1a0800' },
  { primary: '#60a5fa', secondary: '#02091a' },
  { primary: '#34d399', secondary: '#02180d' },
];

async function generateTeamColors(tournamentId: string): Promise<{ primary: string; secondary: string }> {
  const usedColors = await TeamModel.find({ tournamentId, isDeleted: false }).select('primaryColor').lean();
  const usedPrimaries = new Set(usedColors.map((t: any) => t.primaryColor));
  const available = TEAM_COLORS.filter((c) => !usedPrimaries.has(c.primary));
  if (available.length > 0) {
    return available[Math.floor(Math.random() * available.length)];
  }
  const hue = Math.floor(Math.random() * 360);
  return { primary: `hsl(${hue}, 80%, 55%)`, secondary: `hsl(${hue}, 80%, 8%)` };
}

export async function createTeamForApprovedManager(tournament: any, reg: any, managerId: string): Promise<any> {
  const existing = await TeamModel.findOne({ tournamentId: tournament._id, managerId, isDeleted: false });
  if (existing) return existing;

  const colors = await generateTeamColors(tournament._id.toString());
  const rawName = (reg.teamName || 'Team').trim();
  const words = rawName.split(/\s+/);
  const shortName =
    words.length >= 2
      ? (words[0][0] + words[words.length - 1][0]).toUpperCase()
      : rawName.slice(0, 3).toUpperCase();

  return TeamModel.create({
    tournamentId: tournament._id,
    associationId: tournament.associationId,
    managerId,
    name: rawName,
    shortName,
    primaryColor: colors.primary,
    secondaryColor: colors.secondary,
    squadSize: 0,
    players: [],
    budget: { initial: 0, spent: 0, remaining: 0 },
    stats: {
      matchesPlayed: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      points: 0,
      cleanSheets: 0,
    },
    isConfirmed: false,
    isDeleted: false,
  });
}

async function clearTournamentCaches(tournamentId: string, associationId?: string) {
  try {
    await CacheService.delPattern(`tournament:${tournamentId}:*`);
    if (associationId) {
      await CacheService.delPattern(`tournaments:assoc:${associationId}:*`);
    }
  } catch {
    // non-fatal
  }
}

export class TournamentService {
  static async createTournament(associationId: string, dto: CreateTournamentDTO) {
    assertObjectId(associationId, 'associationId');
    const association = await AssociationModel.findOne({ _id: associationId, isDeleted: false });
    if (!association) throw new AppError('Association not found', 404);

    const registrationDeadline = new Date(dto.registrationDeadline);
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);
    validateTournamentDates(registrationDeadline, startDate, endDate, true);

    let slug = slugify(dto.name);
    if (!slug) slug = `tournament-${Date.now()}`;
    const existing = await TournamentModel.findOne({ slug });
    if (existing) slug = `${slug}-${Date.now()}`;

    const constraints = dto.registrationConstraints || {};
    const minPlayers = constraints.minPlayersPerTeam ?? dto.squadRules?.minPlayers ?? 11;
    const maxPlayers = constraints.maxPlayersPerTeam ?? dto.squadRules?.maxPlayers ?? 25;
    if (maxPlayers < minPlayers) {
      throw new AppError('Max players per team must be >= min players per team', 400);
    }

    const tournament = await TournamentModel.create({
      name: dto.name.trim(),
      format: dto.format,
      description: dto.description,
      venue: dto.venue,
      maxTeams: dto.maxTeams,
      prizePool: dto.prizePool,
      currency: dto.currency || 'INR',
      groupConfig: dto.groupConfig,
      knockoutConfig: dto.knockoutConfig,
      leagueConfig: dto.leagueConfig,
      associationId,
      slug,
      status: 'draft',
      registeredTeams: 0,
      registrationDeadline,
      startDate,
      endDate,
      entryFee: dto.entryFee ?? 0,
      registrationConstraints: {
        minPlayersPerTeam: minPlayers,
        maxPlayersPerTeam: maxPlayers,
        minAge: constraints.minAge ?? constraints.ageMin,
        maxAge: constraints.maxAge ?? constraints.ageMax,
        allowedNationalities: constraints.allowedNationalities,
        notes: constraints.notes,
      },
      squadRules: dto.squadRules || { minPlayers, maxPlayers },
      settings: {
        allowLateRegistration: false,
        requireManagerApproval: true,
        publicRegistration: true,
        showStandings: true,
        showStats: true,
        allowExports: true,
        allowInHandPayment: true,
        requirePaymentBeforeApproval: false,
        ...(dto.settings || {}),
      },
    });

    try {
      const qrUrl = await QRCodeService.generateTournamentQR(tournament._id.toString(), tournament.slug);
      await TournamentModel.findByIdAndUpdate(tournament._id, { qrCodeUrl: qrUrl });
      tournament.qrCodeUrl = qrUrl;
    } catch {
      // non-critical
    }

    await clearTournamentCaches(tournament._id.toString(), associationId);
    return tournament;
  }

  static async updateTournament(
    tournamentId: string,
    associationId: string | undefined,
    dto: UpdateTournamentDTO
  ) {
    assertObjectId(tournamentId, 'tournamentId');
    const filter: any = { _id: tournamentId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const tournament = await TournamentModel.findOne(filter);
    if (!tournament) throw new AppError('Tournament not found', 404);

    if (tournament.status === 'completed' || tournament.status === 'cancelled') {
      throw new AppError('Cannot update a completed or cancelled tournament', 400);
    }

    const registrationDeadline = dto.registrationDeadline
      ? new Date(dto.registrationDeadline)
      : tournament.registrationDeadline;
    const startDate = dto.startDate ? new Date(dto.startDate) : tournament.startDate;
    const endDate = dto.endDate ? new Date(dto.endDate) : tournament.endDate;

    if (dto.registrationDeadline || dto.startDate || dto.endDate) {
      validateTournamentDates(
        registrationDeadline,
        startDate,
        endDate,
        Boolean(dto.registrationDeadline)
      );
    }

    if (dto.maxTeams !== undefined && dto.maxTeams < tournament.registeredTeams) {
      throw new AppError(
        `maxTeams (${dto.maxTeams}) cannot be less than already approved teams (${tournament.registeredTeams})`,
        400
      );
    }

    if (dto.format && dto.format !== tournament.format) {
      const fixtureCount = await MatchModel.countDocuments({ tournamentId, isDeleted: false });
      if (fixtureCount > 0) {
        throw new AppError('Cannot change tournament format after fixtures have been generated', 400);
      }
    }

    // Explicitly allowlist mutable fields (block status / associationId / teamRegistrations / isDeleted)
    const safeUpdate: Record<string, unknown> = {};
    const allowlist = [
      'name',
      'format',
      'description',
      'venue',
      'maxTeams',
      'entryFee',
      'prizePool',
      'currency',
      'groupConfig',
      'knockoutConfig',
      'leagueConfig',
      'squadRules',
      'settings',
    ];
    for (const key of allowlist) {
      if ((dto as any)[key] !== undefined) safeUpdate[key] = (dto as any)[key];
    }
    if (dto.registrationDeadline) safeUpdate.registrationDeadline = registrationDeadline;
    if (dto.startDate) safeUpdate.startDate = startDate;
    if (dto.endDate) safeUpdate.endDate = endDate;

    if (dto.registrationConstraints) {
      const c = dto.registrationConstraints;
      const existing = (tournament.registrationConstraints || {}) as any;
      const merged = {
        ...existing,
        minPlayersPerTeam: c.minPlayersPerTeam ?? existing.minPlayersPerTeam,
        maxPlayersPerTeam: c.maxPlayersPerTeam ?? existing.maxPlayersPerTeam,
        minAge: c.minAge ?? c.ageMin ?? existing.minAge,
        maxAge: c.maxAge ?? c.ageMax ?? existing.maxAge,
        allowedNationalities: c.allowedNationalities ?? existing.allowedNationalities,
        notes: c.notes ?? existing.notes,
      };
      if (
        merged.minPlayersPerTeam !== undefined &&
        merged.maxPlayersPerTeam !== undefined &&
        merged.maxPlayersPerTeam < merged.minPlayersPerTeam
      ) {
        throw new AppError('Max players per team must be >= min players per team', 400);
      }
      safeUpdate.registrationConstraints = merged;
    }

    const updated = await TournamentModel.findByIdAndUpdate(
      tournamentId,
      { $set: safeUpdate },
      { new: true, runValidators: true }
    );

    await clearTournamentCaches(tournamentId, tournament.associationId.toString());
    return updated;
  }

  static async getTournamentById(tournamentId: string) {
    assertObjectId(tournamentId, 'tournamentId');
    const cacheKey = `tournament:${tournamentId}:detail`;
    const cached = await CacheService.get(cacheKey);
    if (cached) return cached;

    const tournament = await TournamentModel.findOne({ _id: tournamentId, isDeleted: false })
      .select('-teamRegistrations')
      .populate('associationId', 'name logo country')
      .lean();

    if (!tournament) throw new AppError('Tournament not found', 404);

    await CacheService.set(cacheKey, tournament, 120);
    return tournament;
  }

  static async getTournamentByIdForAssociation(
    tournamentId: string,
    associationId?: string
  ) {
    assertObjectId(tournamentId, 'tournamentId');
    const filter: any = { _id: tournamentId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const tournament = await TournamentModel.findOne(filter)
      .populate('teamRegistrations.managerId', 'firstName lastName email avatar')
      .populate('teamRegistrations.teamId', 'name shortName logo')
      .populate('associationId', 'name logo country')
      .lean();

    if (!tournament) throw new AppError('Tournament not found', 404);
    return tournament;
  }

  static async getTournamentByIdForManager(tournamentId: string, managerId: string) {
    assertObjectId(tournamentId, 'tournamentId');
    const tournament = await TournamentModel.findOne({
      _id: tournamentId,
      isDeleted: false,
      'teamRegistrations.managerId': new mongoose.Types.ObjectId(managerId),
      'teamRegistrations.status': 'approved',
    })
      .populate('associationId', 'name logo country contactEmail contactPhone')
      .lean();

    if (!tournament) throw new AppError('Tournament not found or you are not registered', 404);

    const t = tournament as any;
    t.teamRegistrations = t.teamRegistrations.filter(
      (r: any) => r.managerId?.toString() === managerId || r.managerId?._id?.toString() === managerId
    );
    return t;
  }

  static async getTournamentBySlug(slug: string) {
    const tournament = await TournamentModel.findOne({ slug, isDeleted: false })
      .select('-teamRegistrations')
      .populate('associationId', 'name logo country contactEmail')
      .lean();

    if (!tournament) throw new AppError('Tournament not found', 404);
    return tournament;
  }

  static async listTournaments(
    associationId: string | undefined,
    query: { status?: string; format?: string; page?: number; limit?: number; search?: string }
  ) {
    const { skip, limit } = paginate(query.page || 1, query.limit || 10);
    const filter: Record<string, unknown> = { isDeleted: false };
    if (associationId) filter.associationId = associationId;
    if (query.status) filter.status = query.status;
    if (query.format) filter.format = query.format;
    if (query.search && query.search.trim()) {
      filter.name = { $regex: escapeRegex(query.search.trim()), $options: 'i' };
    }

    const [tournaments, total] = await Promise.all([
      TournamentModel.find(filter)
        .select('-teamRegistrations')
        .populate('associationId', 'name logo country')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      TournamentModel.countDocuments(filter),
    ]);

    return { tournaments, total };
  }

  static async listTournamentsForManager(managerId: string) {
    const tournaments = await TournamentModel.find({
      isDeleted: false,
      'teamRegistrations.managerId': new mongoose.Types.ObjectId(managerId),
      'teamRegistrations.status': 'approved',
    })
      .select('-teamRegistrations')
      .populate('associationId', 'name logo country')
      .sort({ startDate: -1 })
      .lean();

    return { tournaments, total: tournaments.length };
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
    };

    if (query.status) filter.status = query.status;
    if (query.format) filter.format = query.format;
    if (query.search && query.search.trim()) {
      filter.name = { $regex: escapeRegex(query.search.trim()), $options: 'i' };
    }

    const [tournaments, total] = await Promise.all([
      TournamentModel.find(filter)
        .populate('associationId', 'name logo country')
        .sort({ startDate: -1 })
        .skip(skip)
        .limit(limit)
        .select('-teamRegistrations')
        .lean(),
      TournamentModel.countDocuments(filter),
    ]);

    return { tournaments, total };
  }

  static async updateStatus(
    tournamentId: string,
    associationId: string | undefined,
    status: string
  ) {
    assertObjectId(tournamentId, 'tournamentId');
    const filter: any = { _id: tournamentId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const tournament = await TournamentModel.findOne(filter);
    if (!tournament) throw new AppError('Tournament not found', 404);

    // Note: transitioning fixture_generation -> ongoing must go through POST /:id/start
    if (status === 'ongoing') {
      throw new AppError('Use POST /tournaments/:id/start to start the tournament with prerequisite checks', 400);
    }

    const validTransitions: Record<string, string[]> = {
      draft: ['registration_open', 'cancelled'],
      registration_open: ['registration_closed', 'cancelled'],
      registration_closed: ['auction_pending', 'fixture_generation', 'cancelled'],
      auction_pending: ['auction_active', 'cancelled'],
      auction_active: ['fixture_generation', 'cancelled'],
      fixture_generation: ['cancelled'],
      ongoing: ['completed', 'cancelled'],
    };

    const allowed = validTransitions[tournament.status] || [];
    if (!allowed.includes(status)) {
      throw new AppError(`Cannot transition from ${tournament.status} to ${status}`, 400);
    }

    if (status === 'registration_closed') {
      const pendingRegs = (tournament.teamRegistrations || []).filter(
        (r: any) => r.status === 'pending'
      ).length;
      if (pendingRegs > 0) {
        throw new AppError(
          `Cannot close registration while ${pendingRegs} team registration(s) are still pending. Approve or reject them first.`,
          400
        );
      }

      const teams = await TeamModel.find({ tournamentId, isDeleted: false }).lean();
      if (teams.length < tournament.maxTeams) {
        throw new AppError(
          `Cannot close registration yet: only ${teams.length}/${tournament.maxTeams} teams are registered. Register ${tournament.maxTeams - teams.length} more team(s) or reduce Max Teams in Edit Tournament.`,
          400
        );
      }

      // Enforce per-team minimum squad size for non-auction tournaments
      // (auction-enabled tournaments draft players into teams after registration closes)
      const assoc = await AssociationModel.findById(tournament.associationId)
        .select('portalType')
        .lean();
      const isAuctionEnabled = ['auction_only', 'auction_tournament'].includes(
        (assoc as any)?.portalType
      );

      if (!isAuctionEnabled) {
        const minPlayers: number =
          tournament.registrationConstraints?.minPlayersPerTeam ??
          tournament.squadRules?.minPlayers ??
          11;

        const underManned: string[] = [];
        for (const team of teams) {
          const count = await PlayerModel.countDocuments({
            teamId: team._id,
            isDeleted: false,
            registrationStatus: { $ne: 'rejected' },
          });
          if (count < minPlayers) {
            underManned.push(`${team.name} (${count}/${minPlayers})`);
          }
        }
        if (underManned.length > 0) {
          throw new AppError(
            `Cannot close registration — these teams do not have enough players (min ${minPlayers}): ${underManned.join(', ')}`,
            400
          );
        }
      }
    }

    if (status === 'auction_pending' || status === 'fixture_generation') {
      const teamCount = await TeamModel.countDocuments({ tournamentId, isDeleted: false });
      if (teamCount < 2) {
        throw new AppError(
          `At least 2 approved teams are required before moving to ${status.replace(/_/g, ' ')}. Currently: ${teamCount}.`,
          400
        );
      }
    }

    const updated = await TournamentModel.findByIdAndUpdate(
      tournamentId,
      { status },
      { new: true }
    );

    await clearTournamentCaches(tournamentId, tournament.associationId.toString());
    return updated;
  }

  static async closeRegistration(tournamentId: string, associationId?: string) {
    return TournamentService.updateStatus(tournamentId, associationId, 'registration_closed');
  }

  static async registerTeamOnline(tournamentId: string, dto: PublicTeamRegistrationDTO) {
    assertObjectId(tournamentId, 'tournamentId');
    const tournament = await TournamentModel.findOne({
      _id: tournamentId,
      isDeleted: false,
      status: 'registration_open',
      'settings.publicRegistration': true,
    });

    if (!tournament) throw new AppError('Tournament not found or registration is not open', 404);

    if (new Date() > tournament.registrationDeadline && !tournament.settings.allowLateRegistration) {
      throw new AppError('Registration deadline has passed', 400);
    }

    const approvedCount = tournament.teamRegistrations.filter((r) => r.status === 'approved').length;
    if (approvedCount >= tournament.maxTeams) {
      throw new AppError('Maximum team limit reached for this tournament', 400);
    }

    const emailLower = dto.managerEmail.toLowerCase().trim();
    if (tournament.teamRegistrations.some((r) => r.managerEmail.toLowerCase() === emailLower)) {
      throw new AppError('This email is already registered for this tournament', 409);
    }
    const teamNameLower = dto.teamName.trim().toLowerCase();
    if (
      tournament.teamRegistrations.some(
        (r) => r.status !== 'rejected' && r.teamName.trim().toLowerCase() === teamNameLower
      )
    ) {
      throw new AppError('A team with this name is already registered for this tournament', 409);
    }

    let user = await UserModel.findOne({ email: emailLower });
    if (user) {
      if (user.role !== 'manager') {
        throw new AppError('This email is already registered under a non-manager account.', 409);
      }
      const existingTeam = await TeamModel.findOne({
        tournamentId,
        managerId: user._id,
        isDeleted: false,
      });
      if (existingTeam) {
        throw new AppError('This manager already has a team registered in this tournament.', 409);
      }
    } else {
      if (!dto.password || dto.password.length < 8) {
        throw new AppError('Password must be at least 8 characters', 400);
      }
      const passwordHash = await bcrypt.hash(dto.password, 12);
      const rawToken = crypto.randomBytes(32).toString('hex');
      const [firstName, ...lastParts] = dto.managerName.trim().split(' ');
      user = await UserModel.create({
        email: emailLower,
        passwordHash,
        firstName: firstName || dto.managerName.trim(),
        lastName: lastParts.join(' ') || '',
        role: 'manager',
        phone: dto.managerPhone,
        emailVerificationToken: crypto.createHash('sha256').update(rawToken).digest('hex'),
        isEmailVerified: false,
        isActive: !tournament.settings.requireManagerApproval,
        refreshTokens: [],
        associationId: tournament.associationId,
      });

      EmailService.sendVerificationEmail(user.email, user.firstName, rawToken).catch((err) =>
        logger.error('Verification email failed:', err)
      );
    }

    const autoApprove = !tournament.settings.requireManagerApproval;
    const registration = {
      managerId: user._id as mongoose.Types.ObjectId,
      teamName: dto.teamName.trim(),
      managerName: dto.managerName.trim(),
      managerEmail: emailLower,
      managerPhone: dto.managerPhone?.trim(),
      paymentMethod: 'online' as const,
      paymentStatus: dto.paymentReference ? ('paid' as const) : ('pending' as const),
      paymentReference: dto.paymentReference,
      paymentAmount: tournament.entryFee || 0,
      status: autoApprove ? ('approved' as const) : ('pending' as const),
      ...(autoApprove ? { approvedAt: new Date() } : {}),
      createdAt: new Date(),
    };

    await TournamentModel.findByIdAndUpdate(tournamentId, {
      $push: { teamRegistrations: registration },
      ...(autoApprove ? { $inc: { registeredTeams: 1 } } : {}),
    });

    if (autoApprove) {
      await UserModel.findByIdAndUpdate(user._id, { isActive: true });
      const team = await createTeamForApprovedManager(tournament, registration, user._id.toString());
      await TournamentModel.findOneAndUpdate(
        { _id: tournamentId, 'teamRegistrations.managerId': user._id },
        { $set: { 'teamRegistrations.$.teamId': team._id } }
      );
    }

    await clearTournamentCaches(tournamentId, tournament.associationId.toString());
    return {
      message: autoApprove
        ? 'Registration approved! You can now sign in.'
        : 'Registration submitted. Awaiting approval.',
      managerId: user._id,
    };
  }

  static async registerTeamInHand(
    tournamentId: string,
    associationId: string | undefined,
    dto: InHandTeamRegistrationDTO
  ) {
    assertObjectId(tournamentId, 'tournamentId');
    const filter: any = { _id: tournamentId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const tournament = await TournamentModel.findOne(filter);
    if (!tournament) throw new AppError('Tournament not found', 404);

    if (!['registration_open', 'draft'].includes(tournament.status)) {
      throw new AppError('Registration is not open for this tournament', 400);
    }

    if (new Date() > tournament.registrationDeadline && !tournament.settings.allowLateRegistration) {
      throw new AppError('Registration deadline has passed', 400);
    }

    const approvedCount = tournament.teamRegistrations.filter((r) => r.status === 'approved').length;
    if (approvedCount >= tournament.maxTeams) {
      throw new AppError('Maximum team limit reached', 400);
    }

    const emailLower = dto.managerEmail.toLowerCase().trim();
    if (tournament.teamRegistrations.some((r) => r.managerEmail.toLowerCase() === emailLower)) {
      throw new AppError('This email is already registered', 409);
    }
    const teamNameLower = dto.teamName.trim().toLowerCase();
    if (
      tournament.teamRegistrations.some(
        (r) => r.status !== 'rejected' && r.teamName.trim().toLowerCase() === teamNameLower
      )
    ) {
      throw new AppError('A team with this name is already registered for this tournament', 409);
    }

    let user = await UserModel.findOne({ email: emailLower });
    if (user) {
      if (user.role !== 'manager') {
        throw new AppError('Email belongs to a non-manager account and cannot be assigned.', 409);
      }
      if (
        user.associationId &&
        user.associationId.toString() !== tournament.associationId.toString()
      ) {
        throw new AppError('Manager belongs to a different association.', 403);
      }
    } else {
      const secret = dto.password && dto.password.length >= 8
        ? dto.password
        : crypto.randomBytes(32).toString('hex');
      const passwordHash = await bcrypt.hash(secret, 12);
      const [firstName, ...lastParts] = dto.managerName.trim().split(' ');
      user = await UserModel.create({
        email: emailLower,
        passwordHash,
        firstName: firstName || dto.managerName.trim(),
        lastName: lastParts.join(' ') || '',
        role: 'manager',
        phone: dto.managerPhone?.trim(),
        isEmailVerified: true,
        isActive: true,
        refreshTokens: [],
        associationId: tournament.associationId,
      });

      if (!dto.password) {
        AuthService.createPasswordSetupToken(user._id.toString(), 24)
          .then((tok) => EmailService.sendPasswordSetupEmail(user!.email, user!.firstName, tok))
          .catch((err) => logger.error('Manager setup email failed:', err));
      }
    }

    const existingTeamForManager = await TeamModel.findOne({
      tournamentId,
      managerId: user._id,
      isDeleted: false,
    });
    if (existingTeamForManager) {
      throw new AppError('This manager already has a team registered in this tournament.', 409);
    }

    // Create team first so registration is never stuck approved without a Team
    const team = await createTeamForApprovedManager(tournament, { teamName: dto.teamName }, user._id.toString());

    const registration = {
      managerId: user._id as mongoose.Types.ObjectId,
      teamId: team._id,
      teamName: dto.teamName.trim(),
      managerName: dto.managerName.trim(),
      managerEmail: emailLower,
      managerPhone: dto.managerPhone?.trim(),
      paymentMethod: 'in_hand' as const,
      paymentStatus: 'paid' as const,
      paymentAmount: tournament.entryFee || 0,
      approvedAt: new Date(),
      status: 'approved' as const,
      createdAt: new Date(),
    };

    try {
      await TournamentModel.findByIdAndUpdate(tournamentId, {
        $push: { teamRegistrations: registration },
        $inc: { registeredTeams: 1 },
      });
    } catch (err) {
      await TeamModel.findByIdAndDelete(team._id);
      throw err;
    }

    if (!user.isActive && user.role === 'manager') {
      await UserModel.findByIdAndUpdate(user._id, { isActive: true });
    }

    await clearTournamentCaches(tournamentId, tournament.associationId.toString());
    return { message: 'Team registered and approved', managerId: user._id, teamId: team._id };
  }

  static async approveTeamRegistration(
    tournamentId: string,
    associationId: string | undefined,
    registrationId: string,
    approverId: string
  ) {
    assertObjectId(tournamentId, 'tournamentId');
    assertObjectId(registrationId, 'registrationId');
    const filter: any = { _id: tournamentId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const tournament = await TournamentModel.findOne(filter);
    if (!tournament) throw new AppError('Tournament not found', 404);

    const reg = tournament.teamRegistrations.find((r) => (r as any)._id.toString() === registrationId);
    if (!reg) throw new AppError('Registration not found', 404);
    if (reg.status === 'approved') throw new AppError('Already approved', 400);

    if (tournament.settings?.requirePaymentBeforeApproval && reg.paymentStatus !== 'paid') {
      throw new AppError('Payment must be received before approving this registration', 400);
    }

    const existingTeam = await TeamModel.findOne({
      tournamentId,
      managerId: reg.managerId,
      isDeleted: false,
    });
    if (existingTeam) {
      throw new AppError('This manager already has a team registered in this tournament.', 409);
    }

    // Create team first so failures never leave an approved registration without a team
    const team = await createTeamForApprovedManager(tournament, reg, reg.managerId.toString());

    const updated = await TournamentModel.findOneAndUpdate(
      {
        _id: tournamentId,
        registeredTeams: { $lt: tournament.maxTeams },
        teamRegistrations: {
          $elemMatch: { _id: new mongoose.Types.ObjectId(registrationId), status: 'pending' },
        },
      },
      {
        $set: {
          'teamRegistrations.$.status': 'approved',
          'teamRegistrations.$.teamId': team._id,
          'teamRegistrations.$.approvedAt': new Date(),
          'teamRegistrations.$.approvedBy': new mongoose.Types.ObjectId(approverId),
        },
        $inc: { registeredTeams: 1 },
      },
      { new: true }
    );

    if (!updated) {
      await TeamModel.findByIdAndDelete(team._id);
      throw new AppError('Registration could not be approved (max teams reached or already processed)', 409);
    }

    if (reg.managerId) {
      await UserModel.findOneAndUpdate({ _id: reg.managerId, role: 'manager' }, { isActive: true });
    }

    await clearTournamentCaches(tournamentId, tournament.associationId.toString());
    return { message: 'Registration approved', teamId: team._id };
  }

  static async rejectTeamRegistration(
    tournamentId: string,
    associationId: string | undefined,
    registrationId: string,
    reason?: string
  ) {
    assertObjectId(tournamentId, 'tournamentId');
    assertObjectId(registrationId, 'registrationId');
    const filter: any = { _id: tournamentId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const tournament = await TournamentModel.findOne(filter);
    if (!tournament) throw new AppError('Tournament not found', 404);

    const reg = tournament.teamRegistrations.find((r) => (r as any)._id.toString() === registrationId);
    if (!reg) throw new AppError('Registration not found', 404);
    if (reg.status === 'approved') throw new AppError('Cannot reject an approved registration', 400);

    await TournamentModel.findOneAndUpdate(
      { _id: tournamentId, 'teamRegistrations._id': registrationId },
      {
        $set: {
          'teamRegistrations.$.status': 'rejected',
          ...(reason ? { 'teamRegistrations.$.rejectionReason': reason } : {}),
        },
      }
    );

    await clearTournamentCaches(tournamentId, tournament.associationId.toString());
    return { message: 'Registration rejected' };
  }

  static async markPaymentReceived(
    tournamentId: string,
    associationId: string | undefined,
    registrationId: string,
    reference?: string
  ) {
    assertObjectId(tournamentId, 'tournamentId');
    assertObjectId(registrationId, 'registrationId');
    const filter: any = { _id: tournamentId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const tournament = await TournamentModel.findOne(filter);
    if (!tournament) throw new AppError('Tournament not found', 404);

    await TournamentModel.findOneAndUpdate(
      { _id: tournamentId, 'teamRegistrations._id': registrationId },
      {
        $set: {
          'teamRegistrations.$.paymentStatus': 'paid',
          'teamRegistrations.$.paymentMethod': 'in_hand',
          ...(reference ? { 'teamRegistrations.$.paymentReference': reference } : {}),
        },
      }
    );

    await clearTournamentCaches(tournamentId, tournament.associationId.toString());
    return { message: 'Payment marked as received' };
  }

  static async deleteTournament(tournamentId: string, associationId?: string) {
    assertObjectId(tournamentId, 'tournamentId');
    const filter: any = { _id: tournamentId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const tournament = await TournamentModel.findOne(filter);
    if (!tournament) throw new AppError('Tournament not found', 404);

    if (['ongoing', 'auction_active', 'completed'].includes(tournament.status)) {
      throw new AppError(`Cannot delete a ${tournament.status} tournament`, 400);
    }

    // Cascade soft-deletes to child entities
    await Promise.all([
      TournamentModel.findByIdAndUpdate(tournamentId, { isDeleted: true }),
      TeamModel.updateMany({ tournamentId }, { isDeleted: true }),
      PlayerModel.updateMany({ tournamentId }, { isDeleted: true }),
      MatchModel.updateMany({ tournamentId }, { isDeleted: true }),
      AuctionModel.updateMany({ tournamentId }, { isDeleted: true, status: 'cancelled' }),
      NotificationModel.deleteMany({ 'data.tournamentId': tournamentId }),
    ]);

    await clearTournamentCaches(tournamentId, tournament.associationId.toString());
  }

  static async uploadBanner(
    tournamentId: string,
    associationId: string | undefined,
    file: Buffer
  ) {
    assertObjectId(tournamentId, 'tournamentId');
    const filter: any = { _id: tournamentId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const tournament = await TournamentModel.findOne(filter);
    if (!tournament) throw new AppError('Tournament not found', 404);

    const result = await MediaService.uploadTournamentBanner(file, tournamentId);
    await TournamentModel.findByIdAndUpdate(tournamentId, { banner: result.url });
    await clearTournamentCaches(tournamentId, tournament.associationId.toString());
    return result.url;
  }

  static async uploadLogo(
    tournamentId: string,
    associationId: string | undefined,
    file: Buffer
  ) {
    assertObjectId(tournamentId, 'tournamentId');
    const filter: any = { _id: tournamentId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const tournament = await TournamentModel.findOne(filter);
    if (!tournament) throw new AppError('Tournament not found', 404);

    const result = await MediaService.uploadTournamentLogo(file, tournamentId);
    await TournamentModel.findByIdAndUpdate(tournamentId, { logo: result.url });
    await clearTournamentCaches(tournamentId, tournament.associationId.toString());
    return result.url;
  }

  static async uploadTrophy(
    tournamentId: string,
    associationId: string | undefined,
    file: Buffer
  ) {
    assertObjectId(tournamentId, 'tournamentId');
    const filter: any = { _id: tournamentId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const tournament = await TournamentModel.findOne(filter);
    if (!tournament) throw new AppError('Tournament not found', 404);

    const result = await MediaService.uploadTournamentTrophy(file, tournamentId);
    await TournamentModel.findByIdAndUpdate(tournamentId, { trophyImage: result.url });
    await clearTournamentCaches(tournamentId, tournament.associationId.toString());
    return result.url;
  }

  static async startTournament(tournamentId: string, associationId?: string) {
    assertObjectId(tournamentId, 'tournamentId');
    const filter: any = { _id: tournamentId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const tournament = await TournamentModel.findOne(filter);
    if (!tournament) throw new AppError('Tournament not found', 404);

    if (tournament.status !== 'fixture_generation') {
      throw new AppError(
        'Tournament must be in "fixture_generation" stage. Close registration and generate fixtures first.',
        400
      );
    }

    const fixtureCount = await MatchModel.countDocuments({ tournamentId, isDeleted: false });
    if (fixtureCount === 0) {
      throw new AppError('At least one fixture must be set before starting the tournament.', 400);
    }

    const teams = await TeamModel.find({ tournamentId, isDeleted: false });
    if (teams.length < 2) {
      throw new AppError('At least 2 teams are required to start a tournament.', 400);
    }

    const minPlayers: number =
      tournament.squadRules?.minPlayers ??
      tournament.registrationConstraints?.minPlayersPerTeam ??
      11;

    const underMannedTeams: string[] = [];
    for (const team of teams) {
      const playerCount = await PlayerModel.countDocuments({
        teamId: team._id,
        isDeleted: false,
        registrationStatus: { $ne: 'rejected' },
      });
      if (playerCount < minPlayers) {
        underMannedTeams.push(`${team.name} (${playerCount}/${minPlayers} players)`);
      }
    }
    if (underMannedTeams.length > 0) {
      throw new AppError(
        `These teams have fewer than the minimum ${minPlayers} players required to start: ${underMannedTeams.join('; ')}`,
        400
      );
    }

    const updated = await TournamentModel.findByIdAndUpdate(
      tournamentId,
      { status: 'ongoing' },
      { new: true }
    );

    await clearTournamentCaches(tournamentId, tournament.associationId.toString());
    return updated;
  }

  static async getTournamentStats(
    tournamentId: string,
    requester?: { role: string; associationId?: string }
  ) {
    assertObjectId(tournamentId, 'tournamentId');
    const tournament = await TournamentModel.findOne({ _id: tournamentId, isDeleted: false })
      .select('-teamRegistrations')
      .lean();
    if (!tournament) throw new AppError('Tournament not found', 404);

    if (requester && requester.role !== 'super_admin') {
      if (
        !requester.associationId ||
        tournament.associationId.toString() !== requester.associationId
      ) {
        if (!tournament.settings?.showStats) {
          throw new AppError('Access denied', 403);
        }
      }
    }

    const [teamCount, playerCount] = await Promise.all([
      TeamModel.countDocuments({ tournamentId, isDeleted: false }),
      PlayerModel.countDocuments({ tournamentId, isDeleted: false }),
    ]);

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
