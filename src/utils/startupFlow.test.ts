import test from 'node:test';
import assert from 'node:assert/strict';
import {
  SESSION_BOOTSTRAP_TIMEOUT_MS,
  SPLASH_FADE_OUT_MS,
  SPLASH_MAX_WAIT_MS,
  SPLASH_MIN_DURATION_MS,
  canBeginSplashFadeOut,
  resolveInitialPublicView,
  resolveStartupDestination,
  resolveUnauthenticatedPublicView,
  shouldBypassSplashDelay,
} from './startupFlow';

test('startup timing bounds guarantee brief ~1s splash and prevent indefinite hang', () => {
  assert.ok(SPLASH_MIN_DURATION_MS >= 800 && SPLASH_MIN_DURATION_MS <= 1200);
  assert.ok(SPLASH_FADE_OUT_MS >= 200 && SPLASH_FADE_OUT_MS <= 450);
  assert.ok(SPLASH_MAX_WAIT_MS > SPLASH_MIN_DURATION_MS && SPLASH_MAX_WAIT_MS <= 6000);
  assert.ok(SESSION_BOOTSTRAP_TIMEOUT_MS <= SPLASH_MAX_WAIT_MS);
});

test('resolveInitialPublicView maps query params accurately and defaults to home', () => {
  assert.equal(resolveInitialPublicView(''), 'home');
  assert.equal(resolveInitialPublicView('', '/'), 'home');
  assert.equal(resolveInitialPublicView('', '/dashboard'), 'login');
  assert.equal(resolveInitialPublicView('', '/tasks'), 'login');
  assert.equal(resolveInitialPublicView('', '/settings'), 'login');
  assert.equal(resolveInitialPublicView('?view=login'), 'login');
  assert.equal(resolveInitialPublicView('?autostart=1'), 'login');
  assert.equal(resolveInitialPublicView('?view=register'), 'register');
  assert.equal(resolveInitialPublicView('?view=signup'), 'register');
  assert.equal(resolveInitialPublicView('?view=signup&autostart=1'), 'register');
  assert.equal(resolveInitialPublicView('?view=signup', '/dashboard'), 'register');
  assert.equal(shouldBypassSplashDelay(''), false);
  assert.equal(shouldBypassSplashDelay('?autostart=1'), true);
});

test('returning authenticated user routes directly to dashboard with zero login screen mount', () => {
  // While auth check is still running -> stay in loading (under splash)
  assert.equal(
    resolveStartupDestination({
      authReady: false,
      hasAuthenticatedUser: false,
      emailVerified: false,
      showVerificationGate: false,
      workspaceLoading: true,
      splashDismissed: false,
      forceReady: false,
    }),
    'loading'
  );

  // Auth resolved with user, workspace still hydrating during initial launch -> hold under splash
  assert.equal(
    resolveStartupDestination({
      authReady: true,
      hasAuthenticatedUser: true,
      emailVerified: true,
      showVerificationGate: false,
      workspaceLoading: true,
      splashDismissed: false,
      forceReady: false,
    }),
    'loading'
  );

  // Auth + workspace ready -> straight to dashboard
  assert.equal(
    resolveStartupDestination({
      authReady: true,
      hasAuthenticatedUser: true,
      emailVerified: true,
      showVerificationGate: false,
      workspaceLoading: false,
      splashDismissed: false,
      forceReady: false,
    }),
    'dashboard'
  );
});

test('unauthenticated, expired, and offline startups never bypass auth into dashboard', () => {
  assert.equal(
    resolveStartupDestination({
      authReady: true,
      hasAuthenticatedUser: false,
      emailVerified: false,
      showVerificationGate: false,
      workspaceLoading: false,
      splashDismissed: false,
      forceReady: false,
    }),
    'public'
  );

  // Even when maxWait forceReady triggers during offline hang, unauthenticated user goes to public, never dashboard
  assert.equal(
    resolveStartupDestination({
      authReady: false,
      hasAuthenticatedUser: false,
      emailVerified: false,
      showVerificationGate: false,
      workspaceLoading: true,
      splashDismissed: false,
      forceReady: true,
    }),
    'public'
  );
});

test('expired session and manual logout redirect safely to login while first-time visitors see home', () => {
  assert.equal(resolveUnauthenticatedPublicView('home', 'unauthenticated'), 'home');
  assert.equal(resolveUnauthenticatedPublicView('home', 'offline'), 'home');
  assert.equal(resolveUnauthenticatedPublicView('home', 'expired'), 'login');
  assert.equal(resolveUnauthenticatedPublicView('home', 'manual_logout'), 'login');
  assert.equal(resolveUnauthenticatedPublicView('register', 'expired'), 'login');
  assert.equal(resolveUnauthenticatedPublicView('register', 'unauthenticated'), 'register');
});

test('canBeginSplashFadeOut waits for both destination readiness and minimum ~1s duration, with hard cap', () => {
  assert.equal(
    canBeginSplashFadeOut({ destination: 'dashboard', minElapsed: false, maxWaitReached: false }),
    false
  );
  assert.equal(
    canBeginSplashFadeOut({ destination: 'loading', minElapsed: true, maxWaitReached: false }),
    false
  );
  assert.equal(
    canBeginSplashFadeOut({ destination: 'dashboard', minElapsed: true, maxWaitReached: false }),
    true
  );
  assert.equal(
    canBeginSplashFadeOut({ destination: 'loading', minElapsed: false, maxWaitReached: true }),
    true
  );
});
