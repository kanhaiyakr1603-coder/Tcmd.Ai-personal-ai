import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import type express from 'express';
import {
  AccountLinkingRequiredError,
  AccountNotFoundError,
  generateOpaqueToken,
  generateShortCode,
  hashPassword,
  hashToken,
  isSameHostOrigin,
  isValidEmail,
  normalizeEmail,
  parseCookies,
  parseDeviceLabel,
  validatePasswordStrength,
  verifyCsrfForMutatingRequest,
  verifyPassword,
} from './auth';
import {
  checkHibpCompromisedPassword,
  validatePasswordPolicySync,
  validatePasswordStrengthAndBreach,
} from './passwordPolicy';
import {
  buildOtpAuthUri,
  consumeRecoveryCode,
  decryptMfaSecret,
  encryptMfaSecret,
  generateRecoveryCodes,
  generateTotpCode,
  generateTotpSecret,
  hashRecoveryCode,
  verifyTotpCode,
} from './totp';
import { AuthFailureThrottle, SlidingWindowRateLimiter, TtlCache } from './cache';
import { createInitialState } from '../src/data/seedData';
import { mergeWorkspacesSafely } from '../src/utils/syncMerger';

test('password hashing uses salted scrypt and verifies securely', async () => {
  const hash1 = await hashPassword('Amber Falcon Orbit Compass');
  const hash2 = await hashPassword('Amber Falcon Orbit Compass');
  assert.notEqual(hash1, hash2, 'Same password must produce distinct salted hashes');
  assert.ok(hash1.includes(':'), 'Hash format must include salt separator');
  assert.equal(await verifyPassword('Amber Falcon Orbit Compass', hash1), true);
  assert.equal(await verifyPassword('Wrong Passphrase 2026', hash1), false);
  assert.equal(await verifyPassword('Amber Falcon Orbit Compass', null), false);
});

test('AccountNotFoundError and AccountLinkingRequiredError expose expected HTTP statuses and codes', () => {
  const notFound = new AccountNotFoundError();
  assert.equal(notFound.statusCode, 401);
  assert.equal(notFound.code, 'ACCOUNT_NOT_FOUND');
  assert.equal(notFound.message, 'No account found. Please sign up first.');

  const linkRequired = new AccountLinkingRequiredError('Conflict');
  assert.equal(linkRequired.statusCode, 409);
  assert.equal(linkRequired.message, 'Conflict');
});

test('NIST 12+ character passphrase policy rejects short, weak, and breached passwords while allowing passphrases', () => {
  assert.equal(normalizeEmail('  Alice@Example.COM '), 'alice@example.com');
  assert.equal(isValidEmail('alice@example.com'), true);
  assert.equal(isValidEmail('invalid-email'), false);

  // Too short (< 12 chars)
  assert.equal(validatePasswordStrength('short1').valid, false);
  assert.equal(validatePasswordStrength('SecurePass1').valid, false);

  // Known weak / sequential / repeated / local breach list
  assert.equal(validatePasswordPolicySync('123456789012').valid, false);
  assert.equal(validatePasswordPolicySync('aaaaaaaaaaaa').valid, false);
  assert.equal(validatePasswordPolicySync('password1234').valid, false);
  assert.equal(validatePasswordPolicySync('qwerty123456').valid, false);

  // Matches user email local-part
  assert.equal(validatePasswordPolicySync('aaravsharma12', { email: 'aaravsharma12@example.com' }).valid, false);

  // Strong 12+ character passphrase with spaces (no arbitrary symbol/uppercase required!)
  assert.equal(validatePasswordPolicySync('amber falcon orbit compass').valid, true);
  assert.equal(validatePasswordStrength('copper-river-lantern-49').valid, true);
});

test('HIBP k-anonymity breach checker detects breached passwords without sending full hash and fails safely', async () => {
  const samplePassword = 'unique-mock-breached-passphrase';
  const sha1 = crypto.createHash('sha1').update(samplePassword, 'utf8').digest('hex').toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);

  let requestedUrl = '';
  const mockFetch = (async (input: string | URL | Request) => {
    requestedUrl = String(input);
    return new Response(`${suffix}:421\r\n00000000000000000000000000000000000:1\r\n`, { status: 200 });
  }) as typeof fetch;

  const hit = await checkHibpCompromisedPassword(samplePassword, mockFetch);
  assert.equal(requestedUrl, `https://api.pwnedpasswords.com/range/${prefix}`);
  assert.ok(!requestedUrl.includes(suffix), 'Must never transmit the full SHA-1 hash');
  assert.equal(hit.compromised, true);
  assert.equal(hit.count, 421);
  assert.equal(hit.checked, true);

  // Network failure should fail safely without crashing or exposing the password
  const failingFetch = (async () => {
    throw new Error('offline');
  }) as typeof fetch;
  const fallback = await checkHibpCompromisedPassword('velvet-mountain-telescope-77', failingFetch);
  assert.equal(fallback.compromised, false);
  assert.equal(fallback.checked, false);

  // Local breach check blocks immediately even if network check is skipped
  const localBlock = await validatePasswordStrengthAndBreach('password123456', { skipNetworkHibp: true });
  assert.equal(localBlock.valid, false);
  assert.equal(localBlock.compromised, true);
});

