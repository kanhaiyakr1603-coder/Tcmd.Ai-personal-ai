export type PublicView = 'home' | 'login' | 'register';

export type SessionResolutionReason =
  | 'initial'
  | 'restored'
  | 'unauthenticated'
  | 'expired'
  | 'manual_logout'
  | 'offline';

export type StartupDestination = 'loading' | 'dashboard' | 'verify_email' | 'public';

export type SplashPhase = 'visible' | 'fading' | 'hidden';

/** Minimum splash display duration (~1s) for a smooth, intentional native-like launch. */
export const SPLASH_MIN_DURATION_MS = 950;

/** Smooth fade-out duration when crossfading from splash to the resolved screen. */
export const SPLASH_FADE_OUT_MS = 320;

/** Hard upper bound so the splash screen can never remain stuck indefinitely. */
export const SPLASH_MAX_WAIT_MS = 4500;

/** Network timeout for initial session restoration so offline/stalled links fail gracefully. */
export const SESSION_BOOTSTRAP_TIMEOUT_MS = 4000;

/** Network timeout for initial workspace hydration before falling back to per-user cache. */
export const WORKSPACE_HYDRATION_TIMEOUT_MS = 4500;

export function resolveInitialPublicView(search: string, pathname = '/'): PublicView {
  const params = new URLSearchParams(search || '');
  const view = params.get('view');
  if (view === 'register' || view === 'signup') return 'register';
  if (view === 'login' || params.get('autostart') === '1') return 'login';
  const normalizedPath = (pathname || '/').trim().toLowerCase().replace(/\/+$/, '') || '/';
  if (normalizedPath !== '/' && normalizedPath !== '/home') {
    return 'login';
  }
  return 'home';
}

export function shouldBypassSplashDelay(search: string): boolean {
  const params = new URLSearchParams(search || '');
  return params.get('autostart') === '1';
}

/**
 * Resolves which public screen to show when the user is unauthenticated.
 * Expired sessions and explicit manual logouts always land cleanly on Login;
 * first-time visitors land on the Welcome / Homepage (or query-requested view).
 */
export function resolveUnauthenticatedPublicView(
  currentView: PublicView,
  reason: SessionResolutionReason
): PublicView {
  if (reason === 'expired' || reason === 'manual_logout') {
    return 'login';
  }
  return currentView;
}

/**
 * Determines which top-level destination should be mounted once auth resolves.
 * Never returns 'dashboard' unless a verified accountUser exists.
 */
export function resolveStartupDestination(input: {
  authReady: boolean;
  hasAuthenticatedUser: boolean;
  emailVerified: boolean;
  showVerificationGate: boolean;
  workspaceLoading: boolean;
  splashDismissed: boolean;
  forceReady: boolean;
}): StartupDestination {
  if (!input.authReady && !input.forceReady) {
    return 'loading';
  }
  if (!input.hasAuthenticatedUser) {
    return 'public';
  }
  // During initial startup, hold destination behind the splash until workspace is hydrated
  // (or hard safety timeout fires) so the dashboard paints ready without blank skeletons.
  if (!input.splashDismissed && input.workspaceLoading && !input.forceReady) {
    return 'loading';
  }
  if (!input.emailVerified && input.showVerificationGate) {
    return 'verify_email';
  }
  return 'dashboard';
}

/**
 * Determines whether the splash overlay is ready to begin its smooth fade-out.
 */
export function canBeginSplashFadeOut(input: {
  destination: StartupDestination;
  minElapsed: boolean;
  maxWaitReached: boolean;
}): boolean {
  if (input.maxWaitReached) {
    return true;
  }
  return input.destination !== 'loading' && input.minElapsed;
}
