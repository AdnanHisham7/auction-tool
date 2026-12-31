import mongoose from 'mongoose';
import { MatchModel } from '../../infrastructure/database/models/Match.model';
import { TeamModel } from '../../infrastructure/database/models/Match.model';
import { PlayerModel } from '../../infrastructure/database/models/Player.model';
import { AppError } from '../../utils/response';

/**
 * StatsService
 * Derives all stats from match events — no separate PlayerStat model required,
 * though if you add one the fixture.service already upserts into it.
 *
 * All methods query MatchModel events to compute stats on the fly.
 * For large tournaments cache these behind Redis (CacheService).
 */
export class StatsService {
  // ─── Top Scorers ─────────────────────────────────────────────────────────────

  static async getTopScorers(tournamentId: string, limit = 10) {
    const goalTypes = ['goal', 'penalty_goal'];

    const pipeline: mongoose.PipelineStage[] = [
      { $match: { tournamentId: new mongoose.Types.ObjectId(tournamentId), isDeleted: false, status: 'completed' } },
      { $unwind: '$events' },
      { $match: { 'events.type': { $in: goalTypes } } },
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
          pipeline: [{ $project: { firstName: 1, lastName: 1, jerseyNumber: 1, photo: 1, position: 1 } }],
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

  // ─── Top Assists ──────────────────────────────────────────────────────────────

  static async getTopAssists(tournamentId: string, limit = 10) {
    const pipeline: mongoose.PipelineStage[] = [
      { $match: { tournamentId: new mongoose.Types.ObjectId(tournamentId), isDeleted: false, status: 'completed' } },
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
          pipeline: [{ $project: { firstName: 1, lastName: 1, jerseyNumber: 1, photo: 1, position: 1 } }],
        },
      },
      { $unwind: { path: '$player', preserveNullAndEmptyArrays: true } },
      {
        $lookup: {
          from: 'teams',
          localField: 'teamId',
          foreignField: '_id',
          as: 'team',
          pipeline: [{ $project: { name: 1, shortName: 1, logo: 1 } }],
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

  // ─── Most Yellow/Red Cards ────────────────────────────────────────────────────

  static async getMostCards(tournamentId: string, cardType: 'yellow_card' | 'red_card' | 'yellow_red_card', limit = 10) {
    const pipeline: mongoose.PipelineStage[] = [
      { $match: { tournamentId: new mongoose.Types.ObjectId(tournamentId), isDeleted: false, status: 'completed' } },
      { $unwind: '$events' },
      { $match: { 'events.type': cardType } },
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
          pipeline: [{ $project: { firstName: 1, lastName: 1, jerseyNumber: 1, photo: 1, position: 1 } }],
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
          playerId: '$_id', playerName: 1, count: 1, player: 1, teamId: 1, teamName: '$team.name',
        },
      },
    ];

    return MatchModel.aggregate(pipeline);
  }

  // ─── Tournament-wide Stat Overview ───────────────────────────────────────────

  static async getTournamentOverview(tournamentId: string) {
    const tid = new mongoose.Types.ObjectId(tournamentId);

    const [matches, teamStats] = await Promise.all([
      MatchModel.find({ tournamentId: tid, isDeleted: false, status: 'completed' }).lean(),
      TeamModel.find({ tournamentId: tid, isDeleted: false }).lean(),
    ]);

    const allEvents = matches.flatMap((m) => m.events || []);

    const totalGoals = allEvents.filter((e) => ['goal', 'penalty_goal', 'own_goal'].includes(e.type)).length;
    const totalYellowCards = allEvents.filter((e) => e.type === 'yellow_card').length;
    const totalRedCards = allEvents.filter((e) => ['red_card', 'yellow_red_card'].includes(e.type)).length;
    const totalPenalties = allEvents.filter((e) => e.type === 'penalty_goal' || e.type === 'penalty_missed').length;
    const penaltiesScored = allEvents.filter((e) => e.type === 'penalty_goal').length;

    const cleanSheetMatches = matches.filter(
      (m) => m.result && (m.result.homeScore === 0 || m.result.awayScore === 0)
    ).length;

    const avgGoalsPerMatch = matches.length > 0 ? (totalGoals / matches.length).toFixed(2) : '0.00';

    // Highest scoring match
    let highestScoringMatch: any = null;
    for (const m of matches) {
      if (!m.result) continue;
      const total = m.result.homeScore + m.result.awayScore;
      if (!highestScoringMatch || total > (highestScoringMatch.result.homeScore + highestScoringMatch.result.awayScore)) {
        highestScoringMatch = m;
      }
    }

    // Most wins team
    const topTeam = [...teamStats].sort((a, b) => b.stats.wins - a.stats.wins)[0];

    return {
      matches: {
        total: await MatchModel.countDocuments({ tournamentId: tid, isDeleted: false }),
        completed: matches.length,
        live: await MatchModel.countDocuments({ tournamentId: tid, status: 'live' }),
        upcoming: await MatchModel.countDocuments({ tournamentId: tid, status: 'scheduled' }),
      },
      goals: {
        total: totalGoals,
        avgPerMatch: avgGoalsPerMatch,
        penalties: totalPenalties,
        penaltiesScored,
        penaltyConversionRate: totalPenalties > 0 ? Math.round((penaltiesScored / totalPenalties) * 100) : 0,
      },
      discipline: {
        yellowCards: totalYellowCards,
        redCards: totalRedCards,
      },
      cleanSheets: cleanSheetMatches,
      topTeam: topTeam
        ? { teamId: topTeam._id, name: topTeam.name, wins: topTeam.stats.wins, points: topTeam.stats.points }
        : null,
      highestScoringMatch: highestScoringMatch
        ? {
            matchId: highestScoringMatch._id,
            homeTeamId: highestScoringMatch.homeTeamId,
            awayTeamId: highestScoringMatch.awayTeamId,
            totalGoals: highestScoringMatch.result.homeScore + highestScoringMatch.result.awayScore,
            score: `${highestScoringMatch.result.homeScore}-${highestScoringMatch.result.awayScore}`,
          }
        : null,
    };
  }

  // ─── Awards (Golden Boot, Golden Glove, Best Player) ─────────────────────────

  static async getTournamentAwards(tournamentId: string) {
    const [scorers, assists] = await Promise.all([
      StatsService.getTopScorers(tournamentId, 1),
      StatsService.getTopAssists(tournamentId, 1),
    ]);

    // Golden Glove: GK with most clean sheets (team clean sheets proxy)
    const cleanSheetPipeline: mongoose.PipelineStage[] = [
      {
        $match: {
          tournamentId: new mongoose.Types.ObjectId(tournamentId),
          isDeleted: false,
          status: 'completed',
          'result.homeScore': 0,
        },
      },
      { $group: { _id: '$awayTeamId', cleanSheets: { $sum: 1 } } },
      { $sort: { cleanSheets: -1 } },
      { $limit: 1 },
      {
        $lookup: {
          from: 'teams',
          localField: '_id',
          foreignField: '_id',
          as: 'team',
          pipeline: [{ $project: { name: 1, logo: 1 } }],
        },
      },
      { $unwind: '$team' },
    ];

    // We also need away team cs
    const cleanSheetsHome = await MatchModel.aggregate([
      {
        $match: {
          tournamentId: new mongoose.Types.ObjectId(tournamentId),
          isDeleted: false,
          status: 'completed',
          'result.awayScore': 0,
        },
      },
      { $group: { _id: '$homeTeamId', cleanSheets: { $sum: 1 } } },
    ]);
    const cleanSheetsAway = await MatchModel.aggregate([
      {
        $match: {
          tournamentId: new mongoose.Types.ObjectId(tournamentId),
          isDeleted: false,
          status: 'completed',
          'result.homeScore': 0,
        },
      },
      { $group: { _id: '$awayTeamId', cleanSheets: { $sum: 1 } } },
    ]);

    // Merge
    const csMap = new Map<string, number>();
    for (const row of [...cleanSheetsHome, ...cleanSheetsAway]) {
      const key = row._id.toString();
      csMap.set(key, (csMap.get(key) || 0) + row.cleanSheets);
    }
    const topCsTeamId = [...csMap.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
    const topCsTeam = topCsTeamId ? await TeamModel.findById(topCsTeamId).select('name logo').lean() : null;

    // Find GK of that team
    const goldenGloveCandidate = topCsTeamId
      ? await PlayerModel.findOne({ teamId: topCsTeamId, position: 'GK', isDeleted: false })
          .select('firstName lastName photo jerseyNumber')
          .lean()
      : null;

    return {
      goldenBoot: scorers[0]
        ? { player: scorers[0].player, playerName: scorers[0].playerName, team: scorers[0].team, goals: scorers[0].goals }
        : null,
      bestPlaymaker: assists[0]
        ? { player: assists[0].player, playerName: assists[0].playerName, team: assists[0].team, assists: assists[0].assists }
        : null,
      goldenGlove: goldenGloveCandidate
        ? { player: goldenGloveCandidate, team: topCsTeam, cleanSheets: csMap.get(topCsTeamId!) || 0 }
        : null,
    };
  }

  // ─── Individual Player Stats ──────────────────────────────────────────────────

  static async getPlayerStats(playerId: string, tournamentId: string) {
    const pid = new mongoose.Types.ObjectId(playerId);
    const tid = new mongoose.Types.ObjectId(tournamentId);

    const matches = await MatchModel.find({
      tournamentId: tid,
      isDeleted: false,
      status: 'completed',
      $or: [{ 'events.playerId': pid }, { 'events.secondaryPlayerId': pid }],
    })
      .populate('homeTeamId', 'name shortName')
      .populate('awayTeamId', 'name shortName')
      .lean();

    let goals = 0, assists = 0, ownGoals = 0, yellowCards = 0, redCards = 0, penaltyGoals = 0, penaltyMissed = 0;
    const matchLog: Array<{
      matchId: string;
      opponent: string;
      date: Date;
      events: Array<{ type: string; minute: number }>;
    }> = [];

    for (const m of matches) {
      const playerEvents = (m.events || []).filter(
        (e) => e.playerId?.toString() === playerId || e.secondaryPlayerId?.toString() === playerId
      );

      for (const e of playerEvents) {
        const isPrimary = e.playerId?.toString() === playerId;
        const isSecondary = e.secondaryPlayerId?.toString() === playerId;

        if (isPrimary) {
          if (e.type === 'goal') goals++;
          else if (e.type === 'penalty_goal') { goals++; penaltyGoals++; }
          else if (e.type === 'own_goal') ownGoals++;
          else if (e.type === 'yellow_card') yellowCards++;
          else if (e.type === 'red_card' || e.type === 'yellow_red_card') redCards++;
          else if (e.type === 'penalty_missed') penaltyMissed++;
        } else if (isSecondary && (e.type === 'goal' || e.type === 'penalty_goal')) {
          assists++;
        }
      }

      if (playerEvents.length > 0) {
        const homeTeam = m.homeTeamId as any;
        const awayTeam = m.awayTeamId as any;
        matchLog.push({
          matchId: m._id.toString(),
          opponent: 'TBD', // would need to know which team player belongs to
          date: m.scheduledAt,
          events: playerEvents.map((e) => ({ type: e.type, minute: e.minute })),
        });
      }
    }

    const player = await PlayerModel.findById(playerId)
      .select('firstName lastName jerseyNumber position category photo teamId matchStats')
      .populate('teamId', 'name shortName logo primaryColor')
      .lean();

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
        matchesPlayed: matches.length,
        goalsAndAssists: goals + assists,
      },
      matchLog,
    };
  }

  // ─── Team Stats ───────────────────────────────────────────────────────────────

  static async getTeamStats(teamId: string) {
    const tid = new mongoose.Types.ObjectId(teamId);

    const [team, matches] = await Promise.all([
      TeamModel.findById(teamId).lean(),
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

    // Form (last 5 results: W/D/L)
    const form: string[] = [];
    for (const m of [...matches].slice(0, 5)) {
      if (!m.result) { form.push('?'); continue; }
      if (m.result.isDraw) { form.push('D'); continue; }
      const won = m.result.winner?.toString() === teamId;
      form.push(won ? 'W' : 'L');
    }

    // Goals in each match
    const goalsTimeline = matches.map((m) => {
      const isHome = m.homeTeamId.toString() === teamId || (m.homeTeamId as any)?._id?.toString() === teamId;
      return {
        matchId: m._id,
        date: m.scheduledAt,
        goalsFor: isHome ? m.result?.homeScore ?? 0 : m.result?.awayScore ?? 0,
        goalsAgainst: isHome ? m.result?.awayScore ?? 0 : m.result?.homeScore ?? 0,
        opponent: isHome ? m.awayTeamId : m.homeTeamId,
      };
    });

    return {
      team,
      stats: team.stats,
      form: form.reverse(), // most recent last
      recentMatches: goalsTimeline,
    };
  }
}