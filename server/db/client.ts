import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import pg from 'pg';
import { RLS_SQL, SCHEMA_SQL } from './sqlStrings.js';

export interface QueryResult<T = Record<string, any>> {
  rows: T[];
  rowCount: number;
}

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_LOCAL_DIR = path.resolve(__dirname, '../../data/pgdata_live');
const DATA_DIR = process.env.PGLITE_DATA_DIR
  ? path.resolve(process.env.PGLITE_DATA_DIR)
  : process.env.VERCEL
  ? '/tmp/genv-pgdata'
  : DEFAULT_LOCAL_DIR;

const SCHEMA_SQL_PATH = path.resolve(__dirname, './schema.sql');
const RLS_SQL_PATH = path.resolve(__dirname, './rls.sql');

let pgliteInstance: PGlite | null = null;
let pgPool: pg.Pool | null = null;
let initPromise: Promise<void> | null = null;

function resolveExternalDbUrl(): string | undefined {
  const url =
    process.env.DATABASE_URL?.trim() ||
    process.env.POSTGRES_URL?.trim() ||
    process.env.POSTGRES_URL_NON_POOLING?.trim();
  return url || undefined;
}

export function isExternalDatabaseConfigured(): boolean {
  return Boolean(resolveExternalDbUrl());
}

export function getDbEngineName(): string {
  if (resolveExternalDbUrl()) {
    return 'PostgreSQL (Managed Cloud Pool)';
  }
  return process.env.VERCEL
    ? 'PostgreSQL 19 (Serverless Demo PGlite)'
    : 'PostgreSQL 19 (Embedded Persistent PGlite)';
}

function buildPgPoolConfig(connectionString: string): pg.PoolConfig {
  if (process.env.DATABASE_SSL === 'false') {
    return { connectionString, ssl: false };
  }
  if (process.env.DATABASE_SSL === 'true') {
    return { connectionString, ssl: { rejectUnauthorized: false } };
  }

  try {
    const parsed = new URL(connectionString);
    const host = parsed.hostname.toLowerCase();
    const isLocalOrInternal =
      host === 'localhost' ||
      host === '127.0.0.1' ||
      !host.includes('.') ||
      connectionString.includes('sslmode=disable');

    return {
      connectionString,
      ssl: isLocalOrInternal ? false : { rejectUnauthorized: false },
    };
  } catch {
    return { connectionString };
  }
}

async function ensureRawEngine(): Promise<void> {
  const extUrl = resolveExternalDbUrl();
  if (extUrl) {
    if (!pgPool) {
      pgPool = new pg.Pool(buildPgPoolConfig(extUrl));
    }
  } else {
    if (!pgliteInstance) {
      try {
        fs.mkdirSync(path.dirname(DATA_DIR), { recursive: true });
        pgliteInstance = new PGlite(DATA_DIR);
        await pgliteInstance.waitReady;
      } catch {
        // Fallback to pure in-memory PGlite if serverless /tmp lock occurs
        pgliteInstance = new PGlite();
        await pgliteInstance.waitReady;
      }
    }
  }
}

export async function execMultiSql(sql: string): Promise<void> {
  await ensureRawEngine();
  if (pgPool) {
    await pgPool.query(sql);
  } else if (pgliteInstance) {
    await pgliteInstance.exec(sql);
  }
}

export async function query<T = Record<string, any>>(
  text: string,
  params: any[] = []
): Promise<QueryResult<T>> {
  await ensureRawEngine();
  if (pgPool) {
    const res = await pgPool.query(text, params);
    return { rows: res.rows as T[], rowCount: res.rowCount ?? res.rows.length };
  }
  if (!pgliteInstance) throw new Error('Database engine not initialized');
  const res = await pgliteInstance.query<T>(text, params);
  return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
}

