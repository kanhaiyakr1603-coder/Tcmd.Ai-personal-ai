import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import { and, desc, eq, gt, isNull, ne } from 'drizzle-orm';
import { db, withDbRetry } from '../src/db/index.ts';
import { authTokens, securityAuditLogs, userSessions, users } from '../src/db/schema.ts';
import { adminAuth } from '../src/lib/firebase-admin.ts';
import { sessionCache } from './cache.ts';
import { validatePasswordPolicySync } from './passwordPolicy.ts';

export class AccountLinkingRequiredError extends Error {
  readonly statusCode = 409;
  constructor(message: string) {
    super(message);
    this.name = 'AccountLinkingRequiredError';
  }
}

export class AccountNotFoundError extends Error {
  readonly statusCode = 401;
  readonly code = 'ACCOUNT_NOT_FOUND';
  constructor(message = 'No account found. Please sign up first.') {
    super(message);
    this.name = 'AccountNotFoundError';
  }
}

export const SESSION_COOKIE_NAME = 'sonal_session';
export const CSRF_COOKIE_NAME = 'sonal_csrf';
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 30; // 30 days
const SESSION_RENEW_THRESHOLD_MS = 1000 * 60 * 60 * 24 * 15; // renew cookie when <15 days remain
const EMAIL_VERIFY_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const PASSWORD_RESET_TTL_MS = 1000 * 60 * 30; // 30 minutes
const MFA_CHALLENGE_TTL_MS = 1000 * 60 * 5; // 5 minutes

// Precomputed dummy scrypt hash used when a login email does not exist so timing matches real lookups
const DUMMY_PASSWORD_HASH =
  '0123456789abcdef0123456789abcdef:' +
  crypto.scryptSync('sonal-timing-equalizer-placeholder-passphrase', '0123456789abcdef0123456789abcdef', 64).toString('hex');

export type UserRole = 'user' | 'admin';

export interface AuthenticatedUser {
  id: string;
  email: string;
  displayName: string;
  studentGoal: string;
  role: UserRole;
  emailVerified: boolean;
  mfaEnabled: boolean;
  authProvider: string;
  sessionId: string | null;
}

export interface AuthRequest extends Request {
  authUser?: AuthenticatedUser;
}

// ---------- Pure Cryptographic & Validation Helpers (Unit-Testable) ----------

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function isValidEmail(email: string): boolean {
  const normalized = normalizeEmail(email);
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(normalized) && normalized.length <= 254;
}

export function validatePasswordStrength(password: string, context?: { email?: string }): { valid: boolean; reason?: string } {
  const res = validatePasswordPolicySync(password, context);
  return { valid: res.valid, reason: res.reason };
}

export function hashPassword(password: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const salt = crypto.randomBytes(16).toString('hex');
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) return reject(err);
      resolve(`${salt}:${derivedKey.toString('hex')}`);
    });
  });
}

export function verifyPassword(password: string, storedHash: string | null | undefined): Promise<boolean> {
  return new Promise((resolve) => {
    const targetHash = storedHash && storedHash.includes(':') ? storedHash : DUMMY_PASSWORD_HASH;
    const isDummy = !storedHash || !storedHash.includes(':');
    const [salt, keyHex] = targetHash.split(':');
    if (!salt || !keyHex) {
      resolve(false);
      return;
    }
    crypto.scrypt(password, salt, 64, (err, derivedKey) => {
      if (err) {
        resolve(false);
        return;
      }
      const keyBuf = Buffer.from(keyHex, 'hex');
      if (keyBuf.length !== derivedKey.length) {
        resolve(false);
        return;
      }
      const matches = crypto.timingSafeEqual(keyBuf, derivedKey);
      resolve(isDummy ? false : matches);
    });
  });
}

export function generateOpaqueToken(byteLength = 32): string {
  return crypto.randomBytes(byteLength).toString('hex');
}

