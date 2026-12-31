import { TournamentModel } from '../../infrastructure/database/models/Tournament.model';
import { AssociationModel } from '../../infrastructure/database/models/Tournament.model';
import { TeamModel } from '../../infrastructure/database/models/Match.model';
import { PlayerModel } from '../../infrastructure/database/models/Player.model';
import { UserModel } from '../../infrastructure/database/models/User.model';
import { AppError, paginate } from '../../utils/response';
import { CacheService } from '../../config/redis';
import { QRCodeService } from '../../infrastructure/qr/qr.service';
import { MediaService } from '../../infrastructure/media/cloudinary.service';
import { EmailService } from '../../infrastructure/email/email.service';
import { logger } from '../../utils/logger';
import mongoose from 'mongoose';
import bcrypt from 'bcryptjs';
import crypto from 'crypto';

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
    maxForeignPlayers?: number;
    ageMin?: number;
    ageMax?: number;
    notes?: string;
  };
  groupConfig?: Record<string, unknown>;
  knockoutConfig?: Record<string, unknown>;
  leagueConfig?: Record<string, unknown>;
  squadRules?: Record<string, unknown>;
  settings?: Record<string, unknown>;
}

interface UpdateTournamentDTO extends Partial<CreateTournamentDTO> {
  status?: string;
}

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

function validateTournamentDates(registrationDeadline: Date, startDate: Date, endDate: Date) {
  const now = new Date();
  now.setSeconds(0, 0);

  if (registrationDeadline <= now) {
    throw new AppError('Registration deadline must be in the future', 400);
  }
  if (startDate <= registrationDeadline) {
    throw new AppError('Start date must be after registration deadline', 400);
  }
  if (endDate <= startDate) {
    throw new AppError('End date must be after start date', 400);
  }
}

export class TournamentService {
  static async createTournament(associationId: string, dto: CreateTournamentDTO) {
    const association = await AssociationModel.findById(associationId);
    if (!association) throw new AppError('Association not found', 404);

    const registrationDeadline = new Date(dto.registrationDeadline);
    const startDate = new Date(dto.startDate);
    const endDate = new Date(dto.endDate);

    validateTournamentDates(registrationDeadline, startDate, endDate);

    let slug = slugify(dto.name, { lower: true, strict: true });
    const existing = await TournamentModel.findOne({ slug });
    if (existing) slug = `${slug}-${Date.now()}`;

    const constraints = dto.registrationConstraints || {};
    const minPlayers = constraints.minPlayersPerTeam ?? 11;
    const maxPlayers = constraints.maxPlayersPerTeam ?? 25;

    if (maxPlayers < minPlayers) {
      throw new AppError('Max players per team must be >= min players per team', 400);
    }

    const tournament = await TournamentModel.create({
      ...dto,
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
        maxForeignPlayers: constraints.maxForeignPlayers,
        ageMin: constraints.ageMin,
        ageMax: constraints.ageMax,
        notes: constraints.notes,
      },
      squadRules: dto.squadRules || { minPlayers, maxPlayers },
      settings: dto.settings || {
        allowLateRegistration: false,
        requireManagerApproval: true,
        publicRegistration: true,
        showStandings: true,
        showStats: true,
        allowExports: true,
      },
    });

