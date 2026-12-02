export interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

/**
 * Ephemeral in-memory TTL cache (Redis-style support layer).
 * Never the sole store for permanent user records; invalidated on writes.
 */
export class TtlCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly maxEntries: number;

  constructor(maxEntries = 500) {
    this.maxEntries = maxEntries;
  }

  get(key: string, now = Date.now()): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= now) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  set(key: string, value: T, ttlMs: number, now = Date.now()): void {
    if (this.store.size >= this.maxEntries && !this.store.has(key)) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, { value, expiresAt: now + Math.max(100, ttlMs) });
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  deleteByPrefix(prefix: string): void {
    for (const key of this.store.keys()) {
      if (key.startsWith(prefix)) {
        this.store.delete(key);
      }
    }
  }

  clear(): void {
    this.store.clear();
  }

  size(): number {
    return this.store.size;
  }
}

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSec: number;
}

/**
 * Sliding-window rate limiter for authentication, recovery, and verification endpoints.
 */
export class SlidingWindowRateLimiter {
  private readonly buckets = new Map<string, number[]>();

  check(key: string, maxRequests: number, windowMs: number, now = Date.now()): RateLimitResult {
    const cutoff = now - windowMs;
    const prev = this.buckets.get(key) || [];
    const active = prev.filter((ts) => ts > cutoff);

    if (active.length >= maxRequests) {
      const oldest = active[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      this.buckets.set(key, active);
      return { allowed: false, remaining: 0, retryAfterSec };
    }

    active.push(now);
    this.buckets.set(key, active);
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - active.length),
      retryAfterSec: 0,
    };
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }

  clear(): void {
    this.buckets.clear();
  }
}

export interface FailureThrottleState {
  failures: number[];
  lockedUntil: number;
  lockoutStage: number;
}

export interface AuthThrottleDecision {
  allowed: boolean;
  retryAfterSec: number;
  delayMs: number;
  failureCount: number;
  locked: boolean;
}

export interface AuthThrottleConfig {
  maxAttempts: number;
  windowMs: number;
  baseLockoutMs: number;
  maxLockoutMs: number;
}

export const DEFAULT_LOGIN_THROTTLE_CONFIG: AuthThrottleConfig = {
  maxAttempts: Math.max(3, Number(process.env.AUTH_MAX_LOGIN_ATTEMPTS || 5)),
  windowMs: Math.max(60_000, Number(process.env.AUTH_LOGIN_WINDOW_MINUTES || 15) * 60 * 1000),
  baseLockoutMs: Math.max(30_000, Number(process.env.AUTH_BASE_LOCKOUT_SECONDS || 300) * 1000), // 5 min initial temporary lockout
  maxLockoutMs: Math.max(60_000, Number(process.env.AUTH_MAX_LOCKOUT_SECONDS || 900) * 1000), // 15 min cap (never permanent!)
};

/**
 * Progressive delay & temporary lockout tracker keyed by (IP + account) and IP.
 * Protects against brute force while preventing permanent account lockout DoS.
 */
export class AuthFailureThrottle {
  private readonly states = new Map<string, FailureThrottleState>();

  private getActiveState(key: string, windowMs: number, now: number): FailureThrottleState {
    const current = this.states.get(key) || { failures: [], lockedUntil: 0, lockoutStage: 0 };
    const cutoff = now - windowMs;
    const recent = current.failures.filter((ts) => ts > cutoff);
    const next: FailureThrottleState = {
      failures: recent,
      lockedUntil: current.lockedUntil > now ? current.lockedUntil : 0,
      lockoutStage: recent.length === 0 && current.lockedUntil <= now ? 0 : current.lockoutStage,
    };
    this.states.set(key, next);
    return next;
  }

  checkBeforeAttempt(
    key: string,
    config: AuthThrottleConfig = DEFAULT_LOGIN_THROTTLE_CONFIG,
    now = Date.now()
  ): AuthThrottleDecision {
    const state = this.getActiveState(key, config.windowMs, now);
    if (state.lockedUntil > now) {
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil((state.lockedUntil - now) / 1000)),
        delayMs: 0,
        failureCount: state.failures.length,
        locked: true,
      };
    }

    // Progressive delay before hard temporary lockout kicks in
    const count = state.failures.length;
    const delayMs = count >= 4 ? 2000 : count >= 3 ? 1000 : count >= 2 ? 400 : 0;
    return {
      allowed: true,
      retryAfterSec: 0,
      delayMs,
      failureCount: count,
      locked: false,
    };
  }

  recordFailure(
    key: string,
    config: AuthThrottleConfig = DEFAULT_LOGIN_THROTTLE_CONFIG,
    now = Date.now()
  ): AuthThrottleDecision {
    const state = this.getActiveState(key, config.windowMs, now);
    state.failures.push(now);

    if (state.failures.length >= config.maxAttempts) {
      state.lockoutStage = Math.min(state.lockoutStage + 1, 3);
      const lockoutMs = Math.min(config.maxLockoutMs, config.baseLockoutMs * 2 ** (state.lockoutStage - 1));
      state.lockedUntil = now + lockoutMs;
      this.states.set(key, state);
      return {
        allowed: false,
        retryAfterSec: Math.max(1, Math.ceil(lockoutMs / 1000)),
        delayMs: 0,
        failureCount: state.failures.length,
        locked: true,
      };
    }

    this.states.set(key, state);
    const delayMs = state.failures.length >= 4 ? 2000 : state.failures.length >= 3 ? 1000 : 0;
    return {
      allowed: true,
      retryAfterSec: 0,
      delayMs,
      failureCount: state.failures.length,
      locked: false,
    };
  }

  clearKey(key: string): void {
    this.states.delete(key);
  }

  clearAccountLockouts(emailNormalized: string): void {
    const suffix = `:${emailNormalized}`;
    for (const key of this.states.keys()) {
      if (key.endsWith(suffix)) {
        this.states.delete(key);
      }
    }
  }
}

export const authRateLimiter = new SlidingWindowRateLimiter();
export const loginFailureThrottle = new AuthFailureThrottle();
export const workspaceCache = new TtlCache<unknown>(200);
export const sessionCache = new TtlCache<unknown>(500);