export function generateShortCode(): string {
  const num = crypto.randomInt(100000, 999999);
  return String(num);
}

export function hashToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function timingSafeStringEqual(a: string, b: string): boolean {
  if (!a || !b) return false;
  const bufA = Buffer.from(a, 'utf8');
  const bufB = Buffer.from(b, 'utf8');
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function parseDeviceLabel(userAgent: string): string {
  const ua = userAgent || '';
  const isMobile = /Android|iPhone|iPad|iPod|Mobile/i.test(ua);
  const os = /iPhone|iPad|iPod/i.test(ua)
    ? 'iOS'
    : /Android/i.test(ua)
      ? 'Android'
      : /Mac OS X/i.test(ua)
        ? 'macOS'
        : /Windows/i.test(ua)
          ? 'Windows'
          : /Linux/i.test(ua)
            ? 'Linux'
            : 'Device';
  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : 'Web Client';
  return `${browser} on ${os}${isMobile ? ' (Mobile)' : ' (Desktop)'}`;
}

export function parseCookies(cookieHeader: string | undefined): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    if (key) {
      try {
        result[key] = decodeURIComponent(val);
      } catch {
        result[key] = val;
      }
    }
  }
  return result;
}

export function getClientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string' && fwd.length > 0) {
    return fwd.split(',')[0].trim();
  }
  return req.ip || 'unknown';
}

export function isSameHostOrigin(originHeader: string | undefined, expectedHost: string | undefined): boolean {
  if (!originHeader) return true; // Non-CORS / same-origin requests may omit Origin
  if (!expectedHost) return false;
  try {
    const parsed = new URL(originHeader);
    return parsed.host.toLowerCase() === expectedHost.split(',')[0].trim().toLowerCase();
  } catch {
    return false;
  }
}

export function getExpectedHost(req: Request): string {
  return String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
}

// ---------- Secure Cookie & CSRF Helpers ----------

export function isHttpsRequest(req: Request): boolean {
  if (req.secure) return true;
  const proto = String(req.headers['x-forwarded-proto'] || '').toLowerCase();
  if (proto.includes('https')) return true;
  const forwarded = String(req.headers.forwarded || '').toLowerCase();
  if (forwarded.includes('proto=https')) return true;
  const origin = String(req.headers.origin || '').toLowerCase();
  if (origin.startsWith('https://')) return true;
  const referer = String(req.headers.referer || '').toLowerCase();
  if (referer.startsWith('https://')) return true;
  const host = getExpectedHost(req).toLowerCase();
  const isLocalHost =
    !host ||
    host.startsWith('localhost') ||
    host.startsWith('127.0.0.1') ||
    host.startsWith('[::1]');
  if (!isLocalHost && (process.env.APP_URL || '').trim().toLowerCase().startsWith('https://')) {
    return true;
  }
  return false;
}

function appendSetCookie(res: Response, cookieValue: string): void {
  const existing = res.getHeader('Set-Cookie');
  if (!existing) {
    res.setHeader('Set-Cookie', [cookieValue]);
    return;
  }
  if (Array.isArray(existing)) {
    res.setHeader('Set-Cookie', [...existing.map(String), cookieValue]);
    return;
  }
  res.setHeader('Set-Cookie', [String(existing), cookieValue]);
}

export function setSessionCookie(req: Request, res: Response, rawToken: string, rememberMe = true): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const secure = isHttpsRequest(req);
  const parts = [
    `${SESSION_COOKIE_NAME}=${encodeURIComponent(rawToken)}`,
    'Path=/',
    'HttpOnly',
  ];
  if (rememberMe) {
    parts.push(`Max-Age=${maxAgeSec}`);
  }
  if (secure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  appendSetCookie(res, parts.join('; '));
}

