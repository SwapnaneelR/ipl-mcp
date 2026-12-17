import { query } from '../db.js';

interface Input {
  season: number;
  budget: number;
  max_overseas: number;
  min_bowlers: number;
  squad_size: number;
}

interface ScoredPlayer {
  name: string;
  role: string;
  overseas: boolean;
  credits: number;
  score: number;
  runs: number;
  batting_avg: number;
  strike_rate: number;
  wickets: number;
  economy: number;
}

export async function buildFantasyTeam(input: Input): Promise<string> {
  const { season, budget, max_overseas, min_bowlers, squad_size } = input;

  const rows = await query(`
    WITH season_batters AS (
      SELECT player,
             SUM(runs)          AS runs,
             AVG(batting_avg)   AS batting_avg,
             AVG(strike_rate)   AS strike_rate,
             SUM(matches_played) AS matches
      FROM batting_stats
      WHERE season = ${season}
      GROUP BY player
    ),
    season_bowlers AS (
      SELECT player,
             SUM(wickets)       AS wickets,
             AVG(economy)       AS economy,
             SUM(matches_played) AS matches
      FROM bowling_stats
      WHERE season = ${season}
      GROUP BY player
    )
    SELECT
      COALESCE(b.player, bw.player)  AS player,
      pc.overseas,
      pc.role,
      pc.credit_value,
      COALESCE(b.runs, 0)            AS runs,
      COALESCE(b.batting_avg, 0)     AS batting_avg,
      COALESCE(b.strike_rate, 0)     AS strike_rate,
      COALESCE(bw.wickets, 0)        AS wickets,
      COALESCE(bw.economy, 999)      AS economy,
      COALESCE(b.matches, bw.matches, 0) AS matches_played
    FROM season_batters b
    FULL OUTER JOIN season_bowlers bw ON b.player = bw.player
    JOIN player_credits pc ON COALESCE(b.player, bw.player) = pc.player
    WHERE pc.credit_value <= ${budget}
    ORDER BY pc.credit_value DESC
  `);

  if (rows.length === 0) {
    return JSON.stringify({ error: `No eligible players with credit data found for season ${season}` });
  }

  const scored: ScoredPlayer[] = rows.map((r) => {
    const runs = Number(r.runs);
    const ba = Number(r.batting_avg);
    const sr = Number(r.strike_rate);
    const wk = Number(r.wickets);
    const eco = Number(r.economy);

    // Scaled so top batsman (~900 runs, avg 55, SR 155) ≈ top bowler (~25 wk, eco 7)
    const batScore = runs / 15 + ba / 3 + sr / 10;
    const bowlScore = wk * 2 + (eco < 8 && eco > 0 ? (8 - eco) * 3 : 0);

    return {
      name: String(r.player),
      role: String(r.role),
      overseas: Boolean(r.overseas),
      credits: Number(r.credit_value),
      score: batScore + bowlScore,
      runs,
      batting_avg: +ba.toFixed(2),
      strike_rate: +sr.toFixed(2),
      wickets: wk,
      economy: eco < 999 ? +eco.toFixed(2) : 0,
    };
  });

  scored.sort((a, b) => b.score - a.score);

  const team: ScoredPlayer[] = [];
  let totalCredits = 0;
  let overseasCount = 0;
  let bowlerCount = 0;
  let wkCount = 0;
  const avgCredit = budget / squad_size;

  // Two-pass: first fill with best players respecting constraints,
  // reserving enough budget for remaining spots
  for (const p of scored) {
    if (team.length >= squad_size) break;
    const remaining = squad_size - team.length;
    // Reserve at least 7 credits per unfilled slot to avoid getting stuck
    const reserveBuffer = (remaining - 1) * 7;
    if (totalCredits + p.credits + reserveBuffer > budget) continue;
    if (p.overseas && overseasCount >= max_overseas) continue;
    // Cap bowlers at squad_size - 2 to leave room for batsmen/wk
    if ((p.role === 'bowl') && bowlerCount >= squad_size - 3) continue;
    // At most 2 wicketkeepers
    if (p.role === 'wk' && wkCount >= 2) continue;

    team.push(p);
    totalCredits += p.credits;
    if (p.overseas) overseasCount++;
    if (p.role === 'bowl' || p.role === 'all') bowlerCount++;
    if (p.role === 'wk') wkCount++;
  }

  // Fill remaining slots with cheapest eligible players if team is short
  if (team.length < squad_size) {
    const selectedNames = new Set(team.map((p) => p.name));
    const byCredit = [...scored].sort((a, b) => a.credits - b.credits);
    for (const p of byCredit) {
      if (team.length >= squad_size) break;
      if (selectedNames.has(p.name)) continue;
      if (totalCredits + p.credits > budget) continue;
      if (p.overseas && overseasCount >= max_overseas) continue;
      if (p.role === 'wk' && wkCount >= 2) continue;
      team.push(p);
      selectedNames.add(p.name);
      totalCredits += p.credits;
      if (p.overseas) overseasCount++;
      if (p.role === 'bowl' || p.role === 'all') bowlerCount++;
      if (p.role === 'wk') wkCount++;
    }
  }

  const constraintsMet = {
    budget: totalCredits <= budget,
    overseas: overseasCount <= max_overseas,
    bowlers: bowlerCount >= min_bowlers,
    squad_size: team.length === squad_size,
  };

  const gaps: string[] = [];
  if (!constraintsMet.bowlers) gaps.push(`Need ${min_bowlers - bowlerCount} more bowler(s)`);
  if (!constraintsMet.squad_size) gaps.push(`Only ${team.length}/${squad_size} players fit constraints`);

  return JSON.stringify({
    players: team.map((p) => ({
      name: p.name,
      role: p.role,
      overseas: p.overseas,
      credits: p.credits,
      score: +p.score.toFixed(2),
    })),
    total_credits: +totalCredits.toFixed(1),
    constraints_met: Object.values(constraintsMet).every(Boolean),
    constraint_details: constraintsMet,
    gaps: gaps.length > 0 ? gaps : undefined,
  });
}
