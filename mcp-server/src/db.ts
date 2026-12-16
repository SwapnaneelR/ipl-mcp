import { DuckDBInstance, DuckDBConnection } from '@duckdb/node-api';
import { readFileSync } from 'fs';

const DB_PATH = process.env.DB_PATH ?? '/data/ipl.db';
const MATCHES_CSV = process.env.MATCHES_CSV ?? '/data/matches.csv';
const DELIVERIES_CSV = process.env.DELIVERIES_CSV ?? '/data/deliveries.csv';
const PLAYER_CREDITS_JSON = process.env.PLAYER_CREDITS_JSON ?? '/data/player_credits.json';

interface PlayerCredit {
  player: string;
  overseas: boolean;
  role: string;
  credit_value: number;
}

let conn: DuckDBConnection | null = null;

function normalizeEntry(v: unknown): unknown {
  if (typeof v === 'bigint') return Number(v);
  return v;
}

export async function query(sql: string): Promise<Record<string, unknown>[]> {
  if (!conn) throw new Error('DB not initialized');
  const reader = await conn.runAndReadAll(sql);
  const rows = reader.getRowObjectsJS();
  return rows.map((row) =>
    Object.fromEntries(
      Object.entries(row).map(([k, v]) => [k, normalizeEntry(v)])
    )
  );
}

async function tableExists(name: string): Promise<boolean> {
  const rows = await query(
    `SELECT table_name FROM information_schema.tables WHERE table_schema = 'main' AND table_name = '${name}'`
  );
  return rows.length > 0;
}

export async function initDb(): Promise<void> {
  const instance = await DuckDBInstance.create(DB_PATH);
  conn = await instance.connect();

  if (!(await tableExists('matches'))) {
    await conn.run(`CREATE TABLE matches AS SELECT * FROM read_csv_auto('${MATCHES_CSV}')`);
    console.log('Loaded matches table');
  }

  if (!(await tableExists('deliveries'))) {
    await conn.run(`CREATE TABLE deliveries AS SELECT * FROM read_csv_auto('${DELIVERIES_CSV}')`);
    console.log('Loaded deliveries table');
  }

  if (!(await tableExists('batting_stats'))) {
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
    console.log('Built batting_stats table');
  }

  if (!(await tableExists('bowling_stats'))) {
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
    console.log('Built bowling_stats table');
  }

  if (!(await tableExists('player_credits'))) {
    await conn.run(`
      CREATE TABLE player_credits (
        player VARCHAR,
        overseas BOOLEAN,
        role VARCHAR,
        credit_value DOUBLE
      )
    `);

    const credits = JSON.parse(readFileSync(PLAYER_CREDITS_JSON, 'utf-8')) as PlayerCredit[];
    const values = credits
      .map((p) => `('${p.player.replace(/'/g, "''")}', ${p.overseas}, '${p.role}', ${p.credit_value})`)
      .join(',\n  ');
    await conn.run(`INSERT INTO player_credits VALUES\n  ${values}`);
    console.log('Loaded player_credits table');
  }

  console.log('DB ready');
}

export function getDb(): DuckDBConnection {
  if (!conn) throw new Error('DB not initialized');
  return conn;
}