export function clearSessionCookie(req: Request, res: Response): void {
  const secure = isHttpsRequest(req);
  const parts = [`${SESSION_COOKIE_NAME}=`, 'Path=/', 'HttpOnly', 'Max-Age=0'];
  if (secure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  appendSetCookie(res, parts.join('; '));
}

export function setCsrfCookie(req: Request, res: Response, csrfToken: string): void {
  const maxAgeSec = Math.floor(SESSION_TTL_MS / 1000);
  const secure = isHttpsRequest(req);
  const parts = [
    `${CSRF_COOKIE_NAME}=${encodeURIComponent(csrfToken)}`,
    'Path=/',
    `Max-Age=${maxAgeSec}`,
  ];
  if (secure) {
    parts.push('SameSite=None', 'Secure', 'Partitioned');
  } else {
    parts.push('SameSite=Lax');
  }
  appendSetCookie(res, parts.join('; '));
}

export function ensureCsrfCookie(req: Request, res: Response): string {
  const cookies = parseCookies(req.headers.cookie);
  const existing = cookies[CSRF_COOKIE_NAME];
  if (existing && /^[a-f0-9]{64}$/i.test(existing)) {
    return existing;
  }
  const fresh = generateOpaqueToken(32);
  setCsrfCookie(req, res, fresh);
  return fresh;
}

function isOriginAllowedForCsrf(
  originOrReferer: string,
  expectedHost: string,
  allowedOrigins?: Set<string>
): boolean {
  if (isSameHostOrigin(originOrReferer, expectedHost)) return true;
  if (allowedOrigins && allowedOrigins.size > 0) {
    try {
      const parsed = new URL(originOrReferer);
      if (allowedOrigins.has(parsed.origin.toLowerCase())) return true;
    } catch {
      return false;
    }
  }
  return false;
}

export function verifyCsrfForMutatingRequest(
  req: Request,
  allowedOrigins?: Set<string>
): { ok: boolean; reason?: string } {
  const expectedHost = getExpectedHost(req);
  const origin = typeof req.headers.origin === 'string' ? req.headers.origin : undefined;
  const referer = typeof req.headers.referer === 'string' ? req.headers.referer : undefined;

  if (origin && !isOriginAllowedForCsrf(origin, expectedHost, allowedOrigins)) {
    return { ok: false, reason: 'Cross-origin request blocked by CSRF origin policy.' };
  }
  if (!origin && referer && !isOriginAllowedForCsrf(referer, expectedHost, allowedOrigins)) {
    return { ok: false, reason: 'Cross-origin referer blocked by CSRF policy.' };
  }

  const cookies = parseCookies(req.headers.cookie);
  const cookieCsrf = cookies[CSRF_COOKIE_NAME] || '';
  const headerCsrf = String(req.headers['x-csrf-token'] || '');
  const requestedWith = String(req.headers['x-requested-with'] || '');

  // Double-submit cookie verification (preferred primary check)
  if (cookieCsrf && headerCsrf && timingSafeStringEqual(cookieCsrf, headerCsrf)) {
    return { ok: true };
  }

  // If CSRF cookie is set, a missing or mismatched X-CSRF-Token header MUST be rejected
  if (cookieCsrf) {
    return { ok: false, reason: 'Invalid or missing CSRF token.' };
  }

  // Fallback for non-browser clients that have no CSRF cookie yet (e.g., first login before bootstrap)
  if (requestedWith === 'XMLHttpRequest') {
    return { ok: true };
  }

  return { ok: false, reason: 'Missing CSRF protection header.' };
}

// ---------- Security Audit Logger (Never Logs Secrets) ----------

export async function recordSecurityAuditEvent(params: {
  userId?: string | null;
  actorEmail?: string | null;
  eventType: string;
  outcome: 'success' | 'failure' | 'blocked';
  req?: Request;
  details?: Record<string, unknown>;
}): Promise<void> {
  try {
    const ipAddress = params.req ? getClientIp(params.req) : 'internal';
    const userAgent = params.req ? String(params.req.headers['user-agent'] || '').slice(0, 260) : '';
    // Strip any accidental secret-like keys defensively
    const safeDetails: Record<string, unknown> = {};
    if (params.details) {
      for (const [k, v] of Object.entries(params.details)) {
        if (/pass|secret|token|code|hash|key/i.test(k)) continue;
        safeDetails[k] = v;
      }
    }

    await withDbRetry(() =>
      db.insert(securityAuditLogs).values({
        id: `sec_${crypto.randomUUID()}`,
        userId: params.userId ?? null,
        actorEmail: params.actorEmail ? normalizeEmail(params.actorEmail) : null,
        eventType: params.eventType,
        outcome: params.outcome,
        ipAddress,
        userAgent,
        detailsJson: safeDetails,
        createdAt: new Date(),
      })
    );
  } catch (err) {
    console.error('Security audit log write failed:', err);
  }
}

// ---------- Database Session & Token Operations ----------

export async function createUserSession(
  userId: string,
  userAgent: string,
  explicitDeviceLabel?: string
): Promise<{ sessionId: string; rawToken: string; expiresAt: Date }> {
  try {
    const sessionId = `sess_${crypto.randomUUID()}`;
    const rawToken = generateOpaqueToken(32);
    const tokenHash = hashToken(rawToken);
    const now = new Date();
    const expiresAt = new Date(now.getTime() + SESSION_TTL_MS);
    const deviceLabel = (explicitDeviceLabel && explicitDeviceLabel.trim().slice(0, 80)) || parseDeviceLabel(userAgent);

    await withDbRetry(() =>
      db.insert(userSessions).values({
        id: sessionId,
        userId,
        tokenHash,
        deviceLabel,
        userAgent: (userAgent || '').slice(0, 300),
        createdAt: now,
        lastActiveAt: now,
        expiresAt,
        revokedAt: null,
      })
    );

    return { sessionId, rawToken, expiresAt };
  } catch (error) {
    console.error('Failed to create user session:', error);
    throw new Error('Could not start an authenticated session. Please try again.', { cause: error });
  }
}

export async function resolveSessionByRawToken(
  rawToken: string,
  options?: { bypassCache?: boolean }
): Promise<{ user: AuthenticatedUser; shouldRenewCookie: boolean } | null> {
  if (!rawToken || rawToken.length < 16) return null;
  const tokenHash = hashToken(rawToken);
  const cacheKey = `sess:${tokenHash}`;
  const nowMs = Date.now();
  if (!options?.bypassCache) {
    const cached = sessionCache.get(cacheKey) as { user: AuthenticatedUser; expiresAtMs: number } | undefined;
    if (cached && cached.expiresAtMs > nowMs) {
      return {
        user: cached.user,
        shouldRenewCookie: cached.expiresAtMs - nowMs < SESSION_RENEW_THRESHOLD_MS,
      };
    }
  }

  try {
    const now = new Date();
    const rows = await withDbRetry(() =>
      db
        .select({
          sessionId: userSessions.id,
          expiresAt: userSessions.expiresAt,
          userId: users.id,
          email: users.email,
          displayName: users.displayName,
          studentGoal: users.studentGoal,
          role: users.role,
          emailVerified: users.emailVerified,
          mfaEnabled: users.mfaEnabled,
          authProvider: users.authProvider,
        })
        .from(userSessions)
        .innerJoin(users, eq(userSessions.userId, users.id))
        .where(
          and(
            eq(userSessions.tokenHash, tokenHash),
            isNull(userSessions.revokedAt),
            gt(userSessions.expiresAt, now)
          )
        )
        .limit(1)
    );

    const match = rows[0];
    if (!match) {
      sessionCache.delete(cacheKey);
      return null;
    }

    const authUser: AuthenticatedUser = {
      id: match.userId,
      email: match.email,
      displayName: match.displayName,
      studentGoal: match.studentGoal,
      role: match.role === 'admin' ? 'admin' : 'user',
      emailVerified: match.emailVerified,
      mfaEnabled: match.mfaEnabled,
      authProvider: match.authProvider,
      sessionId: match.sessionId,
    };

    const shouldRenewCookie = match.expiresAt.getTime() - nowMs < SESSION_RENEW_THRESHOLD_MS;
    const nextExpiresAt = shouldRenewCookie ? new Date(nowMs + SESSION_TTL_MS) : match.expiresAt;

    sessionCache.set(cacheKey, { user: authUser, expiresAtMs: nextExpiresAt.getTime() }, 20_000);

    // Sliding session renewal & lastActiveAt update
    void db
      .update(userSessions)
      .set(shouldRenewCookie ? { lastActiveAt: now, expiresAt: nextExpiresAt } : { lastActiveAt: now })
      .where(eq(userSessions.id, match.sessionId))
      .catch(() => undefined);

    return { user: authUser, shouldRenewCookie };
  } catch (error) {
    console.error('Session lookup failed:', error);
    throw new Error('Authentication check failed. Please try again.', { cause: error });
  }
}

export async function revokeSessionById(userId: string, sessionId: string): Promise<boolean> {
  try {
    const updated = await withDbRetry(() =>
      db
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(userSessions.id, sessionId), eq(userSessions.userId, userId), isNull(userSessions.revokedAt)))
        .returning({ tokenHash: userSessions.tokenHash })
    );

    for (const row of updated) {
      sessionCache.delete(`sess:${row.tokenHash}`);
    }
    return updated.length > 0;
  } catch (error) {
    console.error('Failed to revoke session:', error);
    throw new Error('Failed to revoke session.', { cause: error });
  }
}

