import { MatchModel } from '../../infrastructure/database/models/Match.model';
import { TeamModel } from '../../infrastructure/database/models/Match.model';
import { TournamentModel } from '../../infrastructure/database/models/Tournament.model';
import { PlayerModel } from '../../infrastructure/database/models/Player.model';
import { AppError } from '../../utils/response';
import { addDays } from 'date-fns';
import mongoose from 'mongoose';

interface GenerateFixturesDTO {
  tournamentId: string;
  associationId: string;
  startDate: Date;
  defaultVenue?: string;
  matchTimeSlots?: string[];
}

interface GenerateKnockoutDTO {
  tournamentId: string;
  associationId: string;
  stage: string;
  startDate: Date;
  defaultVenue?: string;
  /** Pass explicit team IDs, OR leave empty to auto-derive from group standings */
  teamIds?: string[];
  /**
   * For group_knockout / multi-group cross-pairing:
   * e.g. [ { groupId: 'group_0', rank: 1 }, { groupId: 'group_1', rank: 2 } ]
   * means: match Group-A 1st vs Group-B 2nd.
   * The service will look up which team holds each rank within the group standings.
   */
  crossPairings?: Array<{ homeGroup: string; homeRank: number; awayGroup: string; awayRank: number }>;
}

export class FixtureService {
  // ─── Group Stage ────────────────────────────────────────────────────────────

