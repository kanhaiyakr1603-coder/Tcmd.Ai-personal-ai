import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export function handleIdlePoolError(
  err: unknown,
  logger: Pick<Console, 'warn' | 'error'> = console
): 'transient_recycled' | 'unexpected_error' {
  const detail =
    err instanceof Error
      ? err.message
      : typeof err === 'object' && err !== null && 'message' in err
        ? String((err as { message?: unknown }).message ?? 'Unknown SQL pool error')
        : String(err);

  if (isTransientPgConnectionError(err)) {
    // Cloud SQL Developer Edition scale-to-zero / proxy resets routinely close idle sockets.
    // pg.Pool has already evicted the dead client and will open a fresh connection on the next query.
    logger.warn(`Idle SQL pool connection recycled after server disconnect (${detail}).`);
    return 'transient_recycled';
  }

  logger.error(`Unexpected error on idle SQL pool client: ${detail}`);
  return 'unexpected_error';
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      idleTimeoutMillis: 5_000,
      connectionTimeoutMillis: 15_000,
      allowExitOnIdle: true,
    });

    global._postgresPool.on('error', (err) => {
      handleIdlePoolError(err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });

export type DbClient = typeof db;
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

const TRANSIENT_PG_CODES = new Set([
  '57P01', // admin_shutdown (Cloud SQL scale-to-zero / restart)
  '57P02', // crash_shutdown
  '57P03', // cannot_connect_now (database system is starting up)
  '08000', // connection_exception
  '08001', // sqlclient_unable_to_establish_sqlconnection
  '08003', // connection_does_not_exist
  '08006', // connection_failure
  '08P01', // protocol_violation on dropped socket
  'ECONNRESET',
  'EPIPE',
  'ETIMEDOUT',
  'ECONNREFUSED',
  'ENETUNREACH',
  'EHOSTUNREACH',
]);

// Never retry PostgreSQL authentication (28*), schema/syntax (42*), data (22*), or integrity constraint (23*) errors
const NON_RETRYABLE_PG_CLASS_RE = /^(22|23|28|42)[0-9A-Z]{3}$/;

const TRANSIENT_PG_MSG_RE =
  /connection terminated unexpectedly|connection terminated due to connection timeout|terminating connection due to|server closed the connection unexpectedly|socket hang up|client has encountered a connection error|broken pipe|read econnreset|cannot connect now|the database system is starting up|the database system is shutting down/i;

function hasNonRetryablePgCode(err: unknown, depth = 0): boolean {
  if (!err || depth > 5 || typeof err !== 'object') return false;
  const record = err as { code?: unknown; cause?: unknown; originalError?: unknown };
  if (typeof record.code === 'string' && NON_RETRYABLE_PG_CLASS_RE.test(record.code)) {
    return true;
  }
  if (record.cause && hasNonRetryablePgCode(record.cause, depth + 1)) return true;
  if (record.originalError && hasNonRetryablePgCode(record.originalError, depth + 1)) return true;
  return false;
}

/**
 * Unwraps DrizzleQueryError / nested cause chains to detect transient PostgreSQL
 * socket drops (such as Cloud SQL Developer Edition scale-to-zero reconnects).
 * Explicitly excludes authentication, schema, and constraint errors.
 */
export function isTransientPgConnectionError(err: unknown, depth = 0): boolean {
  if (!err || depth > 5) return false;
  if (depth === 0 && hasNonRetryablePgCode(err)) return false;
  if (typeof err === 'object') {
    const record = err as { code?: unknown; message?: unknown; cause?: unknown; originalError?: unknown };
    if (typeof record.code === 'string' && TRANSIENT_PG_CODES.has(record.code)) {
      return true;
    }
    if (typeof record.message === 'string' && TRANSIENT_PG_MSG_RE.test(record.message)) {
      return true;
    }
    if (record.cause && isTransientPgConnectionError(record.cause, depth + 1)) {
      return true;
    }
    if (record.originalError && isTransientPgConnectionError(record.originalError, depth + 1)) {
      return true;
    }
  }
  return false;
}

export interface DbRetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  jitterMs?: number;
  sleep?: (ms: number) => Promise<void>;
}

/**
 * Retries a PostgreSQL operation up to `maxRetries` times (default 2 retries = 3 total attempts)
 * with bounded exponential backoff + jitter (>= 500ms base) when a stale pooled socket is
 * terminated unexpectedly (e.g., Cloud SQL Developer Edition scale-to-zero wake-up).
 */
export async function withDbRetry<T>(
  operation: () => Promise<T>,
  maxRetriesOrOptions: number | DbRetryOptions = 2
): Promise<T> {
  const opts: DbRetryOptions =
    typeof maxRetriesOrOptions === 'number' ? { maxRetries: maxRetriesOrOptions } : maxRetriesOrOptions;
  const maxRetries = Math.min(Math.max(opts.maxRetries ?? 2, 0), 2);
  const baseDelayMs = opts.baseDelayMs ?? 500;
  const jitterMs = opts.jitterMs ?? 200;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));

  let attempt = 0;
  while (true) {
    try {
      return await operation();
    } catch (err) {
      if (attempt >= maxRetries || !isTransientPgConnectionError(err)) {
        throw err;
      }
      attempt += 1;
      const exponentialMs = baseDelayMs * Math.pow(2, attempt - 1);
      const jitter = jitterMs > 0 ? Math.floor(Math.random() * jitterMs) : 0;
      const delayMs = exponentialMs + jitter;
      console.warn(
        `Transient PostgreSQL connection error (retry ${attempt}/${maxRetries}), retrying in ${delayMs}ms...`
      );
      await sleep(delayMs);
    }
  }
}

/**
 * Executes a database unit of work inside a PostgreSQL transaction with
 * transaction-local `app.current_user_id` set so PostgreSQL Row-Level Security
 * (RLS) policies strictly enforce per-user data isolation at the DB engine level.
 */
export async function withUserDb<T>(userId: string, fn: (tx: DbTransaction) => Promise<T>): Promise<T> {
  if (!userId || typeof userId !== 'string') {
    throw new Error('Missing authenticated user scope for database transaction.');
  }
  return withDbRetry(() =>
    db.transaction(async (tx) => {
      await tx.execute(sql`SELECT set_config('app.current_user_id', ${userId}, true)`);
      return fn(tx);
    })
  );
}