export async function revokeOtherUserSessions(userId: string, keepSessionId: string | null): Promise<number> {
  try {
    const condition = keepSessionId
      ? and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt), ne(userSessions.id, keepSessionId))
      : and(eq(userSessions.userId, userId), isNull(userSessions.revokedAt));

    const updated = await withDbRetry(() =>
      db
        .update(userSessions)
        .set({ revokedAt: new Date() })
        .where(condition)
        .returning({ tokenHash: userSessions.tokenHash })
    );

    for (const row of updated) {
      sessionCache.delete(`sess:${row.tokenHash}`);
    }
    return updated.length;
  } catch (error) {
    console.error('Failed to revoke other sessions:', error);
    throw new Error('Failed to revoke other device sessions.', { cause: error });
  }
}

export async function listUserActiveSessions(userId: string, currentSessionId: string | null) {
  try {
    const now = new Date();
    const rows = await withDbRetry(() =>
      db
        .select({
          id: userSessions.id,
          deviceLabel: userSessions.deviceLabel,
          createdAt: userSessions.createdAt,
          lastActiveAt: userSessions.lastActiveAt,
          expiresAt: userSessions.expiresAt,
        })
        .from(userSessions)
        .where(
          and(
            eq(userSessions.userId, userId),
            isNull(userSessions.revokedAt),
            gt(userSessions.expiresAt, now)
          )
        )
        .orderBy(desc(userSessions.lastActiveAt))
    );

    return rows.map((row) => ({
      id: row.id,
      deviceLabel: row.deviceLabel,
      createdAt: row.createdAt.toISOString(),
      lastActiveAt: row.lastActiveAt.toISOString(),
      expiresAt: row.expiresAt.toISOString(),
      isCurrent: row.id === currentSessionId,
    }));
  } catch (error) {
    console.error('Failed to list active sessions:', error);
    throw new Error('Failed to load active sessions.', { cause: error });
  }
}

