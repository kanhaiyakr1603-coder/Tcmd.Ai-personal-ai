import test from 'node:test';
import assert from 'node:assert/strict';
import { handleIdlePoolError, isTransientPgConnectionError, withDbRetry } from './index';

test('isTransientPgConnectionError detects nested DrizzleQueryError with unexpected socket termination', () => {
  const drizzleWrapped = {
    name: 'DrizzleQueryError',
    message: 'Failed query: select "id", "email" from "users" where "users"."email" = $1 limit $2',
    cause: new Error('Connection terminated unexpectedly'),
  };
  assert.equal(isTransientPgConnectionError(drizzleWrapped), true);

  const deepNested = {
    message: 'Could not complete Google Sign-In.',
    cause: drizzleWrapped,
  };
  assert.equal(isTransientPgConnectionError(deepNested), true);

  // Cloud SQL scale-to-zero / admin shutdown / starting up codes
  assert.equal(isTransientPgConnectionError({ code: '57P01', message: 'terminating connection' }), true);
  assert.equal(isTransientPgConnectionError({ code: '57P03', message: 'the database system is starting up' }), true);
  assert.equal(isTransientPgConnectionError({ code: '08006', message: 'connection failure' }), true);
  assert.equal(isTransientPgConnectionError({ code: 'ECONNRESET', message: 'read ECONNRESET' }), true);
});

test('isTransientPgConnectionError never retries authentication, schema, data, or constraint errors', () => {
  assert.equal(isTransientPgConnectionError({ code: '28P01', message: 'password authentication failed' }), false);
  assert.equal(isTransientPgConnectionError({ code: '42P01', message: 'relation "users" does not exist' }), false);
  assert.equal(isTransientPgConnectionError({ code: '42703', message: 'column does not exist' }), false);
  assert.equal(isTransientPgConnectionError({ code: '23505', message: 'duplicate key value violates unique constraint' }), false);
  assert.equal(isTransientPgConnectionError({ code: '22P02', message: 'invalid input syntax' }), false);
  assert.equal(isTransientPgConnectionError(new Error('Validation error')), false);
  assert.equal(isTransientPgConnectionError(null), false);
});

test('withDbRetry recovers from transient Cloud SQL disconnect with bounded exponential backoff >= 500ms', async () => {
  const delays: number[] = [];
  let attempts = 0;

  const result = await withDbRetry(
    async () => {
      attempts += 1;
      if (attempts < 3) {
        const err = new Error('Failed query: select * from users') as Error & { cause?: unknown };
        err.cause = new Error('Connection terminated unexpectedly');
        throw err;
      }
      return { ok: true, id: 'user_123' };
    },
    {
      maxRetries: 2,
      baseDelayMs: 500,
      jitterMs: 200,
      sleep: async (ms) => {
        delays.push(ms);
      },
    }
  );

  assert.deepEqual(result, { ok: true, id: 'user_123' });
  assert.equal(attempts, 3);
  assert.equal(delays.length, 2);
  assert.ok(delays[0] >= 500 && delays[0] < 700, `First retry delay ${delays[0]}ms should be in [500, 700)`);
  assert.ok(delays[1] >= 1000 && delays[1] < 1200, `Second retry delay ${delays[1]}ms should be in [1000, 1200)`);
});

test('withDbRetry does not retry non-transient errors and caps total attempts at 3', async () => {
  let authAttempts = 0;
  await assert.rejects(
    () =>
      withDbRetry(
        async () => {
          authAttempts += 1;
          const err = new Error('password authentication failed') as Error & { code?: string };
          err.code = '28P01';
          throw err;
        },
        { maxRetries: 2, baseDelayMs: 500, jitterMs: 0, sleep: async () => undefined }
      ),
    /password authentication failed/
  );
  assert.equal(authAttempts, 1);

  let transientAttempts = 0;
  await assert.rejects(
    () =>
      withDbRetry(
        async () => {
          transientAttempts += 1;
          throw new Error('Connection terminated unexpectedly');
        },
        { maxRetries: 5, baseDelayMs: 500, jitterMs: 0, sleep: async () => undefined }
      ),
    /Connection terminated unexpectedly/
  );
  // Capped at maxRetries=2 (3 total attempts) to prevent proxy flooding
  assert.equal(transientAttempts, 3);
});

test('handleIdlePoolError recycles transient scale-to-zero disconnects as warnings and logs non-transient errors', () => {
  const warns: string[] = [];
  const errors: string[] = [];
  const mockLogger = {
    warn: (msg: string) => warns.push(msg),
    error: (msg: string) => errors.push(msg),
  };

  const idleDrop = new Error('Connection terminated unexpectedly');
  assert.equal(handleIdlePoolError(idleDrop, mockLogger), 'transient_recycled');
  assert.equal(warns.length, 1);
  assert.equal(errors.length, 0);

  const authErr = Object.assign(new Error('password authentication failed'), { code: '28P01' });
  assert.equal(handleIdlePoolError(authErr, mockLogger), 'unexpected_error');
  assert.equal(errors.length, 1);
  assert.match(errors[0], /password authentication failed/);
});
