import mongoose from 'mongoose';
import { addDays } from 'date-fns';
import { MatchModel, TeamModel } from '../../infrastructure/database/models/Match.model';
import { TournamentModel } from '../../infrastructure/database/models/Tournament.model';
import { PlayerModel } from '../../infrastructure/database/models/Player.model';
import { AppError } from '../../utils/response';
import { assertObjectId, clampPagination } from '../../utils/validation';
import { emitToMatch, emitToTournament } from '../../infrastructure/socket/socket.server';

interface GenerateFixturesDTO {
  tournamentId: string;
  associationId?: string;
  startDate: Date;
  defaultVenue?: string;
  matchTimeSlots?: string[];
  force?: boolean;
}

interface GenerateKnockoutDTO {
  tournamentId: string;
  associationId?: string;
  stage: string;
  startDate: Date;
  defaultVenue?: string;
  teamIds?: string[];
  crossPairings?: Array<{ homeGroup: string; homeRank: number; awayGroup: string; awayRank: number }>;
  force?: boolean;
}

const VALID_EVENT_FIELDS = [
  'type',
  'minute',
  'extraMinute',
  'teamId',
  'playerId',
  'playerName',
  'secondaryPlayerId',
  'secondaryPlayerName',
  'description',
];

const parseTimeSlot = (slot: string): [number, number] => {
  const [h, m] = String(slot || '18:00').split(':').map(Number);
  return [
    Number.isFinite(h) && h >= 0 && h < 24 ? h : 18,
    Number.isFinite(m) && m >= 0 && m < 60 ? m : 0,
  ];
};

const validateScoreAndWinner = (
  stage: string,
  homeTeamId: string,
  awayTeamId: string,
  data: {
    homeScore: number;
    awayScore: number;
    penaltyShootout?: boolean;
    homePenaltyScore?: number;
    awayPenaltyScore?: number;
  }
): { isDraw: boolean; winner?: string } => {
  if (
    !Number.isInteger(data.homeScore) ||
    !Number.isInteger(data.awayScore) ||
    data.homeScore < 0 ||
    data.awayScore < 0
  ) {
    throw new AppError('Scores must be non-negative integers', 400);
  }

  const isKnockout = !['group_stage', 'league'].includes(stage);

  if (data.penaltyShootout) {
    if (
      !Number.isInteger(data.homePenaltyScore) ||
      !Number.isInteger(data.awayPenaltyScore) ||
      data.homePenaltyScore! < 0 ||
      data.awayPenaltyScore! < 0
    ) {
      throw new AppError('Penalty shootout scores must be non-negative integers', 400);
    }
    if (data.homePenaltyScore === data.awayPenaltyScore) {
      throw new AppError('Penalty shootout cannot end in a tie', 400);
    }
    const winner = data.homePenaltyScore! > data.awayPenaltyScore! ? homeTeamId : awayTeamId;
    return { isDraw: false, winner };
  }

  if (data.homeScore === data.awayScore) {
    if (isKnockout) {
      throw new AppError('Knockout matches cannot end in a draw — record a penalty shootout result.', 400);
    }
    return { isDraw: true };
  }

  return {
    isDraw: false,
    winner: data.homeScore > data.awayScore ? homeTeamId : awayTeamId,
  };
};

export class FixtureService {
  // ─── Standard Circle (Berger) Round-Robin Algorithm ─────────────────────────
  private static generateRoundRobin(
    teams: Array<{ _id: mongoose.Types.ObjectId | string }>,
    roundsCount = 1
  ): Array<{ home: string; away: string; matchday: number }> {
    const list: Array<string | null> = teams.map((t) => t._id.toString());
    if (list.length % 2 === 1) list.push(null); // BYE slot for odd team count

    const n = list.length;
    const totalRounds = n - 1;
    const half = n / 2;
    const baseFixtures: Array<{ home: string; away: string; matchday: number }> = [];

    const working = [...list];
    for (let round = 0; round < totalRounds; round++) {
      for (let i = 0; i < half; i++) {
        const home = working[i];
        const away = working[n - 1 - i];
        if (home && away) {
          baseFixtures.push(
            round % 2 === 0
              ? { home, away, matchday: round + 1 }
              : { home: away, away: home, matchday: round + 1 }
          );
        }
      }
      // Rotate all except index 0
      const fixed = working[0];
      const tail = working.slice(1);
      tail.unshift(tail.pop()!);
      working.splice(0, working.length, fixed, ...tail);
    }

    const allFixtures: Array<{ home: string; away: string; matchday: number }> = [];
    for (let leg = 0; leg < Math.max(1, roundsCount); leg++) {
      for (const f of baseFixtures) {
        allFixtures.push(
          leg % 2 === 0
            ? { home: f.home, away: f.away, matchday: f.matchday + leg * totalRounds }
            : { home: f.away, away: f.home, matchday: f.matchday + leg * totalRounds }
        );
      }
    }
    return allFixtures;
  }

  // ─── Group Stage ────────────────────────────────────────────────────────────
  static async generateGroupStageFixtures(dto: GenerateFixturesDTO) {
    assertObjectId(dto.tournamentId, 'tournamentId');
    const tFilter: any = { _id: dto.tournamentId, isDeleted: false };
    if (dto.associationId) tFilter.associationId = dto.associationId;

    const tournament = await TournamentModel.findOne(tFilter);
    if (!tournament) throw new AppError('Tournament not found', 404);
    if (!tournament.groupConfig?.numberOfGroups || tournament.groupConfig.numberOfGroups < 1) {
      throw new AppError('Tournament is missing group configuration. Edit the tournament to configure groups first.', 400);
    }

    const existingCount = await MatchModel.countDocuments({
      tournamentId: dto.tournamentId,
      stage: 'group_stage',
      isDeleted: false,
    });
    if (existingCount > 0) {
      if (!dto.force) {
        throw new AppError('Group stage fixtures already exist for this tournament. Enable "Replace existing" to regenerate.', 409);
      }
      const activeOrDone = await MatchModel.countDocuments({
        tournamentId: dto.tournamentId,
        stage: 'group_stage',
        isDeleted: false,
        status: { $in: ['live', 'completed', 'walkover'] },
      });
      if (activeOrDone > 0) {
        throw new AppError('Cannot regenerate group stage fixtures after matches have started or completed.', 400);
      }
      await MatchModel.updateMany(
        { tournamentId: dto.tournamentId, stage: 'group_stage', isDeleted: false },
        { isDeleted: true }
      );
    }

    const confirmed = await TeamModel.find({
      tournamentId: dto.tournamentId,
      isDeleted: false,
      isConfirmed: true,
    }).lean();
    const effectiveTeams =
      confirmed.length >= 2
        ? confirmed
        : await TeamModel.find({ tournamentId: dto.tournamentId, isDeleted: false }).lean();
    if (effectiveTeams.length < 2) {
      throw new AppError('Insufficient teams for fixture generation', 400);
    }

    const { numberOfGroups, twoLegs } = tournament.groupConfig;
    if (effectiveTeams.length < numberOfGroups * 2) {
      throw new AppError(
        `Need at least ${numberOfGroups * 2} teams for ${numberOfGroups} groups (minimum 2 teams per group). Currently have ${effectiveTeams.length}.`,
        400
      );
    }
    // Distribute teams round-robin across groups so no teams are silently dropped
    const groups: Array<{ name: string; idx: number; teams: typeof effectiveTeams }> = Array.from(
      { length: numberOfGroups },
      (_, g) => ({ name: String.fromCharCode(65 + g), idx: g, teams: [] })
    );
    effectiveTeams.forEach((team, idx) => {
      groups[idx % numberOfGroups].teams.push(team);
    });

    for (const g of groups) {
      if (g.teams.length > 0) {
        await TeamModel.updateMany(
          { _id: { $in: g.teams.map((t) => t._id) } },
          { groupId: `group_${g.idx}`, groupName: `Group ${g.name}` }
        );
      }
    }

    const timeSlots =
      dto.matchTimeSlots && dto.matchTimeSlots.length > 0
        ? dto.matchTimeSlots
        : ['15:00', '18:00', '21:00'];

    const matches = [];
    let currentDate = new Date(dto.startDate);
    let slotIndex = 0;

    for (const group of groups) {
      if (group.teams.length < 2) continue;
      const groupMatches = FixtureService.generateRoundRobin(group.teams, twoLegs ? 2 : 1);
      for (const match of groupMatches) {
        const [hours, minutes] = parseTimeSlot(timeSlots[slotIndex % timeSlots.length]);
        const scheduledAt = new Date(currentDate);
        scheduledAt.setUTCHours(hours, minutes, 0, 0);

        matches.push({
          tournamentId: dto.tournamentId,
          associationId: tournament.associationId,
          stage: 'group_stage',
          groupId: `group_${group.idx}`,
          groupName: `Group ${group.name}`,
          matchday: match.matchday,
          homeTeamId: match.home,
          awayTeamId: match.away,
          venue: dto.defaultVenue,
          scheduledAt,
          status: 'scheduled',
          broadcastedLive: false,
          events: [],
        });

        slotIndex++;
        if (slotIndex % timeSlots.length === 0) {
          currentDate = addDays(currentDate, 1);
        }
      }
    }

    return MatchModel.insertMany(matches);
  }