export async function createSingleUseAuthToken(
  userId: string,
  tokenType: 'email_verify' | 'password_reset' | 'mfa_challenge'
): Promise<{ rawCode: string; expiresAt: Date }> {
  try {
    const now = new Date();
    const ttl =
      tokenType === 'email_verify'
        ? EMAIL_VERIFY_TTL_MS
        : tokenType === 'mfa_challenge'
          ? MFA_CHALLENGE_TTL_MS
          : PASSWORD_RESET_TTL_MS;
    const expiresAt = new Date(now.getTime() + ttl);
    const rawCode = tokenType === 'email_verify' ? generateShortCode() : generateOpaqueToken(24);
    const scopedPayload =
      tokenType === 'mfa_challenge' ? `mfa_challenge:${rawCode}` : `${userId}:${tokenType}:${rawCode}`;
    const tokenHash = hashToken(scopedPayload);

    // Mark previous unused tokens of the same type as used
    await withDbRetry(() =>
      db
        .update(authTokens)
        .set({ usedAt: now })
        .where(and(eq(authTokens.userId, userId), eq(authTokens.tokenType, tokenType), isNull(authTokens.usedAt)))
    );

    await withDbRetry(() =>
      db.insert(authTokens).values({
        id: `tok_${crypto.randomUUID()}`,
        userId,
        tokenType,
        tokenHash,
        expiresAt,
        usedAt: null,
        createdAt: now,
      })
    );

    return { rawCode, expiresAt };
  } catch (error) {
    console.error('Failed to create auth token:', error);
    throw new Error('Could not generate security code.', { cause: error });
  }
}