    try {
      const qrUrl = await QRCodeService.generateTournamentQR(tournament._id.toString(), tournament.slug);
      await TournamentModel.findByIdAndUpdate(tournament._id, { qrCodeUrl: qrUrl });
      tournament.qrCodeUrl = qrUrl;
    } catch {
      // non-critical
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

    // Date validation when updating dates
    const registrationDeadline = dto.registrationDeadline
      ? new Date(dto.registrationDeadline)
      : tournament.registrationDeadline;
    const startDate = dto.startDate ? new Date(dto.startDate) : tournament.startDate;
    const endDate = dto.endDate ? new Date(dto.endDate) : tournament.endDate;

    // Only validate if any date field is being changed
    if (dto.registrationDeadline || dto.startDate || dto.endDate) {
      validateTournamentDates(registrationDeadline, startDate, endDate);
    }

    // Validate registration constraint changes
    if (dto.registrationConstraints) {
      const c = dto.registrationConstraints;
      const constraints = tournament.registrationConstraints;
      
      const min = c.minPlayersPerTeam ?? constraints?.minPlayersPerTeam;
      const max = c.maxPlayersPerTeam ?? constraints?.maxPlayersPerTeam;
      
      if (min !== undefined && max !== undefined && max < min) {
        throw new AppError('Max players per team must be >= min players per team', 400);
      }
    }
    const updated = await TournamentModel.findByIdAndUpdate(
      tournamentId,
      {
        ...dto,
        ...(dto.registrationDeadline && { registrationDeadline }),
        ...(dto.startDate && { startDate }),
        ...(dto.endDate && { endDate }),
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

  // Association scoped — returns full team registrations
  static async getTournamentByIdForAssociation(tournamentId: string, associationId: string) {
    const tournament = await TournamentModel.findOne({
      _id: tournamentId,
      associationId,
      isDeleted: false,
    })
      .populate('teamRegistrations.managerId', 'firstName lastName email avatar')
      .populate('teamRegistrations.teamId', 'name shortName logo')
      .populate('associationId', 'name logo country')
      .lean();

    if (!tournament) throw new AppError('Tournament not found', 404);
    return tournament;
  }

  // Manager scoped — can only see tournaments they have registered for
  static async getTournamentByIdForManager(tournamentId: string, managerId: string) {
    const tournament = await TournamentModel.findOne({
      _id: tournamentId,
      isDeleted: false,
      'teamRegistrations.managerId': new mongoose.Types.ObjectId(managerId),
      'teamRegistrations.status': 'approved',
    })
      .populate('associationId', 'name logo country contactEmail contactPhone')
      .lean();

    if (!tournament) throw new AppError('Tournament not found or you are not registered', 404);

    // Strip other managers' private registration data; only expose their own entry
    const t = tournament as any;
    t.teamRegistrations = t.teamRegistrations.filter(
      (r: any) => r.managerId?.toString() === managerId || r.managerId?._id?.toString() === managerId
    );

    return t;
  }

  static async getTournamentBySlug(slug: string) {
    const tournament = await TournamentModel.findOne({ slug, isDeleted: false })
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
    
    // Base filter
    const filter: Record<string, unknown> = { isDeleted: false };

    // Apply associationId scoping only if it's provided
    if (associationId) {
      filter.associationId = associationId;
    }

    if (query.status) filter.status = query.status;
    if (query.format) filter.format = query.format;
    if (query.search) filter.name = { $regex: query.search, $options: 'i' };

    const [tournaments, total] = await Promise.all([
      TournamentModel.find(filter)
        .populate('associationId', 'name logo country')
        .sort({ createdAt: -1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      TournamentModel.countDocuments(filter),
    ]);

    return { tournaments, total };
  }

  // Manager list — only tournaments the manager has been approved for
  static async listTournamentsForManager(managerId: string) {
    const tournaments = await TournamentModel.find({
      isDeleted: false,
      'teamRegistrations.managerId': new mongoose.Types.ObjectId(managerId),
      'teamRegistrations.status': 'approved',
    })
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
    if (query.search) filter.name = { $regex: query.search, $options: 'i' };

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

    // Validate prerequisites before going to fixture_generation / ongoing
    if (status === 'fixture_generation' || status === 'ongoing') {
      // Check registration is closed
      if (!['registration_closed', 'auction_active'].includes(tournament.status)) {
        throw new AppError('Registration must be closed before setting up fixtures', 400);
      }
    }

    const updated = await TournamentModel.findByIdAndUpdate(
      tournamentId,
      { status },
      { new: true }
    );

    await CacheService.delPattern(`tournament:${tournamentId}:*`);
    return updated;
  }

  static async closeRegistration(tournamentId: string, associationId: string) {
    return TournamentService.updateStatus(tournamentId, associationId, 'registration_closed');
  }

  // Public online registration — creates manager account on success
  static async registerTeamOnline(tournamentId: string, dto: PublicTeamRegistrationDTO) {
    const tournament = await TournamentModel.findOne({
      _id: tournamentId,
      isDeleted: false,
      status: 'registration_open',
      'settings.publicRegistration': true,
    });

    if (!tournament) throw new AppError('Tournament not found or registration is not open', 404);

    // Check deadline
    if (new Date() > tournament.registrationDeadline) {
      throw new AppError('Registration deadline has passed', 400);
    }

    // Check max teams limit
    const approvedCount = tournament.teamRegistrations.filter(r => r.status === 'approved').length;
    if (approvedCount >= tournament.maxTeams) {
      throw new AppError('Maximum team limit reached for this tournament', 400);
    }

    // Check if email already registered for this tournament
    const alreadyRegistered = tournament.teamRegistrations.some(
      r => r.managerEmail === dto.managerEmail.toLowerCase()
    );
    if (alreadyRegistered) {
      throw new AppError('This email is already registered for this tournament', 409);
    }

    // Check if manager account exists
    let user = await UserModel.findOne({ email: dto.managerEmail.toLowerCase() });

    // Enforce one-team-per-manager-per-tournament at registration time
    if (user) {
      const existingTeam = await TeamModel.findOne({ tournamentId, managerId: user._id, isDeleted: false });
      if (existingTeam) {
        throw new AppError('This manager already has a team registered in this tournament.', 409);
      }
    }

    if (!user) {
      // Create manager account (inactive until approved)
      const passwordHash = await bcrypt.hash(dto.password, 12);
      const verificationToken = crypto.randomBytes(32).toString('hex');
      const [firstName, ...lastParts] = dto.managerName.split(' ');
      user = await UserModel.create({
        email: dto.managerEmail.toLowerCase(),
        passwordHash,
        firstName: firstName || dto.managerName,
        lastName: lastParts.join(' ') || '',
        role: 'manager',
        phone: dto.managerPhone,
        emailVerificationToken: verificationToken,
        isEmailVerified: false,
        isActive: false, // activated after approval
        refreshTokens: [],
        associationId: tournament.associationId,
      });

      EmailService.sendVerificationEmail(user.email, user.firstName, verificationToken).catch(
        (err: unknown) => logger.error('Verification email failed:', err)
      );
    }

    const registration = {
      managerId: user._id as mongoose.Types.ObjectId,
      teamName: dto.teamName,
      managerName: dto.managerName,
      managerEmail: dto.managerEmail.toLowerCase(),
      managerPhone: dto.managerPhone,
      paymentMethod: 'online' as const,
      paymentStatus: dto.paymentReference ? 'paid' as const : 'pending' as const,
      paymentReference: dto.paymentReference,
      paymentAmount: tournament.entryFee,
      status: (tournament.settings.requireManagerApproval ? 'pending' : 'approved') as 'pending' | 'approved',
      registeredAt: new Date(),
    };

    await TournamentModel.findByIdAndUpdate(tournamentId, {
      $push: { teamRegistrations: registration },
    });

    await CacheService.delPattern(`tournament:${tournamentId}:*`);
    return { message: 'Registration submitted. Awaiting approval.', managerId: user._id };
  }

  // In-hand registration — association side
  static async registerTeamInHand(tournamentId: string, associationId: string, dto: InHandTeamRegistrationDTO) {
    const tournament = await TournamentModel.findOne({
      _id: tournamentId,
      associationId,
      isDeleted: false,
    });

    if (!tournament) throw new AppError('Tournament not found', 404);

    if (!['registration_open', 'draft'].includes(tournament.status)) {
      throw new AppError('Registration is not open for this tournament', 400);
    }

    // Check deadline
    if (new Date() > tournament.registrationDeadline) {
      throw new AppError('Registration deadline has passed', 400);
    }

    const approvedCount = tournament.teamRegistrations.filter(r => r.status === 'approved').length;
    if (approvedCount >= tournament.maxTeams) {
      throw new AppError('Maximum team limit reached', 400);
    }

    const alreadyRegistered = tournament.teamRegistrations.some(
      r => r.managerEmail === dto.managerEmail.toLowerCase()
    );
    if (alreadyRegistered) {
      throw new AppError('This email is already registered', 409);
    }

    // Create or find manager account
    let user = await UserModel.findOne({ email: dto.managerEmail.toLowerCase() });
    if (!user) {
      const tempPassword = dto.password || crypto.randomBytes(8).toString('hex');
      const passwordHash = await bcrypt.hash(tempPassword, 12);
      const [firstName, ...lastParts] = dto.managerName.split(' ');
      user = await UserModel.create({
        email: dto.managerEmail.toLowerCase(),
        passwordHash,
        firstName: firstName || dto.managerName,
        lastName: lastParts.join(' ') || '',
        role: 'manager',
        phone: dto.managerPhone,
        isEmailVerified: true,
        isActive: true,
        refreshTokens: [],
        associationId: tournament.associationId,
      });

      if (!dto.password) {
        EmailService.sendWelcomeManagerEmail(user.email, user.firstName, tempPassword).catch(
          (err: unknown) => logger.error('Welcome email failed:', err)
        );
      }
    }

    // Enforce one team per manager per tournament
    const existingTeamForManager = await TeamModel.findOne({ tournamentId, managerId: user._id, isDeleted: false });
    if (existingTeamForManager) {
      throw new AppError('This manager already has a team registered in this tournament.', 409);
    }

    const registration = {
      managerId: user._id as mongoose.Types.ObjectId,
      teamName: dto.teamName,
      managerName: dto.managerName,
      managerEmail: dto.managerEmail.toLowerCase(),
      managerPhone: dto.managerPhone,
      paymentMethod: 'in_hand' as const,
      paymentStatus: 'paid' as const,
      paymentAmount: tournament.entryFee,
      approvedAt: new Date(),
      status: 'approved' as const,
      registeredAt: new Date(),
    };

    await TournamentModel.findByIdAndUpdate(tournamentId, {
      $push: { teamRegistrations: registration },
      $inc: { registeredTeams: 1 },
    });

    // Activate manager account if in-hand
    await UserModel.findByIdAndUpdate(user._id, { isActive: true });

    // Auto-create team with random colors
    const freshTournament = await TournamentModel.findById(tournamentId);
    if (freshTournament) {
      try {
        const team = await createTeamForApprovedManager(freshTournament, { teamName: dto.teamName }, user._id.toString());
        // Update the just-pushed registration with teamId
        await TournamentModel.findOneAndUpdate(
          { _id: tournamentId, 'teamRegistrations.managerId': user._id, 'teamRegistrations.status': 'approved' },
          { $set: { 'teamRegistrations.$.teamId': team._id } }
        );
      } catch (err) {
        logger.error('Auto team creation failed on in-hand registration:', err);
      }
    }

    await CacheService.delPattern(`tournament:${tournamentId}:*`);
    return { message: 'Team registered and approved', managerId: user._id };
  }

  static async approveTeamRegistration(
    tournamentId: string,
    associationId: string,
    registrationId: string,
    approverId: string
  ) {
    const tournament = await TournamentModel.findOne({ _id: tournamentId, associationId, isDeleted: false });
    if (!tournament) throw new AppError('Tournament not found', 404);

    const reg = tournament.teamRegistrations.find(r => (r as any)._id.toString() === registrationId);
    if (!reg) throw new AppError('Registration not found', 404);
    if (reg.status === 'approved') throw new AppError('Already approved', 400);

    const approvedCount = tournament.teamRegistrations.filter(r => r.status === 'approved').length;
    if (approvedCount >= tournament.maxTeams) {
      throw new AppError('Maximum team limit reached', 400);
    }

    // Enforce one team per manager per tournament before approving
    const existingTeam = await TeamModel.findOne({ tournamentId, managerId: reg.managerId, isDeleted: false });
    if (existingTeam) {
      throw new AppError('This manager already has a team registered in this tournament.', 409);
    }

    await TournamentModel.findOneAndUpdate(
      { _id: tournamentId, 'teamRegistrations._id': registrationId },
      {
        $set: {
          'teamRegistrations.$.status': 'approved',
          'teamRegistrations.$.approvedAt': new Date(),
          'teamRegistrations.$.approvedBy': new mongoose.Types.ObjectId(approverId),
        },
        $inc: { registeredTeams: 1 },
      }
    );

    // Activate manager account
    if (reg.managerId) {
      await UserModel.findByIdAndUpdate(reg.managerId, { isActive: true });
    }

    // Auto-create the team with random colors upon approval
    const freshTournament = await TournamentModel.findById(tournamentId);
    if (freshTournament && reg.managerId) {
      try {
        const team = await createTeamForApprovedManager(freshTournament, reg, reg.managerId.toString());
        // Link teamId back into the registration record
        await TournamentModel.findOneAndUpdate(
          { _id: tournamentId, 'teamRegistrations._id': registrationId },
          { $set: { 'teamRegistrations.$.teamId': team._id } }
        );
      } catch (err) {
        logger.error('Auto team creation failed on approval:', err);
      }
    }

    await CacheService.delPattern(`tournament:${tournamentId}:*`);
    return { message: 'Registration approved' };
  }

  static async rejectTeamRegistration(
    tournamentId: string,
    associationId: string,
    registrationId: string
  ) {
    const tournament = await TournamentModel.findOne({ _id: tournamentId, associationId, isDeleted: false });
    if (!tournament) throw new AppError('Tournament not found', 404);

    const reg = tournament.teamRegistrations.find(r => (r as any)._id.toString() === registrationId);
    if (!reg) throw new AppError('Registration not found', 404);
    if (reg.status === 'approved') throw new AppError('Cannot reject an approved registration', 400);

    await TournamentModel.findOneAndUpdate(
      { _id: tournamentId, 'teamRegistrations._id': registrationId },
      { $set: { 'teamRegistrations.$.status': 'rejected' } }
    );

    await CacheService.delPattern(`tournament:${tournamentId}:*`);
    return { message: 'Registration rejected' };
  }

  static async markPaymentReceived(
    tournamentId: string,
    associationId: string,
    registrationId: string,
    reference?: string
  ) {
    const tournament = await TournamentModel.findOne({ _id: tournamentId, associationId, isDeleted: false });
    if (!tournament) throw new AppError('Tournament not found', 404);

    await TournamentModel.findOneAndUpdate(
      { _id: tournamentId, 'teamRegistrations._id': registrationId },
      {
        $set: {
          'teamRegistrations.$.paymentStatus': 'paid',
          'teamRegistrations.$.paymentMethod': 'in_hand',
          ...(reference && { 'teamRegistrations.$.paymentReference': reference }),
        },
      }
    );

    await CacheService.delPattern(`tournament:${tournamentId}:*`);
    return { message: 'Payment marked as received' };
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

  // Validates prerequisites and starts the tournament (status -> 'ongoing')
  // Prerequisites enforced: i) every approved team has >= minPlayers ii) at least 1 fixture exists
  static async startTournament(tournamentId: string, associationId: string) {
    const tournament = await TournamentModel.findOne({ _id: tournamentId, associationId, isDeleted: false });
    if (!tournament) throw new AppError('Tournament not found', 404);

    if (tournament.status !== 'fixture_generation') {
      throw new AppError(
        'Tournament must be in "fixture_generation" stage. Close registration and generate fixtures first.',
        400
      );
    }

    const { MatchModel: MatchMdl } = await import('../../infrastructure/database/models/Match.model');
    const fixtureCount = await (MatchMdl as any).countDocuments({ tournamentId, isDeleted: false });
    if (fixtureCount === 0) {
      throw new AppError('At least one fixture must be set before starting the tournament.', 400);
    }

    const minPlayers: number = (tournament.squadRules?.minPlayers ?? (tournament.registrationConstraints as any)?.minPlayersPerTeam ?? 11);
    const teams = await TeamModel.find({ tournamentId, isDeleted: false });

    if (teams.length === 0) {
      throw new AppError('No teams found for this tournament.', 400);
    }

    const underMannedTeams: string[] = [];
    for (const team of teams) {
      const playerCount = await PlayerModel.countDocuments({ teamId: team._id, isDeleted: false });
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

    await CacheService.delPattern(`tournament:${tournamentId}:*`);
    await CacheService.delPattern(`tournaments:assoc:${associationId}:*`);
    return updated;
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

function slugify(str: string, opts: { lower?: boolean; strict?: boolean }): string {
  let s = str;
  if (opts.lower) s = s.toLowerCase();
  if (opts.strict) s = s.replace(/[^a-z0-9\s-]/g, '').replace(/\s+/g, '-').replace(/-+/g, '-').trim();
  return s;
}

// ── Helpers ──────────────────────────────────────────────────────────────────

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
  const shortName = words.length >= 2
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
    stats: { matchesPlayed: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, goalsAgainst: 0, points: 0, cleanSheets: 0 },
    isConfirmed: false,
    isDeleted: false,
  });
}