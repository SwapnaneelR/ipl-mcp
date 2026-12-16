import { query } from '../db.js';

interface Input {
  player_name: string;
  season?: number;
}

export async function getPlayerStats(input: Input): Promise<string> {
  const { player_name, season } = input;
  const name = player_name.replace(/'/g, "''");
  const seasonFilter = season ? `AND season = ${season}` : '';

  const [batRows, bowlRows] = await Promise.all([
    query(`
      SELECT player, season, team, matches_played, runs, balls_faced,
             fours, sixes, dismissals, strike_rate, batting_avg
      FROM batting_stats
      WHERE player ILIKE '%${name}%'
      ${seasonFilter}
      ORDER BY season
    `),
    query(`
      SELECT player, season, team, matches_played, overs, runs_conceded,
             wickets, economy
      FROM bowling_stats
      WHERE player ILIKE '%${name}%'
      ${seasonFilter}
      ORDER BY season
    `),
  ]);

  if (batRows.length === 0 && bowlRows.length === 0) {
    return JSON.stringify({ error: `No stats found for player: ${player_name}` });
  }

  const playerName = String(batRows[0]?.player ?? bowlRows[0]?.player ?? player_name);

  const totalRuns = batRows.reduce((s, r) => s + Number(r.runs ?? 0), 0);
  const totalBalls = batRows.reduce((s, r) => s + Number(r.balls_faced ?? 0), 0);
  const totalDismissals = batRows.reduce((s, r) => s + Number(r.dismissals ?? 0), 0);
  const totalWickets = bowlRows.reduce((s, r) => s + Number(r.wickets ?? 0), 0);
  const totalRunsConceded = bowlRows.reduce((s, r) => s + Number(r.runs_conceded ?? 0), 0);
  const totalOvers = bowlRows.reduce((s, r) => s + Number(r.overs ?? 0), 0);

  return JSON.stringify({
    player: playerName,
    batting: {
      total_runs: totalRuns,
      batting_avg: totalDismissals > 0 ? +(totalRuns / totalDismissals).toFixed(2) : null,
      strike_rate: totalBalls > 0 ? +((totalRuns / totalBalls) * 100).toFixed(2) : null,
      seasonal: batRows,
    },
    bowling: {
      total_wickets: totalWickets,
      economy: totalOvers > 0 ? +((totalRunsConceded / totalOvers) / 6 * 6).toFixed(2) : null,
      seasonal: bowlRows,
    },
  });
}