test('RFC 6238 TOTP generation, verification, AES-256-GCM encryption, and single-use recovery codes work end-to-end', () => {
  const secret = generateTotpSecret();
  assert.ok(secret.length >= 24);

  const nowMs = 1_760_000_000_000;
  const code = generateTotpCode(secret, nowMs);
  assert.match(code, /^\d{6}$/);
  assert.equal(verifyTotpCode(secret, code, nowMs), true);
  assert.equal(verifyTotpCode(secret, code, nowMs + 29_000), true, 'Allows ±1 step clock drift');
  assert.equal(verifyTotpCode(secret, '000000', nowMs), code === '000000');

  const uri = buildOtpAuthUri('student@example.com', secret, 'Tcmd.A');
  assert.ok(uri.startsWith('otpauth://totp/'));
  assert.ok(uri.includes(`secret=${secret}`));
  assert.ok(uri.includes('issuer=Tcmd.A'));

  const encrypted = encryptMfaSecret(secret);
  assert.notEqual(encrypted, secret);
  assert.equal(decryptMfaSecret(encrypted), secret);

  const userId = 'user-test-123';
  const plaintextCodes = generateRecoveryCodes(8);
  assert.equal(plaintextCodes.length, 8);
  const hashedCodes = plaintextCodes.map((c) => hashRecoveryCode(userId, c));

  const firstUse = consumeRecoveryCode(userId, plaintextCodes[0], hashedCodes);
  assert.equal(firstUse.matched, true);
  assert.equal(firstUse.remainingHashes.length, 7);

  // Replay of the exact same recovery code must fail
  const replay = consumeRecoveryCode(userId, plaintextCodes[0], firstUse.remainingHashes);
  assert.equal(replay.matched, false);
  assert.equal(replay.remainingHashes.length, 7);
});

test('CSRF validation enforces exact Origin host match and double-submit token', () => {
  assert.equal(isSameHostOrigin('https://sonal.example.com', 'sonal.example.com'), true);
  assert.equal(isSameHostOrigin('https://sonal.example.com.evil.com', 'sonal.example.com'), false);
  assert.equal(isSameHostOrigin('https://evil-sonal.example.com', 'sonal.example.com'), false);

  const makeReq = (headers: Record<string, string>) =>
    ({
      headers,
      header(name: string) {
        return headers[name.toLowerCase()];
      },
    }) as unknown as express.Request;

  const validToken = generateOpaqueToken(16);
  assert.equal(
    verifyCsrfForMutatingRequest(
      makeReq({
        host: 'localhost:3000',
        origin: 'http://localhost:3000',
        cookie: `sonal_session=abc; sonal_csrf=${validToken}`,
        'x-csrf-token': validToken,
      })
    ).ok,
    true
  );

  // Missing X-CSRF-Token header when session cookie is present must fail
  assert.equal(
    verifyCsrfForMutatingRequest(
      makeReq({
        host: 'localhost:3000',
        origin: 'http://localhost:3000',
        cookie: `sonal_session=abc; sonal_csrf=${validToken}`,
      })
    ).ok,
    false
  );

  // Cross-origin request must fail even if token matches
  assert.equal(
    verifyCsrfForMutatingRequest(
      makeReq({
        host: 'localhost:3000',
        origin: 'https://evil.example',
        cookie: `sonal_session=abc; sonal_csrf=${validToken}`,
        'x-csrf-token': validToken,
      })
    ).ok,
    false
  );
});

test('AuthFailureThrottle enforces progressive delays, temporary lockout at 5 attempts, and expires without permanent lock', () => {
  const throttle = new AuthFailureThrottle();
  const cfg = {
    maxAttempts: 5,
    windowMs: 15 * 60 * 1000,
    baseLockoutMs: 5 * 60 * 1000,
    maxLockoutMs: 15 * 60 * 1000,
  };

  const key = '127.0.0.1:test@example.com';
  const t = 1_000_000;
  assert.equal(throttle.checkBeforeAttempt(key, cfg, t).allowed, true);

  const f1 = throttle.recordFailure(key, cfg, t);
  assert.equal(f1.locked, false);
  assert.equal(f1.delayMs, 0);

  throttle.recordFailure(key, cfg, t + 1000);
  const pre3 = throttle.checkBeforeAttempt(key, cfg, t + 1500);
  assert.equal(pre3.allowed, true);
  assert.ok(pre3.delayMs >= 400, 'Progressive delay activates on repeated failures');

  throttle.recordFailure(key, cfg, t + 2000);
  throttle.recordFailure(key, cfg, t + 3000);
  const f5 = throttle.recordFailure(key, cfg, t + 4000);
  assert.equal(f5.locked, true, '5th failed login triggers temporary lockout');
  assert.ok(f5.retryAfterSec >= 299);

  // Blocked during lockout
  assert.equal(throttle.checkBeforeAttempt(key, cfg, t + 60_000).allowed, false);

  // Automatically unlocks after temporary lockout expires (no permanent DoS)
  assert.equal(throttle.checkBeforeAttempt(key, cfg, t + 4000 + 5 * 60 * 1000 + 1000).allowed, true);

  // Clearing on successful login/password reset immediately restores access
  throttle.recordFailure(key, cfg, t + 4000 + 5 * 60 * 1000 + 2000);
  throttle.clearAccountLockouts('test@example.com');
  assert.equal(throttle.checkBeforeAttempt(key, cfg, t + 4000 + 5 * 60 * 1000 + 3000).allowed, true);
});

