import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DuckDBInstance, DuckDBConnection } from '@duckdb/node-api';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';
import { readFileSync } from 'fs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const FIXTURES = join(__dirname, 'fixtures');
const MATCHES_CSV = join(FIXTURES, 'fixture_matches.csv').replace(/\\/g, '/');
const DELIVERIES_CSV = join(FIXTURES, 'fixture_deliveries.csv').replace(/\\/g, '/');
const CREDITS_JSON = join(FIXTURES, 'player_credits.json');

// vi.hoisted ensures this variable is available when vi.mock factory runs (hoisted before imports)
const dbState = vi.hoisted(() => ({
  conn: null as DuckDBConnection | null,
}));

vi.mock('../db.js', () => ({
  query: async (sql: string): Promise<Record<string, unknown>[]> => {
    if (!dbState.conn) throw new Error('Test DB not initialized');
    const reader = await dbState.conn.runAndReadAll(sql);
    const rows = reader.getRowObjectsJS();
    return rows.map((row: Record<string, unknown>) =>
      Object.fromEntries(
        Object.entries(row).map(([k, v]) => [k, typeof v === 'bigint' ? Number(v) : v])
      )
    );
  },
  initDb: vi.fn(),
  getDb: () => dbState.conn,
}));

import { getPlayerStats } from '../tools/getPlayerStats.js';
import { buildFantasyTeam } from '../tools/buildFantasyTeam.js';
import { compareTeams } from '../tools/compareTeams.js';
import { getTopPerformers } from '../tools/getTopPerformers.js';

beforeAll(async () => {
  const instance = await DuckDBInstance.create(':memory:');
  const conn = await instance.connect();
  dbState.conn = conn;

  await conn.run(`CREATE TABLE matches AS SELECT * FROM read_csv_auto('${MATCHES_CSV}')`);
  await conn.run(`CREATE TABLE deliveries AS SELECT * FROM read_csv_auto('${DELIVERIES_CSV}')`);

  await conn.run(`
    CREATE TABLE batting_stats AS
    SELECT
      d.batsman AS player,
      m.season,
      d.batting_team AS team,
      COUNT(*) AS balls_faced,
      SUM(d.batsman_runs) AS runs,
      SUM(CASE WHEN d.batsman_runs = 4 THEN 1 ELSE 0 END) AS fours,
      SUM(CASE WHEN d.batsman_runs = 6 THEN 1 ELSE 0 END) AS sixes,
      COUNT(DISTINCT d.match_id) AS matches_played,
      COUNT(CASE WHEN d.player_dismissed = d.batsman AND d.player_dismissed != '' THEN 1 END) AS dismissals,
      ROUND(SUM(d.batsman_runs) * 100.0 / NULLIF(COUNT(*), 0), 2) AS strike_rate,
      ROUND(SUM(d.batsman_runs) * 1.0 / NULLIF(COUNT(CASE WHEN d.player_dismissed = d.batsman AND d.player_dismissed != '' THEN 1 END), 0), 2) AS batting_avg
    FROM deliveries d
    JOIN matches m ON d.match_id = m.id
    WHERE TRY_CAST(d.is_super_over AS INTEGER) = 0
    GROUP BY d.batsman, m.season, d.batting_team
  `);

  await conn.run(`
    CREATE TABLE bowling_stats AS
    SELECT
      d.bowler AS player,
      m.season,
      d.bowling_team AS team,
      COUNT(DISTINCT d.match_id) AS matches_played,
      FLOOR(COUNT(CASE WHEN d.wide_runs = 0 AND d.noball_runs = 0 THEN 1 END) / 6.0) AS overs,
      SUM(d.total_runs - d.wide_runs - d.noball_runs) AS runs_conceded,
      COUNT(CASE WHEN d.player_dismissed IS NOT NULL AND d.player_dismissed != '' AND d.dismissal_kind NOT IN ('run out', 'retired hurt', 'obstructing the field') AND d.dismissal_kind != '' THEN 1 END) AS wickets,
      ROUND((SUM(d.total_runs - d.wide_runs - d.noball_runs) * 6.0) / NULLIF(COUNT(CASE WHEN d.wide_runs = 0 AND d.noball_runs = 0 THEN 1 END), 0), 2) AS economy
    FROM deliveries d
    JOIN matches m ON d.match_id = m.id
    WHERE TRY_CAST(d.is_super_over AS INTEGER) = 0
    GROUP BY d.bowler, m.season, d.bowling_team
  `);

  await conn.run(`
    CREATE TABLE player_credits (
      player VARCHAR,
      overseas BOOLEAN,
      role VARCHAR,
      credit_value DOUBLE
    )
  `);

  interface Credit { player: string; overseas: boolean; role: string; credit_value: number }
  const credits = JSON.parse(readFileSync(CREDITS_JSON, 'utf-8')) as Credit[];
  const values = credits
    .map((p) => `('${p.player.replace(/'/g, "''")}', ${p.overseas}, '${p.role}', ${p.credit_value})`)
    .join(',\n  ');
  await conn.run(`INSERT INTO player_credits VALUES\n  ${values}`);
}, 30000);

describe('getPlayerStats', () => {
  it('returns correct runs and strike rate for Player A', async () => {
    const raw = await getPlayerStats({ player_name: 'Player A', season: 2023 });
    const result = JSON.parse(raw);
    expect(result.batting.total_runs).toBe(150);
    expect(result.batting.strike_rate).toBe(150);
  });
});

describe('buildFantasyTeam', () => {
  it('satisfies all constraints', async () => {
    const raw = await buildFantasyTeam({
      season: 2023,
      budget: 100,
      max_overseas: 1,
      min_bowlers: 1,
      squad_size: 2,
    });
    const result = JSON.parse(raw);

    expect(result.total_credits).toBeLessThanOrEqual(100);

    const overseasCount = result.players.filter((p: { overseas: boolean }) => p.overseas).length;
    expect(overseasCount).toBeLessThanOrEqual(1);

    const bowlerCount = result.players.filter(
      (p: { role: string }) => p.role === 'bowl' || p.role === 'all'
    ).length;
    expect(bowlerCount).toBeGreaterThanOrEqual(1);

    expect(result.players.length).toBe(2);
  });
});

describe('compareTeams', () => {
  it('returns correct head-to-head wins', async () => {
    const raw = await compareTeams({ team1: 'Chennai', team2: 'Mumbai' });
    const result = JSON.parse(raw);
    expect(result.team1_wins).toBe(2);
    expect(result.team2_wins).toBe(2);
    expect(result.no_results).toBe(1);
    expect(result.matches_played).toBe(5);
  });
});

describe('getTopPerformers', () => {
  it('Player A is top batsman by runs in season 2023', async () => {
    const raw = await getTopPerformers({ season: 2023, role: 'bat', metric: 'runs', limit: 5 });
    const result = JSON.parse(raw);
    expect(result.results.length).toBeGreaterThan(0);
    expect(result.results[0].player).toBe('Player A');
  });
});
