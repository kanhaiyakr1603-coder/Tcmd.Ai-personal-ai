import { sql } from 'drizzle-orm';
import { drizzle } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';
import * as schema from './schema.ts';

declare global {
  var _postgresPool: Pool | undefined;
}

export const createPool = () => {
  if (!global._postgresPool) {
    global._postgresPool = new Pool({
      host: process.env.SQL_HOST,
      user: process.env.SQL_USER,
      password: process.env.SQL_PASSWORD,
      database: process.env.SQL_DB_NAME,
      max: 10,
      connectionTimeoutMillis: 15000,
    });

    global._postgresPool.on('error', (err) => {
      console.error('Unexpected error on idle SQL pool client:', err);
    });
  }
  return global._postgresPool;
};

const pool = createPool();

export const db = drizzle(pool, { schema });

export type DbClient = typeof db;
export type DbTransaction = Parameters<Parameters<typeof db.transaction>[0]>[0];

/**
 * Executes a database unit of work inside a PostgreSQL transaction with
 * transaction-local `app.current_user_id` set so PostgreSQL Row-Level Security
 * (RLS) policies strictly enforce per-user data isolation at the DB engine level.
 */
export async function withUserDb<T>(userId: string, fn: (tx: DbTransaction) => Promise<T>): Promise<T> {
  if (!userId || typeof userId !== 'string') {
    throw new Error('Missing authenticated user scope for database transaction.');
  }
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT set_config('app.current_user_id', ${userId}, true)`);
    return fn(tx);
  });
}
