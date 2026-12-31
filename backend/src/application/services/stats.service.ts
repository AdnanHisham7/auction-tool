import mongoose from 'mongoose';
import { MatchModel, TeamModel } from '../../infrastructure/database/models/Match.model';
import { PlayerModel } from '../../infrastructure/database/models/Player.model';
import { AppError } from '../../utils/response';
import { assertObjectId } from '../../utils/validation';

const clampLimit = (raw: number) =>
  Number.isFinite(raw) && raw >= 1 ? Math.min(100, Math.floor(raw)) : 10;

export class StatsService {
  // ─── Top Scorers ─────────────────────────────────────────────────────────────
  static async getTopScorers(tournamentId: string, rawLimit = 10) {
    assertObjectId(tournamentId, 'tournamentId');
    const limit = clampLimit(rawLimit);
    const goalTypes = ['goal', 'penalty_goal'];

    const pipeline: mongoose.PipelineStage[] = [
      {
        $match: {
          tournamentId: new mongoose.Types.ObjectId(tournamentId),
          isDeleted: false,
          status: 'completed',
        },
      },
      { $unwind: '$events' },
      {
        $match: {
          'events.type': { $in: goalTypes },
          'events.playerId': { $exists: true, $ne: null },
        },
      },
      {
        $group: {
          _id: '$events.playerId',
          playerName: { $first: '$events.playerName' },
          teamId: { $first: '$events.teamId' },
          goals: { $sum: 1 },
        },
      },
      { $sort: { goals: -1 } },
      { $limit: limit },
      {
        $lookup: {
          from: 'players',
          localField: '_id',
          foreignField: '_id',
          as: 'player',
          pipeline: [
            { $project: { firstName: 1, lastName: 1, jerseyNumber: 1, photo: 1, position: 1 } },
          ],
        },
      },
      { $unwind: { path: '$player', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'teams',
          localField: 'teamId',
          foreignField: '_id',
          as: 'team',
          pipeline: [{ $project: { name: 1, shortName: 1, logo: 1, primaryColor: 1 } }],
        },
      },
      { $unwind: { path: '$team', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          playerId: '$_id',
          playerName: 1,
          goals: 1,
          player: 1,
          teamId: 1,
          teamName: '$team.name',
          team: 1,
        },
      },
    ];

    return MatchModel.aggregate(pipeline);
  }

  // ─── Top Assists ─────────────────────────────────────────────────────────────
  static async getTopAssists(tournamentId: string, rawLimit = 10) {
    assertObjectId(tournamentId, 'tournamentId');
    const limit = clampLimit(rawLimit);

    const pipeline: mongoose.PipelineStage[] = [
      {
        $match: {
          tournamentId: new mongoose.Types.ObjectId(tournamentId),
          isDeleted: false,
          status: 'completed',
        },
      },
      { $unwind: '$events' },
      {
        $match: {
          'events.type': { $in: ['goal', 'penalty_goal'] },
          'events.secondaryPlayerId': { $exists: true, $ne: null },
        },
      },
      {
        $group: {
          _id: '$events.secondaryPlayerId',
          playerName: { $first: '$events.secondaryPlayerName' },
          teamId: { $first: '$events.teamId' },
          assists: { $sum: 1 },
        },
      },
      { $sort: { assists: -1 } },
      { $limit: limit },
      {
        $lookup: {
          from: 'players',
          localField: '_id',
          foreignField: '_id',
          as: 'player',
          pipeline: [
            { $project: { firstName: 1, lastName: 1, jerseyNumber: 1, photo: 1, position: 1 } },
          ],
        },
      },
      { $unwind: { path: '$player', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'teams',
          localField: 'teamId',
          foreignField: '_id',
          as: 'team',
          pipeline: [{ $project: { name: 1, shortName: 1, logo: 1, primaryColor: 1 } }],
        },
      },
      { $unwind: { path: '$team', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          playerId: '$_id',
          playerName: 1,
          assists: 1,
          player: 1,
          teamId: 1,
          teamName: '$team.name',
          team: 1,
        },
      },
    ];

    return MatchModel.aggregate(pipeline);
  }

