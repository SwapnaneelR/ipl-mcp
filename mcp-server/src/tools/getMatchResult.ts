import { query } from '../db.js';

interface Input {
  team1: string;
  team2: string;
  season: number;
  match_number?: number;
}

export async function getMatchResult(input: Input): Promise<string> {
  const { team1, team2, season, match_number } = input;
  const t1 = team1.replace(/'/g, "''");
  const t2 = team2.replace(/'/g, "''");

  const rows = await query(`
    SELECT id, date, venue, winner, result_margin, result,
           player_of_match, method
    FROM matches
    WHERE season_year = ${season}
      AND (
        (team1 ILIKE '%${t1}%' AND team2 ILIKE '%${t2}%')
        OR (team1 ILIKE '%${t2}%' AND team2 ILIKE '%${t1}%')
      )
    ORDER BY date
  `);

  if (rows.length === 0) {
    return JSON.stringify({
      error: `No matches found for ${team1} vs ${team2} in ${season}`,
    });
  }

  const idx = match_number ? Math.max(0, match_number - 1) : 0;
  const target = rows[idx] ?? rows[0];

  const margin = Number(target.result_margin ?? 0);
  const resultType = String(target.result ?? '');

  return JSON.stringify({
    matches_found: rows.length,
    result: {
      date: target.date,
      venue: target.venue,
      winner: target.winner,
      win_by_runs: resultType === 'runs' && margin > 0 ? margin : null,
      win_by_wickets: resultType === 'wickets' && margin > 0 ? margin : null,
      result_margin: margin > 0 ? margin : null,
      result_type: resultType,
      player_of_match: target.player_of_match,
      method: target.method ?? null,
    },
    all_matches:
      rows.length > 1
        ? rows.map((r) => ({
            date: r.date,
            winner: r.winner,
            result: r.result,
          }))
        : undefined,
  });
}