export async function consumeSingleUseAuthToken(
  userId: string,
  tokenType: 'email_verify' | 'password_reset',
  rawCode: string
): Promise<boolean> {
  try {
    const now = new Date();
    const scopedPayload = `${userId}:${tokenType}:${rawCode.trim()}`;
    const tokenHash = hashToken(scopedPayload);

    const updated = await withDbRetry(() =>
      db
        .update(authTokens)
        .set({ usedAt: now })
        .where(
          and(
            eq(authTokens.userId, userId),
            eq(authTokens.tokenType, tokenType),
            eq(authTokens.tokenHash, tokenHash),
            isNull(authTokens.usedAt),
            gt(authTokens.expiresAt, now)
          )
        )
        .returning({ id: authTokens.id })
    );

    return updated.length > 0;
  } catch (error) {
    console.error('Failed to verify auth token:', error);
    throw new Error('Could not verify security code.', { cause: error });
  }
}

export async function lookupMfaChallengeToken(rawChallenge: string): Promise<{ tokenId: string; userId: string } | null> {
  if (!rawChallenge || rawChallenge.length < 16) return null;
  try {
    const now = new Date();
    const tokenHash = hashToken(`mfa_challenge:${rawChallenge.trim()}`);
    const rows = await withDbRetry(() =>
      db
        .select({ id: authTokens.id, userId: authTokens.userId })
        .from(authTokens)
        .where(
          and(
            eq(authTokens.tokenType, 'mfa_challenge'),
            eq(authTokens.tokenHash, tokenHash),
            isNull(authTokens.usedAt),
            gt(authTokens.expiresAt, now)
          )
        )
        .limit(1)
    );
    return rows[0] ? { tokenId: rows[0].id, userId: rows[0].userId } : null;
  } catch (error) {
    console.error('Failed to lookup MFA challenge:', error);
    return null;
  }
}

export async function markAuthTokenUsed(tokenId: string): Promise<void> {
  await withDbRetry(() =>
    db.update(authTokens).set({ usedAt: new Date() }).where(eq(authTokens.id, tokenId))
  );
}

export function resolveInitialRoleForEmail(normalizedEmail: string): UserRole {
  const configuredAdmin = process.env.ADMIN_EMAIL ? normalizeEmail(process.env.ADMIN_EMAIL) : '';
  return configuredAdmin && configuredAdmin === normalizedEmail ? 'admin' : 'user';
}

