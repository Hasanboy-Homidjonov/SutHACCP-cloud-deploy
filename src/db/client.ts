import path from 'path';
import fs from 'fs';
import { Pool, type PoolClient, type QueryResult, type QueryResultRow } from 'pg';
import { PGlite } from '@electric-sql/pglite';

export interface DbClient {
  query<T extends QueryResultRow = QueryResultRow>(
    text: string,
    params?: unknown[]
  ): Promise<QueryResult<T>>;
}

export interface DbPoolStats {
  mode: 'postgres' | 'pglite';
  totalCount: number;
  idleCount: number;
  waitingCount: number;
}

type GlobalDbState = {
  pool?: Pool;
  pglite?: PGlite;
  pgliteInitPromise?: Promise<PGlite>;
  txQueue: Promise<unknown>;
};

const globalForDb = globalThis as unknown as { __haccpDb?: GlobalDbState };
if (!globalForDb.__haccpDb) {
  globalForDb.__haccpDb = { txQueue: Promise.resolve() };
}

function getDbMode(): 'postgres' | 'pglite' {
  const explicit = process.env.DATABASE_MODE?.toLowerCase();
  if (explicit === 'postgres' && process.env.DATABASE_URL) return 'postgres';
  if (explicit === 'pglite') return 'pglite';
  if (process.env.DATABASE_URL && process.env.DATABASE_URL.startsWith('postgres')) {
    return 'postgres';
  }
  return 'pglite';
}

function getPool(): Pool {
  const state = globalForDb.__haccpDb!;
  if (!state.pool) {
    const max = Math.min(Math.max(Number(process.env.PG_POOL_MAX || 15), 2), 50);
    const idleTimeoutMillis = Number(process.env.PG_IDLE_TIMEOUT_MS || 30000);
    const connStr = process.env.DATABASE_URL || '';
    const sslEnv = process.env.DATABASE_SSL?.toLowerCase();
    const needsSsl =
      sslEnv === 'true' ||
      (sslEnv !== 'false' &&
        (connStr.includes('sslmode=require') ||
          connStr.includes('.neon.tech') ||
          connStr.includes('.render.com') ||
          connStr.includes('.supabase.co')));
    state.pool = new Pool({
      connectionString: connStr,
      max,
      idleTimeoutMillis,
      connectionTimeoutMillis: 10000,
      ...(needsSsl ? { ssl: { rejectUnauthorized: false } } : {}),
    });
  }
  return state.pool;
}

async function getPglite(): Promise<PGlite> {
  const state = globalForDb.__haccpDb!;
  if (state.pglite) return state.pglite;
  if (!state.pgliteInitPromise) {
    state.pgliteInitPromise = (async () => {
      const dataDir = path.resolve(process.cwd(), process.env.PGLITE_DATA_DIR || '.data/pgdata');
      fs.mkdirSync(path.dirname(dataDir), { recursive: true });
      const instance = new PGlite(dataDir);
      await instance.waitReady;
      state.pglite = instance;
      return instance;
    })();
  }
  return state.pgliteInitPromise;
}

/**
 * Strip `CREATE EXTENSION IF NOT EXISTS pgcrypto;` when running under PGlite
 * since PGlite has `gen_random_uuid()` built-in in PostgreSQL 16+ core.
 */
export function adaptSqlForMode(sql: string, mode: 'postgres' | 'pglite'): string {
  if (mode === 'pglite') {
    return sql.replace(/CREATE\s+EXTENSION\s+IF\s+NOT\s+EXISTS\s+pgcrypto\s*;/gi, '');
  }
  return sql;
}

export async function dbQuery<T extends QueryResultRow = QueryResultRow>(
  text: string,
  params: unknown[] = []
): Promise<QueryResult<T>> {
  const mode = getDbMode();
  if (mode === 'postgres') {
    const pool = getPool();
    return pool.query<T>(text, params);
  }
  const pglite = await getPglite();
  const res = await pglite.query<T>(text, params);
  return {
    rows: res.rows,
    rowCount: res.affectedRows ?? res.rows.length,
    command: '',
    oid: 0,
    fields: [],
  } as QueryResult<T>;
}

export async function dbExecRaw(sql: string): Promise<void> {
  const mode = getDbMode();
  const adapted = adaptSqlForMode(sql, mode);
  if (mode === 'postgres') {
    const pool = getPool();
    await pool.query(adapted);
    return;
  }
  const pglite = await getPglite();
  await pglite.exec(adapted);
}

/**
 * Execute multiple queries inside a single ACID PostgreSQL transaction.
 */
export async function withTransaction<T>(
  fn: (client: DbClient) => Promise<T>
): Promise<T> {
  const mode = getDbMode();
  if (mode === 'postgres') {
    const pool = getPool();
    const client: PoolClient = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await fn(client);
      await client.query('COMMIT');
      return result;
    } catch (err) {
      await client.query('ROLLBACK').catch(() => undefined);
      throw err;
    } finally {
      client.release();
    }
  }

  // PGlite uses a single embedded connection; serialize transactions cleanly via queue.
  const state = globalForDb.__haccpDb!;
  const run = async (): Promise<T> => {
    const pglite = await getPglite();
    return pglite.transaction(async (tx) => {
      const wrapped: DbClient = {
        async query<R extends QueryResultRow = QueryResultRow>(text: string, params: unknown[] = []) {
          const res = await tx.query<R>(text, params);
          return {
            rows: res.rows,
            rowCount: res.affectedRows ?? res.rows.length,
            command: '',
            oid: 0,
            fields: [],
          } as QueryResult<R>;
        },
      };
      return fn(wrapped);
    });
  };

  const next = state.txQueue.then(run, run);
  state.txQueue = next.catch(() => undefined);
  return next;
}

export function getDbStats(): DbPoolStats {
  const mode = getDbMode();
  if (mode === 'postgres') {
    const state = globalForDb.__haccpDb!;
    const pool = state.pool;
    return {
      mode,
      totalCount: pool?.totalCount ?? 0,
      idleCount: pool?.idleCount ?? 0,
      waitingCount: pool?.waitingCount ?? 0,
    };
  }
  return {
    mode,
    totalCount: 1,
    idleCount: 1,
    waitingCount: 0,
  };
}

export async function closeDb(): Promise<void> {
  const state = globalForDb.__haccpDb!;
  if (state.pool) {
    await state.pool.end();
    state.pool = undefined;
  }
  if (state.pglite) {
    await state.pglite.close();
    state.pglite = undefined;
    state.pgliteInitPromise = undefined;
  }
}