  // ─── Knockout ───────────────────────────────────────────────────────────────
  static async generateKnockoutFixtures(dto: GenerateKnockoutDTO) {
    assertObjectId(dto.tournamentId, 'tournamentId');
    const tFilter: any = { _id: dto.tournamentId, isDeleted: false };
    if (dto.associationId) tFilter.associationId = dto.associationId;

    const tournament = await TournamentModel.findOne(tFilter);
    if (!tournament) throw new AppError('Tournament not found', 404);

    const existingCount = await MatchModel.countDocuments({
      tournamentId: dto.tournamentId,
      stage: dto.stage,
      isDeleted: false,
    });
    if (existingCount > 0) {
      if (!dto.force) {
        throw new AppError(`Fixtures for stage "${dto.stage}" already exist. Enable "Replace existing" to regenerate.`, 409);
      }
      const activeOrDone = await MatchModel.countDocuments({
        tournamentId: dto.tournamentId,
        stage: dto.stage,
        isDeleted: false,
        status: { $in: ['live', 'completed', 'walkover'] },
      });
      if (activeOrDone > 0) {
        throw new AppError(`Cannot regenerate "${dto.stage}" fixtures after matches have started or completed.`, 400);
      }
      await MatchModel.updateMany(
        { tournamentId: dto.tournamentId, stage: dto.stage, isDeleted: false },
        { isDeleted: true }
      );
    }

    if (dto.crossPairings && dto.crossPairings.length > 0) {
      return FixtureService.generateCrossPairingKnockout({
        ...dto,
        associationId: tournament.associationId.toString(),
      });
    }

    if (dto.teamIds && dto.teamIds.length > 0) {
      // Validate unique valid team IDs belonging to this tournament
      if (dto.teamIds.length < 2) {
        throw new AppError('Select at least 2 teams for knockout fixtures', 400);
      }
      const seen = new Set<string>();
      for (const tid of dto.teamIds) {
        assertObjectId(tid, 'teamId');
        if (seen.has(tid)) {
          throw new AppError('Duplicate team selected in knockout pairings', 400);
        }
        seen.add(tid);
      }
      const validTeamCount = await TeamModel.countDocuments({
        _id: { $in: dto.teamIds },
        tournamentId: dto.tournamentId,
        isDeleted: false,
      });
      if (validTeamCount !== dto.teamIds.length) {
        throw new AppError('One or more selected teams do not belong to this tournament', 400);
      }
      const matches = [];
      let currentDate = new Date(dto.startDate);

      for (let i = 0; i < dto.teamIds.length; i += 2) {
        const homeId = dto.teamIds[i];
        const awayId = dto.teamIds[i + 1] ?? null;

        const scheduledAt = new Date(currentDate);
        scheduledAt.setUTCHours(18, 0, 0, 0);

        if (!awayId) {
          // Clean bye match without self-vs-self duplicate team ID
          matches.push({
            tournamentId: dto.tournamentId,
            associationId: tournament.associationId,
            stage: dto.stage,
            homeTeamId: homeId,
            awayTeamId: null,
            isBye: true,
            venue: dto.defaultVenue,
            scheduledAt,
            status: 'walkover',
            broadcastedLive: false,
            events: [],
            result: {
              homeScore: 1,
              awayScore: 0,
              winner: homeId,
              isDraw: false,
              extraTime: false,
              penaltyShootout: false,
            },
          });
        } else {
          matches.push({
            tournamentId: dto.tournamentId,
            associationId: tournament.associationId,
            stage: dto.stage,
            homeTeamId: homeId,
            awayTeamId: awayId,
            venue: dto.defaultVenue,
            scheduledAt,
            status: 'scheduled',
            broadcastedLive: false,
            events: [],
          });
        }
        currentDate = addDays(currentDate, 1);
      }

      return MatchModel.insertMany(matches);
    }

    throw new AppError('Provide either teamIds or crossPairings', 400);
  }

