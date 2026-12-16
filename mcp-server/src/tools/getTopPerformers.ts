import { query } from '../db.js';

interface Input {
  season: number;
  role: 'bat' | 'bowl';
  metric: string;
  limit?: number;
}

const BAT_METRICS = new Set(['runs', 'strike_rate', 'batting_avg', 'fours', 'sixes']);
const BOWL_METRICS = new Set(['wickets', 'economy']);

export async function getTopPerformers(input: Input): Promise<string> {
  const { season, role, metric, limit = 10 } = input;
  const safeLimit = Math.min(Math.max(1, limit), 50);

  if (role === 'bat') {
    const safeMetric = BAT_METRICS.has(metric) ? metric : 'runs';
    const rows = await query(`
      SELECT player, team, matches_played, runs, batting_avg, strike_rate, fours, sixes
      FROM batting_stats
      WHERE season = ${season} AND matches_played >= 5
      ORDER BY ${safeMetric} DESC NULLS LAST
      LIMIT ${safeLimit}
    `);

    return JSON.stringify({
      season,
      role: 'bat',
      metric: safeMetric,
      results: rows.map((r, i) => ({ rank: i + 1, ...r })),
    });
  } else {
    const safeMetric = BOWL_METRICS.has(metric) ? metric : 'wickets';
    const order = safeMetric === 'economy' ? 'ASC' : 'DESC';
    const rows = await query(`
      SELECT player, team, matches_played, overs, wickets, economy, runs_conceded
      FROM bowling_stats
      WHERE season = ${season} AND matches_played >= 5
      ORDER BY ${safeMetric} ${order} NULLS LAST
      LIMIT ${safeLimit}
    `);

    return JSON.stringify({
      season,
      role: 'bowl',
      metric: safeMetric,
      results: rows.map((r, i) => ({ rank: i + 1, ...r })),
    });
  }
}