export async function getOrCreateGoogleUser(
  uid: string,
  email: string,
  displayName: string,
  emailVerified: boolean,
  options?: { allowCreate?: boolean }
) {
  const allowCreate = Boolean(options?.allowCreate);
  try {
    const normalizedEmail = normalizeEmail(email);
    if (!uid || !normalizedEmail || !isValidEmail(normalizedEmail)) {
      throw new AccountLinkingRequiredError('A valid email address is required for Google Sign-In.');
    }
    const now = new Date();

    // 1. Exact Firebase UID match (returning Google user — always authoritative)
    const existingByUid = await withDbRetry(() =>
      db
        .select()
        .from(users)
        .where(eq(users.id, uid))
        .limit(1)
    );

    if (existingByUid[0]) {
      const existing = existingByUid[0];
      const updated = await withDbRetry(() =>
        db
          .update(users)
          .set({
            email: normalizedEmail,
            emailVerified: existing.emailVerified || emailVerified,
            updatedAt: now,
          })
          .where(eq(users.id, existing.id))
          .returning()
      );
      return updated[0];
    }

    // 2. Match existing account by email ONLY with verified identity on both sides
    const existingByEmail = await withDbRetry(() =>
      db
        .select()
        .from(users)
        .where(eq(users.email, normalizedEmail))
        .limit(1)
    );

    if (existingByEmail[0]) {
      const existing = existingByEmail[0];
      if (!emailVerified) {
        throw new AccountLinkingRequiredError(
          'Your Google email must be verified before signing into an existing account.'
        );
      }
      // Never transfer an unverified email/password account solely because email strings match
      if (existing.authProvider === 'email' && !existing.emailVerified) {
        throw new AccountLinkingRequiredError(
          'An email/password account already exists for this address and has not verified its email yet. Sign in with your password and verify your email before linking Google.'
        );
      }
      const nextProvider = existing.authProvider === 'email' ? 'hybrid' : existing.authProvider;
      const updated = await withDbRetry(() =>
        db
          .update(users)
          .set({
            emailVerified: true,
            authProvider: nextProvider,
            updatedAt: now,
          })
          .where(eq(users.id, existing.id))
          .returning()
      );
      return updated[0];
    }

    // 3. Login flow MUST NEVER auto-create an account for an unregistered user
    if (!allowCreate) {
      throw new AccountNotFoundError('No account found. Please sign up first.');
    }

    if (!emailVerified) {
      throw new AccountLinkingRequiredError(
        'Your Google email must be verified before creating an account.'
      );
    }

    // 4. First-time Google Sign-Up (only after verified Google ID token & explicit signup intent)
    const inserted = await withDbRetry(() =>
      db
        .insert(users)
        .values({
          id: uid,
          email: normalizedEmail,
          passwordHash: null,
          displayName: displayName.trim().slice(0, 80) || normalizedEmail.split('@')[0],
          studentGoal: 'AI/ML Engineer',
          role: resolveInitialRoleForEmail(normalizedEmail),
          emailVerified: true,
          authProvider: 'google',
          schemaVersion: 2,
          createdAt: now,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: users.id,
          set: {
            email: normalizedEmail,
            emailVerified: true,
            updatedAt: now,
          },
        })
        .returning()
    );

    return inserted[0];
  } catch (error) {
    if (error instanceof AccountLinkingRequiredError || error instanceof AccountNotFoundError) {
      throw error;
    }
    console.error('Failed to upsert Google user:', error);
    throw new Error('Could not complete Google Sign-In.', { cause: error });
  }
}

export function invalidateUserSessionCache(userId: string): void {
  void userId;
  sessionCache.clear();
}

// ---------- Express Auth & Authorization Middleware ----------