export async function withRlsContext<T>(
  userId: string | null,
  primaryRole: string,
  fn: (q: typeof query) => Promise<T>
): Promise<T> {
  await ensureRawEngine();
  if (pgPool) {
    const client = await pgPool.connect();
    try {
      await client.query('BEGIN');
      await client.query(`SELECT set_config('app.current_user_id', $1, true)`, [userId || '']);
      await client.query(`SELECT set_config('app.current_user_role', $1, true)`, [primaryRole]);
      const scopedQuery: typeof query = async <R = Record<string, any>>(sql: string, p: any[] = []) => {
        const res = await client.query(sql, p);
        return { rows: res.rows as R[], rowCount: res.rowCount ?? res.rows.length };
      };
      const result = await fn(scopedQuery);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  if (!pgliteInstance) throw new Error('Database engine not initialized');
  return pgliteInstance.transaction(async (tx) => {
    await tx.query(`SELECT set_config('app.current_user_id', $1, true)`, [userId || '']);
    await tx.query(`SELECT set_config('app.current_user_role', $1, true)`, [primaryRole]);
    const scopedQuery: typeof query = async <R = Record<string, any>>(sql: string, p: any[] = []) => {
      const res = await tx.query<R>(sql, p);
      return { rows: res.rows, rowCount: res.affectedRows ?? res.rows.length };
    };
    return fn(scopedQuery);
  });
}

const SAFE_MIGRATIONS_SQL = `
ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_slug_check;
ALTER TABLE roles ADD COLUMN IF NOT EXISTS permission_tier TEXT NOT NULL DEFAULT 'creator';
ALTER TABLE roles ADD COLUMN IF NOT EXISTS is_system_role BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE roles ADD COLUMN IF NOT EXISTS created_at TIMESTAMPTZ NOT NULL DEFAULT NOW();
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS alt_phone_encrypted TEXT;
ALTER TABLE pods ADD COLUMN IF NOT EXISTS next_policy_audit_due_at TIMESTAMPTZ DEFAULT (NOW() + INTERVAL '90 days');
ALTER TABLE subscription_payments ALTER COLUMN amount_ngn SET DEFAULT 1000;
ALTER TABLE verification_records DROP CONSTRAINT IF EXISTS verification_records_method_check;
ALTER TABLE verification_records ADD CONSTRAINT verification_records_method_check
  CHECK (method IN ('YOUTUBE_OAUTH_API', 'YOUTUBE_PUBLIC_API', 'CENTRAL_SYSTEM_VERIFIED', 'SCREENSHOT_PROOF', 'ADMIN_OVERRIDE'));
ALTER TABLE member_status_history DROP CONSTRAINT IF EXISTS member_status_history_triggered_by_check;
ALTER TABLE member_status_history ADD CONSTRAINT member_status_history_triggered_by_check
  CHECK (triggered_by IN ('AUTOMATION_ENGINE', 'ADMIN', 'MODERATOR', 'FOUNDER', 'POD_LEADER_FLAG', 'LEAVE_OF_ABSENCE', 'AUTO_RECOVERY'));
`;

export async function initializeDatabase(): Promise<void> {
  if (initPromise) return initPromise;
  initPromise = (async () => {
    await ensureRawEngine();
    const schemaSql = fs.existsSync(SCHEMA_SQL_PATH)
      ? fs.readFileSync(SCHEMA_SQL_PATH, 'utf8')
      : SCHEMA_SQL;
    const rlsSql = fs.existsSync(RLS_SQL_PATH)
      ? fs.readFileSync(RLS_SQL_PATH, 'utf8')
      : RLS_SQL;
    await execMultiSql(schemaSql);
    await execMultiSql(SAFE_MIGRATIONS_SQL);
    await execMultiSql(rlsSql);
  })();
  return initPromise;
}

export async function closeDatabase(): Promise<void> {
  if (pgPool) {
    await pgPool.end();
    pgPool = null;
  }
  if (pgliteInstance) {
    await pgliteInstance.close();
    pgliteInstance = null;
  }
  initPromise = null;
}