test('opaque tokens, short codes, SHA-256 hashing, cookies, and device labels work reliably', () => {
  const token = generateOpaqueToken(32);
  assert.equal(token.length, 64);
  const digest = hashToken(token);
  assert.equal(digest.length, 64);
  assert.notEqual(digest, token);

  const code = generateShortCode();
  assert.match(code, /^\d{6}$/);

  const parsed = parseCookies('foo=bar; sonal_session=abc%3D123; theme=dark');
  assert.equal(parsed.foo, 'bar');
  assert.equal(parsed.sonal_session, 'abc=123');

  assert.match(
    parseDeviceLabel('Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 Safari/604.1'),
    /Safari on iOS \(Mobile\)/
  );
  assert.match(
    parseDeviceLabel('Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 Chrome/120.0.0.0 Safari/537.36'),
    /Chrome on Linux \(Desktop\)/
  );
});

test('TtlCache expires entries and supports prefix invalidation', () => {
  const cache = new TtlCache<string>(10);
  cache.set('ws:user1', 'snap1', 1000, 100);
  assert.equal(cache.get('ws:user1', 500), 'snap1');
  assert.equal(cache.get('ws:user1', 1200), undefined);

  cache.set('sess:a', '1', 5000, 100);
  cache.set('sess:b', '2', 5000, 100);
  cache.deleteByPrefix('sess:');
  assert.equal(cache.size(), 0);
});

test('SlidingWindowRateLimiter enforces max attempts and recovers after window', () => {
  const limiter = new SlidingWindowRateLimiter();
  assert.equal(limiter.check('ip:1', 2, 1000, 100).allowed, true);
  assert.equal(limiter.check('ip:1', 2, 1000, 200).allowed, true);
  const blocked = limiter.check('ip:1', 2, 1000, 300);
  assert.equal(blocked.allowed, false);
  assert.ok(blocked.retryAfterSec >= 1);
  assert.equal(limiter.check('ip:1', 2, 1000, 1200).allowed, true);
});

test('mergeWorkspacesSafely preserves tasks and history from both devices without duplicates', () => {
  const base = createInitialState();
  const deviceA = {
    ...base,
    tasks: [
      {
        ...base.tasks[0],
        id: 'task-device-a',
        name: 'Task added on Mobile',
      },
      ...base.tasks,
    ],
    auditLogs: [
      {
        id: 'audit-a',
        entityType: 'task',
        entityId: 'task-device-a',
        field: 'created',
        previousValue: 'none',
        newValue: 'Task added on Mobile',
        changeSource: 'user_ui' as const,
        summary: 'Created on mobile',
        timestamp: '2026-11-26T10:00:00.000Z',
      },
      ...base.auditLogs,
    ],
  };

  const deviceB = {
    ...base,
    tasks: [
      {
        ...base.tasks[0],
        id: 'task-device-b',
        name: 'Task added on Desktop',
      },
      ...base.tasks,
    ],
    auditLogs: [
      {
        id: 'audit-b',
        entityType: 'task',
        entityId: 'task-device-b',
        field: 'created',
        previousValue: 'none',
        newValue: 'Task added on Desktop',
        changeSource: 'user_ui' as const,
        summary: 'Created on desktop',
        timestamp: '2026-11-26T10:05:00.000Z',
      },
      ...base.auditLogs,
    ],
  };

  const merged = mergeWorkspacesSafely(deviceA, deviceB);
  const taskIds = merged.tasks.map((t) => t.id);
  assert.ok(taskIds.includes('task-device-a'), 'Mobile task preserved');
  assert.ok(taskIds.includes('task-device-b'), 'Desktop task preserved');
  assert.equal(new Set(taskIds).size, taskIds.length, 'No duplicate tasks');

  const auditIds = merged.auditLogs.map((a) => a.id);
  assert.ok(auditIds.includes('audit-a'));
  assert.ok(auditIds.includes('audit-b'));
  assert.equal(new Set(auditIds).size, auditIds.length, 'No duplicate audit logs');
});