  // ─── Most Cards ──────────────────────────────────────────────────────────────
  static async getMostCards(
    tournamentId: string,
    cardType: 'yellow_card' | 'red_card' | 'yellow_red_card',
    rawLimit = 10
  ) {
    assertObjectId(tournamentId, 'tournamentId');
    const limit = clampLimit(rawLimit);

    const pipeline: mongoose.PipelineStage[] = [
      {
        $match: {
          tournamentId: new mongoose.Types.ObjectId(tournamentId),
          isDeleted: false,
          status: 'completed',
        },
      },
      { $unwind: '$events' },
      {
        $match: {
          'events.type': cardType,
          'events.playerId': { $exists: true, $ne: null },
        },
      },
      {
        $group: {
          _id: '$events.playerId',
          playerName: { $first: '$events.playerName' },
          teamId: { $first: '$events.teamId' },
          count: { $sum: 1 },
        },
      },
      { $sort: { count: -1 } },
      { $limit: limit },
      {
        $lookup: {
          from: 'players',
          localField: '_id',
          foreignField: '_id',
          as: 'player',
          pipeline: [
            { $project: { firstName: 1, lastName: 1, jerseyNumber: 1, photo: 1, position: 1 } },
          ],
        },
      },
      { $unwind: { path: '$player', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'teams',
          localField: 'teamId',
          foreignField: '_id',
          as: 'team',
          pipeline: [{ $project: { name: 1, shortName: 1 } }],
        },
      },
      { $unwind: { path: '$team', preserveNullAndEmptyArrays: true } },
      {
        $project: {
          playerId: '$_id',
          playerName: 1,
          count: 1,
          player: 1,
          teamId: 1,
          teamName: '$team.name',
        },
      },
    ];

    return MatchModel.aggregate(pipeline);
  }

  // ─── Tournament Overview ─────────────────────────────────────────────────────
  static async getTournamentOverview(tournamentId: string) {
    assertObjectId(tournamentId, 'tournamentId');
    const tid = new mongoose.Types.ObjectId(tournamentId);

    const [matches, teamStats, totalMatchesCount, liveCount, upcomingCount, totalPlayers] =
      await Promise.all([
        MatchModel.find({ tournamentId: tid, isDeleted: false, status: 'completed' }).lean(),
        TeamModel.find({ tournamentId: tid, isDeleted: false }).lean(),
        MatchModel.countDocuments({ tournamentId: tid, isDeleted: false }),
        MatchModel.countDocuments({ tournamentId: tid, isDeleted: false, status: 'live' }),
        MatchModel.countDocuments({ tournamentId: tid, isDeleted: false, status: 'scheduled' }),
        PlayerModel.countDocuments({ tournamentId: tid, isDeleted: false }),
      ]);

    const allEvents = matches.flatMap((m) => m.events || []);

    // Derive totalGoals from official match scores (fallback to events if result missing)
    let totalGoals = 0;
    for (const m of matches) {
      if (m.result && Number.isFinite(m.result.homeScore) && Number.isFinite(m.result.awayScore)) {
        totalGoals += m.result.homeScore + m.result.awayScore;
      } else {
        totalGoals += (m.events || []).filter((e) =>
          ['goal', 'penalty_goal', 'own_goal'].includes(e.type)
        ).length;
      }
    }

    const totalYellowCards = allEvents.filter((e) => e.type === 'yellow_card').length;
    const totalRedCards = allEvents.filter((e) =>
      ['red_card', 'yellow_red_card'].includes(e.type)
    ).length;
    const totalPenalties = allEvents.filter(
      (e) => e.type === 'penalty_goal' || e.type === 'penalty_missed'
    ).length;
    const penaltiesScored = allEvents.filter((e) => e.type === 'penalty_goal').length;

    let cleanSheets = 0;
    for (const m of matches) {
      if (!m.result) continue;
      if (m.result.awayScore === 0) cleanSheets++;
      if (m.result.homeScore === 0) cleanSheets++;
    }

    const avgGoalsPerMatch = matches.length > 0 ? (totalGoals / matches.length).toFixed(2) : '0.00';

    let highestScoringMatch: any = null;
    for (const m of matches) {
      if (!m.result) continue;
      const total = m.result.homeScore + m.result.awayScore;
      if (
        !highestScoringMatch ||
        total > highestScoringMatch.result.homeScore + highestScoringMatch.result.awayScore
      ) {
        highestScoringMatch = m;
      }
    }

    // Sort topTeam by points -> GD -> GF
    const topTeam = [...teamStats].sort((a, b) => {
      if (b.stats.points !== a.stats.points) return b.stats.points - a.stats.points;
      const gdB = b.stats.goalsFor - b.stats.goalsAgainst;
      const gdA = a.stats.goalsFor - a.stats.goalsAgainst;
      if (gdB !== gdA) return gdB - gdA;
      return b.stats.goalsFor - a.stats.goalsFor;
    })[0];

    return {
      matches: {
        total: totalMatchesCount,
        completed: matches.length,
        live: liveCount,
        upcoming: upcomingCount,
      },
      goals: {
        total: totalGoals,
        avgPerMatch: avgGoalsPerMatch,
        penalties: totalPenalties,
        penaltiesScored,
        penaltyConversionRate:
          totalPenalties > 0 ? Math.round((penaltiesScored / totalPenalties) * 100) : 0,
      },
      discipline: {
        yellowCards: totalYellowCards,
        redCards: totalRedCards,
      },
      totalPlayers,
      cleanSheets,
      topTeam: topTeam
        ? {
            teamId: topTeam._id,
            name: topTeam.name,
            wins: topTeam.stats.wins,
            points: topTeam.stats.points,
          }
        : null,
      highestScoringMatch: highestScoringMatch
        ? {
            matchId: highestScoringMatch._id,
            homeTeamId: highestScoringMatch.homeTeamId,
            awayTeamId: highestScoringMatch.awayTeamId,
            totalGoals:
              highestScoringMatch.result.homeScore + highestScoringMatch.result.awayScore,
            score: `${highestScoringMatch.result.homeScore}-${highestScoringMatch.result.awayScore}`,
          }
        : null,
    };
  }

