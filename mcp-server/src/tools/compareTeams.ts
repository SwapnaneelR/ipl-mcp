import { query } from '../db.js';

interface Input {
  team1: string;
  team2: string;
  season?: number;
}

export async function compareTeams(input: Input): Promise<string> {
  const { team1, team2, season } = input;
  const t1 = team1.replace(/'/g, "''");
  const t2 = team2.replace(/'/g, "''");
  const matchesCondition = `(
    (team1 ILIKE '%${t1}%' AND team2 ILIKE '%${t2}%')
    OR (team1 ILIKE '%${t2}%' AND team2 ILIKE '%${t1}%')
  )`;
  const deliveriesCondition = `(
    (m.team1 ILIKE '%${t1}%' AND m.team2 ILIKE '%${t2}%')
    OR (m.team1 ILIKE '%${t2}%' AND m.team2 ILIKE '%${t1}%')
  )`;
  const seasonFilter = season ? `AND season_year = ${season}` : '';

  const [headToHead, scores] = await Promise.all([
    query(`
      SELECT
        COUNT(*) AS matches_played,
        COUNT(CASE WHEN winner ILIKE '%${t1}%' THEN 1 END) AS team1_wins,
        COUNT(CASE WHEN winner ILIKE '%${t2}%' THEN 1 END) AS team2_wins,
        COUNT(CASE WHEN result = 'no result' THEN 1 END) AS no_results
      FROM matches
      WHERE ${matchesCondition}
      ${seasonFilter}
    `),
    query(`
      SELECT d.batting_team, AVG(match_total) AS avg_score
      FROM (
        SELECT d.match_id, d.batting_team, SUM(d.total_runs) AS match_total
        FROM deliveries d
        JOIN matches m ON d.match_id = m.id
        WHERE ${deliveriesCondition}
          AND (d.batting_team ILIKE '%${t1}%' OR d.batting_team ILIKE '%${t2}%')
          ${season ? `AND m.season_year = ${season}` : ''}
        GROUP BY d.match_id, d.batting_team
      ) d
      GROUP BY d.batting_team
    `),
  ]);

  const r = headToHead[0];
  if (!r || Number(r.matches_played) === 0) {
    return JSON.stringify({ error: `No matches found between ${team1} and ${team2}` });
  }

  const findAvg = (teamName: string) => {
    const row = scores.find((s) =>
      String(s.batting_team).toLowerCase().includes(teamName.toLowerCase())
    );
    return row?.avg_score != null ? +Number(row.avg_score).toFixed(1) : null;
  };

  return JSON.stringify({
    team1,
    team2,
    season: season ?? 'all',
    matches_played: Number(r.matches_played),
    team1_wins: Number(r.team1_wins),
    team2_wins: Number(r.team2_wins),
    no_results: Number(r.no_results),
    team1_avg_score: findAvg(team1),
    team2_avg_score: findAvg(team2),
  });
}
