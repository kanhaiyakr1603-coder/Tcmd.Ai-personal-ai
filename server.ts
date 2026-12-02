import 'dotenv/config';
import crypto from 'node:crypto';
import express from 'express';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { count, desc, eq } from 'drizzle-orm';
import { createServer as createViteServer } from 'vite';
import {
  AccountLinkingRequiredError,
  AccountNotFoundError,
  CSRF_COOKIE_NAME,
  SESSION_COOKIE_NAME,
  clearSessionCookie,
  consumeSingleUseAuthToken,
  createSingleUseAuthToken,
  createUserSession,
  ensureCsrfCookie,
  getClientIp,
  getExpectedHost,
  getOrCreateGoogleUser,
  hashPassword,
  invalidateUserSessionCache,
  isHttpsRequest,
  isSameHostOrigin,
  isValidEmail,
  listUserActiveSessions,
  lookupMfaChallengeToken,
  markAuthTokenUsed,
  normalizeEmail,
  parseCookies,
  recordSecurityAuditEvent,
  requireAdmin,
  requireUserAuth,
  requireVerifiedEmail,
  resolveInitialRoleForEmail,
  resolveSessionByRawToken,
  revokeOtherUserSessions,
  revokeSessionById,
  setCsrfCookie,
  setSessionCookie,
  verifyPassword,
  type AuthRequest,
} from './server/auth.ts';
import {
  DEFAULT_LOGIN_THROTTLE_CONFIG,
  authRateLimiter,
  loginFailureThrottle,
} from './server/cache.ts';
import { validatePasswordStrengthAndBreach } from './server/passwordPolicy.ts';
import {
  buildOtpAuthUri,
  consumeRecoveryCode,
  decryptMfaSecret,
  encryptMfaSecret,
  generateRecoveryCodes,
  generateTotpSecret,
  hashRecoveryCode,
  verifyTotpCode,
} from './server/totp.ts';
import {
  generateAssistantReply,
  generateChapterNotes,
  generateStructuredRoadmap,
  getProviderAvailability,
  searchVerifiedLectures,
} from './server/aiProviders.ts';
import { registerLiveVoiceRoutes, setupLiveVoiceWebSocket } from './server/geminiLiveBridge.ts';
import { db, isTransientPgConnectionError, withDbRetry } from './src/db/index.ts';
import { securityAuditLogs, userSessions, users } from './src/db/schema.ts';
import {
  deleteUserAccount,
  deleteUserTaskById,
  exportUserAccountData,
  getUserSyncStatus,
  getUserTaskById,
  loadUserWorkspace,
  queryUserActivityHistory,
  resetUserWorkspace,
  saveUserWorkspace,
} from './src/db/workspaceRepo.ts';
import { adminAuth } from './src/lib/firebase-admin.ts';
import type { AiProviderId, SonalAppState } from './src/types/sonal.ts';
import { extractPersonalMemories } from './src/utils/memoryEngine.ts';
import { computePredictionAccuracy, generateEvidenceBasedPredictions } from './src/utils/predictionEngine.ts';
import { generatePersonalizedRecommendations } from './src/utils/recommendationsEngine.ts';

const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

function getAllowedCorsOrigins(): Set<string> {
  const allowed = new Set<string>();
  const rawList = [process.env.APP_URL || '', ...(process.env.ALLOWED_ORIGINS || '').split(',')];
  for (const entry of rawList) {
    const trimmed = entry.trim();
    if (!trimmed || trimmed === 'MY_APP_URL') continue;
    try {
      const parsed = new URL(trimmed);
      allowed.add(parsed.origin.toLowerCase());
    } catch {
      // ignore invalid URL entries
    }
  }
  return allowed;
}

