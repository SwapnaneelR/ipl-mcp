import { query } from '../db.js';

interface Input {
  team_name: string;
  season?: number;
}

export async function getTeamStats(input: Input): Promise<string> {
  const { team_name, season } = input;
  const name = team_name.replace(/'/g, "''");
  const seasonFilter = season ? `AND season_year = ${season}` : '';

  const [matchRows, scoreRows] = await Promise.all([
    query(`
      SELECT
        COUNT(*) AS total_matches,
        COUNT(CASE WHEN winner ILIKE '%${name}%' THEN 1 END) AS wins,
        COUNT(CASE WHEN result = 'no result' THEN 1 END) AS no_results
      FROM matches
      WHERE (team1 ILIKE '%${name}%' OR team2 ILIKE '%${name}%')
      ${seasonFilter}
    `),
    query(`
      SELECT AVG(match_total) AS avg_first_innings_score
      FROM (
        SELECT d.match_id, SUM(d.total_runs) AS match_total
        FROM deliveries d
        JOIN matches m ON d.match_id = m.id
        WHERE d.inning = 1
          AND d.batting_team ILIKE '%${name}%'
          ${season ? `AND m.season_year = ${season}` : ''}
        GROUP BY d.match_id
      ) sub
    `),
  ]);

  const r = matchRows[0];
  if (!r || Number(r.total_matches) === 0) {
    return JSON.stringify({ error: `No matches found for team: ${team_name}` });
  }

  const total = Number(r.total_matches);
  const wins = Number(r.wins);
  const nr = Number(r.no_results);
  const losses = total - wins - nr;
  const avgScore = scoreRows[0]?.avg_first_innings_score;

  return JSON.stringify({
    team: team_name,
    season: season ?? 'all',
    matches: total,
    wins,
    losses,
    no_results: nr,
    win_pct: total - nr > 0 ? +((wins / (total - nr)) * 100).toFixed(1) : 0,
    avg_first_innings_score: avgScore != null ? +Number(avgScore).toFixed(1) : null,
  });
}