  static async generateGroupStageFixtures(dto: GenerateFixturesDTO) {
    const tournament = await TournamentModel.findOne({
      _id: dto.tournamentId,
      associationId: dto.associationId,
      isDeleted: false,
    });
    if (!tournament) throw new AppError('Tournament not found', 404);
    if (!tournament.groupConfig?.numberOfGroups) {
      throw new AppError('Tournament is missing group configuration', 400);
    }

    const teams = await TeamModel.find({ tournamentId: dto.tournamentId, isDeleted: false, isConfirmed: true }).lean();
    const effectiveTeams = teams.length >= 2 ? teams : await TeamModel.find({ tournamentId: dto.tournamentId, isDeleted: false }).lean();
    if (effectiveTeams.length < 2) throw new AppError('Insufficient teams for fixture generation', 400);

    const { numberOfGroups, teamsPerGroup, roundRobin } = tournament.groupConfig;
    const groups: Array<{ name: string; teams: typeof teams }> = [];

    for (let g = 0; g < numberOfGroups; g++) {
      const groupTeams = effectiveTeams.slice(g * teamsPerGroup, (g + 1) * teamsPerGroup);
      groups.push({ name: String.fromCharCode(65 + g), teams: groupTeams });
      await TeamModel.updateMany(
        { _id: { $in: groupTeams.map((t) => t._id) } },
        { groupId: `group_${g}`, groupName: `Group ${String.fromCharCode(65 + g)}` }
      );
    }

    const matches = [];
    let matchday = 1;
    let currentDate = new Date(dto.startDate);
    const timeSlots = dto.matchTimeSlots || ['15:00', '18:00', '21:00'];

    for (const group of groups) {
      const groupMatches = roundRobin
        ? FixtureService.generateRoundRobin(group.teams, tournament.groupConfig!.twoLegs)
        : FixtureService.generateSingleKnockout(group.teams);

      let slotIndex = 0;
      for (const match of groupMatches) {
        const timeSlot = timeSlots[slotIndex % timeSlots.length];
        const [hours, minutes] = timeSlot.split(':').map(Number);
        const scheduledAt = new Date(currentDate);
        scheduledAt.setHours(hours, minutes, 0, 0);

        matches.push({
          tournamentId: dto.tournamentId,
          associationId: dto.associationId,
          stage: 'group_stage',
          groupId: `group_${groups.indexOf(group)}`,
          groupName: `Group ${group.name}`,
          matchday,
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
          matchday++;
        }
      }
    }

    const created = await MatchModel.insertMany(matches);
    return created;
  }

  // ─── Knockout (explicit teams OR TBD placeholders) ───────────────────────────

  static async generateKnockoutFixtures(dto: GenerateKnockoutDTO) {
    const tournament = await TournamentModel.findOne({ _id: dto.tournamentId, associationId: dto.associationId });
    if (!tournament) throw new AppError('Tournament not found', 404);

    // Cross-pairing mode (e.g., Group A 1st vs Group B 2nd)
    if (dto.crossPairings && dto.crossPairings.length > 0) {
      return FixtureService.generateCrossPairingKnockout(dto);
    }

    // Explicit team list mode
    if (dto.teamIds && dto.teamIds.length > 0) {
      const matches = [];
      let currentDate = new Date(dto.startDate);

      for (let i = 0; i < dto.teamIds.length; i += 2) {
        const homeId = dto.teamIds[i];
        const awayId = dto.teamIds[i + 1] ?? null;

        const scheduledAt = new Date(currentDate);
        scheduledAt.setHours(18, 0, 0, 0);

        if (!awayId) {
          // Walkover / bye
          matches.push({
            tournamentId: dto.tournamentId,
            associationId: dto.associationId,
            stage: dto.stage,
            homeTeamId: homeId,
            awayTeamId: homeId,
            venue: dto.defaultVenue,
            scheduledAt,
            status: 'walkover',
            broadcastedLive: false,
            events: [],
            result: { homeScore: 1, awayScore: 0, winner: homeId, isDraw: false, extraTime: false, penaltyShootout: false },
          });
        } else {
          matches.push({
            tournamentId: dto.tournamentId,
            associationId: dto.associationId,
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

  /**
   * Generates TBD (To Be Determined) knockout matches.
   * Used when we know the structure but not the participants yet (e.g. semi-finals before group stage is over).
   * Creates placeholder matches with no real teams — homeTeamId/awayTeamId are set to a sentinel value
   * and a `tbdSlots` field describes who qualifies into each slot.
   */
  static async generateTBDKnockout(dto: {
    tournamentId: string;
    associationId: string;
    stage: string;
    startDate: Date;
    defaultVenue?: string;
    slots: Array<{
      homeSlotDesc: string; // e.g. "Group A Winner"
      awaySlotDesc: string; // e.g. "Group B Runner-up"
      homeGroupId?: string;
      homeRank?: number;
      awayGroupId?: string;
      awayRank?: number;
    }>;
  }) {
    const tournament = await TournamentModel.findOne({ _id: dto.tournamentId, associationId: dto.associationId });
    if (!tournament) throw new AppError('Tournament not found', 404);

    const SENTINEL_ID = '000000000000000000000000'; // valid ObjectId, placeholder
    const matches = [];
    let currentDate = new Date(dto.startDate);

    for (const slot of dto.slots) {
      const scheduledAt = new Date(currentDate);
      scheduledAt.setHours(18, 0, 0, 0);

      matches.push({
        tournamentId: dto.tournamentId,
        associationId: dto.associationId,
        stage: dto.stage,
        homeTeamId: new mongoose.Types.ObjectId(SENTINEL_ID),
        awayTeamId: new mongoose.Types.ObjectId(SENTINEL_ID),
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
        }),
      });
      currentDate = addDays(currentDate, 1);
    }

    return MatchModel.insertMany(matches);
  }

  /**
   * After group stage is complete, resolve TBD matches by filling in actual team IDs
   * based on current group standings.
   */
  static async resolveTBDMatches(tournamentId: string, associationId: string) {
    const tbdMatches = await MatchModel.find({
      tournamentId,
      associationId,
      isDeleted: false,
      status: { $ne: 'completed' },
    }).lean();

    const tbdList = tbdMatches.filter((m) => {
      try {
        const notes = JSON.parse(m.notes || '{}');
        return notes.tbd === true;
      } catch {
        return false;
      }
    });

    if (tbdList.length === 0) return [];

    // Build group standings map
    const standings = await FixtureService.getStandings(tournamentId);
    const groupMap: Record<string, typeof standings> = {};
    for (const entry of standings) {
      const gid = (entry as any).groupId || 'no_group';
      if (!groupMap[gid]) groupMap[gid] = [];
      groupMap[gid].push(entry);
    }

    const resolved = [];
    for (const match of tbdList) {
      const notes = JSON.parse(match.notes || '{}');
      const homeGroup = groupMap[notes.homeGroupId] || [];
      const awayGroup = groupMap[notes.awayGroupId] || [];
      const homeTeam = homeGroup[notes.homeRank - 1];
      const awayTeam = awayGroup[notes.awayRank - 1];

      if (homeTeam && awayTeam) {
        const updatedNotes = JSON.stringify({ ...notes, resolved: true });
        await MatchModel.findByIdAndUpdate(match._id, {
          homeTeamId: homeTeam.teamId,
          awayTeamId: awayTeam.teamId,
          notes: updatedNotes,
        });
        resolved.push(match._id);
      }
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
      const homeGroup = groupMap[pair.homeGroup] || [];
      const awayGroup = groupMap[pair.awayGroup] || [];
      const homeTeam = homeGroup[pair.homeRank - 1];
      const awayTeam = awayGroup[pair.awayRank - 1];

      const scheduledAt = new Date(currentDate);
      scheduledAt.setHours(18, 0, 0, 0);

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
        // Still TBD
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

  // ─── League ──────────────────────────────────────────────────────────────────

  static async generateLeagueFixtures(dto: GenerateFixturesDTO) {
    const tournament = await TournamentModel.findOne({ _id: dto.tournamentId, associationId: dto.associationId });
    if (!tournament || !tournament.leagueConfig) throw new AppError('Invalid tournament configuration', 400);

    const teams = await TeamModel.find({ tournamentId: dto.tournamentId, isDeleted: false, isConfirmed: true }).lean();
    const effectiveTeams = teams.length >= 2 ? teams : await TeamModel.find({ tournamentId: dto.tournamentId, isDeleted: false }).lean();
    if (effectiveTeams.length < 2) throw new AppError('Insufficient teams', 400);

    const { homeAndAway } = tournament.leagueConfig;
    const pairs = FixtureService.generateRoundRobin(effectiveTeams, homeAndAway);

    const matches = [];
    let currentDate = new Date(dto.startDate);
    let matchday = 1;
    const matchesPerDay = 3;
    let dailyCount = 0;

    for (const pair of pairs) {
      if (dailyCount >= matchesPerDay) {
        currentDate = addDays(currentDate, 2);
        matchday++;
        dailyCount = 0;
      }
      const scheduledAt = new Date(currentDate);
      scheduledAt.setHours(15 + dailyCount * 3, 0, 0, 0);
      matches.push({
        tournamentId: dto.tournamentId,
        associationId: dto.associationId,
        stage: 'league',
        matchday,
        homeTeamId: pair.home,
        awayTeamId: pair.away,
        venue: dto.defaultVenue,
        scheduledAt,
        status: 'scheduled',
        broadcastedLive: false,
        events: [],
      });
      dailyCount++;
    }

    return MatchModel.insertMany(matches);
  }

  // ─── Helpers ─────────────────────────────────────────────────────────────────

  private static generateRoundRobin(
    teams: Array<{ _id: mongoose.Types.ObjectId | string }>,
    twoLegs = false
  ): Array<{ home: string; away: string }> {
    const ids = teams.map((t) => t._id.toString());
    const pairs: Array<{ home: string; away: string }> = [];
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        pairs.push({ home: ids[i], away: ids[j] });
        if (twoLegs) pairs.push({ home: ids[j], away: ids[i] });
      }
    }
    return pairs;
  }

  private static generateSingleKnockout(teams: Array<{ _id: mongoose.Types.ObjectId | string }>): Array<{ home: string; away: string }> {
    const ids = teams.map((t) => t._id.toString());
    const pairs: Array<{ home: string; away: string }> = [];
    for (let i = 0; i < ids.length - 1; i += 2) {
      if (ids[i + 1]) pairs.push({ home: ids[i], away: ids[i + 1] });
    }
    return pairs;
  }

  // ─── Fixtures Query ───────────────────────────────────────────────────────────

  static async getFixtures(
    tournamentId: string,
    query: { stage?: string; status?: string; teamId?: string; page?: number; limit?: number; matchday?: number }
  ) {
    const filter: Record<string, unknown> = { tournamentId, isDeleted: false };
    if (query.stage) filter.stage = query.stage;
    if (query.status) filter.status = query.status;
    if (query.matchday) filter.matchday = query.matchday;
    if (query.teamId) filter.$or = [{ homeTeamId: query.teamId }, { awayTeamId: query.teamId }];

    const page = query.page || 1;
    const limit = query.limit || 20;
    const skip = (page - 1) * limit;

    const [matches, total] = await Promise.all([
      MatchModel.find(filter)
        .populate('homeTeamId', 'name shortName primaryColor logo groupId groupName')
        .populate('awayTeamId', 'name shortName primaryColor logo groupId groupName')
        .populate('events.playerId', 'firstName lastName jerseyNumber photo position')
        .populate('events.teamId', 'name shortName')
        .sort({ scheduledAt: 1 })
        .skip(skip)
        .limit(limit)
        .lean(),
      MatchModel.countDocuments(filter),
    ]);

    return { matches, total, page, limit };
  }

  // ─── Public Tournament Overview (for public page bracket) ─────────────────────

  static async getTournamentOverview(tournamentId: string) {
    const tournament = await TournamentModel.findOne({ _id: tournamentId, isDeleted: false }).lean();
    if (!tournament) throw new AppError('Tournament not found', 404);

    const allMatches = await MatchModel.find({ tournamentId, isDeleted: false })
      .populate('homeTeamId', 'name shortName primaryColor logo groupId groupName')
      .populate('awayTeamId', 'name shortName primaryColor logo groupId groupName')
      .sort({ scheduledAt: 1 })
      .lean();

    const standings = await FixtureService.getStandings(tournamentId);

    // Group matches by stage
    const byStage: Record<string, typeof allMatches> = {};
    for (const m of allMatches) {
      if (!byStage[m.stage]) byStage[m.stage] = [];
      byStage[m.stage].push(m);
    }

    // Build group standings map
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

  // ─── Result Update ───────────────────────────────────────────────────────────

  static async updateMatchResult(
    matchId: string,
    associationId: string,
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
        playerId: string;       // now required — must be real ObjectId
        playerName: string;
        secondaryPlayerId?: string;
        secondaryPlayerName?: string;
        description?: string;
      }>;
    }
  ) {
    const match = await MatchModel.findOne({ _id: matchId, associationId, isDeleted: false });
    if (!match) throw new AppError('Match not found', 404);
    if (match.status === 'completed') throw new AppError('Match already completed', 400);

    const isDraw = result.homeScore === result.awayScore && !result.penaltyShootout;
    let winner: string | undefined;

    if (!isDraw) {
      if (result.penaltyShootout) {
        winner =
          (result.homePenaltyScore || 0) > (result.awayPenaltyScore || 0)
            ? match.homeTeamId.toString()
            : match.awayTeamId.toString();
      } else {
        winner = result.homeScore > result.awayScore ? match.homeTeamId.toString() : match.awayTeamId.toString();
      }
    }

    const events = (result.events || []).map((e) => ({ ...e, timestamp: new Date() }));

    const updatedMatch = await MatchModel.findByIdAndUpdate(
      matchId,
      {
        status: 'completed',
        result: {
          homeScore: result.homeScore,
          awayScore: result.awayScore,
          homePenaltyScore: result.homePenaltyScore,
          awayPenaltyScore: result.awayPenaltyScore,
          winner,
          isDraw,
          extraTime: result.extraTime || false,
          penaltyShootout: result.penaltyShootout || false,
        },
        events,
        ...(result.manOfMatch && { manOfMatch: result.manOfMatch }),
        ...(result.referee && { referee: result.referee }),
        ...(result.attendance && { attendance: result.attendance }),
      },
      { new: true }
    )
      .populate('homeTeamId', 'name shortName primaryColor logo')
      .populate('awayTeamId', 'name shortName primaryColor logo')
      .populate('events.playerId', 'firstName lastName jerseyNumber photo position');

    await FixtureService.updateTeamStats(match, result.homeScore, result.awayScore, winner);
    await FixtureService.processMatchEvents(events, match.tournamentId.toString());

    return updatedMatch;
  }

  private static async updateTeamStats(match: any, homeScore: number, awayScore: number, winner?: string) {
    const homeTeamId = match.homeTeamId.toString();
    const awayTeamId = match.awayTeamId.toString();
    const isHomeWin = winner === homeTeamId;
    const isAwayWin = winner === awayTeamId;
    const isDraw = !winner;

    await TeamModel.findByIdAndUpdate(homeTeamId, {
      $inc: {
        'stats.matchesPlayed': 1,
        'stats.wins': isHomeWin ? 1 : 0,
        'stats.draws': isDraw ? 1 : 0,
        'stats.losses': isAwayWin ? 1 : 0,
        'stats.goalsFor': homeScore,
        'stats.goalsAgainst': awayScore,
        'stats.points': isHomeWin ? 3 : isDraw ? 1 : 0,
        'stats.cleanSheets': awayScore === 0 ? 1 : 0,
      },
    });

    await TeamModel.findByIdAndUpdate(awayTeamId, {
      $inc: {
        'stats.matchesPlayed': 1,
        'stats.wins': isAwayWin ? 1 : 0,
        'stats.draws': isDraw ? 1 : 0,
        'stats.losses': isHomeWin ? 1 : 0,
        'stats.goalsFor': awayScore,
        'stats.goalsAgainst': homeScore,
        'stats.points': isAwayWin ? 3 : isDraw ? 1 : 0,
        'stats.cleanSheets': homeScore === 0 ? 1 : 0,
      },
    });
  }

  private static async processMatchEvents(events: any[], tournamentId: string) {
    // PlayerModel is imported at top of file

    // Track which players we've already counted matchesPlayed for in this batch
    const matchesPlayedCounted = new Set<string>();

    for (const event of events) {
      // ── Primary player ──────────────────────────────────────────────────────
      if (event.playerId) {
        const pid = event.playerId.toString();
        const inc: Record<string, number> = {};

        // Only increment matchesPlayed once per player per result-save
        if (!matchesPlayedCounted.has(pid)) {
          inc['matchStats.matchesPlayed'] = 1;
          matchesPlayedCounted.add(pid);
        }

        if (event.type === 'goal') {
          inc['matchStats.goals'] = 1;
        } else if (event.type === 'penalty_goal') {
          inc['matchStats.goals'] = 1;
          inc['matchStats.penaltyGoals'] = 1;
        } else if (event.type === 'own_goal') {
          inc['matchStats.ownGoals'] = 1;
        } else if (event.type === 'yellow_card') {
          inc['matchStats.yellowCards'] = 1;
        } else if (event.type === 'red_card' || event.type === 'yellow_red_card') {
          inc['matchStats.redCards'] = 1;
        } else if (event.type === 'penalty_missed') {
          inc['matchStats.penaltyMissed'] = 1;
        }

        if (Object.keys(inc).length > 0) {
          await PlayerModel.findByIdAndUpdate(event.playerId, { $inc: inc }).catch(() => {
            // Silently ignore if player ID is invalid/not found — don't fail the result save
          });
        }
      }

      // ── Secondary player (assist / player coming on in sub) ─────────────────
      if (
        event.secondaryPlayerId &&
        (event.type === 'goal' || event.type === 'penalty_goal')
      ) {
        const sid = event.secondaryPlayerId.toString();
        const inc: Record<string, number> = { 'matchStats.assists': 1 };

        if (!matchesPlayedCounted.has(sid)) {
          inc['matchStats.matchesPlayed'] = 1;
          matchesPlayedCounted.add(sid);
        }

        await PlayerModel.findByIdAndUpdate(event.secondaryPlayerId, { $inc: inc }).catch(() => {});
      }
    }
  }

  // ─── Standings ───────────────────────────────────────────────────────────────

  static async getStandings(tournamentId: string, groupId?: string) {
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

  // ─── Reschedule & Live ───────────────────────────────────────────────────────

  static async rescheduleMatch(matchId: string, associationId: string, newDate: Date, reason?: string) {
    const match = await MatchModel.findOne({ _id: matchId, associationId, isDeleted: false });
    if (!match) throw new AppError('Match not found', 404);
    if (match.status === 'completed') throw new AppError('Cannot reschedule completed match', 400);
    return MatchModel.findByIdAndUpdate(matchId, { scheduledAt: newDate, status: 'postponed', ...(reason && { notes: reason }) }, { new: true });
  }

  static async setMatchLive(matchId: string, associationId: string) {
    const match = await MatchModel.findOne({ _id: matchId, associationId, isDeleted: false });
    if (!match) throw new AppError('Match not found', 404);
    if (match.status !== 'scheduled') throw new AppError('Match is not scheduled', 400);
    return MatchModel.findByIdAndUpdate(matchId, { status: 'live' }, { new: true });
  }

  // ─── Players for Events (team-aware) ─────────────────────────────────────────

  static async getPlayersForMatch(matchId: string) {
    const match = await MatchModel.findById(matchId).lean();
    if (!match) throw new AppError('Match not found', 404);

    const [homePlayers, awayPlayers] = await Promise.all([
      PlayerModel.find({ teamId: match.homeTeamId, isDeleted: false, isActive: true })
        .select('firstName lastName jerseyNumber position photo teamId')
        .lean(),
      PlayerModel.find({ teamId: match.awayTeamId, isDeleted: false, isActive: true })
        .select('firstName lastName jerseyNumber position photo teamId')
        .lean(),
    ]);

    return {
      homeTeamId: match.homeTeamId,
      awayTeamId: match.awayTeamId,
      homePlayers,
      awayPlayers,
    };
  }
}