  // ─── Awards ──────────────────────────────────────────────────────────────────
  static async getTournamentAwards(tournamentId: string) {
    assertObjectId(tournamentId, 'tournamentId');
    const tid = new mongoose.Types.ObjectId(tournamentId);

    const [scorers, assists, cleanSheetsHome, cleanSheetsAway, teams] = await Promise.all([
      StatsService.getTopScorers(tournamentId, 1),
      StatsService.getTopAssists(tournamentId, 1),
      MatchModel.aggregate([
        { $match: { tournamentId: tid, isDeleted: false, status: 'completed', 'result.awayScore': 0 } },
        { $group: { _id: '$homeTeamId', cleanSheets: { $sum: 1 } } },
      ]),
      MatchModel.aggregate([
        { $match: { tournamentId: tid, isDeleted: false, status: 'completed', 'result.homeScore': 0 } },
        { $group: { _id: '$awayTeamId', cleanSheets: { $sum: 1 } } },
      ]),
      TeamModel.find({ tournamentId: tid, isDeleted: false }).lean(),
    ]);

    const csMap = new Map<string, number>();
    for (const row of [...cleanSheetsHome, ...cleanSheetsAway]) {
      if (!row._id) continue;
      const key = row._id.toString();
      csMap.set(key, (csMap.get(key) || 0) + row.cleanSheets);
    }

    const topCsTeamId = [...csMap.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const topCsTeam = topCsTeamId
      ? await TeamModel.findOne({ _id: topCsTeamId, isDeleted: false }).select('name logo').lean()
      : null;

    // Match both 'GK' and 'goalkeeper' positions
    const goldenGloveCandidate = topCsTeamId
      ? await PlayerModel.findOne({
          teamId: topCsTeamId,
          position: { $in: ['GK', 'goalkeeper'] },
          isDeleted: false,
        })
          .sort({ 'matchStats.matchesPlayed': -1, createdAt: 1 })
          .select('firstName lastName photo jerseyNumber')
          .lean()
      : null;

    const bestTeam = [...teams].sort((a, b) => {
      if (b.stats.points !== a.stats.points) return b.stats.points - a.stats.points;
      return b.stats.goalsFor - b.stats.goalsAgainst - (a.stats.goalsFor - a.stats.goalsAgainst);
    })[0];

    return {
      goldenBoot: scorers[0]
        ? {
            player: scorers[0].player,
            playerName: scorers[0].playerName,
            team: scorers[0].team,
            goals: scorers[0].goals,
          }
        : null,
      bestPlaymaker: assists[0]
        ? {
            player: assists[0].player,
            playerName: assists[0].playerName,
            team: assists[0].team,
            assists: assists[0].assists,
          }
        : null,
      goldenGlove: goldenGloveCandidate
        ? {
            player: goldenGloveCandidate,
            team: topCsTeam,
            cleanSheets: csMap.get(topCsTeamId!) || 0,
          }
        : null,
      bestTeam: bestTeam
        ? {
            teamId: bestTeam._id,
            name: bestTeam.name,
            logo: bestTeam.logo,
            points: bestTeam.stats.points,
            wins: bestTeam.stats.wins,
          }
        : null,
    };
  }

  // ─── Individual Player Stats ─────────────────────────────────────────────────
  static async getPlayerStats(playerId: string, tournamentId: string) {
    assertObjectId(playerId, 'playerId');
    assertObjectId(tournamentId, 'tournamentId');
    const pid = new mongoose.Types.ObjectId(playerId);
    const tid = new mongoose.Types.ObjectId(tournamentId);

    const [player, matches] = await Promise.all([
      PlayerModel.findOne({ _id: playerId, isDeleted: false })
        .select('firstName lastName jerseyNumber position category photo teamId matchStats')
        .populate('teamId', 'name shortName logo primaryColor')
        .lean(),
      MatchModel.find({
        tournamentId: tid,
        isDeleted: false,
        status: 'completed',
        $or: [
          { 'events.playerId': pid },
          { 'events.secondaryPlayerId': pid },
          { 'lineups.home.startingXI.playerId': pid },
          { 'lineups.away.startingXI.playerId': pid },
        ],
      })
        .populate('homeTeamId', 'name shortName')
        .populate('awayTeamId', 'name shortName')
        .lean(),
    ]);

    if (!player) throw new AppError('Player not found', 404);
    const playerTeamId = (player.teamId as any)?._id?.toString() || player.teamId?.toString();

    let goals = 0,
      assists = 0,
      ownGoals = 0,
      yellowCards = 0,
      redCards = 0,
      penaltyGoals = 0,
      penaltyMissed = 0;
    const matchLog: Array<{
      matchId: string;
      opponent: string;
      date: Date;
      events: Array<{ type: string; minute: number }>;
    }> = [];

    for (const m of matches) {
      const playerEvents = (m.events || []).filter(
        (e) =>
          e.playerId?.toString() === playerId || e.secondaryPlayerId?.toString() === playerId
      );

      for (const e of playerEvents) {
        const isPrimary = e.playerId?.toString() === playerId;
        const isSecondary = e.secondaryPlayerId?.toString() === playerId;

        if (isPrimary) {
          if (e.type === 'goal') goals++;
          else if (e.type === 'penalty_goal') {
            goals++;
            penaltyGoals++;
          } else if (e.type === 'own_goal') ownGoals++;
          else if (e.type === 'yellow_card') yellowCards++;
          else if (e.type === 'red_card' || e.type === 'yellow_red_card') redCards++;
          else if (e.type === 'penalty_missed') penaltyMissed++;
        } else if (isSecondary && (e.type === 'goal' || e.type === 'penalty_goal')) {
          assists++;
        }
      }

      const homeTeam = m.homeTeamId as any;
      const awayTeam = m.awayTeamId as any;
      const homeId = homeTeam?._id?.toString();
      const opponent =
        playerTeamId && homeId
          ? homeId === playerTeamId
            ? awayTeam?.name || 'Unknown'
            : homeTeam?.name || 'Unknown'
          : `${homeTeam?.shortName || 'HOME'} vs ${awayTeam?.shortName || 'AWAY'}`;

      matchLog.push({
        matchId: m._id.toString(),
        opponent,
        date: m.scheduledAt,
        events: playerEvents.map((e) => ({ type: e.type, minute: e.minute })),
      });
    }

    return {
      player,
      tournamentId,
      stats: {
        goals,
        assists,
        ownGoals,
        yellowCards,
        redCards,
        penaltyGoals,
        penaltyMissed,
        matchesPlayed: Math.max(matches.length, player.matchStats?.matchesPlayed || 0),
        goalsAndAssists: goals + assists,
      },
      matchLog,
    };
  }

  // ─── Team Stats ──────────────────────────────────────────────────────────────
  static async getTeamStats(teamId: string) {
    assertObjectId(teamId, 'teamId');
    const tid = new mongoose.Types.ObjectId(teamId);

    const [team, matches] = await Promise.all([
      TeamModel.findOne({ _id: teamId, isDeleted: false }).lean(),
      MatchModel.find({
        isDeleted: false,
        status: 'completed',
        $or: [{ homeTeamId: tid }, { awayTeamId: tid }],
      })
        .populate('homeTeamId', 'name shortName logo')
        .populate('awayTeamId', 'name shortName logo')
        .sort({ scheduledAt: -1 })
        .limit(10)
        .lean(),
    ]);

    if (!team) throw new AppError('Team not found', 404);

    const form: string[] = [];
    for (const m of matches.slice(0, 5)) {
      if (!m.result) {
        form.push('?');
        continue;
      }
      if (m.result.isDraw) {
        form.push('D');
        continue;
      }
      if (!m.result.winner) {
        form.push('?');
        continue;
      }
      form.push(m.result.winner.toString() === teamId ? 'W' : 'L');
    }

    const goalsTimeline = matches.map((m) => {
      const homeId = (m.homeTeamId as any)?._id?.toString() || m.homeTeamId?.toString();
      const isHome = homeId === teamId;
      return {
        matchId: m._id,
        date: m.scheduledAt,
        goalsFor: isHome ? (m.result?.homeScore ?? 0) : (m.result?.awayScore ?? 0),
        goalsAgainst: isHome ? (m.result?.awayScore ?? 0) : (m.result?.homeScore ?? 0),
        opponent: isHome ? m.awayTeamId : m.homeTeamId,
      };
    });

    return {
      team,
      stats: team.stats,
      form: form.reverse(),
      recentMatches: goalsTimeline,
    };
  }
}
