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
    SELECT id, date, venue, winner, win_by_runs, win_by_wickets,
           player_of_match, result, method
    FROM matches
    WHERE season = ${season}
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

  return JSON.stringify({
    matches_found: rows.length,
    result: {
      date: target.date,
      venue: target.venue,
      winner: target.winner,
      win_by_runs:
        target.win_by_runs && Number(target.win_by_runs) > 0
          ? Number(target.win_by_runs)
          : null,
      win_by_wickets:
        target.win_by_wickets && Number(target.win_by_wickets) > 0
          ? Number(target.win_by_wickets)
          : null,
      player_of_match: target.player_of_match,
      result: target.result,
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