  static async generateTBDKnockout(dto: {
    tournamentId: string;
    associationId?: string;
    stage: string;
    startDate: Date;
    defaultVenue?: string;
    slots: Array<{
      homeSlotDesc: string;
      awaySlotDesc: string;
      homeGroupId?: string;
      homeRank?: number;
      awayGroupId?: string;
      awayRank?: number;
      homeSourceMatchId?: string;
      awaySourceMatchId?: string;
      homeSourceOutcome?: 'winner' | 'loser';
      awaySourceOutcome?: 'winner' | 'loser';
    }>;
  }) {
    assertObjectId(dto.tournamentId, 'tournamentId');
    const tFilter: any = { _id: dto.tournamentId, isDeleted: false };
    if (dto.associationId) tFilter.associationId = dto.associationId;
    const tournament = await TournamentModel.findOne(tFilter);
    if (!tournament) throw new AppError('Tournament not found', 404);

    const SENTINEL_ID = '000000000000000000000000';
    const matches = [];
    let currentDate = new Date(dto.startDate);

    for (const slot of dto.slots) {
      const scheduledAt = new Date(currentDate);
      scheduledAt.setUTCHours(18, 0, 0, 0);

      matches.push({
        tournamentId: dto.tournamentId,
        associationId: tournament.associationId,
        stage: dto.stage,
        homeTeamId: new mongoose.Types.ObjectId(SENTINEL_ID),
        awayTeamId: new mongoose.Types.ObjectId(SENTINEL_ID),
        homeTBDLabel: slot.homeSlotDesc,
        awayTBDLabel: slot.awaySlotDesc,
        homeSourceMatchId: slot.homeSourceMatchId,
        awaySourceMatchId: slot.awaySourceMatchId,
        homeSourceOutcome: slot.homeSourceOutcome || (dto.stage === 'third_place' ? 'loser' : 'winner'),
        awaySourceOutcome: slot.awaySourceOutcome || (dto.stage === 'third_place' ? 'loser' : 'winner'),
        homeGroupId: slot.homeGroupId,
        homeGroupPosition: slot.homeRank,
        awayGroupId: slot.awayGroupId,
        awayGroupPosition: slot.awayRank,
        venue: dto.defaultVenue,
        scheduledAt,
        status: 'scheduled',
        broadcastedLive: false,
        events: [],
        notes: JSON.stringify({
          tbd: true,
          homeSlotDesc: slot.homeSlotDesc,
          awaySlotDesc: slot.awaySlotDesc,
          homeGroupId: slot.homeGroupId,
          homeRank: slot.homeRank,
          awayGroupId: slot.awayGroupId,
          awayRank: slot.awayRank,
          homeSourceMatchId: slot.homeSourceMatchId,
          awaySourceMatchId: slot.awaySourceMatchId,
          homeSourceOutcome: slot.homeSourceOutcome || (dto.stage === 'third_place' ? 'loser' : 'winner'),
          awaySourceOutcome: slot.awaySourceOutcome || (dto.stage === 'third_place' ? 'loser' : 'winner'),
        }),
      });
      currentDate = addDays(currentDate, 1);
    }

    return MatchModel.insertMany(matches);
  }

  static async resolveTBDMatches(
    tournamentId: string,
    associationId: string | undefined,
    stage?: string
  ) {
    assertObjectId(tournamentId, 'tournamentId');
    const filter: any = { tournamentId, isDeleted: false, status: { $ne: 'completed' } };
    if (associationId) filter.associationId = associationId;

    const allNonCompleted = await MatchModel.find(filter).lean();

    const tbdList = allNonCompleted.filter((m) => {
      try {
        const notes = JSON.parse(m.notes || '{}');
        if (notes.tbd !== true) return false;
        if (stage && m.stage !== stage) return false;
        return true;
      } catch {
        return false;
      }
    });

    if (tbdList.length === 0) {
      throw new AppError(
        stage ? `No unresolved TBD matches found for stage "${stage}"` : 'No TBD matches to resolve',
        400
      );
    }

    const stageOrder = [
      'group_stage',
      'round_of_32',
      'round_of_16',
      'quarter_final',
      'semi_final',
      'third_place',
      'final',
    ];
    if (stage) {
      const stageIdx = stageOrder.indexOf(stage);
      let prerequisiteStage: string | null = null;
      let realPrereqMatches: any[] = [];

      for (let i = stageIdx - 1; i >= 0; i--) {
        const candidateStage = stageOrder[i];
        const candidateMatches = await MatchModel.find({
          tournamentId,
          isDeleted: false,
          stage: candidateStage,
        }).lean();

        const realMatches = candidateMatches.filter((m) => {
          try {
            return JSON.parse(m.notes || '{}').tbd !== true;
          } catch {
            return true;
          }
        });

        if (realMatches.length > 0) {
          prerequisiteStage = candidateStage;
          realPrereqMatches = realMatches;
          break;
        }
      }

      if (prerequisiteStage && realPrereqMatches.length > 0) {
        const allComplete = realPrereqMatches.every((m) =>
          ['completed', 'walkover'].includes(m.status)
        );
        if (!allComplete) {
          throw new AppError(
            `Cannot resolve ${stage.replace(/_/g, ' ')} — not all ${prerequisiteStage.replace(/_/g, ' ')} matches are completed yet`,
            400
          );
        }
      }
    }

    const standings = await FixtureService.getStandings(tournamentId);
    const groupMap: Record<string, typeof standings> = {};
    for (const entry of standings) {
      const gid = (entry as any).groupId || 'no_group';
      if (!groupMap[gid]) groupMap[gid] = [];
      groupMap[gid].push(entry);
    }

    const resolveFromSourceMatch = async (
      srcMatchId: string,
      outcome: 'winner' | 'loser' = 'winner'
    ): Promise<mongoose.Types.ObjectId | null> => {
      if (!srcMatchId || !mongoose.Types.ObjectId.isValid(srcMatchId)) return null;
      const srcMatch = await MatchModel.findOne({
        _id: srcMatchId,
        tournamentId,
        isDeleted: false,
      }).lean();
      if (!srcMatch || !['completed', 'walkover'].includes(srcMatch.status)) return null;
      const winnerId = srcMatch.result?.winner?.toString();
      if (!winnerId) return null;

      if (outcome === 'winner') return new mongoose.Types.ObjectId(winnerId);
      const home = srcMatch.homeTeamId?.toString();
      const away = srcMatch.awayTeamId?.toString();
      const loserId = home === winnerId ? away : home;
      return loserId ? new mongoose.Types.ObjectId(loserId) : null;
    };

    const resolved = [];
    for (const match of tbdList) {
      const notes = JSON.parse(match.notes || '{}');
      let homeTeamId: mongoose.Types.ObjectId | null = null;
      let awayTeamId: mongoose.Types.ObjectId | null = null;

      // Resolve by source match whenever provided (works for QF/SF/3rd-place/Final)
      const homeSrc = notes.homeSourceMatchId || match.homeSourceMatchId?.toString();
      const awaySrc = notes.awaySourceMatchId || match.awaySourceMatchId?.toString();
      const homeOutcome: 'winner' | 'loser' =
        notes.homeSourceOutcome || match.homeSourceOutcome || (match.stage === 'third_place' ? 'loser' : 'winner');
      const awayOutcome: 'winner' | 'loser' =
        notes.awaySourceOutcome || match.awaySourceOutcome || (match.stage === 'third_place' ? 'loser' : 'winner');

      if (homeSrc) {
        homeTeamId = await resolveFromSourceMatch(homeSrc, homeOutcome);
      } else if (notes.homeGroupId && notes.homeRank) {
        const entry = (groupMap[notes.homeGroupId] || [])[notes.homeRank - 1];
        if (entry) homeTeamId = new mongoose.Types.ObjectId(entry.teamId.toString());
      }

      if (awaySrc) {
        awayTeamId = await resolveFromSourceMatch(awaySrc, awayOutcome);
      } else if (notes.awayGroupId && notes.awayRank) {
        const entry = (groupMap[notes.awayGroupId] || [])[notes.awayRank - 1];
        if (entry) awayTeamId = new mongoose.Types.ObjectId(entry.teamId.toString());
      }

      if (homeTeamId && awayTeamId) {
        await MatchModel.findByIdAndUpdate(match._id, {
          homeTeamId,
          awayTeamId,
          notes: JSON.stringify({ ...notes, tbd: false, resolved: true }),
        });
        resolved.push(match._id);
      }
    }

    if (resolved.length === 0) {
      throw new AppError(
        'Could not resolve any TBD matches — source data may be incomplete or prerequisite matches are not completed',
        400
      );
    }

    return resolved;
  }