function sleepMs(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function serializePublicUser(u: {
  id: string;
  email: string;
  displayName: string;
  studentGoal: string;
  role: string;
  emailVerified: boolean;
  mfaEnabled: boolean;
  authProvider: string;
}, sessionId: string | null) {
  return {
    id: u.id,
    email: u.email,
    displayName: u.displayName,
    studentGoal: u.studentGoal,
    role: u.role === 'admin' ? ('admin' as const) : ('user' as const),
    emailVerified: Boolean(u.emailVerified),
    mfaEnabled: Boolean(u.mfaEnabled),
    authProvider: u.authProvider,
    sessionId,
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.disable('x-powered-by');
  app.use(express.json({ limit: '4mb' }));

  const allowedOrigins = getAllowedCorsOrigins();

  // ---------- Global Security Headers & Strict CORS ----------
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), geolocation=(self), microphone=(self), usb=(), payment=()');
    res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
    if (isHttpsRequest(req)) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    }

    // Never cache sensitive auth, export, or admin API responses
    if (
      req.path.startsWith('/api/auth/') ||
      req.path.startsWith('/api/admin/') ||
      req.path === '/api/account/export' ||
      req.path.startsWith('/api/security/')
    ) {
      res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, private');
      res.setHeader('Pragma', 'no-cache');
    }

    // Strict CORS for /api/* (never wildcard on authenticated APIs)
    if (req.path.startsWith('/api/')) {
      const origin = typeof req.headers.origin === 'string' ? req.headers.origin : '';
      if (origin) {
        const expectedHost = getExpectedHost(req);
        const sameHost = isSameHostOrigin(origin, expectedHost);
        const explicitlyAllowed = allowedOrigins.has(origin.toLowerCase());
        if (!sameHost && !explicitlyAllowed) {
          res.status(403).json({ error: 'Cross-origin API request denied by CORS policy.' });
          return;
        }
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Requested-With, X-CSRF-Token');
        res.setHeader('Vary', 'Origin');
      }
      if (req.method === 'OPTIONS') {
        res.status(204).end();
        return;
      }
    }
    next();
  });

  // Health check
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'sonal-api' });
  });

  // ============================================================
  // A. AUTHENTICATION, REGISTRATION, MFA, RECOVERY & SESSIONS
  // ============================================================

  // Cookie-only session bootstrap (returns 200 cleanly when unauthenticated + issues CSRF cookie)
  app.get('/api/auth/session', async (req, res) => {
    try {
      const csrfToken = ensureCsrfCookie(req, res);
      const cookies = parseCookies(req.headers.cookie);
      const cookieToken = cookies[SESSION_COOKIE_NAME] || '';
      if (!cookieToken) {
        res.json({ authenticated: false, user: null, sessionExpired: false, csrfToken });
        return;
      }
      const resolved = await resolveSessionByRawToken(cookieToken, { bypassCache: true });
      if (!resolved) {
        clearSessionCookie(req, res);
        res.json({ authenticated: false, user: null, sessionExpired: true, csrfToken });
        return;
      }
      if (resolved.shouldRenewCookie) {
        setSessionCookie(req, res, cookieToken);
      }
      res.json({ authenticated: true, user: resolved.user, sessionExpired: false, csrfToken });
    } catch (err) {
      console.error('Session bootstrap error:', err);
      const status = isTransientPgConnectionError(err) ? 503 : 500;
      res.status(status).json({
        error:
          status === 503
            ? 'The service is waking up. Please try again in a moment.'
            : 'Could not check authentication session.',
      });
    }
  });

  app.post('/api/auth/register', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const rl = authRateLimiter.check(`reg:${ip}`, 5, 15 * 60 * 1000);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        void recordSecurityAuditEvent({
          eventType: 'register_throttled',
          outcome: 'blocked',
          req,
          details: { retryAfterSec: rl.retryAfterSec },
        });
        res.status(429).json({ error: `Too many registration attempts. Try again in ${rl.retryAfterSec}s.` });
        return;
      }

      const { email, password, displayName, studentGoal, deviceLabel } = req.body as {
        email?: string;
        password?: string;
        displayName?: string;
        studentGoal?: string;
        deviceLabel?: string;
      };

      if (!email || !isValidEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      const normalizedEmail = normalizeEmail(email);
      const pwdCheck = await validatePasswordStrengthAndBreach(password || '', { email: normalizedEmail });
      if (!pwdCheck.valid) {
        res.status(400).json({ error: pwdCheck.reason });
        return;
      }

      const cleanName = (displayName || '').trim().slice(0, 80);
      if (cleanName.length < 2) {
        res.status(400).json({ error: 'Please enter your name (at least 2 characters).' });
        return;
      }

      const existing = await withDbRetry(() =>
        db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, normalizedEmail))
          .limit(1)
      );

      if (existing[0]) {
        void recordSecurityAuditEvent({
          actorEmail: normalizedEmail,
          eventType: 'register_duplicate_attempt',
          outcome: 'blocked',
          req,
        });
        // Safe non-confirming message
        res.status(409).json({
          error: 'Unable to complete registration with this email. If you already have an account, please sign in or recover your password.',
        });
        return;
      }

      const userId = `usr_${crypto.randomUUID()}`;
      const passwordHash = await hashPassword(password!);
      const cleanGoal = (studentGoal || 'AI/ML Engineer').trim().slice(0, 120) || 'AI/ML Engineer';
      const initialRole = resolveInitialRoleForEmail(normalizedEmail);
      const now = new Date();

      // Never trust any client-supplied role or userId
      await withDbRetry(() =>
        db.insert(users).values({
          id: userId,
          email: normalizedEmail,
          passwordHash,
          displayName: cleanName,
          studentGoal: cleanGoal,
          role: initialRole,
          emailVerified: false,
          mfaEnabled: false,
          authProvider: 'email',
          passwordChangedAt: now,
          schemaVersion: 2,
          createdAt: now,
          updatedAt: now,
        })
      );

      await loadUserWorkspace(userId, { displayName: cleanName, studentGoal: cleanGoal });

      const { rawCode: verificationCode } = await createSingleUseAuthToken(userId, 'email_verify');

      const ua = String(req.headers['user-agent'] || '');
      const session = await createUserSession(userId, ua, deviceLabel);
      const csrfToken = ensureCsrfCookie(req, res);
      setSessionCookie(req, res, session.rawToken);

      void recordSecurityAuditEvent({
        userId,
        actorEmail: normalizedEmail,
        eventType: 'register_success',
        outcome: 'success',
        req,
        details: { hibpChecked: Boolean(pwdCheck.hibpChecked), role: initialRole },
      });

      // Note: Session token is NEVER returned in JSON — transmitted strictly via HttpOnly cookie.
      res.status(201).json({
        authenticated: true,
        user: serializePublicUser(
          {
            id: userId,
            email: normalizedEmail,
            displayName: cleanName,
            studentGoal: cleanGoal,
            role: initialRole,
            emailVerified: false,
            mfaEnabled: false,
            authProvider: 'email',
          },
          session.sessionId
        ),
        csrfToken,
        emailVerificationRequired: true,
        // Preview fallback when no external SMTP provider is configured
        ...(process.env.SMTP_HOST ? {} : { verificationCode }),
      });
    } catch (err) {
      console.error('Registration error:', err);
      const status = isTransientPgConnectionError(err) ? 503 : 500;
      res.status(status).json({
        error:
          status === 503
            ? 'The database is waking up. Please try creating your account again in a moment.'
            : 'Could not create your account. Please try again.',
      });
    }
  });

  app.post('/api/auth/login', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const ipLimit = authRateLimiter.check(`login-ip:${ip}`, 25, 15 * 60 * 1000);
      if (!ipLimit.allowed) {
        res.setHeader('Retry-After', String(ipLimit.retryAfterSec));
        void recordSecurityAuditEvent({
          eventType: 'login_ip_throttled',
          outcome: 'blocked',
          req,
          details: { retryAfterSec: ipLimit.retryAfterSec },
        });
        res.status(429).json({ error: `Too many sign-in attempts. Please wait ${ipLimit.retryAfterSec}s before trying again.` });
        return;
      }

      const { email, password, deviceLabel, rememberMe } = req.body as {
        email?: string;
        password?: string;
        deviceLabel?: string;
        rememberMe?: boolean;
      };

      if (!email || !password || !isValidEmail(email)) {
        res.status(400).json({ authenticated: false, error: 'Please enter a valid email address and password.' });
        return;
      }

      const normalizedEmail = normalizeEmail(email);
      // Key by IP + account identifier so attackers from another IP cannot permanently DoS a victim's account
      const throttleKey = `login:${ip}:${normalizedEmail}`;
      const preCheck = loginFailureThrottle.checkBeforeAttempt(throttleKey, DEFAULT_LOGIN_THROTTLE_CONFIG);

      if (!preCheck.allowed) {
        res.setHeader('Retry-After', String(preCheck.retryAfterSec));
        void recordSecurityAuditEvent({
          actorEmail: normalizedEmail,
          eventType: 'login_throttled',
          outcome: 'blocked',
          req,
          details: { retryAfterSec: preCheck.retryAfterSec, failures: preCheck.failureCount },
        });
        res.status(429).json({
          authenticated: false,
          error: `Too many failed sign-in attempts. Access is temporarily paused for ${preCheck.retryAfterSec}s, or use password recovery.`,
          retryAfterSec: preCheck.retryAfterSec,
        });
        return;
      }

      if (preCheck.delayMs > 0) {
        await sleepMs(preCheck.delayMs);
      }

      const rows = await withDbRetry(() =>
        db
          .select()
          .from(users)
          .where(eq(users.email, normalizedEmail))
          .limit(1)
      );

      const user = rows[0];
      // Always execute constant-time scrypt even if user does not exist (anti-timing-enumeration)
      const valid = await verifyPassword(password, user?.passwordHash ?? null);

      if (!user) {
        const failDecision = loginFailureThrottle.recordFailure(throttleKey, DEFAULT_LOGIN_THROTTLE_CONFIG);
        void recordSecurityAuditEvent({
          userId: null,
          actorEmail: normalizedEmail,
          eventType: 'login_unregistered_rejected',
          outcome: 'failure',
          req,
          details: { failureCount: failDecision.failureCount, locked: failDecision.locked },
        });
        if (failDecision.locked) {
          res.setHeader('Retry-After', String(failDecision.retryAfterSec));
          res.status(429).json({
            authenticated: false,
            error: `Too many failed sign-in attempts. Please wait ${failDecision.retryAfterSec}s or sign up for an account.`,
            retryAfterSec: failDecision.retryAfterSec,
          });
          return;
        }
        res.status(401).json({
          authenticated: false,
          code: 'ACCOUNT_NOT_FOUND',
          error: 'No account found. Please sign up first.',
        });
        return;
      }

      if (!user.passwordHash || !valid) {
        const failDecision = loginFailureThrottle.recordFailure(throttleKey, DEFAULT_LOGIN_THROTTLE_CONFIG);
        void recordSecurityAuditEvent({
          userId: user.id,
          actorEmail: normalizedEmail,
          eventType: 'login_failed',
          outcome: 'failure',
          req,
          details: { failureCount: failDecision.failureCount, locked: failDecision.locked },
        });
        if (failDecision.locked) {
          res.setHeader('Retry-After', String(failDecision.retryAfterSec));
          res.status(429).json({
            authenticated: false,
            error: `Too many failed sign-in attempts. Please wait ${failDecision.retryAfterSec}s or reset your password.`,
            retryAfterSec: failDecision.retryAfterSec,
          });
          return;
        }
        res.status(401).json({
          authenticated: false,
          error: 'Incorrect email or password.',
        });
        return;
      }

      // If MFA is enabled, issue a short-lived MFA challenge instead of setting session cookie yet
      if (user.mfaEnabled && user.mfaSecretEncrypted) {
        const { rawCode: challengeToken } = await createSingleUseAuthToken(user.id, 'mfa_challenge');
        const csrfToken = ensureCsrfCookie(req, res);
        void recordSecurityAuditEvent({
          userId: user.id,
          actorEmail: user.email,
          eventType: 'login_mfa_challenge_issued',
          outcome: 'success',
          req,
        });
        res.json({
          authenticated: false,
          mfaRequired: true,
          challengeToken,
          csrfToken,
          message: 'Enter the 6-digit code from your authenticator app or a recovery code.',
        });
        return;
      }

      loginFailureThrottle.clearKey(throttleKey);

      const ua = String(req.headers['user-agent'] || '');
      const session = await createUserSession(user.id, ua, deviceLabel);
      const csrfToken = ensureCsrfCookie(req, res);
      setSessionCookie(req, res, session.rawToken, rememberMe !== false);

      let freshVerificationCode: string | undefined;
      if (!user.emailVerified && !process.env.SMTP_HOST) {
        const issued = await createSingleUseAuthToken(user.id, 'email_verify');
        freshVerificationCode = issued.rawCode;
      }

      void recordSecurityAuditEvent({
        userId: user.id,
        actorEmail: user.email,
        eventType: 'login_success',
        outcome: 'success',
        req,
        details: { sessionId: session.sessionId, emailVerified: user.emailVerified },
      });

      res.json({
        authenticated: true,
        user: serializePublicUser(user, session.sessionId),
        csrfToken,
        emailVerificationRequired: !user.emailVerified,
        ...(freshVerificationCode ? { verificationCode: freshVerificationCode } : {}),
      });
    } catch (err) {
      console.error('Login error:', err);
      const status = isTransientPgConnectionError(err) ? 503 : 500;
      res.status(status).json({
        error:
          status === 503
            ? 'The database is waking up. Please try signing in again in a moment.'
            : 'Sign-in failed. Please try again.',
      });
    }
  });

  app.post('/api/auth/mfa/verify', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const rl = authRateLimiter.check(`mfa-verify:${ip}`, 8, 15 * 60 * 1000);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        res.status(429).json({ error: `Too many MFA verification attempts. Try again in ${rl.retryAfterSec}s.` });
        return;
      }

      const { challengeToken, code, deviceLabel } = req.body as {
        challengeToken?: string;
        code?: string;
        deviceLabel?: string;
      };

      if (!challengeToken || !code || typeof code !== 'string') {
        res.status(400).json({ error: 'MFA challenge token and verification code are required.' });
        return;
      }

      const challenge = await lookupMfaChallengeToken(challengeToken);
      if (!challenge) {
        res.status(401).json({ error: 'MFA session expired. Please sign in again.' });
        return;
      }

      const userRows = await withDbRetry(() =>
        db.select().from(users).where(eq(users.id, challenge.userId)).limit(1)
      );
      const user = userRows[0];
      if (!user || !user.mfaEnabled || !user.mfaSecretEncrypted) {
        res.status(401).json({ error: 'Invalid MFA state. Please sign in again.' });
        return;
      }

      const totpSecret = decryptMfaSecret(user.mfaSecretEncrypted);
      let verified = false;
      let usedRecoveryCode = false;
      let remainingRecoveryCodes = Array.isArray(user.mfaRecoveryCodesJson)
        ? (user.mfaRecoveryCodesJson as string[]).length
        : 0;

      if (totpSecret && verifyTotpCode(totpSecret, code)) {
        verified = true;
      } else {
        const storedHashes = Array.isArray(user.mfaRecoveryCodesJson)
          ? (user.mfaRecoveryCodesJson as string[])
          : [];
        const recResult = consumeRecoveryCode(user.id, code, storedHashes);
        if (recResult.matched) {
          verified = true;
          usedRecoveryCode = true;
          remainingRecoveryCodes = recResult.remainingHashes.length;
          await withDbRetry(() =>
            db
              .update(users)
              .set({ mfaRecoveryCodesJson: recResult.remainingHashes, updatedAt: new Date() })
              .where(eq(users.id, user.id))
          );
        }
      }

      if (!verified) {
        void recordSecurityAuditEvent({
          userId: user.id,
          actorEmail: user.email,
          eventType: 'mfa_verify_failed',
          outcome: 'failure',
          req,
        });
        res.status(401).json({ error: 'Invalid authenticator or recovery code.' });
        return;
      }

      await markAuthTokenUsed(challenge.tokenId);
      loginFailureThrottle.clearKey(`login:${ip}:${user.email}`);

      const ua = String(req.headers['user-agent'] || '');
      const session = await createUserSession(user.id, ua, deviceLabel);
      const csrfToken = ensureCsrfCookie(req, res);
      setSessionCookie(req, res, session.rawToken);

      void recordSecurityAuditEvent({
        userId: user.id,
        actorEmail: user.email,
        eventType: usedRecoveryCode ? 'mfa_recovery_used' : 'mfa_verify_success',
        outcome: 'success',
        req,
        details: { sessionId: session.sessionId, remainingRecoveryCodes },
      });

      res.json({
        authenticated: true,
        user: serializePublicUser(user, session.sessionId),
        csrfToken,
        usedRecoveryCode,
        remainingRecoveryCodes,
      });
    } catch (err) {
      console.error('MFA verify error:', err);
      res.status(500).json({ error: 'Could not verify MFA code.' });
    }
  });

  app.post('/api/auth/google', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const rl = authRateLimiter.check(`google:${ip}`, 15, 15 * 60 * 1000);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        res.status(429).json({ error: `Too many sign-in attempts. Try again in ${rl.retryAfterSec}s.` });
        return;
      }

      const { idToken, deviceLabel, intent } = req.body as {
        idToken?: string;
        deviceLabel?: string;
        intent?: 'login' | 'signup';
      };
      const allowCreate = intent === 'signup';
      if (!idToken || typeof idToken !== 'string') {
        res.status(400).json({ authenticated: false, error: 'Missing Google authentication token.' });
        return;
      }

      let decoded;
      try {
        decoded = await adminAuth.verifyIdToken(idToken);
      } catch {
        res.status(401).json({ authenticated: false, error: 'Invalid or expired Google Sign-In token.' });
        return;
      }

      if (!decoded.email || !isValidEmail(decoded.email)) {
        res.status(401).json({
          authenticated: false,
          error: 'Google account did not provide a valid email address.',
        });
        return;
      }

      if (!decoded.email_verified) {
        res.status(403).json({
          authenticated: false,
          error: 'Please verify your Google email address before continuing.',
        });
        return;
      }

      const email = decoded.email;
      const displayName = decoded.name || email.split('@')[0] || 'Student';
      const dbUser = await getOrCreateGoogleUser(
        decoded.uid,
        email,
        displayName,
        true,
        { allowCreate }
      );

      await loadUserWorkspace(dbUser.id, {
        displayName: dbUser.displayName,
        studentGoal: dbUser.studentGoal,
      });

      if (dbUser.mfaEnabled && dbUser.mfaSecretEncrypted) {
        const { rawCode: challengeToken } = await createSingleUseAuthToken(dbUser.id, 'mfa_challenge');
        const csrfToken = ensureCsrfCookie(req, res);
        res.json({
          authenticated: false,
          mfaRequired: true,
          challengeToken,
          csrfToken,
          message: 'Enter your 6-digit authenticator code or a recovery code to finish signing in.',
        });
        return;
      }

      const ua = String(req.headers['user-agent'] || '');
      const session = await createUserSession(dbUser.id, ua, deviceLabel);
      const csrfToken = ensureCsrfCookie(req, res);
      setSessionCookie(req, res, session.rawToken);

      void recordSecurityAuditEvent({
        userId: dbUser.id,
        actorEmail: dbUser.email,
        eventType: allowCreate ? 'google_signup_or_login_success' : 'google_login_success',
        outcome: 'success',
        req,
        details: { sessionId: session.sessionId, intent: allowCreate ? 'signup' : 'login' },
      });

      res.json({
        authenticated: true,
        user: serializePublicUser(dbUser, session.sessionId),
        csrfToken,
      });
    } catch (err) {
      if (err instanceof AccountNotFoundError) {
        void recordSecurityAuditEvent({
          eventType: 'google_login_unregistered_rejected',
          outcome: 'failure',
          req,
        });
        res.status(err.statusCode).json({
          authenticated: false,
          code: err.code,
          error: err.message,
        });
        return;
      }
      if (err instanceof AccountLinkingRequiredError) {
        res.status(err.statusCode).json({ authenticated: false, error: err.message });
        return;
      }
      console.error('Google auth error:', err);
      const status = isTransientPgConnectionError(err) ? 503 : 500;
      res.status(status).json({
        authenticated: false,
        error:
          status === 503
            ? 'The database is waking up. Please try Google Sign-In again in a moment.'
            : 'Google Sign-In failed. Please try again.',
      });
    }
  });

  app.get('/api/auth/me', requireUserAuth, (req: AuthRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.post('/api/auth/logout', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      if (req.authUser?.sessionId) {
        await revokeSessionById(req.authUser.id, req.authUser.sessionId);
      }
      clearSessionCookie(req, res);
      // Rotate CSRF cookie on logout
      setCsrfCookie(req, res, crypto.randomBytes(32).toString('hex'));
      void recordSecurityAuditEvent({
        userId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        eventType: 'logout_success',
        outcome: 'success',
        req,
      });
      res.json({ ok: true });
    } catch (err) {
      console.error('Logout error:', err);
      res.status(500).json({ error: 'Could not complete logout cleanly.' });
    }
  });

  app.get('/api/auth/sessions', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const sessions = await listUserActiveSessions(req.authUser!.id, req.authUser!.sessionId);
      res.json({ sessions });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load sessions.' });
    }
  });

  app.delete('/api/auth/sessions/:sessionId', requireUserAuth, requireVerifiedEmail, async (req: AuthRequest, res) => {
    try {
      const sessionId = String(req.params.sessionId || '');
      const revoked = await revokeSessionById(req.authUser!.id, sessionId);
      if (!revoked) {
        res.status(404).json({ error: 'Active session not found.' });
        return;
      }
      if (sessionId === req.authUser!.sessionId) {
        clearSessionCookie(req, res);
      }
      void recordSecurityAuditEvent({
        userId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        eventType: 'session_revoked',
        outcome: 'success',
        req,
        details: { revokedSessionId: sessionId },
      });
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to revoke session.' });
    }
  });

  app.post('/api/auth/sessions/revoke-others', requireUserAuth, requireVerifiedEmail, async (req: AuthRequest, res) => {
    try {
      const revokedCount = await revokeOtherUserSessions(req.authUser!.id, req.authUser!.sessionId);
      void recordSecurityAuditEvent({
        userId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        eventType: 'sessions_revoked_others',
        outcome: 'success',
        req,
        details: { revokedCount },
      });
      res.json({ ok: true, revokedCount });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to revoke other sessions.' });
    }
  });

  app.post('/api/auth/resend-verification', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const ip = getClientIp(req);
      const rl = authRateLimiter.check(`resend-verify:${ip}:${req.authUser!.id}`, 3, 15 * 60 * 1000);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        res.status(429).json({ error: `Too many verification requests. Please wait ${rl.retryAfterSec}s.` });
        return;
      }

      if (req.authUser!.emailVerified) {
        res.json({ ok: true, alreadyVerified: true });
        return;
      }
      const { rawCode } = await createSingleUseAuthToken(req.authUser!.id, 'email_verify');
      void recordSecurityAuditEvent({
        userId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        eventType: 'email_verification_resent',
        outcome: 'success',
        req,
      });
      res.json({
        ok: true,
        message: 'A fresh 6-digit verification code has been issued.',
        ...(process.env.SMTP_HOST ? {} : { verificationCode: rawCode }),
      });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Could not issue verification code.' });
    }
  });

  app.post('/api/auth/verify-email', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const ip = getClientIp(req);
      const rl = authRateLimiter.check(`verify-email:${ip}:${req.authUser!.id}`, 5, 15 * 60 * 1000);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        res.status(429).json({ error: `Too many verification attempts. Try again in ${rl.retryAfterSec}s.` });
        return;
      }

      const { code } = req.body as { code?: string };
      if (!code || typeof code !== 'string') {
        res.status(400).json({ error: 'Verification code is required.' });
        return;
      }

      const valid = await consumeSingleUseAuthToken(req.authUser!.id, 'email_verify', code);
      if (!valid) {
        void recordSecurityAuditEvent({
          userId: req.authUser!.id,
          actorEmail: req.authUser!.email,
          eventType: 'email_verify_failed',
          outcome: 'failure',
          req,
        });
        res.status(400).json({ error: 'Invalid or expired verification code.' });
        return;
      }

      await withDbRetry(() =>
        db
          .update(users)
          .set({ emailVerified: true, updatedAt: new Date() })
          .where(eq(users.id, req.authUser!.id))
      );
      invalidateUserSessionCache(req.authUser!.id);

      void recordSecurityAuditEvent({
        userId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        eventType: 'email_verified',
        outcome: 'success',
        req,
      });

      res.json({ ok: true, emailVerified: true });
    } catch (err) {
      console.error('Email verification error:', err);
      res.status(500).json({ error: 'Could not verify email right now.' });
    }
  });

  // ---------- MFA Enrollment & Management (Require Verified Email + Step-Up Auth) ----------

  app.post('/api/auth/mfa/setup', requireUserAuth, requireVerifiedEmail, async (req: AuthRequest, res) => {
    try {
      const secret = generateTotpSecret();
      const encrypted = encryptMfaSecret(secret);
      await withDbRetry(() =>
        db
          .update(users)
          .set({ mfaPendingSecretEncrypted: encrypted, updatedAt: new Date() })
          .where(eq(users.id, req.authUser!.id))
      );

      const otpauthUri = buildOtpAuthUri(req.authUser!.email, secret, 'Tcmd.A');
      void recordSecurityAuditEvent({
        userId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        eventType: 'mfa_setup_initiated',
        outcome: 'success',
        req,
      });

      res.json({
        secret,
        otpauthUri,
        issuer: 'Tcmd.A',
        accountName: req.authUser!.email,
      });
    } catch (err) {
      console.error('MFA setup error:', err);
      res.status(500).json({ error: 'Could not start MFA enrollment.' });
    }
  });

  app.post('/api/auth/mfa/enable', requireUserAuth, requireVerifiedEmail, async (req: AuthRequest, res) => {
    try {
      const ip = getClientIp(req);
      const rl = authRateLimiter.check(`mfa-enable:${ip}:${req.authUser!.id}`, 8, 15 * 60 * 1000);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        res.status(429).json({ error: `Too many MFA attempts. Try again in ${rl.retryAfterSec}s.` });
        return;
      }

      const { code } = req.body as { code?: string };
      if (!code || typeof code !== 'string') {
        res.status(400).json({ error: 'Enter the 6-digit code from your authenticator app.' });
        return;
      }

      const rows = await withDbRetry(() =>
        db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1)
      );
      const user = rows[0];
      if (!user || !user.mfaPendingSecretEncrypted) {
        res.status(400).json({ error: 'Start MFA setup before verifying an enrollment code.' });
        return;
      }

      const pendingSecret = decryptMfaSecret(user.mfaPendingSecretEncrypted);
      if (!pendingSecret || !verifyTotpCode(pendingSecret, code)) {
        res.status(400).json({ error: 'Invalid 6-digit authenticator code. Check your clock and try again.' });
        return;
      }

      const recoveryCodes = generateRecoveryCodes(8);
      const hashedRecoveryCodes = recoveryCodes.map((rc) => hashRecoveryCode(user.id, rc));

      await withDbRetry(() =>
        db
          .update(users)
          .set({
            mfaEnabled: true,
            mfaSecretEncrypted: user.mfaPendingSecretEncrypted,
            mfaPendingSecretEncrypted: null,
            mfaRecoveryCodesJson: hashedRecoveryCodes,
            updatedAt: new Date(),
          })
          .where(eq(users.id, user.id))
      );

      invalidateUserSessionCache(user.id);
      void recordSecurityAuditEvent({
        userId: user.id,
        actorEmail: user.email,
        eventType: 'mfa_enabled',
        outcome: 'success',
        req,
      });

      res.json({
        ok: true,
        mfaEnabled: true,
        recoveryCodes,
        message: 'Multi-factor authentication is now enabled. Save your single-use recovery codes securely.',
      });
    } catch (err) {
      console.error('MFA enable error:', err);
      res.status(500).json({ error: 'Could not enable MFA.' });
    }
  });

  app.post('/api/auth/mfa/disable', requireUserAuth, requireVerifiedEmail, async (req: AuthRequest, res) => {
    try {
      const { currentPassword, code } = req.body as { currentPassword?: string; code?: string };
      const rows = await withDbRetry(() =>
        db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1)
      );
      const user = rows[0];
      if (!user || !user.mfaEnabled || !user.mfaSecretEncrypted) {
        res.status(400).json({ error: 'MFA is not currently enabled on this account.' });
        return;
      }

      // Step-up verification: require current password (for password accounts) AND current TOTP or recovery code
      if (user.passwordHash) {
        if (!currentPassword || !(await verifyPassword(currentPassword, user.passwordHash))) {
          res.status(401).json({ error: 'Current password is incorrect.' });
          return;
        }
      }
      if (!code) {
        res.status(400).json({ error: 'Enter a valid authenticator code or recovery code to disable MFA.' });
        return;
      }

      const secret = decryptMfaSecret(user.mfaSecretEncrypted);
      const storedHashes = Array.isArray(user.mfaRecoveryCodesJson) ? (user.mfaRecoveryCodesJson as string[]) : [];
      const validTotp = Boolean(secret && verifyTotpCode(secret, code));
      const validRec = !validTotp && consumeRecoveryCode(user.id, code, storedHashes).matched;

      if (!validTotp && !validRec) {
        res.status(401).json({ error: 'Invalid authenticator or recovery code.' });
        return;
      }

      await withDbRetry(() =>
        db
          .update(users)
          .set({
            mfaEnabled: false,
            mfaSecretEncrypted: null,
            mfaPendingSecretEncrypted: null,
            mfaRecoveryCodesJson: null,
            updatedAt: new Date(),
          })
          .where(eq(users.id, user.id))
      );

      invalidateUserSessionCache(user.id);
      void recordSecurityAuditEvent({
        userId: user.id,
        actorEmail: user.email,
        eventType: 'mfa_disabled',
        outcome: 'success',
        req,
      });

      res.json({ ok: true, mfaEnabled: false });
    } catch (err) {
      console.error('MFA disable error:', err);
      res.status(500).json({ error: 'Could not disable MFA.' });
    }
  });

  app.post('/api/auth/mfa/recovery-codes/regenerate', requireUserAuth, requireVerifiedEmail, async (req: AuthRequest, res) => {
    try {
      const { currentPassword, code } = req.body as { currentPassword?: string; code?: string };
      const rows = await withDbRetry(() =>
        db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1)
      );
      const user = rows[0];
      if (!user || !user.mfaEnabled || !user.mfaSecretEncrypted) {
        res.status(400).json({ error: 'Enable MFA before regenerating recovery codes.' });
        return;
      }

      if (user.passwordHash) {
        if (!currentPassword || !(await verifyPassword(currentPassword, user.passwordHash))) {
          res.status(401).json({ error: 'Current password is incorrect.' });
          return;
        }
      }
      const secret = decryptMfaSecret(user.mfaSecretEncrypted);
      if (!code || !secret || !verifyTotpCode(secret, code)) {
        res.status(401).json({ error: 'Enter a current 6-digit authenticator code to regenerate recovery codes.' });
        return;
      }

      const recoveryCodes = generateRecoveryCodes(8);
      const hashed = recoveryCodes.map((rc) => hashRecoveryCode(user.id, rc));
      await withDbRetry(() =>
        db
          .update(users)
          .set({ mfaRecoveryCodesJson: hashed, updatedAt: new Date() })
          .where(eq(users.id, user.id))
      );

      void recordSecurityAuditEvent({
        userId: user.id,
        actorEmail: user.email,
        eventType: 'mfa_recovery_codes_regenerated',
        outcome: 'success',
        req,
      });

      res.json({ ok: true, recoveryCodes });
    } catch (err) {
      console.error('Regenerate recovery codes error:', err);
      res.status(500).json({ error: 'Could not regenerate recovery codes.' });
    }
  });

  // ---------- Authenticated Password Change (Verified Email + Step-Up Auth) ----------

  app.post('/api/auth/change-password', requireUserAuth, requireVerifiedEmail, async (req: AuthRequest, res) => {
    try {
      const ip = getClientIp(req);
      const rl = authRateLimiter.check(`change-pwd:${ip}:${req.authUser!.id}`, 5, 15 * 60 * 1000);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        res.status(429).json({ error: `Too many password change attempts. Wait ${rl.retryAfterSec}s.` });
        return;
      }

      const { currentPassword, newPassword, mfaCode } = req.body as {
        currentPassword?: string;
        newPassword?: string;
        mfaCode?: string;
      };

      const rows = await withDbRetry(() =>
        db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1)
      );
      const user = rows[0];
      if (!user) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      if (user.passwordHash) {
        if (!currentPassword || !(await verifyPassword(currentPassword, user.passwordHash))) {
          void recordSecurityAuditEvent({
            userId: user.id,
            actorEmail: user.email,
            eventType: 'password_change_failed',
            outcome: 'failure',
            req,
          });
          res.status(401).json({ error: 'Current password is incorrect.' });
          return;
        }
      }

      // Step-up MFA requirement when MFA is active
      if (user.mfaEnabled && user.mfaSecretEncrypted) {
        const secret = decryptMfaSecret(user.mfaSecretEncrypted);
        if (!mfaCode || !secret || !verifyTotpCode(secret, mfaCode)) {
          res.status(401).json({ error: 'Enter your current 6-digit authenticator code to change your password.' });
          return;
        }
      }

      const pwdCheck = await validatePasswordStrengthAndBreach(newPassword || '', { email: user.email });
      if (!pwdCheck.valid) {
        res.status(400).json({ error: pwdCheck.reason });
        return;
      }

      const nextHash = await hashPassword(newPassword!);
      const now = new Date();
      await withDbRetry(() =>
        db
          .update(users)
          .set({ passwordHash: nextHash, passwordChangedAt: now, updatedAt: now })
          .where(eq(users.id, user.id))
      );

      // Revoke all other device sessions on password change
      const revokedOthers = await revokeOtherUserSessions(user.id, req.authUser!.sessionId);
      invalidateUserSessionCache(user.id);
      loginFailureThrottle.clearAccountLockouts(user.email);

      void recordSecurityAuditEvent({
        userId: user.id,
        actorEmail: user.email,
        eventType: 'password_changed',
        outcome: 'success',
        req,
        details: { revokedOtherSessions: revokedOthers, hibpChecked: Boolean(pwdCheck.hibpChecked) },
      });

      res.json({
        ok: true,
        revokedOtherSessions: revokedOthers,
        message: 'Password updated securely and other device sessions were signed out.',
      });
    } catch (err) {
      console.error('Change password error:', err);
      res.status(500).json({ error: 'Could not update password.' });
    }
  });

  // ---------- Password Recovery (IP + Email Rate Limited & Non-Enumerating) ----------

  app.post('/api/auth/forgot-password', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const ipRl = authRateLimiter.check(`forgot-ip:${ip}`, 10, 15 * 60 * 1000);
      if (!ipRl.allowed) {
        res.setHeader('Retry-After', String(ipRl.retryAfterSec));
        res.status(429).json({ error: `Too many recovery requests. Try again in ${ipRl.retryAfterSec}s.` });
        return;
      }

      const { email } = req.body as { email?: string };
      if (!email || !isValidEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }

      const normalizedEmail = normalizeEmail(email);
      const acctRl = authRateLimiter.check(`forgot-acct:${ip}:${normalizedEmail}`, 3, 15 * 60 * 1000);
      if (!acctRl.allowed) {
        res.setHeader('Retry-After', String(acctRl.retryAfterSec));
        void recordSecurityAuditEvent({
          actorEmail: normalizedEmail,
          eventType: 'password_reset_throttled',
          outcome: 'blocked',
          req,
          details: { retryAfterSec: acctRl.retryAfterSec },
        });
        res.status(429).json({ error: `Too many recovery requests for this email. Try again in ${acctRl.retryAfterSec}s.` });
        return;
      }

      const rows = await withDbRetry(() =>
        db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, normalizedEmail))
          .limit(1)
      );

      const genericMessage =
        'If an account matches this email, a single-use password recovery code has been issued (valid for 30 minutes).';

      if (!rows[0]) {
        void recordSecurityAuditEvent({
          actorEmail: normalizedEmail,
          eventType: 'password_reset_requested',
          outcome: 'success',
          req,
          details: { accountMatched: false },
        });
        res.json({ ok: true, message: genericMessage });
        return;
      }

      const { rawCode } = await createSingleUseAuthToken(rows[0].id, 'password_reset');
      void recordSecurityAuditEvent({
        userId: rows[0].id,
        actorEmail: normalizedEmail,
        eventType: 'password_reset_requested',
        outcome: 'success',
        req,
        details: { accountMatched: true },
      });

      res.json({
        ok: true,
        message: genericMessage,
        ...(process.env.SMTP_HOST ? {} : { recoveryCode: rawCode }),
      });
    } catch (err) {
      console.error('Forgot password error:', err);
      res.status(500).json({ error: 'Could not start password recovery.' });
    }
  });

  app.post('/api/auth/reset-password', async (req, res) => {
    try {
      const ip = getClientIp(req);
      const { email, recoveryCode, newPassword } = req.body as {
        email?: string;
        recoveryCode?: string;
        newPassword?: string;
      };

      const normalizedEmail = email ? normalizeEmail(email) : 'invalid';
      const rl = authRateLimiter.check(`reset:${ip}:${normalizedEmail}`, 5, 15 * 60 * 1000);
      if (!rl.allowed) {
        res.setHeader('Retry-After', String(rl.retryAfterSec));
        res.status(429).json({ error: `Too many reset attempts. Try again in ${rl.retryAfterSec}s.` });
        return;
      }

      if (!email || !isValidEmail(email) || !recoveryCode) {
        res.status(400).json({ error: 'Email and recovery code are required.' });
        return;
      }

      const pwdCheck = await validatePasswordStrengthAndBreach(newPassword || '', { email: normalizedEmail });
      if (!pwdCheck.valid) {
        res.status(400).json({ error: pwdCheck.reason });
        return;
      }

      const rows = await withDbRetry(() =>
        db
          .select({ id: users.id })
          .from(users)
          .where(eq(users.email, normalizedEmail))
          .limit(1)
      );

      if (!rows[0]) {
        res.status(400).json({ error: 'Invalid or expired recovery code.' });
        return;
      }

      const valid = await consumeSingleUseAuthToken(rows[0].id, 'password_reset', recoveryCode);
      if (!valid) {
        void recordSecurityAuditEvent({
          userId: rows[0].id,
          actorEmail: normalizedEmail,
          eventType: 'password_reset_failed',
          outcome: 'failure',
          req,
        });
        res.status(400).json({ error: 'Invalid or expired recovery code.' });
        return;
      }

      const nextHash = await hashPassword(newPassword!);
      const now = new Date();
      await withDbRetry(() =>
        db
          .update(users)
          .set({ passwordHash: nextHash, passwordChangedAt: now, updatedAt: now })
          .where(eq(users.id, rows[0].id))
      );

      // Revoke all active sessions & clear any temporary login lockouts so legitimate user recovers immediately
      await revokeOtherUserSessions(rows[0].id, null);
      invalidateUserSessionCache(rows[0].id);
      loginFailureThrottle.clearAccountLockouts(normalizedEmail);

      void recordSecurityAuditEvent({
        userId: rows[0].id,
        actorEmail: normalizedEmail,
        eventType: 'password_reset_completed',
        outcome: 'success',
        req,
        details: { hibpChecked: Boolean(pwdCheck.hibpChecked) },
      });

      res.json({ ok: true, message: 'Password updated successfully. Please sign in with your new password.' });
    } catch (err) {
      console.error('Reset password error:', err);
      res.status(500).json({ error: 'Could not reset password.' });
    }
  });

  app.delete('/api/auth/account', requireUserAuth, requireVerifiedEmail, async (req: AuthRequest, res) => {
    try {
      const { confirmText, currentPassword, mfaCode } = (req.body || {}) as {
        confirmText?: string;
        currentPassword?: string;
        mfaCode?: string;
      };
      if (confirmText !== 'DELETE') {
        res.status(400).json({ error: 'Type DELETE to confirm permanent account deletion.' });
        return;
      }

      const userRows = await withDbRetry(() =>
        db.select().from(users).where(eq(users.id, req.authUser!.id)).limit(1)
      );
      const user = userRows[0];
      if (!user) {
        res.status(404).json({ error: 'Account not found.' });
        return;
      }

      // Step-up verification for sensitive permanent deletion
      if (user.passwordHash) {
        if (!currentPassword || !(await verifyPassword(currentPassword, user.passwordHash))) {
          res.status(401).json({ error: 'Please enter your current password to confirm permanent account deletion.' });
          return;
        }
      }
      if (user.mfaEnabled && user.mfaSecretEncrypted) {
        const secret = decryptMfaSecret(user.mfaSecretEncrypted);
        if (!mfaCode || !secret || !verifyTotpCode(secret, mfaCode)) {
          res.status(401).json({ error: 'Please enter your 6-digit authenticator code to delete your account.' });
          return;
        }
      }

      const userId = req.authUser!.id;
      const actorEmail = req.authUser!.email;
      await deleteUserAccount(userId);
      invalidateUserSessionCache(userId);
      clearSessionCookie(req, res);

      void recordSecurityAuditEvent({
        userId: null,
        actorEmail,
        eventType: 'account_deleted',
        outcome: 'success',
        req,
      });

      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Account deletion failed.' });
    }
  });

  // Personal security event feed (strictly scoped to req.authUser!.id)
  app.get('/api/security/audit-logs', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const logs = await withDbRetry(() =>
        db
          .select({
            id: securityAuditLogs.id,
            eventType: securityAuditLogs.eventType,
            outcome: securityAuditLogs.outcome,
            ipAddress: securityAuditLogs.ipAddress,
            detailsJson: securityAuditLogs.detailsJson,
            createdAt: securityAuditLogs.createdAt,
          })
          .from(securityAuditLogs)
          .where(eq(securityAuditLogs.userId, req.authUser!.id))
          .orderBy(desc(securityAuditLogs.createdAt))
          .limit(30)
      );

      res.json({
        logs: logs.map((l) => ({
          id: l.id,
          eventType: l.eventType,
          outcome: l.outcome,
          ipAddress: l.ipAddress,
          details: l.detailsJson,
          createdAt: l.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      res.status(500).json({ error: 'Could not load security audit logs.' });
    }
  });

  // ============================================================
  // B. PERSISTENT PER-USER WORKSPACE, SYNC, IDOR-PROOF TASKS & HISTORY
  // ============================================================

  app.get('/api/state', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const envelope = await loadUserWorkspace(req.authUser!.id, {
        displayName: req.authUser!.displayName,
        studentGoal: req.authUser!.studentGoal,
      });
      res.json(envelope);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to load workspace.' });
    }
  });

  app.put('/api/state', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const body = req.body as {
        state?: SonalAppState;
        baseVersion?: number;
        force?: boolean;
      } & Partial<SonalAppState>;

      const incoming = (body?.state || body) as SonalAppState;
      if (!incoming || !Array.isArray(incoming.tasks) || !incoming.settings) {
        res.status(400).json({ error: 'Invalid application state payload.' });
        return;
      }

      // Strictly scoped to server-authenticated req.authUser!.id (ignores any client-supplied userId)
      const saved = await saveUserWorkspace(req.authUser!.id, incoming, {
        baseVersion: typeof body.baseVersion === 'number' ? body.baseVersion : undefined,
        force: Boolean(body.force),
      });

      if (saved.conflict) {
        res.status(409).json(saved);
        return;
      }

      res.json({ ok: true, version: saved.version, updatedAt: saved.updatedAt });
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to persist state.' });
    }
  });

  // Direct-object Task endpoints strictly enforced by PostgreSQL RLS + authenticated userId (IDOR-proof)
  app.get('/api/tasks/:taskId', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const taskId = String(req.params.taskId || '').trim();
      if (!taskId) {
        res.status(400).json({ error: 'Task ID is required.' });
        return;
      }
      const task = await getUserTaskById(req.authUser!.id, taskId);
      if (!task) {
        res.status(404).json({ error: 'Task not found.' });
        return;
      }
      res.json({ task });
    } catch (err) {
      res.status(500).json({ error: 'Failed to load task.' });
    }
  });

  app.delete('/api/tasks/:taskId', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const taskId = String(req.params.taskId || '').trim();
      if (!taskId) {
        res.status(400).json({ error: 'Task ID is required.' });
        return;
      }
      const deleted = await deleteUserTaskById(req.authUser!.id, taskId);
      if (!deleted) {
        res.status(404).json({ error: 'Task not found.' });
        return;
      }
      res.json({ ok: true });
    } catch (err) {
      res.status(500).json({ error: 'Failed to delete task.' });
    }
  });

  app.post('/api/state/reset', requireUserAuth, requireVerifiedEmail, async (req: AuthRequest, res) => {
    try {
      const fresh = await resetUserWorkspace(req.authUser!.id);
      void recordSecurityAuditEvent({
        userId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        eventType: 'workspace_reset',
        outcome: 'success',
        req,
      });
      res.json(fresh);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to reset workspace.' });
    }
  });

  app.get('/api/sync/status', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const status = await getUserSyncStatus(req.authUser!.id);
      res.json(status);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to check sync status.' });
    }
  });

  app.get('/api/history', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const result = await queryUserActivityHistory(req.authUser!.id, {
        dateFrom: typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
        dateTo: typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined,
        activityType: typeof req.query.activityType === 'string' ? req.query.activityType : undefined,
        category: typeof req.query.category === 'string' ? req.query.category : undefined,
        search: typeof req.query.search === 'string' ? req.query.search : undefined,
        page: req.query.page ? Number(req.query.page) : 1,
        pageSize: req.query.pageSize ? Number(req.query.pageSize) : 30,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to query activity history.' });
    }
  });

  app.get('/api/account/export', requireUserAuth, requireVerifiedEmail, async (req: AuthRequest, res) => {
    try {
      const data = await exportUserAccountData(req.authUser!.id);
      void recordSecurityAuditEvent({
        userId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        eventType: 'account_data_exported',
        outcome: 'success',
        req,
      });
      res.json(data);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Failed to export data.' });
    }
  });

  // ============================================================
  // C. SERVER-SIDE PROTECTED ADMINISTRATIVE ROUTES (RBAC + VERIFIED)
  // ============================================================

  app.get('/api/admin/overview', requireUserAuth, requireVerifiedEmail, requireAdmin, async (_req: AuthRequest, res) => {
    try {
      const [userCountRow] = await db.select({ total: count() }).from(users);
      const [sessionCountRow] = await db.select({ total: count() }).from(userSessions);
      const [auditCountRow] = await db.select({ total: count() }).from(securityAuditLogs);
      res.json({
        totalUsers: Number(userCountRow?.total || 0),
        totalSessionsRecorded: Number(sessionCountRow?.total || 0),
        totalSecurityEvents: Number(auditCountRow?.total || 0),
      });
    } catch (err) {
      res.status(500).json({ error: 'Could not load admin security overview.' });
    }
  });

  app.get('/api/admin/audit-logs', requireUserAuth, requireVerifiedEmail, requireAdmin, async (_req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          id: securityAuditLogs.id,
          userId: securityAuditLogs.userId,
          actorEmail: securityAuditLogs.actorEmail,
          eventType: securityAuditLogs.eventType,
          outcome: securityAuditLogs.outcome,
          ipAddress: securityAuditLogs.ipAddress,
          detailsJson: securityAuditLogs.detailsJson,
          createdAt: securityAuditLogs.createdAt,
        })
        .from(securityAuditLogs)
        .orderBy(desc(securityAuditLogs.createdAt))
        .limit(100);

      res.json({
        logs: rows.map((r) => ({
          ...r,
          createdAt: r.createdAt.toISOString(),
        })),
      });
    } catch (err) {
      res.status(500).json({ error: 'Could not load global security audit logs.' });
    }
  });

  app.patch('/api/admin/users/:targetUserId/role', requireUserAuth, requireVerifiedEmail, requireAdmin, async (req: AuthRequest, res) => {
    try {
      const targetUserId = String(req.params.targetUserId || '').trim();
      const { role } = req.body as { role?: string };
      if (role !== 'user' && role !== 'admin') {
        res.status(400).json({ error: 'Role must be either "user" or "admin".' });
        return;
      }
      if (targetUserId === req.authUser!.id && role !== 'admin') {
        res.status(400).json({ error: 'Administrators cannot demote their own active account.' });
        return;
      }

      const updated = await db
        .update(users)
        .set({ role, updatedAt: new Date() })
        .where(eq(users.id, targetUserId))
        .returning({ id: users.id, email: users.email, role: users.role });

      if (!updated[0]) {
        res.status(404).json({ error: 'Target user not found.' });
        return;
      }

      invalidateUserSessionCache(targetUserId);
      void recordSecurityAuditEvent({
        userId: req.authUser!.id,
        actorEmail: req.authUser!.email,
        eventType: 'admin_role_updated',
        outcome: 'success',
        req,
        details: { targetUserId, nextRole: role },
      });

      res.json({ ok: true, user: updated[0] });
    } catch (err) {
      res.status(500).json({ error: 'Could not update user role.' });
    }
  });

  // ============================================================
  // D. AI LEARNING ENGINE & PERSONALIZED AI ENDPOINTS (AUTH-GATED)
  // ============================================================

  app.post('/api/engine/analyze', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const bodyState = req.body?.state as SonalAppState | undefined;
      const state =
        bodyState && Array.isArray(bodyState.tasks) && bodyState.settings
          ? bodyState
          : (await loadUserWorkspace(req.authUser!.id)).state;
      const consentMemory = Boolean(state.privacyConsents?.consentMemory);
      const consentAnalytics = Boolean(state.privacyConsents?.consentAnalytics);

      const personalMemories = consentMemory ? extractPersonalMemories(state) : state.personalMemories;
      const predictions = consentAnalytics ? generateEvidenceBasedPredictions(state) : state.predictions;
      const accuracy = computePredictionAccuracy(predictions);
      const recommendations = consentAnalytics
        ? generatePersonalizedRecommendations(state, personalMemories, predictions)
        : [];

      res.json({
        processedAt: new Date().toISOString(),
        consentsApplied: { consentMemory, consentAnalytics },
        personalMemories,
        predictions,
        accuracy,
        recommendations,
      });
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : 'AI Learning Engine analysis failed.',
      });
    }
  });

  // Protected: never leaks server configuration or raw env var names to unauthenticated callers
  app.get('/api/ai/providers', requireUserAuth, (_req: AuthRequest, res) => {
    const safeProviders = getProviderAvailability().map(({ id, name, model, configured, role }) => ({
      id,
      name,
      model,
      configured,
      role,
    }));
    res.json({ providers: safeProviders });
  });

  app.post('/api/ai/chat', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const { message, provider = 'gemini', sectionContext, contextSummary, style = 'mentor', language = 'en-IN' } =
        req.body as {
          message?: string;
          provider?: AiProviderId;
          sectionContext?: string;
          contextSummary?: string;
          style?: string;
          language?: string;
        };

      if (!message || typeof message !== 'string' || !message.trim()) {
        res.status(400).json({ error: 'Message text is required.' });
        return;
      }

      const langNote =
        language === 'hi-IN'
          ? 'Respond naturally in helpful Hindi/Hinglish unless the user writes purely in English.'
          : 'Respond in clear, encouraging English (understand Hindi phrases seamlessly if the user uses them).';

      const systemInstruction = `You are Sonal, a personal AI student assistant, study mentor, routine optimizer, and wellness companion for authenticated user ${req.authUser!.displayName}.
Tone/style: ${style}. ${langNote}
Current app screen: ${sectionContext || 'dashboard'}.
Permitted Personal Life Memory & Live Student Context (selectively retrieved strictly from this user's own database):
${contextSummary || 'No extra context provided.'}
Guidelines:
- Give concrete, actionable advice grounded strictly in the student's recorded tasks, priorities (MOST_IMP > IMP > MID > LESS > LEAST), personal memories, evidence-backed predictions, and recent audit changes.
- Never invent unrecorded user habits, never claim an activity was completed unless explicitly recorded, and never claim to train external AI provider models on user data.
- Clearly note uncertainty if historical evidence is limited.
- Never give medical diagnoses; keep wellness advice practical and safe.
- Keep answers crisp and readable (3-6 sentences or clean short bullet points unless explaining a technical chapter).`;

      const result = await generateAssistantReply({
        provider,
        systemInstruction,
        prompt: message.trim().slice(0, 4000),
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'AI assistant request failed.',
      });
    }
  });

  app.post('/api/ai/roadmap', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const { goal, dailyStudyHours = 2.5, pace = 'Balanced' } = req.body as {
        goal?: string;
        dailyStudyHours?: number;
        pace?: string;
      };
      if (!goal || typeof goal !== 'string' || goal.trim().length < 2) {
        res.status(400).json({ error: 'Please enter a valid career goal or subject.' });
        return;
      }
      const roadmap = await generateStructuredRoadmap(goal.trim().slice(0, 120), Number(dailyStudyHours) || 2, pace);
      res.json(roadmap);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to generate learning roadmap.' });
    }
  });

  app.post('/api/ai/chapter-notes', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const { goal, subjectName, chapterTitle } = req.body as {
        goal?: string;
        subjectName?: string;
        chapterTitle?: string;
      };
      if (!subjectName || !chapterTitle) {
        res.status(400).json({ error: 'Subject name and chapter title are required.' });
        return;
      }
      const data = await generateChapterNotes(goal || 'General Studies', subjectName, chapterTitle);
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to generate chapter notes.' });
    }
  });

  app.post('/api/ai/teach', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const {
        mode = 'story',
        subjectName,
        chapterTitle,
        studentPrompt,
        questionPrompt,
        studentAnswer,
        provider = 'gemini',
      } = req.body as {
        mode?: 'story' | 'simplify' | 'alternative' | 'ask' | 'evaluate';
        subjectName?: string;
        chapterTitle?: string;
        studentPrompt?: string;
        questionPrompt?: string;
        studentAnswer?: string;
        provider?: AiProviderId;
      };

      let prompt = '';
      let systemInstruction =
        'You are Sonal AI Teacher. Teach like a brilliant mentor telling a vivid, memorable story connected to everyday life. Start intuitively, then build mathematical/technical depth, explain why it matters, and end with one thought-provoking conceptual question (without giving away the answer).';

      if (mode === 'evaluate') {
        systemInstruction =
          'You are Sonal AI Teacher evaluating a student answer. First acknowledge what the student got right, clearly diagnose any misconception, explain the reasoning step by step, and suggest one follow-up adjustment in difficulty.';
        prompt = `Chapter: ${chapterTitle} (${subjectName})\nQuestion: ${questionPrompt}\nStudent's Attempt: ${studentAnswer}\nEvaluate the student's answer constructively.`;
      } else if (mode === 'simplify') {
        prompt = `Explain "${chapterTitle}" in "${subjectName}" using the simplest everyday analogy possible before reconnecting it to the core concept.`;
      } else if (mode === 'alternative') {
        prompt = `Give a completely different intuitive perspective or mental model for "${chapterTitle}" in "${subjectName}", connecting it to another engineering or real-world domain.`;
      } else if (mode === 'ask' && studentPrompt) {
        prompt = `Chapter: ${chapterTitle} (${subjectName}). Student's question: ${studentPrompt}`;
      } else {
        prompt = `Teach "${chapterTitle}" in "${subjectName}" as an engaging story with a concrete everyday example, explain why it matters in practice, and finish by posing one conceptual check question for me to answer.`;
      }

      const result = await generateAssistantReply({ provider, systemInstruction, prompt });
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'AI Teacher request failed.' });
    }
  });

  app.post('/api/ai/recommend-videos', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const { subjectName, chapterTitle } = req.body as { subjectName?: string; chapterTitle?: string };
      if (!subjectName || !chapterTitle) {
        res.status(400).json({ error: 'Subject name and chapter title are required.' });
        return;
      }
      const data = await searchVerifiedLectures(subjectName, chapterTitle);
      res.json(data);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to fetch verified lectures.' });
    }
  });

  app.post('/api/ai/routine-analysis', requireUserAuth, async (req: AuthRequest, res) => {
    try {
      const { summary, provider = 'gemini' } = req.body as { summary?: string; provider?: AiProviderId };
      const result = await generateAssistantReply({
        provider,
        systemInstruction:
          'You are Sonal Routine Analyst. Analyze the student’s actual productivity numbers and provide 4 concise, constructive, specific coaching insights (never generic fluff, never silently change preferences).',
        prompt: `Analyze this student's weekly routine telemetry and write 4 concrete coaching recommendations:\n${summary || ''}`,
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: err instanceof Error ? err.message : 'Failed to analyze routine.' });
    }
  });

  // ============================================================
  // E. SONAL REAL-TIME VOICE CONVERSATION (GEMINI LIVE API)
  // ============================================================
  registerLiveVoiceRoutes(app);

  // Ensure unused symbol lint stays clean
  void CSRF_COOKIE_NAME;

  const httpServer = http.createServer(app);
  setupLiveVoiceWebSocket(httpServer, allowedOrigins);

  if (isProduction) {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res, next) => {
      if (req.path.startsWith('/api/')) return next();
      const indexHtml = path.join(distPath, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build not found');
      }
    });
  } else {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: hmrDisabled ? false : true,
        ws: { server: httpServer },
        watch: hmrDisabled ? null : {},
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Tcmd.A server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Tcmd.A server:', err);
  process.exit(1);
});
