import React, { useEffect, useState } from 'react';
import { RefreshCw, WifiOff } from 'lucide-react';
import { ActivityHistoryView } from './components/ActivityHistoryView';
import { AnalyticsView } from './components/AnalyticsView';
import { AuthGate } from './components/AuthGate';
import { EmailVerificationScreen } from './components/EmailVerificationScreen';
import { ErrorBoundary } from './components/ErrorBoundary';
import { FocusScreenTimeView } from './components/FocusScreenTimeView';
import { HealthView } from './components/HealthView';
import { HomeDashboard } from './components/HomeDashboard';
import { LandingHomepage } from './components/LandingHomepage';
import { Layout } from './components/Layout';
import { LearningView } from './components/LearningView';
import { LifeMemoryView } from './components/LifeMemoryView';
import { MotivationView } from './components/MotivationView';
import { RoutineView } from './components/RoutineView';
import { SettingsView } from './components/SettingsView';
import { SmartAlarmModal } from './components/SmartAlarmModal';
import { SonalAssistant } from './components/SonalAssistant';
import { StartupSplash } from './components/StartupSplash';
import { TasksView } from './components/TasksView';
import { SonalProvider, useSonal } from './context/SonalContext';
import {
  type PublicView,
  SPLASH_FADE_OUT_MS,
  SPLASH_MAX_WAIT_MS,
  SPLASH_MIN_DURATION_MS,
  type SplashPhase,
  canBeginSplashFadeOut,
  resolveInitialPublicView,
  resolveStartupDestination,
  resolveUnauthenticatedPublicView,
  shouldBypassSplashDelay,
} from './utils/startupFlow';

const ActiveModule: React.FC = () => {
  const { activeSection } = useSonal();

  switch (activeSection) {
    case 'dashboard':
      return <HomeDashboard />;
    case 'routine':
      return <RoutineView />;
    case 'tasks':
      return <TasksView />;
    case 'sonal':
      return <SonalAssistant mode="page" />;
    case 'memory':
      return <LifeMemoryView />;
    case 'history':
      return <ActivityHistoryView />;
    case 'learning':
      return <LearningView />;
    case 'health':
      return <HealthView />;
    case 'focus':
      return <FocusScreenTimeView />;
    case 'motivation':
      return <MotivationView />;
    case 'analytics':
      return <AnalyticsView />;
    case 'settings':
      return <SettingsView />;
    default:
      return <HomeDashboard />;
  }
};