  private static async generateCrossPairingKnockout(dto: GenerateKnockoutDTO) {
    const standings = await FixtureService.getStandings(dto.tournamentId);
    const groupMap: Record<string, typeof standings> = {};
    for (const entry of standings) {
      const gid = (entry as any).groupId || 'no_group';
      if (!groupMap[gid]) groupMap[gid] = [];
      groupMap[gid].push(entry);
    }

    const matches = [];
    let currentDate = new Date(dto.startDate);

    for (const pair of dto.crossPairings!) {
      const homeTeam = (groupMap[pair.homeGroup] || [])[pair.homeRank - 1];
      const awayTeam = (groupMap[pair.awayGroup] || [])[pair.awayRank - 1];
      const scheduledAt = new Date(currentDate);
      scheduledAt.setUTCHours(18, 0, 0, 0);

      if (homeTeam && awayTeam) {
        matches.push({
          tournamentId: dto.tournamentId,
          associationId: dto.associationId,
          stage: dto.stage,
          homeTeamId: homeTeam.teamId,
          awayTeamId: awayTeam.teamId,
          venue: dto.defaultVenue,
          scheduledAt,
          status: 'scheduled',
          broadcastedLive: false,
          events: [],
        });
      } else {
        const SENTINEL = '000000000000000000000000';
        matches.push({
          tournamentId: dto.tournamentId,
          associationId: dto.associationId,
          stage: dto.stage,
          homeTeamId: new mongoose.Types.ObjectId(SENTINEL),
          awayTeamId: new mongoose.Types.ObjectId(SENTINEL),
          venue: dto.defaultVenue,
          scheduledAt,
          status: 'scheduled',
          broadcastedLive: false,
          events: [],
          notes: JSON.stringify({
            tbd: true,
            homeSlotDesc: `Group ${pair.homeGroup.replace('group_', '').toUpperCase()} Rank ${pair.homeRank}`,
            awaySlotDesc: `Group ${pair.awayGroup.replace('group_', '').toUpperCase()} Rank ${pair.awayRank}`,
            homeGroupId: pair.homeGroup,
            homeRank: pair.homeRank,
            awayGroupId: pair.awayGroup,
            awayRank: pair.awayRank,
          }),
        });
      }
      currentDate = addDays(currentDate, 1);
    }

    return MatchModel.insertMany(matches);
  }

  // ─── League ─────────────────────────────────────────────────────────────────
  static async generateLeagueFixtures(dto: GenerateFixturesDTO) {
    assertObjectId(dto.tournamentId, 'tournamentId');
    const tFilter: any = { _id: dto.tournamentId, isDeleted: false };
    if (dto.associationId) tFilter.associationId = dto.associationId;

    const tournament = await TournamentModel.findOne(tFilter);
    if (!tournament) throw new AppError('Tournament not found', 404);

    const existingCount = await MatchModel.countDocuments({
      tournamentId: dto.tournamentId,
      stage: 'league',
      isDeleted: false,
    });
    if (existingCount > 0) {
      if (!dto.force) {
        throw new AppError('League fixtures already exist for this tournament. Enable "Replace existing" to regenerate.', 409);
      }
      const activeOrDone = await MatchModel.countDocuments({
        tournamentId: dto.tournamentId,
        stage: 'league',
        isDeleted: false,
        status: { $in: ['live', 'completed', 'walkover'] },
      });
      if (activeOrDone > 0) {
        throw new AppError('Cannot regenerate league fixtures after matches have started or completed.', 400);
      }
      await MatchModel.updateMany(
        { tournamentId: dto.tournamentId, stage: 'league', isDeleted: false },
        { isDeleted: true }
      );
    }

    const confirmed = await TeamModel.find({
      tournamentId: dto.tournamentId,
      isDeleted: false,
      isConfirmed: true,
    }).lean();
    const effectiveTeams =
      confirmed.length >= 2
        ? confirmed
        : await TeamModel.find({ tournamentId: dto.tournamentId, isDeleted: false }).lean();
    if (effectiveTeams.length < 2) throw new AppError('Insufficient teams', 400);

    const rounds = tournament.leagueConfig?.homeAndAway
      ? Math.max(2, tournament.leagueConfig?.rounds || 2)
      : Math.max(1, tournament.leagueConfig?.rounds || 1);

    const pairs = FixtureService.generateRoundRobin(effectiveTeams, rounds);
    const timeSlots =
      dto.matchTimeSlots && dto.matchTimeSlots.length > 0
        ? dto.matchTimeSlots
        : ['15:00', '18:00', '21:00'];

    const matches = [];
    let currentDate = new Date(dto.startDate);
    let slotIndex = 0;

    for (const pair of pairs) {
      const [hours, minutes] = parseTimeSlot(timeSlots[slotIndex % timeSlots.length]);
      const scheduledAt = new Date(currentDate);
      scheduledAt.setUTCHours(hours, minutes, 0, 0);
      matches.push({
        tournamentId: dto.tournamentId,
        associationId: tournament.associationId,
        stage: 'league',
        matchday: pair.matchday,
        homeTeamId: pair.home,
        awayTeamId: pair.away,
        venue: dto.defaultVenue,
        scheduledAt,
        status: 'scheduled',
        broadcastedLive: false,
        events: [],
      });
      slotIndex++;
      if (slotIndex % timeSlots.length === 0) {
        currentDate = addDays(currentDate, 1);
      }
    }

    return MatchModel.insertMany(matches);
  }