export async function requireUserAuth(req: AuthRequest, res: Response, next: NextFunction): Promise<void> {
  try {
    const authHeader = req.headers.authorization;
    const bearerToken = authHeader && authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
    const cookies = parseCookies(req.headers.cookie);
    const cookieToken = cookies[SESSION_COOKIE_NAME] || '';

    const isMutating = !['GET', 'HEAD', 'OPTIONS'].includes(req.method.toUpperCase());

    // Strict CSRF guard on ALL cookie-authenticated state-changing requests
    if (!bearerToken && cookieToken && isMutating) {
      const allowedOrigins = req.app?.locals?.allowedCorsOrigins as Set<string> | undefined;
      const csrfCheck = verifyCsrfForMutatingRequest(req, allowedOrigins);
      if (!csrfCheck.ok) {
        void recordSecurityAuditEvent({
          eventType: 'csrf_blocked',
          outcome: 'blocked',
          req,
          details: { path: req.path, method: req.method, reason: csrfCheck.reason },
        });
        res.status(403).json({ error: `Forbidden: ${csrfCheck.reason || 'CSRF validation failed.'}` });
        return;
      }
    }

    // 1. Primary browser path: HttpOnly session cookie
    if (cookieToken) {
      const resolved = await resolveSessionByRawToken(cookieToken);
      if (resolved) {
        if (resolved.shouldRenewCookie) {
          setSessionCookie(req, res, cookieToken);
        }
        req.authUser = resolved.user;
        next();
        return;
      }
    }

    // 2. Non-browser / API path: verified Firebase ID token in Authorization: Bearer header
    // Strictly requires an ALREADY REGISTERED user without MFA (never auto-creates accounts or bypasses MFA).
    if (bearerToken && bearerToken.split('.').length === 3) {
      try {
        const decoded = await adminAuth.verifyIdToken(bearerToken);
        if (decoded.email && decoded.email_verified) {
          const dbUser = await getOrCreateGoogleUser(
            decoded.uid,
            decoded.email,
            decoded.name || decoded.email.split('@')[0] || 'Student',
            true,
            { allowCreate: false }
          );
          if (!dbUser.mfaEnabled) {
            req.authUser = {
              id: dbUser.id,
              email: dbUser.email,
              displayName: dbUser.displayName,
              studentGoal: dbUser.studentGoal,
              role: dbUser.role === 'admin' ? 'admin' : 'user',
              emailVerified: dbUser.emailVerified,
              mfaEnabled: dbUser.mfaEnabled,
              authProvider: dbUser.authProvider,
              sessionId: null,
            };
            next();
            return;
          }
        }
      } catch {
        // Fall through to 401
      }
    }

    res.status(401).json({ error: 'Authentication required. Please sign in.' });
  } catch (err) {
    console.error('Auth middleware error:', err);
    res.status(500).json({ error: 'Authentication service unavailable. Please try again.' });
  }
}

/**
 * Server-side enforcement blocking unverified email accounts from sensitive operations.
 */
export function requireVerifiedEmail(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (!req.authUser.emailVerified) {
    void recordSecurityAuditEvent({
      userId: req.authUser.id,
      actorEmail: req.authUser.email,
      eventType: 'unverified_sensitive_action_blocked',
      outcome: 'blocked',
      req,
      details: { path: req.path, method: req.method },
    });
    res.status(403).json({
      error: 'Please verify your email address before performing this sensitive action.',
      code: 'EMAIL_VERIFICATION_REQUIRED',
    });
    return;
  }
  next();
}

/**
 * Server-side RBAC enforcement verifying authoritative admin role from PostgreSQL.
 */
export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction): void {
  if (!req.authUser) {
    res.status(401).json({ error: 'Authentication required.' });
    return;
  }
  if (req.authUser.role !== 'admin') {
    void recordSecurityAuditEvent({
      userId: req.authUser.id,
      actorEmail: req.authUser.email,
      eventType: 'unauthorized_admin_attempt',
      outcome: 'blocked',
      req,
      details: { path: req.path, method: req.method, userRole: req.authUser.role },
    });
    res.status(403).json({
      error: 'Forbidden: Administrator permissions are required for this action.',
      code: 'ADMIN_REQUIRED',
    });
    return;
  }
  next();
}