const AppShell: React.FC = () => {
  const {
    accountUser,
    authReady,
    loading,
    sessionResolutionReason,
    startupOffline,
    retryStartupSession,
    toastMessage,
    showVerificationGate,
  } = useSonal();

  const [publicView, setPublicView] = useState<PublicView>(() =>
    resolveInitialPublicView(
      typeof window !== 'undefined' ? window.location.search : '',
      typeof window !== 'undefined' ? window.location.pathname : '/'
    )
  );
  const [minSplashElapsed, setMinSplashElapsed] = useState<boolean>(() =>
    shouldBypassSplashDelay(typeof window !== 'undefined' ? window.location.search : '')
  );
  const [maxSplashReached, setMaxSplashReached] = useState<boolean>(false);
  const [splashPhase, setSplashPhase] = useState<SplashPhase>('visible');
  const [retryingConnection, setRetryingConnection] = useState<boolean>(false);

  // Brief ~1s minimum splash display + hard safety cap so splash never hangs indefinitely
  useEffect(() => {
    const minTimer = minSplashElapsed
      ? null
      : window.setTimeout(() => setMinSplashElapsed(true), SPLASH_MIN_DURATION_MS);
    const maxTimer = window.setTimeout(() => setMaxSplashReached(true), SPLASH_MAX_WAIT_MS);
    return () => {
      if (minTimer !== null) window.clearTimeout(minTimer);
      window.clearTimeout(maxTimer);
    };
  }, [minSplashElapsed]);

  // Redirect expired sessions and explicit manual logouts cleanly to Login
  useEffect(() => {
    if (!accountUser) {
      setPublicView((prev) => resolveUnauthenticatedPublicView(prev, sessionResolutionReason));
    }
  }, [accountUser, sessionResolutionReason]);

  const destination = resolveStartupDestination({
    authReady,
    hasAuthenticatedUser: Boolean(accountUser),
    emailVerified: Boolean(accountUser?.emailVerified),
    showVerificationGate,
    workspaceLoading: loading,
    splashDismissed: splashPhase === 'hidden',
    forceReady: maxSplashReached,
  });

  // Trigger smooth fade-out once both minimum splash time and destination readiness are satisfied
  useEffect(() => {
    if (splashPhase !== 'visible') return;
    if (
      canBeginSplashFadeOut({
        destination,
        minElapsed: minSplashElapsed,
        maxWaitReached: maxSplashReached,
      })
    ) {
      setSplashPhase('fading');
    }
  }, [destination, minSplashElapsed, maxSplashReached, splashPhase]);

  // Unmount splash overlay cleanly after fade-out completes
  useEffect(() => {
    if (splashPhase !== 'fading') return;
    const hideTimer = window.setTimeout(() => setSplashPhase('hidden'), SPLASH_FADE_OUT_MS);
    return () => window.clearTimeout(hideTimer);
  }, [splashPhase]);

  const handleRetryConnection = async () => {
    setRetryingConnection(true);
    try {
      await retryStartupSession();
    } finally {
      setRetryingConnection(false);
    }
  };

  let resolvedContent: React.ReactNode = null;

  if (destination === 'public') {
    resolvedContent = (
      <>
        {startupOffline && (
          <div
            role="status"
            aria-live="polite"
            data-testid="startup-offline-banner"
            className="fixed bottom-5 left-1/2 -translate-x-1/2 z-50 w-[calc(100%-2rem)] max-w-md rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-solid)] px-4 py-2.5 shadow-lg flex items-center justify-between gap-3 text-xs text-[var(--theme-text-primary)]"
          >
            <div className="flex items-center gap-2">
              <WifiOff className="w-4 h-4 shrink-0 text-[var(--theme-warning)]" aria-hidden="true" />
              <span>Connection unavailable.</span>
            </div>
            <button
              type="button"
              disabled={retryingConnection}
              onClick={() => void handleRetryConnection()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--theme-button-primary)] hover:bg-[var(--theme-button-primary-hover)] disabled:opacity-60 text-[var(--theme-button-text)] px-3 py-1.5 font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              <RefreshCw className={`w-3 h-3 ${retryingConnection ? 'animate-spin' : ''}`} />
              <span>Retry</span>
            </button>
          </div>
        )}
        {publicView === 'home' ? (
          <LandingHomepage
            onGetStarted={() => setPublicView('register')}
            onSignIn={() => setPublicView('login')}
          />
        ) : (
          <AuthGate
            initialMode={publicView === 'register' ? 'register' : 'login'}
            onBackToHome={() => setPublicView('home')}
          />
        )}
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-6 right-6 z-50 max-w-sm rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-3 text-sm font-medium shadow-xl border border-slate-800 dark:border-slate-200"
          >
            {toastMessage}
          </div>
        )}
      </>
    );
  } else if (destination === 'verify_email') {
    resolvedContent = (
      <>
        <EmailVerificationScreen />
        {toastMessage && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-6 right-6 z-50 max-w-sm rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-4 py-3 text-sm font-medium shadow-xl border border-slate-800 dark:border-slate-200"
          >
            {toastMessage}
          </div>
        )}
      </>
    );
  } else if (destination === 'dashboard') {
    resolvedContent = (
      <>
        <Layout>
          <ActiveModule />
        </Layout>
        <SonalAssistant mode="drawer" />
        <SmartAlarmModal />
      </>
    );
  }

  return (
    <>
      {resolvedContent}
      {splashPhase !== 'hidden' && <StartupSplash fadingOut={splashPhase === 'fading'} />}
    </>
  );
};

export default function App() {
  return (
    <ErrorBoundary>
      <SonalProvider>
        <AppShell />
      </SonalProvider>
    </ErrorBoundary>
  );
}
