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

const SEASON_YEAR_EXPR = `CAST(
    CASE WHEN CAST(season AS VARCHAR) LIKE '%/%'
      THEN '20' || RIGHT(CAST(season AS VARCHAR), 2)
      ELSE CAST(season AS VARCHAR)
    END AS INTEGER
  )`;

export async function initDb(): Promise<void> {
  const instance = await DuckDBInstance.create(DB_PATH);
  conn = await instance.connect();

  // If matches exists but lacks season_year, drop all tables for a clean rebuild
  if (await tableExists('matches')) {
    const hasSY = await query(
      `SELECT column_name FROM information_schema.columns WHERE table_name = 'matches' AND column_name = 'season_year'`
    );
    if (hasSY.length === 0) {
      console.log('Migrating schema: dropping and rebuilding all tables');
      for (const t of ['batting_stats', 'bowling_stats', 'player_credits', 'deliveries', 'matches']) {
        await conn.run(`DROP TABLE IF EXISTS ${t}`);
      }
    }
  }

  if (!(await tableExists('matches'))) {
    await conn.run(`
      CREATE TABLE matches AS
      SELECT *, ${SEASON_YEAR_EXPR} AS season_year
      FROM read_csv_auto('${MATCHES_CSV}')
    `);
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
        d.batter AS player,
        m.season_year AS season,
        d.batting_team AS team,
        COUNT(*) AS balls_faced,
        SUM(d.batsman_runs) AS runs,
        SUM(CASE WHEN d.batsman_runs = 4 THEN 1 ELSE 0 END) AS fours,
        SUM(CASE WHEN d.batsman_runs = 6 THEN 1 ELSE 0 END) AS sixes,
        COUNT(DISTINCT d.match_id) AS matches_played,
        SUM(d.is_wicket) AS dismissals,
        ROUND(SUM(d.batsman_runs) * 100.0 / NULLIF(COUNT(*), 0), 2) AS strike_rate,
        ROUND(SUM(d.batsman_runs) * 1.0 / NULLIF(SUM(d.is_wicket), 0), 2) AS batting_avg
      FROM deliveries d
      JOIN matches m ON d.match_id = m.id
      WHERE m.super_over = 'N'
      GROUP BY d.batter, m.season_year, d.batting_team
    `);
    console.log('Built batting_stats table');
  }

  if (!(await tableExists('bowling_stats'))) {
    await conn.run(`
      CREATE TABLE bowling_stats AS
      SELECT
        d.bowler AS player,
        m.season_year AS season,
        d.bowling_team AS team,
        COUNT(DISTINCT d.match_id) AS matches_played,
        FLOOR(COUNT(CASE WHEN d.extras_type NOT IN ('wides', 'noballs') THEN 1 END) / 6.0) AS overs,
        SUM(d.batsman_runs + CASE WHEN d.extras_type IN ('wides', 'noballs') THEN d.extra_runs ELSE 0 END) AS runs_conceded,
        COUNT(CASE WHEN d.is_wicket = 1 AND d.dismissal_kind NOT IN ('run out', 'retired hurt', 'obstructing the field') AND d.dismissal_kind != 'NA' AND d.dismissal_kind != '' THEN 1 END) AS wickets,
        ROUND(
          (SUM(d.batsman_runs + CASE WHEN d.extras_type IN ('wides', 'noballs') THEN d.extra_runs ELSE 0 END) * 6.0)
          / NULLIF(COUNT(CASE WHEN d.extras_type NOT IN ('wides', 'noballs') THEN 1 END), 0),
          2
        ) AS economy
      FROM deliveries d
      JOIN matches m ON d.match_id = m.id
      WHERE m.super_over = 'N'
      GROUP BY d.bowler, m.season_year, d.bowling_team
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