  // ─── Fixtures Query ─────────────────────────────────────────────────────────
  static async getFixtures(
    tournamentId: string,
    query: {
      stage?: string;
      status?: string;
      teamId?: string;
      groupId?: string;
      page?: number;
      limit?: number;
      matchday?: number;
    }
  ) {
    assertObjectId(tournamentId, 'tournamentId');
    const filter: Record<string, unknown> = { tournamentId, isDeleted: false };
    if (query.stage) filter.stage = query.stage;
    if (query.status) filter.status = query.status;
    if (query.groupId) filter.groupId = query.groupId;
    if (query.matchday) filter.matchday = query.matchday;
    if (query.teamId) {
      assertObjectId(query.teamId, 'teamId');
      filter.$or = [{ homeTeamId: query.teamId }, { awayTeamId: query.teamId }];
    }

    const { page, limit, skip } = clampPagination(query.page, query.limit, 50, 500);

    const [matches, total] = await Promise.all([
      MatchModel.find(filter)
        .populate('homeTeamId', 'name shortName primaryColor logo groupId groupName managerId')
        .populate('awayTeamId', 'name shortName primaryColor logo groupId groupName managerId')
        .populate('events.playerId', 'firstName lastName jerseyNumber photo position')
        .populate('events.secondaryPlayerId', 'firstName lastName jerseyNumber photo position')
        .populate('events.teamId', 'name shortName')
        .sort({ scheduledAt: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      MatchModel.countDocuments(filter),
    ]);

    return { matches, total, page, limit };
  }

  static async getTournamentOverview(tournamentId: string) {
    assertObjectId(tournamentId, 'tournamentId');
    const tournament = await TournamentModel.findOne({ _id: tournamentId, isDeleted: false })
      .select('-teamRegistrations')
      .lean();
    if (!tournament) throw new AppError('Tournament not found', 404);

    const allMatches = await MatchModel.find({ tournamentId, isDeleted: false })
      .populate('homeTeamId', 'name shortName primaryColor logo groupId groupName')
      .populate('awayTeamId', 'name shortName primaryColor logo groupId groupName')
      .sort({ scheduledAt: 1 })
      .lean();

    const standings = await FixtureService.getStandings(tournamentId);

    const byStage: Record<string, typeof allMatches> = {};
    for (const m of allMatches) {
      if (!byStage[m.stage]) byStage[m.stage] = [];
      byStage[m.stage].push(m);
    }

    const groupStandings: Record<string, typeof standings> = {};
    for (const entry of standings) {
      const gid = (entry as any).groupId;
      if (gid) {
        if (!groupStandings[gid]) groupStandings[gid] = [];
        groupStandings[gid].push(entry);
      }
    }

    return {
      tournament,
      matchesByStage: byStage,
      groupStandings,
      allStages: Object.keys(byStage),
      totalMatches: allMatches.length,
      completedMatches: allMatches.filter((m) => m.status === 'completed').length,
    };
  }

  // ─── Result Update (atomic guard against double-counting) ───────────────────
  static async updateMatchResult(
    matchId: string,
    associationId: string | undefined,
    result: {
      homeScore: number;
      awayScore: number;
      homePenaltyScore?: number;
      awayPenaltyScore?: number;
      extraTime?: boolean;
      penaltyShootout?: boolean;
      manOfMatch?: string;
      referee?: string;
      attendance?: number;
      events?: Array<{
        type: string;
        minute: number;
        extraMinute?: number;
        teamId: string;
        playerId: string;
        playerName: string;
        secondaryPlayerId?: string;
        secondaryPlayerName?: string;
        description?: string;
      }>;
    }
  ) {
    assertObjectId(matchId, 'matchId');
    const filter: any = { _id: matchId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const existing = await MatchModel.findOne(filter).lean();
    if (!existing) throw new AppError('Match not found', 404);
    if (existing.status === 'completed') throw new AppError('Match already completed', 400);
    if (!existing.homeTeamId || !existing.awayTeamId) {
      throw new AppError('Cannot record result for a bye/incomplete match', 400);
    }

    const { isDraw, winner } = validateScoreAndWinner(
      existing.stage,
      existing.homeTeamId.toString(),
      existing.awayTeamId.toString(),
      result
    );

    const events = (result.events || []).map((e) => ({ ...e, timestamp: new Date() }));

    // Atomic state transition prevents concurrent double-counting
    const updatedMatch = await MatchModel.findOneAndUpdate(
      { ...filter, status: { $ne: 'completed' } },
      {
        $set: {
          status: 'completed',
          result: {
            homeScore: result.homeScore,
            awayScore: result.awayScore,
            homePenaltyScore: result.homePenaltyScore,
            awayPenaltyScore: result.awayPenaltyScore,
            winner,
            isDraw,
            extraTime: Boolean(result.extraTime),
            penaltyShootout: Boolean(result.penaltyShootout),
          },
          events,
          ...(result.manOfMatch ? { manOfMatch: result.manOfMatch } : {}),
          ...(result.referee ? { referee: result.referee } : {}),
          ...(result.attendance != null ? { attendance: result.attendance } : {}),
        },
      },
      { new: true }
    )
      .populate('homeTeamId', 'name shortName primaryColor logo')
      .populate('awayTeamId', 'name shortName primaryColor logo')
      .populate('events.playerId', 'firstName lastName jerseyNumber photo position');

    if (!updatedMatch) throw new AppError('Match already completed', 409);

    if (existing.stage === 'group_stage' || existing.stage === 'league') {
      await FixtureService.updateTeamStats(existing, result.homeScore, result.awayScore, winner);
    }
    await FixtureService.processMatchEvents(events);

    try {
      const payload = {
        matchId: updatedMatch._id.toString(),
        tournamentId: existing.tournamentId.toString(),
        match: updatedMatch,
      };
      emitToMatch(updatedMatch._id.toString(), 'match:completed', payload);
      emitToTournament(existing.tournamentId.toString(), 'match:completed', payload);
    } catch { /* non-critical */ }

    return updatedMatch;
  }

  private static async updateTeamStats(match: any, homeScore: number, awayScore: number, winner?: string) {
    const tournament = await TournamentModel.findById(match.tournamentId).select('leagueConfig').lean();
    const ptsWin = tournament?.leagueConfig?.pointsForWin ?? 3;
    const ptsDraw = tournament?.leagueConfig?.pointsForDraw ?? 1;
    const ptsLoss = tournament?.leagueConfig?.pointsForLoss ?? 0;

    const homeTeamId = match.homeTeamId.toString();
    const awayTeamId = match.awayTeamId.toString();
    const isHomeWin = winner === homeTeamId;
    const isAwayWin = winner === awayTeamId;
    const isDraw = !winner;

    await Promise.all([
      TeamModel.findByIdAndUpdate(homeTeamId, {
        $inc: {
          'stats.matchesPlayed': 1,
          'stats.wins': isHomeWin ? 1 : 0,
          'stats.draws': isDraw ? 1 : 0,
          'stats.losses': isAwayWin ? 1 : 0,
          'stats.goalsFor': homeScore,
          'stats.goalsAgainst': awayScore,
          'stats.points': isHomeWin ? ptsWin : isDraw ? ptsDraw : ptsLoss,
          'stats.cleanSheets': awayScore === 0 ? 1 : 0,
        },
      }),
      TeamModel.findByIdAndUpdate(awayTeamId, {
        $inc: {
          'stats.matchesPlayed': 1,
          'stats.wins': isAwayWin ? 1 : 0,
          'stats.draws': isDraw ? 1 : 0,
          'stats.losses': isHomeWin ? 1 : 0,
          'stats.goalsFor': awayScore,
          'stats.goalsAgainst': homeScore,
          'stats.points': isAwayWin ? ptsWin : isDraw ? ptsDraw : ptsLoss,
          'stats.cleanSheets': homeScore === 0 ? 1 : 0,
        },
      }),
    ]);
  }

  private static async processMatchEvents(events: any[]) {
    const matchesPlayedCounted = new Set<string>();

    for (const event of events) {
      if (event.playerId) {
        const pid = event.playerId.toString();
        const inc: Record<string, number> = {};
        if (!matchesPlayedCounted.has(pid)) {
          inc['matchStats.matchesPlayed'] = 1;
          matchesPlayedCounted.add(pid);
        }

        if (event.type === 'goal') inc['matchStats.goals'] = 1;
        else if (event.type === 'penalty_goal') {
          inc['matchStats.goals'] = 1;
          inc['matchStats.penaltyGoals'] = 1;
        } else if (event.type === 'own_goal') inc['matchStats.ownGoals'] = 1;
        else if (event.type === 'yellow_card') inc['matchStats.yellowCards'] = 1;
        else if (event.type === 'red_card' || event.type === 'yellow_red_card') inc['matchStats.redCards'] = 1;
        else if (event.type === 'penalty_missed') inc['matchStats.penaltyMissed'] = 1;

        if (Object.keys(inc).length > 0 && mongoose.Types.ObjectId.isValid(pid)) {
          await PlayerModel.findByIdAndUpdate(event.playerId, { $inc: inc });
        }
      }

      if (event.secondaryPlayerId) {
        const sid = event.secondaryPlayerId.toString();
        const inc: Record<string, number> = {};
        if (event.type === 'goal' || event.type === 'penalty_goal') {
          inc['matchStats.assists'] = 1;
        }
        if (
          ['goal', 'penalty_goal', 'substitution'].includes(event.type) &&
          !matchesPlayedCounted.has(sid)
        ) {
          inc['matchStats.matchesPlayed'] = 1;
          matchesPlayedCounted.add(sid);
        }
        if (Object.keys(inc).length > 0 && mongoose.Types.ObjectId.isValid(sid)) {
          await PlayerModel.findByIdAndUpdate(event.secondaryPlayerId, { $inc: inc });
        }
      }
    }
  }

  // ─── Standings ──────────────────────────────────────────────────────────────
  static async getStandings(tournamentId: string, groupId?: string) {
    assertObjectId(tournamentId, 'tournamentId');
    const filter: Record<string, unknown> = { tournamentId, isDeleted: false };
    if (groupId) filter.groupId = groupId;

    const teams = await TeamModel.find(filter).lean();

    const standings = teams.map((team) => ({
      teamId: team._id,
      teamName: team.name,
      shortName: team.shortName,
      logo: team.logo,
      primaryColor: team.primaryColor,
      groupId: team.groupId,
      groupName: team.groupName,
      played: team.stats.matchesPlayed,
      won: team.stats.wins,
      drawn: team.stats.draws,
      lost: team.stats.losses,
      goalsFor: team.stats.goalsFor,
      goalsAgainst: team.stats.goalsAgainst,
      goalDifference: team.stats.goalsFor - team.stats.goalsAgainst,
      points: team.stats.points,
      cleanSheets: team.stats.cleanSheets,
    }));

    standings.sort((a, b) => {
      if (b.points !== a.points) return b.points - a.points;
      if (b.goalDifference !== a.goalDifference) return b.goalDifference - a.goalDifference;
      return b.goalsFor - a.goalsFor;
    });

    return standings;
  }

  // ─── Reschedule / Live / Events / Complete ──────────────────────────────────
  static async rescheduleMatch(
    matchId: string,
    associationId: string | undefined,
    newDate: Date,
    reason?: string
  ) {
    assertObjectId(matchId, 'matchId');
    if (Number.isNaN(newDate.getTime())) throw new AppError('Invalid newDate', 400);
    const filter: any = { _id: matchId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const match = await MatchModel.findOne(filter);
    if (!match) throw new AppError('Match not found', 404);
    if (match.status === 'completed') throw new AppError('Cannot reschedule completed match', 400);

    return MatchModel.findByIdAndUpdate(
      matchId,
      { scheduledAt: newDate, status: 'postponed', ...(reason ? { notes: reason } : {}) },
      { new: true }
    );
  }

  static async setMatchLive(matchId: string, associationId: string | undefined) {
    assertObjectId(matchId, 'matchId');
    const filter: any = { _id: matchId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const match = await MatchModel.findOne(filter);
    if (!match) throw new AppError('Match not found', 404);
    if (match.status !== 'scheduled' && match.status !== 'postponed') {
      throw new AppError('Only scheduled or postponed matches can go live', 400);
    }
    const updated = await MatchModel.findByIdAndUpdate(matchId, { status: 'live' }, { new: true })
      .populate('homeTeamId', 'name shortName primaryColor logo')
      .populate('awayTeamId', 'name shortName primaryColor logo');
    if (updated) {
      try {
        const payload = {
          matchId: updated._id.toString(),
          tournamentId: match.tournamentId.toString(),
          match: updated,
        };
        emitToMatch(updated._id.toString(), 'match:live', payload);
        emitToTournament(match.tournamentId.toString(), 'match:live', payload);
      } catch { /* non-critical */ }
    }
    return updated;
  }

  private static computeLiveScore(match: any): { homeScore: number; awayScore: number } {
    const homeId = (match.homeTeamId?._id || match.homeTeamId || '').toString();
    let homeScore = 0;
    let awayScore = 0;
    for (const e of match.events || []) {
      const eTeam = (e.teamId?._id || e.teamId || '').toString();
      if (e.type === 'goal' || e.type === 'penalty_goal') {
        if (eTeam === homeId) homeScore++;
        else awayScore++;
      } else if (e.type === 'own_goal') {
        if (eTeam === homeId) awayScore++;
        else homeScore++;
      }
    }
    return { homeScore, awayScore };
  }

  static async addMatchEvent(
    matchId: string,
    associationId: string | undefined,
    event: {
      type: string;
      minute: number;
      extraMinute?: number;
      teamId: string;
      playerId: string;
      playerName: string;
      secondaryPlayerId?: string;
      secondaryPlayerName?: string;
      description?: string;
    }
  ) {
    assertObjectId(matchId, 'matchId');
    const filter: any = { _id: matchId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const match = await MatchModel.findOne(filter);
    if (!match) throw new AppError('Match not found', 404);
    if (match.status !== 'live') throw new AppError('Events can only be added to live matches', 400);

    if (!Number.isInteger(event.minute) || event.minute < 1 || event.minute > 120) {
      throw new AppError('Event minute must be a whole number between 1 and 120', 400);
    }
    if (
      event.extraMinute !== undefined &&
      (!Number.isInteger(event.extraMinute) || event.extraMinute < 1 || event.extraMinute > 15)
    ) {
      throw new AppError('Stoppage time must be a whole number between 1 and 15', 400);
    }

    const safeEvent: Record<string, unknown> = { timestamp: new Date() };
    for (const k of VALID_EVENT_FIELDS) {
      if ((event as any)[k] !== undefined) safeEvent[k] = (event as any)[k];
    }

    const updated = await MatchModel.findByIdAndUpdate(
      matchId,
      { $push: { events: safeEvent } },
      { new: true }
    )
      .populate('homeTeamId', 'name shortName primaryColor logo')
      .populate('awayTeamId', 'name shortName primaryColor logo')
      .populate('events.playerId', 'firstName lastName jerseyNumber photo position')
      .populate('events.secondaryPlayerId', 'firstName lastName jerseyNumber photo position')
      .populate('events.teamId', 'name shortName');

    if (updated) {
      try {
        const liveScore = FixtureService.computeLiveScore(updated);
        const addedEvent = updated.events[updated.events.length - 1];
        const payload = {
          matchId: updated._id.toString(),
          tournamentId: match.tournamentId.toString(),
          action: 'added',
          event: addedEvent,
          events: updated.events,
          liveScore,
          homeTeam: updated.homeTeamId,
          awayTeam: updated.awayTeamId,
        };
        emitToMatch(updated._id.toString(), 'match:event', payload);
        emitToTournament(match.tournamentId.toString(), 'match:event', payload);
      } catch { /* non-critical */ }
    }
    return updated;
  }

  static async editMatchEvent(
    matchId: string,
    associationId: string | undefined,
    eventId: string,
    patch: Record<string, unknown>
  ) {
    assertObjectId(matchId, 'matchId');
    assertObjectId(eventId, 'eventId');
    const filter: any = { _id: matchId, isDeleted: false, status: 'live' };
    if (associationId) filter.associationId = associationId;

    const setFields: Record<string, unknown> = {};
    for (const key of VALID_EVENT_FIELDS) {
      if (patch[key] !== undefined) setFields[`events.$.${key}`] = patch[key];
    }
    if (Object.keys(setFields).length === 0) {
      throw new AppError('No valid event fields provided', 400);
    }
    if (patch.minute !== undefined) {
      const m = Number(patch.minute);
      if (!Number.isInteger(m) || m < 1 || m > 120) {
        throw new AppError('Event minute must be a whole number between 1 and 120', 400);
      }
      setFields['events.$.minute'] = m;
    }
    if (patch.extraMinute !== undefined && patch.extraMinute !== null && patch.extraMinute !== '') {
      const em = Number(patch.extraMinute);
      if (!Number.isInteger(em) || em < 1 || em > 15) {
        throw new AppError('Stoppage time must be a whole number between 1 and 15', 400);
      }
      setFields['events.$.extraMinute'] = em;
    }

    // Use atomic positional $ operator keyed by events._id (race-safe)
    const updated = await MatchModel.findOneAndUpdate(
      { ...filter, 'events._id': new mongoose.Types.ObjectId(eventId) },
      { $set: setFields },
      { new: true }
    )
      .populate('homeTeamId', 'name shortName primaryColor logo')
      .populate('awayTeamId', 'name shortName primaryColor logo')
      .populate('events.playerId', 'firstName lastName jerseyNumber photo position')
      .populate('events.secondaryPlayerId', 'firstName lastName jerseyNumber photo position')
      .populate('events.teamId', 'name shortName');

    if (!updated) throw new AppError('Live match or event not found', 404);
    try {
      const liveScore = FixtureService.computeLiveScore(updated);
      const payload = {
        matchId: updated._id.toString(),
        tournamentId: updated.tournamentId.toString(),
        action: 'updated',
        events: updated.events,
        liveScore,
      };
      emitToMatch(updated._id.toString(), 'match:event', payload);
      emitToTournament(updated.tournamentId.toString(), 'match:event', payload);
    } catch { /* non-critical */ }
    return updated;
  }

  static async deleteMatchEvent(
    matchId: string,
    associationId: string | undefined,
    eventId: string
  ) {
    assertObjectId(matchId, 'matchId');
    assertObjectId(eventId, 'eventId');
    const filter: any = { _id: matchId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const match = await MatchModel.findOne(filter);
    if (!match) throw new AppError('Match not found', 404);
    if (match.status !== 'live') throw new AppError('Events can only be deleted from live matches', 400);

    const updated = await MatchModel.findByIdAndUpdate(
      matchId,
      { $pull: { events: { _id: new mongoose.Types.ObjectId(eventId) } } },
      { new: true }
    )
      .populate('homeTeamId', 'name shortName primaryColor logo')
      .populate('awayTeamId', 'name shortName primaryColor logo')
      .populate('events.playerId', 'firstName lastName jerseyNumber photo position')
      .populate('events.secondaryPlayerId', 'firstName lastName jerseyNumber photo position')
      .populate('events.teamId', 'name shortName');

    if (updated) {
      try {
        const liveScore = FixtureService.computeLiveScore(updated);
        const payload = {
          matchId: updated._id.toString(),
          tournamentId: match.tournamentId.toString(),
          action: 'deleted',
          events: updated.events,
          liveScore,
        };
        emitToMatch(updated._id.toString(), 'match:event', payload);
        emitToTournament(match.tournamentId.toString(), 'match:event', payload);
      } catch { /* non-critical */ }
    }
    return updated;
  }

  static async completeMatch(
    matchId: string,
    associationId: string | undefined,
    data: {
      homeScore: number;
      awayScore: number;
      extraTime?: boolean;
      penaltyShootout?: boolean;
      homePenaltyScore?: number;
      awayPenaltyScore?: number;
      manOfMatch?: string;
      referee?: string;
      attendance?: number;
    }
  ) {
    assertObjectId(matchId, 'matchId');
    const filter: any = { _id: matchId, isDeleted: false };
    if (associationId) filter.associationId = associationId;

    const existing = await MatchModel.findOne(filter).lean();
    if (!existing) throw new AppError('Match not found', 404);
    if (!['live', 'scheduled'].includes(existing.status)) {
      throw new AppError(`Cannot complete match in "${existing.status}" state`, 400);
    }
    if (!existing.homeTeamId || !existing.awayTeamId) {
      throw new AppError('Cannot complete a bye/incomplete match', 400);
    }

    const { isDraw, winner } = validateScoreAndWinner(
      existing.stage,
      existing.homeTeamId.toString(),
      existing.awayTeamId.toString(),
      data
    );

    // Atomic state transition prevents double-counting
    const updated = await MatchModel.findOneAndUpdate(
      { ...filter, status: { $in: ['live', 'scheduled'] } },
      {
        $set: {
          status: 'completed',
          result: {
            homeScore: data.homeScore,
            awayScore: data.awayScore,
            homePenaltyScore: data.homePenaltyScore,
            awayPenaltyScore: data.awayPenaltyScore,
            winner,
            isDraw,
            extraTime: Boolean(data.extraTime),
            penaltyShootout: Boolean(data.penaltyShootout),
          },
          ...(data.manOfMatch ? { manOfMatch: data.manOfMatch } : {}),
          ...(data.referee ? { referee: data.referee } : {}),
          ...(data.attendance != null ? { attendance: data.attendance } : {}),
        },
      },
      { new: true }
    )
      .populate('homeTeamId', 'name shortName primaryColor logo')
      .populate('awayTeamId', 'name shortName primaryColor logo')
      .populate('events.playerId', 'firstName lastName jerseyNumber photo position')
      .populate('events.secondaryPlayerId', 'firstName lastName jerseyNumber photo position')
      .populate('events.teamId', 'name shortName');

    if (!updated) throw new AppError('Match already completed', 409);

    if (existing.stage === 'group_stage' || existing.stage === 'league') {
      await FixtureService.updateTeamStats(existing, data.homeScore, data.awayScore, winner);
    }
    await FixtureService.processMatchEvents(existing.events as any[]);

    try {
      const payload = {
        matchId: updated._id.toString(),
        tournamentId: existing.tournamentId.toString(),
        match: updated,
      };
      emitToMatch(updated._id.toString(), 'match:completed', payload);
      emitToTournament(existing.tournamentId.toString(), 'match:completed', payload);
    } catch { /* non-critical */ }

    return updated;
  }

  static async getPlayersForMatch(matchId: string) {
    assertObjectId(matchId, 'matchId');
    const match = await MatchModel.findOne({ _id: matchId, isDeleted: false }).lean();
    if (!match) throw new AppError('Match not found', 404);

    const [homePlayers, awayPlayers] = await Promise.all([
      match.homeTeamId
        ? PlayerModel.find({ teamId: match.homeTeamId, isDeleted: false, isActive: true })
            .select('firstName lastName jerseyNumber position photo teamId')
            .lean()
        : [],
      match.awayTeamId
        ? PlayerModel.find({ teamId: match.awayTeamId, isDeleted: false, isActive: true })
            .select('firstName lastName jerseyNumber position photo teamId')
            .lean()
        : [],
    ]);

    return {
      homeTeamId: match.homeTeamId,
      awayTeamId: match.awayTeamId,
      homePlayers,
      awayPlayers,
    };
  }

  // ─── Public Match Detail (with lineups, players, events & tournament branding) ───
  static async getMatchDetail(matchId: string) {
    assertObjectId(matchId, 'matchId');
    const match = await MatchModel.findOne({ _id: matchId, isDeleted: false })
      .populate('homeTeamId', 'name shortName primaryColor secondaryColor logo managerId captainId groupName')
      .populate('awayTeamId', 'name shortName primaryColor secondaryColor logo managerId captainId groupName')
      .populate('tournamentId', 'name slug logo banner trophyImage format status venue')
      .populate('manOfMatch', 'firstName lastName jerseyNumber photo position')
      .populate('events.playerId', 'firstName lastName jerseyNumber photo position')
      .populate('events.secondaryPlayerId', 'firstName lastName jerseyNumber photo position')
      .populate('events.teamId', 'name shortName primaryColor')
      .lean();

    if (!match) throw new AppError('Match not found', 404);

    const homeTeam = match.homeTeamId as any;
    const awayTeam = match.awayTeamId as any;

    const playerSelect = 'firstName lastName jerseyNumber position category photo skills.overall teamId';
    const [homePlayers, awayPlayers] = await Promise.all([
      homeTeam?._id
        ? PlayerModel.find({
            teamId: homeTeam._id,
            isDeleted: false,
            isActive: true,
            registrationStatus: { $ne: 'rejected' },
          })
            .select(playerSelect)
            .sort({ jerseyNumber: 1, firstName: 1 })
            .lean()
        : [],
      awayTeam?._id
        ? PlayerModel.find({
            teamId: awayTeam._id,
            isDeleted: false,
            isActive: true,
            registrationStatus: { $ne: 'rejected' },
          })
            .select(playerSelect)
            .sort({ jerseyNumber: 1, firstName: 1 })
            .lean()
        : [],
    ]);

    return {
      match,
      tournament: match.tournamentId,
      homePlayers,
      awayPlayers,
    };
  }

  // ─── Save / Update Team Lineup & Formation on the Pitch ─────────────────────
  static async updateMatchLineup(
    matchId: string,
    requester: { userId: string; role: string; associationId?: string },
    side: 'home' | 'away',
    payload: {
      formation: string;
      slots: Array<{
        slotIndex: number;
        x: number;
        y: number;
        role: string;
        playerId?: string | null;
      }>;
    }
  ) {
    assertObjectId(matchId, 'matchId');
    if (side !== 'home' && side !== 'away') {
      throw new AppError('Lineup side must be "home" or "away"', 400);
    }

    const match = await MatchModel.findOne({ _id: matchId, isDeleted: false });
    if (!match) throw new AppError('Match not found', 404);
    if (match.status === 'cancelled' || match.status === 'walkover') {
      throw new AppError(`Cannot edit lineup for a ${match.status} match`, 400);
    }

    const teamId = side === 'home' ? match.homeTeamId : match.awayTeamId;
    if (!teamId) throw new AppError(`No ${side} team assigned to this match yet`, 400);

    const team = await TeamModel.findOne({ _id: teamId, isDeleted: false }).lean();
    if (!team) throw new AppError('Team not found', 404);

    // Ownership guard
    if (requester.role === 'manager') {
      if (team.managerId?.toString() !== requester.userId) {
        throw new AppError('You can only edit the lineup for your own team', 403);
      }
    } else if (requester.role === 'association') {
      if (!requester.associationId || match.associationId?.toString() !== requester.associationId) {
        throw new AppError('Access denied', 403);
      }
    } else if (requester.role !== 'super_admin') {
      throw new AppError('Not authorized to edit match lineups', 403);
    }

    // Validate slots & ensure every referenced player belongs to this team and isn't duplicated
    const rawSlots = Array.isArray(payload.slots) ? payload.slots : [];
    if (rawSlots.length === 0 || rawSlots.length > 15) {
      throw new AppError('Lineup must contain between 1 and 15 pitch slots', 400);
    }

    const playerIds: string[] = [];
    const seenPlayers = new Set<string>();
    const cleanSlots = rawSlots.map((s, idx) => {
      const pid = s.playerId && typeof s.playerId === 'string' && s.playerId.trim() ? s.playerId.trim() : null;
      if (pid) {
        assertObjectId(pid, 'playerId');
        if (seenPlayers.has(pid)) {
          throw new AppError('A player cannot occupy two positions on the pitch', 400);
        }
        seenPlayers.add(pid);
        playerIds.push(pid);
      }
      const x = Math.min(95, Math.max(5, Number(s.x) || 50));
      const y = Math.min(95, Math.max(5, Number(s.y) || 50));
      return {
        slotIndex: Number.isFinite(s.slotIndex) ? s.slotIndex : idx,
        x,
        y,
        role: String(s.role || 'MF').slice(0, 6),
        playerId: pid ? new mongoose.Types.ObjectId(pid) : null,
      };
    });

    if (playerIds.length > 0) {
      const validCount = await PlayerModel.countDocuments({
        _id: { $in: playerIds },
        teamId: team._id,
        isDeleted: false,
      });
      if (validCount !== playerIds.length) {
        throw new AppError('One or more selected players do not belong to this team', 400);
      }
    }

    const lineupObj = {
      teamId: team._id,
      formation: String(payload.formation || '4-3-3').trim().slice(0, 20),
      slots: cleanSlots,
      updatedAt: new Date(),
    };

    const updated = await MatchModel.findByIdAndUpdate(
      matchId,
      { $set: { [`lineups.${side}`]: lineupObj } },
      { new: true }
    )
      .select('lineups tournamentId homeTeamId awayTeamId')
      .lean();

    try {
      const emitPayload = {
        matchId: match._id.toString(),
        tournamentId: match.tournamentId.toString(),
        side,
        lineup: lineupObj,
      };
      emitToMatch(match._id.toString(), 'match:lineup', emitPayload);
      emitToTournament(match.tournamentId.toString(), 'match:lineup', emitPayload);
    } catch { /* non-critical */ }

    return {
      side,
      lineup: (updated as any)?.lineups?.[side] || lineupObj,
    };
  }
}
