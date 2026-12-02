import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { createInitialState } from '../data/seedData';
import { apiFetch, setCsrfToken } from '../lib/apiClient';
import { signInWithGoogle, signOutFirebase } from '../lib/firebase';
import {
  SESSION_BOOTSTRAP_TIMEOUT_MS,
  type SessionResolutionReason,
  WORKSPACE_HYDRATION_TIMEOUT_MS,
} from '../utils/startupFlow';
import {
  ActiveSessionInfo,
  AiProviderId,
  AppUsageLimit,
  AuditChangeSource,
  AuthAccountUser,
  ChatMessage,
  FeedbackCorrection,
  FocusSessionRecord,
  GoalRecord,
  HabitCategory,
  HabitColor,
  HabitRecord,
  HabitRecurrence,
  LearningPath,
  LocationRule,
  MfaSetupPayload,
  MotivationVideoMeta,
  NavSection,
  PersonalMemory,
  PersonalMemoryCategory,
  PredictionOutcome,
  PrivacyConsents,
  ScheduleOptimizationResult,
  ScheduleSlot,
  SecurityAuditEvent,
  SonalAppState,
  SyncStatus,
  Task,
  TaskHistoryEntry,
  TaskPriority,
  UserSettings,
} from '../types/sonal';
import { formatMinutesToTime, optimizeAdaptiveSchedule, parseTimeToMinutes } from '../utils/adaptiveScheduler';
import { appendAuditEntries, createAuditEntry, diffRecordChanges } from '../utils/auditTracker';
import { buildRelevantMemoryContext } from '../utils/contextRetriever';
import { calculateHabitStreak, normalizeCompletedDates, toDateKey, toggleHabitCompletion } from '../utils/habitTracker';
import { extractPersonalMemories } from '../utils/memoryEngine';
import { computePredictionAccuracy, generateEvidenceBasedPredictions, type PredictionAccuracyMetrics } from '../utils/predictionEngine';
import { generatePersonalizedRecommendations, type PersonalizedRecommendation } from '../utils/recommendationsEngine';
import { migrateSonalState } from '../utils/schemaMigrations';
import { playAlarmTone, speakText } from '../utils/soundAlerts';
import {
  type AppThemeId,
  DEFAULT_THEME_ID,
  type ThemeDefinition,
  applyThemeToDocument,
  getThemeById,
  persistLocalThemeId,
  readStoredThemeId,
  resolveThemeId,
} from '../themes/themeCatalog';
import { mergeWorkspacesSafely } from '../utils/syncMerger';

const LEGACY_KEYS = ['sonal_state_backup_v2', 'sonal_state_backup_v1'];

function getUserCacheKey(userId: string): string {
  return `sonal_user_cache_v3_${userId}`;
}

function getUserPendingKey(userId: string): string {
  return `sonal_user_pending_v3_${userId}`;
}

export type CloudSyncStatus = 'local' | 'syncing' | 'synced' | 'offline' | 'conflict' | 'error';

export interface ProviderStatus {
  id: AiProviderId;
  name: string;
  model: string;
  configured: boolean;
  role: string;
  envVar?: string;
}

export interface ActiveTimerState {
  taskId: string;
  remainingSeconds: number;
  totalSeconds: number;
  running: boolean;
  elapsedSeconds: number;
}

export interface SmartAlarmAlert {
  taskId: string;
  taskName: string;
  durationMinutes: number;
  priority: TaskPriority;
  scheduledTime: string;
}

interface SonalContextValue {
  state: SonalAppState;
  loading: boolean;
  activeSection: NavSection;
  setActiveSection: (section: NavSection) => void;
  providers: ProviderStatus[];
  toastMessage: string | null;
  showToast: (msg: string) => void;

  // Global Theme System & Live Preview
  savedThemeId: AppThemeId;
  activeThemeId: AppThemeId;
  activeTheme: ThemeDefinition;
  previewThemeId: AppThemeId | null;
  startThemePreview: (themeId: AppThemeId) => void;
  cancelThemePreview: () => void;
  applyTheme: (themeId: AppThemeId) => void;
  resetThemeToDefault: () => void;
  toggleQuickLightDark: () => void;

  // Authentication, Multi-Device Sessions & Sync
  accountUser: AuthAccountUser | null;
  authUser: AuthAccountUser | null;
  authReady: boolean;
  sessionResolutionReason: SessionResolutionReason;
  startupOffline: boolean;
  retryStartupSession: () => Promise<void>;
  syncStatus: SyncStatus;
  cloudSyncStatus: CloudSyncStatus;
  syncVersion: number;
  lastCloudSyncAt: string | null;
  pendingSyncCount: number;
  activeSessions: ActiveSessionInfo[];
  securityAuditLogs: SecurityAuditEvent[];
  pendingVerificationCode: string | null;
  showVerificationGate: boolean;
  dismissVerificationGate: () => void;
  openVerificationGate: () => void;

  registerWithEmail: (input: {
    email: string;
    password: string;
    displayName: string;
    studentGoal: string;
  }) => Promise<{ ok: boolean; error?: string }>;
  loginWithEmail: (
    email: string,
    password: string,
    rememberMe?: boolean
  ) => Promise<{ ok: boolean; mfaRequired?: boolean; challengeToken?: string; message?: string; error?: string }>;
  verifyMfaChallenge: (
    challengeToken: string,
    code: string
  ) => Promise<{ ok: boolean; usedRecoveryCode?: boolean; remainingRecoveryCodes?: number; error?: string }>;
  loginWithGoogleAccount: (intent?: 'login' | 'signup') => Promise<{
    ok: boolean;
    mfaRequired?: boolean;
    challengeToken?: string;
    message?: string;
    error?: string;
  }>;
  logoutCurrentDevice: () => Promise<void>;
  requestPasswordReset: (email: string) => Promise<{ ok: boolean; message?: string; recoveryCode?: string; error?: string }>;
  completePasswordReset: (
    email: string,
    recoveryCode: string,
    newPassword: string
  ) => Promise<{ ok: boolean; message?: string; error?: string }>;
  changePassword: (input: {
    currentPassword?: string;
    newPassword: string;
    mfaCode?: string;
  }) => Promise<{ ok: boolean; message?: string; error?: string }>;
  verifyEmailCode: (code: string) => Promise<{ ok: boolean; error?: string }>;
  resendVerificationCode: () => Promise<{ ok: boolean; verificationCode?: string; error?: string }>;
  startMfaSetup: () => Promise<{ ok: boolean; data?: MfaSetupPayload; error?: string }>;
  enableMfa: (code: string) => Promise<{ ok: boolean; recoveryCodes?: string[]; error?: string }>;
  disableMfa: (input: { currentPassword?: string; code: string }) => Promise<{ ok: boolean; error?: string }>;
  regenerateMfaRecoveryCodes: (input: {
    currentPassword?: string;
    code: string;
  }) => Promise<{ ok: boolean; recoveryCodes?: string[]; error?: string }>;
  refreshSessions: () => Promise<void>;
  refreshSecurityAuditLogs: () => Promise<void>;
  revokeSession: (sessionId: string) => Promise<void>;
  revokeOtherSessions: () => Promise<void>;
  exportAccountData: () => Promise<void>;
  deleteAccountPermanently: (
    confirmText: string,
    stepUp?: { currentPassword?: string; mfaCode?: string }
  ) => Promise<{ ok: boolean; error?: string }>;

  // Backwards-compatible aliases used by existing subviews
  signInGoogle: () => Promise<void>;
  signOutGoogle: () => Promise<void>;
  syncNowToCloud: () => Promise<void>;
  refreshWorkspaceFromServer: () => Promise<void>;
  wipeCloudAndLocalData: () => Promise<void>;

  // Global Sonal Drawer
  isSonalDrawerOpen: boolean;
  openSonalDrawer: (initialPrompt?: string) => void;
  closeSonalDrawer: () => void;
  queuedSonalPrompt: string | null;
  clearQueuedSonalPrompt: () => void;

  // Live Task Timer
  activeTimer: ActiveTimerState | null;
  startTaskTimer: (taskId: string) => void;
  pauseTaskTimer: () => void;
  resumeTaskTimer: () => void;
  stopTaskTimer: () => void;

  // Smart Alarm
  smartAlarm: SmartAlarmAlert | null;
  triggerSmartAlarm: (task: Task) => void;
  dismissSmartAlarm: () => void;

  // Derived metrics
  todayProductivityScore: number;
  completedTasksCount: number;
  pendingTasksCount: number;
  currentActiveTask: Task | null;
  nextScheduledTask: Task | null;
  overallLearningProgress: number;
  activeLocationRule: LocationRule | null;
  predictionAccuracy: PredictionAccuracyMetrics;
  personalizedRecommendations: PersonalizedRecommendation[];

  // State Mutations
  createTask: (
    task: Omit<Task, 'id' | 'createdAt' | 'actualMinutes' | 'postponeCount'>,
    source?: AuditChangeSource
  ) => Task;
  updateTask: (taskId: string, patch: Partial<Task>, source?: AuditChangeSource) => void;
  deleteTask: (taskId: string, source?: AuditChangeSource) => void;
  duplicateTask: (taskId: string) => void;
  completeTask: (taskId: string) => void;
  postponeTask: (taskId: string, extraMinutes?: number) => void;
  toggleSubtask: (taskId: string, subtaskId: string) => void;

  approveOptimizedSchedule: (result: ScheduleOptimizationResult, triggerLabel: string) => void;
  runQuickOptimize: (effectiveStartTime?: string) => ScheduleOptimizationResult;

  addHabit: (input: {
    name: string;
    description?: string;
    category: HabitCategory;
    recurrence: HabitRecurrence;
    customDays?: number[];
    targetTime?: string;
    color: HabitColor;
  }) => HabitRecord;
  updateHabit: (habitId: string, patch: Partial<Omit<HabitRecord, 'id' | 'createdAt'>>) => void;
  deleteHabit: (habitId: string) => void;
  toggleHabitDate: (habitId: string, dateKey?: string) => void;

  addLearningPath: (path: LearningPath) => void;
  updateLearningPath: (pathId: string, updater: (p: LearningPath) => LearningPath) => void;
  deleteLearningPath: (pathId: string) => void;

  logWaterGlass: (delta: number) => void;
  toggleWellnessChecklist: (itemId: string) => void;
  updateHealthReminder: (id: string, patch: Partial<SonalAppState['health']['reminders'][number]>) => void;
  setDietaryPreference: (pref: 'veg' | 'non-veg' | 'vegan') => void;
  toggleAllergy: (allergy: string) => void;
  swapMeal: (slot: 'Breakfast' | 'Lunch' | 'Evening Snack' | 'Dinner', mealId: string) => void;

  addFocusRecord: (record: Omit<FocusSessionRecord, 'id'>) => void;
  updateAppLimit: (appId: string, patch: Partial<AppUsageLimit>) => void;
  addAppLimit: (app: Omit<AppUsageLimit, 'id'>) => void;
  deleteAppLimit: (appId: string) => void;

  addLocationRule: (rule: Omit<LocationRule, 'id'>) => void;
  updateLocationRule: (ruleId: string, patch: Partial<LocationRule>) => void;
  deleteLocationRule: (ruleId: string) => void;

  addMotivationVideo: (video: MotivationVideoMeta) => void;
  deleteMotivationVideo: (videoId: string) => void;
  reorderMotivationVideo: (videoId: string, direction: 'up' | 'down') => void;
  logMotivationWatch: (videoTitle: string, seconds: number) => void;

  appendChatMessage: (msg: Omit<ChatMessage, 'id' | 'timestamp'>) => void;
  clearChatHistory: () => void;
  appendVoiceLog: (command: string, response: string) => void;
  addAiMemory: (category: 'habit' | 'preference' | 'goal' | 'schedule', fact: string) => void;
  deleteAiMemory: (id: string) => void;

  // Personal Life Memory, Predictions, Goals, Feedback & Privacy
  runMemoryAndPredictionRefresh: () => Promise<void>;
  addPersonalMemory: (input: {
    category: PersonalMemoryCategory;
    title: string;
    content: string;
    memoryScope: 'long_term' | 'temporary';
    pinned?: boolean;
  }) => void;
  updatePersonalMemory: (
    id: string,
    patch: Partial<Pick<PersonalMemory, 'title' | 'content' | 'category' | 'memoryScope' | 'pinned'>>
  ) => void;
  togglePinMemory: (id: string) => void;
  promoteMemoryToLongTerm: (id: string) => void;
  deletePersonalMemory: (id: string) => void;

  evaluatePrediction: (
    id: string,
    outcome: Exclude<PredictionOutcome, 'pending'>,
    actualValue: string,
    userFeedback?: string
  ) => void;
  applyRecommendation: (rec: PersonalizedRecommendation) => void;
  dismissRecommendation: (rec: PersonalizedRecommendation) => void;
  recordFeedback: (
    targetType: FeedbackCorrection['targetType'],
    targetId: string,
    verdict: FeedbackCorrection['verdict'],
    note: string
  ) => void;

  addGoal: (input: { title: string; category: string; targetDate: string; milestones: string[] }) => void;
  toggleGoalMilestone: (goalId: string, milestoneId: string) => void;
  updateGoalStatus: (goalId: string, status: GoalRecord['status']) => void;
  deleteGoal: (goalId: string) => void;

  updatePrivacyConsents: (patch: Partial<PrivacyConsents>) => void;

  updateSettings: (patch: Partial<UserSettings>, source?: AuditChangeSource) => void;
  resetAllData: () => Promise<void>;
  buildAiContextSummary: (query?: string) => string;
}

const SonalContext = createContext<SonalContextValue | null>(null);

const SETTINGS_AUDIT_LABELS: Partial<Record<keyof UserSettings, string>> = {
  wakeUpTime: 'Wake-up time',
  sleepTime: 'Sleep time',
  breakMinutes: 'Break duration (min)',
  preferredStudyStart: 'Preferred study start',
  preferredStudyEnd: 'Preferred study end',
  aiProvider: 'AI provider',
  aiResponseStyle: 'AI response style',
  dailyStudyTargetHours: 'Daily study target (hrs)',
  themeId: 'Application theme',
  themeMode: 'Theme mode',
  accentTheme: 'Accent palette',
  language: 'Assistant language',
  studentGoal: 'Primary goal',
};

const TASK_AUDIT_LABELS: Partial<Record<keyof Task, string>> = {
  name: 'Task name',
  priority: 'Task priority',
  estimatedMinutes: 'Task duration (min)',
  preferredStartTime: 'Scheduled start time',
  category: 'Task category',
  status: 'Task status',
};

export const SonalProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, setState] = useState<SonalAppState>(() => createInitialState());
  const [loading, setLoading] = useState(true);
  const [activeSection, setActiveSection] = useState<NavSection>('dashboard');
  const [providers, setProviders] = useState<ProviderStatus[]>([
    {
      id: 'gemini',
      name: 'Google Gemini',
      model: 'gemini-4-hydrogen',
      configured: true,
      role: 'Primary Assistant, Adaptive Routine, Voice & Grounded Search',
      envVar: 'GEMINI_API_KEY',
    },
  ]);
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [isSonalDrawerOpen, setIsSonalDrawerOpen] = useState(false);
  const [queuedSonalPrompt, setQueuedSonalPrompt] = useState<string | null>(null);
  const [activeTimer, setActiveTimer] = useState<ActiveTimerState | null>(null);
  const [smartAlarm, setSmartAlarm] = useState<SmartAlarmAlert | null>(null);
  const [dismissedRecIds, setDismissedRecIds] = useState<string[]>([]);
  const [guestThemeId, setGuestThemeId] = useState<AppThemeId>(() => readStoredThemeId());
  const [previewThemeId, setPreviewThemeId] = useState<AppThemeId | null>(null);

  // Authenticated Account, Sessions & Sync State
  const [accountUser, setAccountUser] = useState<AuthAccountUser | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [sessionResolutionReason, setSessionResolutionReason] = useState<SessionResolutionReason>('initial');
  const [startupOffline, setStartupOffline] = useState(false);
  const [syncStatus, setSyncStatus] = useState<SyncStatus>('synced');
  const [syncVersion, setSyncVersion] = useState<number>(1);
  const [lastCloudSyncAt, setLastCloudSyncAt] = useState<string | null>(null);
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(0);
  const [activeSessions, setActiveSessions] = useState<ActiveSessionInfo[]>([]);
  const [securityAuditLogs, setSecurityAuditLogs] = useState<SecurityAuditEvent[]>([]);
  const [pendingVerificationCode, setPendingVerificationCode] = useState<string | null>(null);
  const [showVerificationGate, setShowVerificationGate] = useState<boolean>(false);

  const hydratedUserIdRef = useRef<string | null>(null);
  const skipNextPersistRef = useRef<boolean>(false);
  const saveTimerRef = useRef<number | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const syncVersionRef = useRef<number>(1);
  const isPushingRef = useRef<boolean>(false);
  const latestStateRef = useRef<SonalAppState>(state);
  const accountUserRef = useRef<AuthAccountUser | null>(accountUser);

  useEffect(() => {
    latestStateRef.current = state;
  }, [state]);

  useEffect(() => {
    accountUserRef.current = accountUser;
  }, [accountUser]);

  const showToast = useCallback((msg: string) => {
    setToastMessage(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMessage(null), 3800);
  }, []);

  const dismissVerificationGate = useCallback(() => setShowVerificationGate(false), []);
  const openVerificationGate = useCallback(() => setShowVerificationGate(true), []);

  const handleUnauthorizedSession = useCallback((reason: SessionResolutionReason = 'expired') => {
    hydratedUserIdRef.current = null;
    setAccountUser(null);
    accountUserRef.current = null;
    setSessionResolutionReason(reason);
    setStartupOffline(false);
    setActiveSessions([]);
    setSecurityAuditLogs([]);
    setPendingVerificationCode(null);
    setShowVerificationGate(false);
    setActiveTimer(null);
    setSmartAlarm(null);
    skipNextPersistRef.current = true;
    setState(createInitialState());
  }, []);

  const refreshProviders = useCallback(async () => {
    if (!accountUserRef.current) return;
    try {
      const provRes = await apiFetch('/api/ai/providers');
      if (provRes.ok) {
        const provData = (await provRes.json()) as { providers?: ProviderStatus[] };
        if (provData.providers) setProviders(provData.providers);
      }
    } catch {
      // keep default provider list
    }
  }, []);

  const refreshSessions = useCallback(async () => {
    if (!accountUserRef.current) return;
    try {
      const res = await apiFetch('/api/auth/sessions');
      if (res.status === 401) {
        handleUnauthorizedSession();
        showToast('Your session ended. Please sign in again.');
        return;
      }
      if (res.ok) {
        const data = (await res.json()) as { sessions?: ActiveSessionInfo[] };
        setActiveSessions(data.sessions || []);
      }
    } catch {
      // Offline: keep last known list
    }
  }, [handleUnauthorizedSession, showToast]);

  const refreshSecurityAuditLogs = useCallback(async () => {
    if (!accountUserRef.current) return;
    try {
      const res = await apiFetch('/api/security/audit-logs');
      if (res.ok) {
        const data = (await res.json()) as { logs?: SecurityAuditEvent[] };
        setSecurityAuditLogs(data.logs || []);
      }
    } catch {
      // Offline: keep last known logs
    }
  }, []);

  const pushStateToServer = useCallback(
    async (userId: string, snapshot: SonalAppState, force = false): Promise<boolean> => {
      if (typeof navigator !== 'undefined' && !navigator.onLine) {
        try {
          localStorage.setItem(getUserPendingKey(userId), JSON.stringify(snapshot));
          setPendingSyncCount(1);
        } catch {
          // storage full
        }
        setSyncStatus('offline');
        return false;
      }

      isPushingRef.current = true;
      setSyncStatus('syncing');
      try {
        const res = await apiFetch('/api/state', {
          method: 'PUT',
          body: JSON.stringify({
            state: snapshot,
            baseVersion: syncVersionRef.current,
            force,
          }),
        });

        if (res.status === 401) {
          handleUnauthorizedSession();
          showToast('This device session was signed out. Please sign in again.');
          return false;
        }

        if (res.status === 409) {
          const conflictData = (await res.json()) as {
            version: number;
            updatedAt: string;
            serverState?: SonalAppState;
          };
          if (conflictData.serverState) {
            setSyncStatus('conflict');
            const merged = mergeWorkspacesSafely(snapshot, conflictData.serverState);
            syncVersionRef.current = conflictData.version;
            setSyncVersion(conflictData.version);
            skipNextPersistRef.current = true;
            setState(merged);
            latestStateRef.current = merged;

            const retryRes = await apiFetch('/api/state', {
              method: 'PUT',
              body: JSON.stringify({
                state: merged,
                baseVersion: conflictData.version,
              }),
            });
            if (retryRes.ok) {
              const saved = (await retryRes.json()) as { version: number; updatedAt: string };
              syncVersionRef.current = saved.version;
              setSyncVersion(saved.version);
              setLastCloudSyncAt(saved.updatedAt);
              setSyncStatus('synced');
              setPendingSyncCount(0);
              localStorage.removeItem(getUserPendingKey(userId));
              localStorage.setItem(getUserCacheKey(userId), JSON.stringify(merged));
              return true;
            }
          }
          setSyncStatus('error');
          return false;
        }

        if (!res.ok) {
          setSyncStatus('error');
          return false;
        }

        const saved = (await res.json()) as { version: number; updatedAt: string };
        syncVersionRef.current = saved.version;
        setSyncVersion(saved.version);
        setLastCloudSyncAt(saved.updatedAt);
        setSyncStatus('synced');
        setPendingSyncCount(0);
        try {
          localStorage.removeItem(getUserPendingKey(userId));
          localStorage.setItem(getUserCacheKey(userId), JSON.stringify(snapshot));
        } catch {
          // ignore storage quota
        }
        return true;
      } catch {
        try {
          localStorage.setItem(getUserPendingKey(userId), JSON.stringify(snapshot));
          setPendingSyncCount(1);
        } catch {
          // ignore storage quota
        }
        setSyncStatus('offline');
        return false;
      } finally {
        isPushingRef.current = false;
      }
    },
    [handleUnauthorizedSession, showToast]
  );

  const loadWorkspaceForUser = useCallback(
    async (user: AuthAccountUser, options?: { allowOfflineCache?: boolean }): Promise<boolean> => {
      const allowOfflineCache = options?.allowOfflineCache !== false;
      // Remove any legacy shared storage keys to prevent cross-account bleed
      for (const k of LEGACY_KEYS) {
        try {
          localStorage.removeItem(k);
        } catch {
          // ignore
        }
      }

      setLoading(true);
      setSyncStatus('syncing');
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), WORKSPACE_HYDRATION_TIMEOUT_MS);
      try {
        const res = await apiFetch('/api/state', { signal: controller.signal });
        window.clearTimeout(timeoutId);
        if (res.status === 401) {
          handleUnauthorizedSession('expired');
          return false;
        }
        if (res.ok) {
          const envelope = (await res.json()) as {
            state: SonalAppState;
            version: number;
            updatedAt: string;
          };
          let resolvedState = migrateSonalState(envelope.state, createInitialState()).state;
          syncVersionRef.current = envelope.version;
          setSyncVersion(envelope.version);
          setLastCloudSyncAt(envelope.updatedAt);

          // Check if there were pending offline edits specifically for THIS user
          const pendingRaw = localStorage.getItem(getUserPendingKey(user.id));
          if (pendingRaw) {
            try {
              const pendingParsed = JSON.parse(pendingRaw) as SonalAppState;
              if (pendingParsed && Array.isArray(pendingParsed.tasks)) {
                resolvedState = mergeWorkspacesSafely(pendingParsed, resolvedState);
                skipNextPersistRef.current = true;
                setState(resolvedState);
                latestStateRef.current = resolvedState;
                hydratedUserIdRef.current = user.id;
                await pushStateToServer(user.id, resolvedState);
                return true;
              }
            } catch {
              localStorage.removeItem(getUserPendingKey(user.id));
            }
          }

          skipNextPersistRef.current = true;
          setState(resolvedState);
          latestStateRef.current = resolvedState;
          hydratedUserIdRef.current = user.id;
          setSyncStatus('synced');
          setPendingSyncCount(0);
          try {
            localStorage.setItem(getUserCacheKey(user.id), JSON.stringify(resolvedState));
          } catch {
            // ignore quota
          }
          return true;
        }
        return false;
      } catch {
        if (!allowOfflineCache) {
          return false;
        }
        // Offline fallback strictly scoped to THIS server-verified userId
        try {
          const cached = localStorage.getItem(getUserCacheKey(user.id));
          if (cached) {
            const parsed = JSON.parse(cached) as Partial<SonalAppState>;
            if (parsed && Array.isArray(parsed.tasks)) {
              const { state: migrated } = migrateSonalState(parsed, createInitialState());
              skipNextPersistRef.current = true;
              setState(migrated);
              latestStateRef.current = migrated;
              hydratedUserIdRef.current = user.id;
              setSyncStatus('offline');
              return true;
            }
          }
        } catch {
          // ignore
        }
        setSyncStatus('offline');
        return true;
      } finally {
        window.clearTimeout(timeoutId);
        setLoading(false);
      }
    },
    [handleUnauthorizedSession, pushStateToServer]
  );

  // Initial HttpOnly cookie session & CSRF bootstrap with bounded timeout,
  // refresh-token recovery for persisted Google sessions, and graceful offline handling
  const runSessionBootstrap = useCallback(
    async (isCancelled: () => boolean = () => false) => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), SESSION_BOOTSTRAP_TIMEOUT_MS);

      try {
        const meRes = await apiFetch('/api/auth/session', { signal: controller.signal });
        window.clearTimeout(timeoutId);
        if (isCancelled()) return;

        if (!meRes.ok) {
          // Transient server error — preserve any existing cookie and surface offline recovery safely
          setStartupOffline(true);
          setSessionResolutionReason('offline');
          setLoading(false);
          return;
        }

        const data = (await meRes.json()) as {
          authenticated?: boolean;
          user: AuthAccountUser | null;
          sessionExpired?: boolean;
          csrfToken?: string;
        };
        if (isCancelled()) return;

        if (data.csrfToken) {
          setCsrfToken(data.csrfToken);
        }

        if (data.authenticated && data.user && data.user.id && data.user.sessionId) {
          const hydrated = await loadWorkspaceForUser(data.user, { allowOfflineCache: true });
          if (isCancelled()) return;
          if (hydrated) {
            setAccountUser(data.user);
            accountUserRef.current = data.user;
            setSessionResolutionReason('restored');
            setStartupOffline(false);
            void refreshSessions();
            void refreshProviders();
            void refreshSecurityAuditLogs();
            return;
          }
          setAccountUser(null);
          accountUserRef.current = null;
          setSessionResolutionReason('expired');
          setStartupOffline(false);
          setLoading(false);
          return;
        }

        // Never bypass expired, revoked, or missing server sessions via silent client-side tokens
        if (data.sessionExpired) {
          void signOutFirebase().catch(() => undefined);
        }

        if (!isCancelled()) {
          setAccountUser(null);
          accountUserRef.current = null;
          setStartupOffline(false);
          setSessionResolutionReason(data.sessionExpired ? 'expired' : 'unauthenticated');
          setLoading(false);
        }
      } catch {
        window.clearTimeout(timeoutId);
        if (!isCancelled()) {
          // Network unreachable or timed out during startup: never bypass auth, never wipe cookies,
          // never leave splash stuck indefinitely.
          setStartupOffline(true);
          setSessionResolutionReason('offline');
          setLoading(false);
        }
      } finally {
        window.clearTimeout(timeoutId);
        if (!isCancelled()) {
          setAuthReady(true);
        }
      }
    },
    [loadWorkspaceForUser, refreshProviders, refreshSecurityAuditLogs, refreshSessions]
  );

  useEffect(() => {
    let cancelled = false;
    void runSessionBootstrap(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [runSessionBootstrap]);

  const retryStartupSession = useCallback(async () => {
    await runSessionBootstrap();
  }, [runSessionBootstrap]);

  // If startup occurred while offline, automatically re-verify session as soon as internet reconnects
  useEffect(() => {
    if (accountUser || !startupOffline) return;
    const handleReconnect = () => {
      void runSessionBootstrap();
    };
    window.addEventListener('online', handleReconnect);
    return () => {
      window.removeEventListener('online', handleReconnect);
    };
  }, [accountUser, startupOffline, runSessionBootstrap]);

  // Derived active theme (signed-in uses workspace setting; guest uses localStorage; preview overrides live without saving)
  const savedThemeId: AppThemeId = useMemo(() => {
    if (!accountUser) return guestThemeId;
    return resolveThemeId(state.settings.themeId, state.settings.themeMode);
  }, [accountUser, guestThemeId, state.settings.themeId, state.settings.themeMode]);

  const activeThemeId: AppThemeId = previewThemeId ?? savedThemeId;
  const activeTheme: ThemeDefinition = useMemo(() => getThemeById(activeThemeId), [activeThemeId]);

  // Apply theme tokens, dark class, meta theme-color, and font size globally to <html>
  useEffect(() => {
    applyThemeToDocument(activeThemeId, state.settings.fontSize);
  }, [activeThemeId, state.settings.fontSize]);

  // Keep localStorage mirrored to savedThemeId for instant flash-free reloads (never persist temporary previews)
  useEffect(() => {
    if (!authReady) return;
    persistLocalThemeId(savedThemeId);
  }, [authReady, savedThemeId]);

  // Persist local mutations to per-user offline cache + debounced PostgreSQL sync
  useEffect(() => {
    const user = accountUserRef.current;
    if (!user || hydratedUserIdRef.current !== user.id) return;
    if (skipNextPersistRef.current) {
      skipNextPersistRef.current = false;
      return;
    }

    try {
      localStorage.setItem(getUserCacheKey(user.id), JSON.stringify(state));
    } catch {
      // ignore quota error
    }

    if (saveTimerRef.current) window.clearTimeout(saveTimerRef.current);
    setSyncStatus(typeof navigator !== 'undefined' && !navigator.onLine ? 'offline' : 'syncing');
    saveTimerRef.current = window.setTimeout(() => {
      void pushStateToServer(user.id, latestStateRef.current);
    }, 350);
  }, [state, pushStateToServer]);

  // Automatic multi-device synchronization (online reconnect, focus, periodic check)
  const syncNowToCloud = useCallback(async () => {
    const user = accountUserRef.current;
    if (!user) return;

    // First flush any pending offline changes
    const pendingRaw = localStorage.getItem(getUserPendingKey(user.id));
    if (pendingRaw) {
      try {
        const pendingState = JSON.parse(pendingRaw) as SonalAppState;
        await pushStateToServer(user.id, pendingState);
        return;
      } catch {
        localStorage.removeItem(getUserPendingKey(user.id));
      }
    }

    if (isPushingRef.current) return;
    try {
      const statusRes = await apiFetch('/api/sync/status');
      if (statusRes.status === 401) {
        handleUnauthorizedSession();
        showToast('Your session was revoked from another device. Please sign in again.');
        return;
      }
      if (!statusRes.ok) return;
      const status = (await statusRes.json()) as { version: number; updatedAt: string };
      if (status.version > syncVersionRef.current) {
        const stateRes = await apiFetch('/api/state');
        if (stateRes.ok) {
          const envelope = (await stateRes.json()) as {
            state: SonalAppState;
            version: number;
            updatedAt: string;
          };
          const migrated = migrateSonalState(envelope.state, createInitialState()).state;
          syncVersionRef.current = envelope.version;
          setSyncVersion(envelope.version);
          setLastCloudSyncAt(envelope.updatedAt);
          skipNextPersistRef.current = true;
          setState(migrated);
          latestStateRef.current = migrated;
          setSyncStatus('synced');
          try {
            localStorage.setItem(getUserCacheKey(user.id), JSON.stringify(migrated));
          } catch {
            // ignore
          }
        }
      } else {
        setSyncStatus('synced');
        setLastCloudSyncAt(status.updatedAt);
      }
    } catch {
      setSyncStatus('offline');
    }
  }, [handleUnauthorizedSession, pushStateToServer, showToast]);

  useEffect(() => {
    if (!accountUser) return;
    const handleOnline = () => {
      void syncNowToCloud();
    };
    const handleOffline = () => {
      setSyncStatus('offline');
    };
    const handleFocus = () => {
      void syncNowToCloud();
    };
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    window.addEventListener('focus', handleFocus);

    const interval = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void syncNowToCloud();
      }
    }, 12_000);

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
      window.removeEventListener('focus', handleFocus);
      window.clearInterval(interval);
    };
  }, [accountUser, syncNowToCloud]);

  // ---------- Authentication Flows ----------

  const completeAuthenticatedEntry = useCallback(
    async (user: AuthAccountUser, options?: { showVerifyScreen?: boolean; toastText?: string }): Promise<boolean> => {
      if (!user || !user.id || !user.sessionId) {
        return false;
      }
      // Verify the server accepts the newly issued HttpOnly session cookie before entering dashboard
      const hydrated = await loadWorkspaceForUser(user, { allowOfflineCache: false });
      if (!hydrated) {
        setAccountUser(null);
        accountUserRef.current = null;
        return false;
      }
      setAccountUser(user);
      accountUserRef.current = user;
      setSessionResolutionReason('restored');
      setStartupOffline(false);
      setShowVerificationGate(Boolean(options?.showVerifyScreen && !user.emailVerified));
      void refreshSessions();
      void refreshProviders();
      void refreshSecurityAuditLogs();
      setActiveSection('dashboard');
      if (options?.toastText) {
        showToast(options.toastText);
      }
      return true;
    },
    [loadWorkspaceForUser, refreshProviders, refreshSecurityAuditLogs, refreshSessions, showToast]
  );

  const registerWithEmail = useCallback(
    async (input: { email: string; password: string; displayName: string; studentGoal: string }) => {
      try {
        const res = await apiFetch('/api/auth/register', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        const data = (await res.json().catch(() => ({}))) as {
          authenticated?: boolean;
          user?: AuthAccountUser;
          csrfToken?: string;
          verificationCode?: string;
          error?: string;
        };
        if (data.csrfToken) setCsrfToken(data.csrfToken);
        if (!res.ok || data.authenticated !== true || !data.user?.id || !data.user?.sessionId) {
          return { ok: false, error: data.error || 'Registration failed.' };
        }
        if (data.verificationCode) {
          setPendingVerificationCode(data.verificationCode);
        }
        const entered = await completeAuthenticatedEntry(data.user, {
          showVerifyScreen: !data.user.emailVerified,
          toastText: `Account created for ${data.user.displayName}. Please verify your email address.`,
        });
        if (!entered) {
          return { ok: false, error: 'Account was created, but your session could not be verified. Please sign in.' };
        }
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while creating account.' };
      }
    },
    [completeAuthenticatedEntry]
  );

  const loginWithEmail = useCallback(
    async (email: string, password: string, rememberMe = true) => {
      try {
        const res = await apiFetch('/api/auth/login', {
          method: 'POST',
          body: JSON.stringify({ email, password, rememberMe }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          authenticated?: boolean;
          user?: AuthAccountUser;
          csrfToken?: string;
          mfaRequired?: boolean;
          challengeToken?: string;
          emailVerificationRequired?: boolean;
          verificationCode?: string;
          message?: string;
          error?: string;
        };
        if (data.csrfToken) setCsrfToken(data.csrfToken);
        if (res.ok && data.mfaRequired && data.challengeToken) {
          return {
            ok: true,
            mfaRequired: true,
            challengeToken: data.challengeToken,
            message: data.message,
          };
        }
        if (!res.ok || data.authenticated !== true || !data.user?.id || !data.user?.sessionId) {
          return { ok: false, error: data.error || 'Incorrect email or password.' };
        }
        setPendingVerificationCode(data.verificationCode || null);
        const needsVerification = Boolean(data.emailVerificationRequired || !data.user.emailVerified);
        const entered = await completeAuthenticatedEntry(data.user, {
          showVerifyScreen: needsVerification,
          toastText: needsVerification
            ? 'Please verify your email address to unlock full account security.'
            : `Welcome back, ${data.user.displayName}. Personal data restored.`,
        });
        if (!entered) {
          return { ok: false, error: 'Session verification failed. Please ensure cookies are enabled and try again.' };
        }
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while signing in.' };
      }
    },
    [completeAuthenticatedEntry]
  );

  const verifyMfaChallenge = useCallback(
    async (challengeToken: string, code: string) => {
      try {
        const res = await apiFetch('/api/auth/mfa/verify', {
          method: 'POST',
          body: JSON.stringify({ challengeToken, code }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          authenticated?: boolean;
          user?: AuthAccountUser;
          csrfToken?: string;
          usedRecoveryCode?: boolean;
          remainingRecoveryCodes?: number;
          error?: string;
        };
        if (data.csrfToken) setCsrfToken(data.csrfToken);
        if (!res.ok || data.authenticated !== true || !data.user?.id || !data.user?.sessionId) {
          return { ok: false, error: data.error || 'Invalid verification code.' };
        }
        setPendingVerificationCode(null);
        const entered = await completeAuthenticatedEntry(data.user, {
          showVerifyScreen: false,
          toastText: data.usedRecoveryCode
            ? `Signed in with recovery code (${data.remainingRecoveryCodes ?? 0} remaining).`
            : `Welcome back, ${data.user.displayName}. MFA verified.`,
        });
        if (!entered) {
          return { ok: false, error: 'Session verification failed. Please try signing in again.' };
        }
        return {
          ok: true,
          usedRecoveryCode: data.usedRecoveryCode,
          remainingRecoveryCodes: data.remainingRecoveryCodes,
        };
      } catch {
        return { ok: false, error: 'Network error verifying MFA code.' };
      }
    },
    [completeAuthenticatedEntry]
  );

  const loginWithGoogleAccount = useCallback(
    async (intent: 'login' | 'signup' = 'login') => {
      try {
        const cred = await signInWithGoogle();
        if (!cred.user) {
          return { ok: false, error: 'Google Sign-In did not return a user.' };
        }
        const idToken = await cred.user.getIdToken();
        const res = await apiFetch('/api/auth/google', {
          method: 'POST',
          body: JSON.stringify({ idToken, intent }),
        });
        const data = (await res.json().catch(() => ({}))) as {
          authenticated?: boolean;
          user?: AuthAccountUser;
          csrfToken?: string;
          mfaRequired?: boolean;
          challengeToken?: string;
          message?: string;
          error?: string;
        };
        if (data.csrfToken) setCsrfToken(data.csrfToken);
        if (res.ok && data.mfaRequired && data.challengeToken) {
          return {
            ok: true,
            mfaRequired: true,
            challengeToken: data.challengeToken,
            message: data.message,
          };
        }
        if (!res.ok || data.authenticated !== true || !data.user?.id || !data.user?.sessionId) {
          // Clear temporary client-side Firebase session when backend rejects unregistered or ineligible account
          await signOutFirebase().catch(() => undefined);
          return { ok: false, error: data.error || 'Could not complete Google Sign-In.' };
        }
        setPendingVerificationCode(null);
        const entered = await completeAuthenticatedEntry(data.user, {
          showVerifyScreen: false,
          toastText: `Signed in as ${data.user.displayName}. Personal data synced.`,
        });
        if (!entered) {
          await signOutFirebase().catch(() => undefined);
          return { ok: false, error: 'Session verification failed. Please try signing in again.' };
        }
        return { ok: true };
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        if (msg.includes('popup-closed-by-user')) {
          return { ok: false };
        }
        return { ok: false, error: 'Unable to complete Google Sign-In. Please allow popups and try again.' };
      }
    },
    [completeAuthenticatedEntry]
  );

  const logoutCurrentDevice = useCallback(async () => {
    const current = accountUserRef.current;
    if (saveTimerRef.current) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
      if (current) {
        await pushStateToServer(current.id, latestStateRef.current);
      }
    }
    try {
      await apiFetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // still clear local auth state
    }
    try {
      await signOutFirebase();
    } catch {
      // ignore if not signed into firebase
    }
    handleUnauthorizedSession('manual_logout');
    showToast('Signed out safely. Your personal data remains preserved in your account.');
  }, [handleUnauthorizedSession, pushStateToServer, showToast]);

  const requestPasswordReset = useCallback(async (email: string) => {
    try {
      const res = await apiFetch('/api/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ email }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; recoveryCode?: string; error?: string };
      if (!res.ok) return { ok: false, error: data.error || 'Password recovery failed.' };
      return { ok: true, message: data.message, recoveryCode: data.recoveryCode };
    } catch {
      return { ok: false, error: 'Network error requesting password recovery.' };
    }
  }, []);

  const completePasswordReset = useCallback(async (email: string, recoveryCode: string, newPassword: string) => {
    try {
      const res = await apiFetch('/api/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ email, recoveryCode, newPassword }),
      });
      const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
      if (!res.ok) return { ok: false, error: data.error || 'Could not reset password.' };
      return { ok: true, message: data.message };
    } catch {
      return { ok: false, error: 'Network error resetting password.' };
    }
  }, []);

  const changePassword = useCallback(
    async (input: { currentPassword?: string; newPassword: string; mfaCode?: string }) => {
      try {
        const res = await apiFetch('/api/auth/change-password', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        const data = (await res.json()) as { ok?: boolean; message?: string; error?: string };
        if (!res.ok) return { ok: false, error: data.error || 'Could not update password.' };
        void refreshSessions();
        void refreshSecurityAuditLogs();
        showToast(data.message || 'Password updated securely.');
        return { ok: true, message: data.message };
      } catch {
        return { ok: false, error: 'Network error updating password.' };
      }
    },
    [refreshSecurityAuditLogs, refreshSessions, showToast]
  );

  const verifyEmailCode = useCallback(
    async (code: string) => {
      try {
        const res = await apiFetch('/api/auth/verify-email', {
          method: 'POST',
          body: JSON.stringify({ code }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok) return { ok: false, error: data.error || 'Invalid verification code.' };
        setAccountUser((prev) => (prev ? { ...prev, emailVerified: true } : prev));
        setPendingVerificationCode(null);
        setShowVerificationGate(false);
        void refreshSecurityAuditLogs();
        showToast('Email address verified! All account security features are now unlocked.');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Could not verify email right now.' };
      }
    },
    [refreshSecurityAuditLogs, showToast]
  );

  const resendVerificationCode = useCallback(async () => {
    try {
      const res = await apiFetch('/api/auth/resend-verification', { method: 'POST' });
      const data = (await res.json()) as { ok?: boolean; verificationCode?: string; error?: string };
      if (!res.ok) return { ok: false, error: data.error || 'Could not generate code.' };
      if (data.verificationCode) setPendingVerificationCode(data.verificationCode);
      return { ok: true, verificationCode: data.verificationCode };
    } catch {
      return { ok: false, error: 'Network error generating verification code.' };
    }
  }, []);

  const startMfaSetup = useCallback(async () => {
    try {
      const res = await apiFetch('/api/auth/mfa/setup', { method: 'POST' });
      const data = (await res.json()) as MfaSetupPayload & { error?: string };
      if (!res.ok || !data.secret) {
        return { ok: false, error: data.error || 'Could not start MFA enrollment.' };
      }
      return { ok: true, data };
    } catch {
      return { ok: false, error: 'Network error starting MFA enrollment.' };
    }
  }, []);

  const enableMfa = useCallback(
    async (code: string) => {
      try {
        const res = await apiFetch('/api/auth/mfa/enable', {
          method: 'POST',
          body: JSON.stringify({ code }),
        });
        const data = (await res.json()) as { ok?: boolean; recoveryCodes?: string[]; error?: string };
        if (!res.ok) {
          return { ok: false, error: data.error || 'Could not enable MFA.' };
        }
        setAccountUser((prev) => (prev ? { ...prev, mfaEnabled: true } : prev));
        void refreshSecurityAuditLogs();
        showToast('Two-factor authentication (TOTP MFA) enabled!');
        return { ok: true, recoveryCodes: data.recoveryCodes || [] };
      } catch {
        return { ok: false, error: 'Network error enabling MFA.' };
      }
    },
    [refreshSecurityAuditLogs, showToast]
  );

  const disableMfa = useCallback(
    async (input: { currentPassword?: string; code: string }) => {
      try {
        const res = await apiFetch('/api/auth/mfa/disable', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok) return { ok: false, error: data.error || 'Could not disable MFA.' };
        setAccountUser((prev) => (prev ? { ...prev, mfaEnabled: false } : prev));
        void refreshSecurityAuditLogs();
        showToast('Multi-factor authentication disabled.');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error disabling MFA.' };
      }
    },
    [refreshSecurityAuditLogs, showToast]
  );

  const regenerateMfaRecoveryCodes = useCallback(
    async (input: { currentPassword?: string; code: string }) => {
      try {
        const res = await apiFetch('/api/auth/mfa/recovery-codes/regenerate', {
          method: 'POST',
          body: JSON.stringify(input),
        });
        const data = (await res.json()) as { ok?: boolean; recoveryCodes?: string[]; error?: string };
        if (!res.ok) return { ok: false, error: data.error || 'Could not regenerate recovery codes.' };
        void refreshSecurityAuditLogs();
        showToast('Generated 8 new single-use MFA recovery codes.');
        return { ok: true, recoveryCodes: data.recoveryCodes || [] };
      } catch {
        return { ok: false, error: 'Network error regenerating recovery codes.' };
      }
    },
    [refreshSecurityAuditLogs, showToast]
  );

  const revokeSession = useCallback(
    async (sessionId: string) => {
      try {
        const res = await apiFetch(`/api/auth/sessions/${encodeURIComponent(sessionId)}`, {
          method: 'DELETE',
        });
        if (!res.ok) {
          const errData = (await res.json().catch(() => ({}))) as { error?: string };
          showToast(errData.error || 'Could not revoke that device session.');
          return;
        }
        if (sessionId === accountUserRef.current?.sessionId) {
          handleUnauthorizedSession();
          showToast('Current session revoked.');
          return;
        }
        await refreshSessions();
        void refreshSecurityAuditLogs();
        showToast('Revoked device session.');
      } catch {
        showToast('Network error revoking session.');
      }
    },
    [handleUnauthorizedSession, refreshSecurityAuditLogs, refreshSessions, showToast]
  );

  const revokeOtherSessions = useCallback(async () => {
    try {
      const res = await apiFetch('/api/auth/sessions/revoke-others', { method: 'POST' });
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        showToast(errData.error || 'Could not revoke other sessions.');
        return;
      }
      const data = (await res.json()) as { revokedCount?: number };
      await refreshSessions();
      void refreshSecurityAuditLogs();
      showToast(`Signed out ${data.revokedCount ?? 0} other active session(s).`);
    } catch {
      showToast('Network error revoking sessions.');
    }
  }, [refreshSecurityAuditLogs, refreshSessions, showToast]);

  const exportAccountData = useCallback(async () => {
    try {
      const res = await apiFetch('/api/account/export');
      if (!res.ok) {
        const errData = (await res.json().catch(() => ({}))) as { error?: string };
        showToast(errData.error || 'Could not export account data right now.');
        return;
      }
      const payload = await res.json();
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `sonal-account-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      void refreshSecurityAuditLogs();
      showToast('Exported your complete SONAL personal data archive.');
    } catch {
      showToast('Could not export account data right now.');
    }
  }, [refreshSecurityAuditLogs, showToast]);

  const deleteAccountPermanently = useCallback(
    async (confirmText: string, stepUp?: { currentPassword?: string; mfaCode?: string }) => {
      const current = accountUserRef.current;
      try {
        const res = await apiFetch('/api/auth/account', {
          method: 'DELETE',
          body: JSON.stringify({
            confirmText,
            currentPassword: stepUp?.currentPassword,
            mfaCode: stepUp?.mfaCode,
          }),
        });
        const data = (await res.json()) as { ok?: boolean; error?: string };
        if (!res.ok) return { ok: false, error: data.error || 'Could not delete account.' };
        if (current) {
          localStorage.removeItem(getUserCacheKey(current.id));
          localStorage.removeItem(getUserPendingKey(current.id));
        }
        handleUnauthorizedSession();
        showToast('Your account and all personal records have been permanently deleted.');
        return { ok: true };
      } catch {
        return { ok: false, error: 'Network error while deleting account.' };
      }
    },
    [handleUnauthorizedSession, showToast]
  );

  // Backwards-compatible aliases
  const signInGoogle = useCallback(async () => {
    await loginWithGoogleAccount();
  }, [loginWithGoogleAccount]);

  const signOutGoogle = useCallback(async () => {
    await logoutCurrentDevice();
  }, [logoutCurrentDevice]);

  const refreshWorkspaceFromServer = useCallback(async () => {
    const current = accountUserRef.current;
    if (!current) return;
    try {
      const res = await apiFetch('/api/state');
      if (!res.ok) return;
      const envelope = (await res.json()) as {
        state: SonalAppState;
        version: number;
        updatedAt: string;
      };
      const resolvedState = migrateSonalState(envelope.state, createInitialState()).state;
      syncVersionRef.current = envelope.version;
      setSyncVersion(envelope.version);
      setLastCloudSyncAt(envelope.updatedAt);
      skipNextPersistRef.current = true;
      setState(resolvedState);
      latestStateRef.current = resolvedState;
      setSyncStatus('synced');
      try {
        localStorage.setItem(getUserCacheKey(current.id), JSON.stringify(resolvedState));
      } catch {
        // ignore quota errors
      }
    } catch {
      // ignore transient network errors
    }
  }, []);

  const cloudSyncStatus: CloudSyncStatus = accountUser ? syncStatus : 'local';

  // Countdown Timer Ticker
  useEffect(() => {
    if (!activeTimer || !activeTimer.running) return;
    const interval = window.setInterval(() => {
      setActiveTimer((prev) => {
        if (!prev || !prev.running) return prev;
        if (prev.remainingSeconds <= 1) {
          playAlarmTone(state.settings.alarmRingtoneType);
          const finishedTask = state.tasks.find((t) => t.id === prev.taskId);
          if (finishedTask && state.settings.voiceEnabled) {
            speakText(
              `Great job! Your timer for ${finishedTask.name} has finished.`,
              state.settings.language,
              state.settings.voiceRate
            );
          }
          showToast(`Timer completed for "${finishedTask?.name || 'Task'}"!`);
          return { ...prev, remainingSeconds: 0, running: false, elapsedSeconds: prev.elapsedSeconds + 1 };
        }
        return {
          ...prev,
          remainingSeconds: prev.remainingSeconds - 1,
          elapsedSeconds: prev.elapsedSeconds + 1,
        };
      });
    }, 1000);
    return () => window.clearInterval(interval);
  }, [
    activeTimer?.running,
    activeTimer?.taskId,
    state.settings.alarmRingtoneType,
    state.settings.language,
    state.settings.voiceEnabled,
    state.settings.voiceRate,
    state.tasks,
    showToast,
  ]);

  const openSonalDrawer = useCallback((initialPrompt?: string) => {
    if (initialPrompt) setQueuedSonalPrompt(initialPrompt);
    setIsSonalDrawerOpen(true);
  }, []);

  const closeSonalDrawer = useCallback(() => setIsSonalDrawerOpen(false), []);
  const clearQueuedSonalPrompt = useCallback(() => setQueuedSonalPrompt(null), []);

  const startTaskTimer = useCallback(
    (taskId: string) => {
      const task = state.tasks.find((t) => t.id === taskId);
      if (!task) return;
      const totalSec = Math.max(60, task.estimatedMinutes * 60);
      setActiveTimer((prev) => {
        if (prev && prev.taskId === taskId && prev.remainingSeconds > 0) {
          return { ...prev, running: true };
        }
        return {
          taskId,
          remainingSeconds: totalSec,
          totalSeconds: totalSec,
          running: true,
          elapsedSeconds: 0,
        };
      });
      setState((prev) => ({
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? { ...t, status: 'active' }
            : t.status === 'active'
              ? { ...t, status: 'pending' }
              : t
        ),
      }));
      showToast(`Started timer for "${task.name}" (${task.estimatedMinutes} min)`);
    },
    [state.tasks, showToast]
  );

  const pauseTaskTimer = useCallback(() => {
    setActiveTimer((prev) => (prev ? { ...prev, running: false } : null));
  }, []);

  const resumeTaskTimer = useCallback(() => {
    setActiveTimer((prev) => (prev ? { ...prev, running: true } : null));
  }, []);

  const stopTaskTimer = useCallback(() => {
    setActiveTimer(null);
  }, []);

  const triggerSmartAlarm = useCallback(
    (task: Task) => {
      setSmartAlarm({
        taskId: task.id,
        taskName: task.name,
        durationMinutes: task.estimatedMinutes,
        priority: task.priority,
        scheduledTime: task.preferredStartTime,
      });
      playAlarmTone(state.settings.alarmRingtoneType);
      if (state.settings.alarmVoiceAnnouncement) {
        speakText(
          `It's time for ${task.name}. Your scheduled duration is ${task.estimatedMinutes} minutes. Shall we start?`,
          state.settings.language,
          state.settings.voiceRate
        );
      }
    },
    [state.settings.alarmRingtoneType, state.settings.alarmVoiceAnnouncement, state.settings.language, state.settings.voiceRate]
  );

  const dismissSmartAlarm = useCallback(() => setSmartAlarm(null), []);

  // Task Mutations (with immutable Task History & Audit Logging)
  const createTask = useCallback(
    (
      input: Omit<Task, 'id' | 'createdAt' | 'actualMinutes' | 'postponeCount'>,
      source: AuditChangeSource = 'user_ui'
    ): Task => {
      const now = new Date().toISOString();
      const newTask: Task = {
        ...input,
        id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        createdAt: now,
        actualMinutes: 0,
        postponeCount: 0,
      };
      setState((prev) => {
        const nextTasks = [newTask, ...prev.tasks];
        const end = formatMinutesToTime(parseTimeToMinutes(newTask.preferredStartTime) + newTask.estimatedMinutes);
        const newSlot: ScheduleSlot = {
          id: `slot-${newTask.id}`,
          taskId: newTask.id,
          title: newTask.name,
          category: newTask.category,
          priority: newTask.priority,
          startTime: newTask.preferredStartTime,
          endTime: end,
          durationMinutes: newTask.estimatedMinutes,
          originalDurationMinutes: newTask.estimatedMinutes,
          type: 'task',
          status: 'scheduled',
        };
        const historyEntry: TaskHistoryEntry = {
          id: `th-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          taskId: newTask.id,
          taskName: newTask.name,
          category: newTask.category,
          priority: newTask.priority,
          eventType: 'created',
          plannedMinutes: newTask.estimatedMinutes,
          actualMinutes: 0,
          timestamp: now,
        };
        const audit = createAuditEntry({
          entityType: 'task',
          entityId: newTask.id,
          field: 'created',
          previousValue: 'none',
          newValue: `${newTask.name} (${newTask.priority}, ${newTask.estimatedMinutes}m)`,
          changeSource: source,
          summary: `Created task "${newTask.name}" with ${newTask.priority} priority and ${newTask.estimatedMinutes}m estimate`,
          timestamp: now,
        });
        return {
          ...prev,
          tasks: nextTasks,
          taskHistory: [historyEntry, ...prev.taskHistory].slice(0, 200),
          auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
          approvedSchedule: [...prev.approvedSchedule, newSlot].sort(
            (a, b) => parseTimeToMinutes(a.startTime) - parseTimeToMinutes(b.startTime)
          ),
        };
      });
      return newTask;
    },
    []
  );

  const updateTask = useCallback(
    (taskId: string, patch: Partial<Task>, source: AuditChangeSource = 'user_ui') => {
      setState((prev) => {
        const existing = prev.tasks.find((t) => t.id === taskId);
        const diffs = existing
          ? diffRecordChanges(
              'task',
              taskId,
              existing as unknown as Record<string, unknown>,
              patch as unknown as Record<string, unknown>,
              source,
              TASK_AUDIT_LABELS as Record<string, string>
            ).map((d) => ({
              ...d,
              summary: `"${existing.name}": ${d.summary}`,
            }))
          : [];

        return {
          ...prev,
          tasks: prev.tasks.map((t) => (t.id === taskId ? { ...t, ...patch } : t)),
          auditLogs: appendAuditEntries(prev.auditLogs, diffs),
          approvedSchedule: prev.approvedSchedule.map((slot) =>
            slot.taskId === taskId
              ? {
                  ...slot,
                  title: patch.name ?? slot.title,
                  priority: patch.priority ?? slot.priority,
                  category: patch.category ?? slot.category,
                  durationMinutes: patch.estimatedMinutes ?? slot.durationMinutes,
                  startTime: patch.preferredStartTime ?? slot.startTime,
                }
              : slot
          ),
        };
      });
    },
    []
  );

  const deleteTask = useCallback((taskId: string, source: AuditChangeSource = 'user_ui') => {
    setActiveTimer((prev) => (prev?.taskId === taskId ? null : prev));
    const now = new Date().toISOString();
    setState((prev) => {
      const target = prev.tasks.find((t) => t.id === taskId);
      const nextHistory = target
        ? [
            {
              id: `th-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
              taskId: target.id,
              taskName: target.name,
              category: target.category,
              priority: target.priority,
              eventType: 'cancelled' as const,
              plannedMinutes: target.estimatedMinutes,
              actualMinutes: target.actualMinutes,
              reason: 'Removed from active task list (preserved in history)',
              timestamp: now,
            },
            ...prev.taskHistory,
          ].slice(0, 200)
        : prev.taskHistory;

      const audit = target
        ? createAuditEntry({
            entityType: 'task',
            entityId: target.id,
            field: 'status',
            previousValue: target.status,
            newValue: 'cancelled',
            changeSource: source,
            summary: `Cancelled/deleted task "${target.name}" (history preserved)`,
            timestamp: now,
          })
        : null;

      return {
        ...prev,
        tasks: prev.tasks.filter((t) => t.id !== taskId),
        taskHistory: nextHistory,
        auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
        approvedSchedule: prev.approvedSchedule.filter((s) => s.taskId !== taskId),
      };
    });
  }, []);

  const duplicateTask = useCallback((taskId: string) => {
    setState((prev) => {
      const target = prev.tasks.find((t) => t.id === taskId);
      if (!target) return prev;
      const copy: Task = {
        ...target,
        id: `task-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: `${target.name} (Copy)`,
        status: 'pending',
        actualMinutes: 0,
        createdAt: new Date().toISOString(),
        completedAt: undefined,
        subtasks: target.subtasks.map((s, i) => ({ ...s, id: `st-${Date.now()}-${i}`, done: false })),
      };
      return { ...prev, tasks: [copy, ...prev.tasks] };
    });
  }, []);

  const completeTask = useCallback(
    (taskId: string) => {
      const elapsedMin =
        activeTimer && activeTimer.taskId === taskId ? Math.max(1, Math.round(activeTimer.elapsedSeconds / 60)) : 0;
      if (activeTimer?.taskId === taskId) setActiveTimer(null);
      const now = new Date().toISOString();

      setState((prev) => {
        const target = prev.tasks.find((t) => t.id === taskId);
        const measuredActual = elapsedMin || target?.actualMinutes || target?.estimatedMinutes || 30;
        const nextTasks = prev.tasks.map((t) =>
          t.id === taskId
            ? {
                ...t,
                status: 'completed' as const,
                actualMinutes: measuredActual,
                completedAt: now,
              }
            : t
        );
        const completedCount = nextTasks.filter((t) => t.status === 'completed').length;
        const total = nextTasks.length || 1;
        const mostImp = nextTasks.filter((t) => t.priority === 'MOST_IMP');
        const mostImpDone = mostImp.filter((t) => t.status === 'completed').length;
        const score = Math.round((completedCount / total) * 60 + (mostImp.length ? (mostImpDone / mostImp.length) * 40 : 40));

        const nextAnalytics = prev.analyticsHistory.map((pt, idx) =>
          idx === prev.analyticsHistory.length - 1
            ? {
                ...pt,
                tasksCompleted: completedCount,
                tasksTotal: nextTasks.length,
                productivityScore: score,
                mostImpRate: mostImp.length ? Math.round((mostImpDone / mostImp.length) * 100) : 100,
              }
            : pt
        );

        const nextHistory = target
          ? [
              {
                id: `th-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
                taskId: target.id,
                taskName: target.name,
                category: target.category,
                priority: target.priority,
                eventType: 'completed' as const,
                plannedMinutes: target.estimatedMinutes,
                actualMinutes: measuredActual,
                reason: elapsedMin > 0 ? 'Completed via active timer' : 'Marked completed by user',
                timestamp: now,
              },
              ...prev.taskHistory,
            ].slice(0, 200)
          : prev.taskHistory;

        const audit = target
          ? createAuditEntry({
              entityType: 'task',
              entityId: target.id,
              field: 'status',
              previousValue: target.status,
              newValue: `completed (${measuredActual}m actual vs ${target.estimatedMinutes}m planned)`,
              changeSource: 'user_ui',
              summary: `Completed "${target.name}" in ${measuredActual}m (planned ${target.estimatedMinutes}m)`,
              timestamp: now,
            })
          : null;

        return {
          ...prev,
          tasks: nextTasks,
          taskHistory: nextHistory,
          auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
          approvedSchedule: prev.approvedSchedule.map((slot) =>
            slot.taskId === taskId ? { ...slot, status: 'completed' } : slot
          ),
          analyticsHistory: nextAnalytics,
        };
      });
    },
    [activeTimer]
  );

  const postponeTask = useCallback((taskId: string, extraMinutes = 30) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const target = prev.tasks.find((t) => t.id === taskId);
      if (!target) return prev;
      const nextStart = formatMinutesToTime(parseTimeToMinutes(target.preferredStartTime) + extraMinutes);
      const historyEntry: TaskHistoryEntry = {
        id: `th-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        taskId: target.id,
        taskName: target.name,
        category: target.category,
        priority: target.priority,
        eventType: 'postponed',
        plannedMinutes: target.estimatedMinutes,
        actualMinutes: 0,
        reason: `Deferred by +${extraMinutes}m to ${nextStart}`,
        timestamp: now,
      };
      const audit = createAuditEntry({
        entityType: 'task',
        entityId: target.id,
        field: 'preferredStartTime',
        previousValue: target.preferredStartTime,
        newValue: nextStart,
        changeSource: 'user_ui',
        summary: `Postponed "${target.name}" from ${target.preferredStartTime} to ${nextStart} (+${extraMinutes}m)`,
        timestamp: now,
      });
      return {
        ...prev,
        tasks: prev.tasks.map((t) =>
          t.id === taskId
            ? { ...t, preferredStartTime: nextStart, status: 'postponed', postponeCount: t.postponeCount + 1 }
            : t
        ),
        taskHistory: [historyEntry, ...prev.taskHistory].slice(0, 200),
        auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
      };
    });
  }, []);

  const toggleSubtask = useCallback((taskId: string, subtaskId: string) => {
    setState((prev) => ({
      ...prev,
      tasks: prev.tasks.map((t) =>
        t.id === taskId
          ? {
              ...t,
              subtasks: t.subtasks.map((st) => (st.id === subtaskId ? { ...st, done: !st.done } : st)),
            }
          : t
      ),
    }));
  }, []);

  const approveOptimizedSchedule = useCallback(
    (result: ScheduleOptimizationResult, triggerLabel: string) => {
      const skippedSet = new Set(result.skippedTasks.map((s) => s.taskId));
      const now = new Date().toISOString();
      setState((prev) => {
        const skippedHistory: TaskHistoryEntry[] = result.skippedTasks.map((s, idx) => ({
          id: `th-skip-${Date.now()}-${idx}`,
          taskId: s.taskId,
          taskName: s.name,
          category: prev.tasks.find((t) => t.id === s.taskId)?.category || 'General',
          priority: s.priority,
          eventType: 'skipped',
          plannedMinutes: s.originalMinutes,
          actualMinutes: 0,
          reason: s.reason,
          timestamp: now,
        }));

        const audit = createAuditEntry({
          entityType: 'routine',
          entityId: `sched-${Date.now()}`,
          field: 'approvedSchedule',
          previousValue: `${prev.approvedSchedule.length} slots`,
          newValue: `${result.updatedSlots.length} slots (${result.skippedTasks.length} skipped)`,
          changeSource: 'adaptive_scheduler',
          summary: `Adaptive routine approved (${triggerLabel}): ${result.summary}`,
          timestamp: now,
        });

        return {
          ...prev,
          approvedSchedule: result.updatedSlots,
          tasks: prev.tasks.map((t) => {
            if (t.status === 'completed') return t;
            if (skippedSet.has(t.id)) {
              return { ...t, status: 'skipped' };
            }
            const matched = result.updatedSlots.find((s) => s.taskId === t.id);
            if (matched) {
              return {
                ...t,
                preferredStartTime: matched.startTime,
                status: t.status === 'skipped' ? 'pending' : t.status,
              };
            }
            return t;
          }),
          taskHistory: [...skippedHistory, ...prev.taskHistory].slice(0, 200),
          auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
          scheduleHistory: [
            {
              id: `hist-${Date.now()}`,
              timestamp: now,
              trigger: triggerLabel,
              summary: result.summary,
              changesCount: result.explanations.length,
            },
            ...prev.scheduleHistory,
          ].slice(0, 30),
        };
      });
      showToast('Updated adaptive schedule approved and recorded in history.');
    },
    [showToast]
  );

  const runQuickOptimize = useCallback(
    (effectiveStartTime?: string) => {
      const now = new Date();
      const nowHHMM =
        effectiveStartTime ||
        `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
      return optimizeAdaptiveSchedule({
        tasks: state.tasks,
        currentTime: nowHHMM,
        plannedWakeTime: state.settings.wakeUpTime,
        sleepTime: state.settings.sleepTime,
        breakMinutes: state.settings.breakMinutes,
      });
    },
    [state.settings.breakMinutes, state.settings.sleepTime, state.settings.wakeUpTime, state.tasks]
  );

  // Learning Mutations
  const addLearningPath = useCallback((path: LearningPath) => {
    const audit = createAuditEntry({
      entityType: 'learning_path',
      entityId: path.id,
      field: 'created',
      previousValue: 'none',
      newValue: path.goal,
      changeSource: 'user_ui',
      summary: `Created learning path "${path.goal}" (${path.subjects.length} subjects)`,
    });
    setState((prev) => ({
      ...prev,
      learningPaths: [path, ...prev.learningPaths],
      auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
    }));
  }, []);

  const updateLearningPath = useCallback((pathId: string, updater: (p: LearningPath) => LearningPath) => {
    setState((prev) => ({
      ...prev,
      learningPaths: prev.learningPaths.map((p) => (p.id === pathId ? updater(p) : p)),
    }));
  }, []);

  const deleteLearningPath = useCallback((pathId: string) => {
    setState((prev) => ({
      ...prev,
      learningPaths: prev.learningPaths.filter((p) => p.id !== pathId),
    }));
  }, []);

  // Health Mutations
  const logWaterGlass = useCallback((delta: number) => {
    setState((prev) => ({
      ...prev,
      health: {
        ...prev.health,
        waterGlassesToday: Math.max(0, Math.min(20, prev.health.waterGlassesToday + delta)),
      },
    }));
  }, []);

  const toggleWellnessChecklist = useCallback((itemId: string) => {
    setState((prev) => ({
      ...prev,
      health: {
        ...prev.health,
        checklist: prev.health.checklist.map((i) => (i.id === itemId ? { ...i, done: !i.done } : i)),
      },
    }));
  }, []);

  const updateHealthReminder = useCallback(
    (id: string, patch: Partial<SonalAppState['health']['reminders'][number]>) => {
      setState((prev) => ({
        ...prev,
        health: {
          ...prev.health,
          reminders: prev.health.reminders.map((r) => (r.id === id ? { ...r, ...patch } : r)),
        },
      }));
    },
    []
  );

  const setDietaryPreference = useCallback((pref: 'veg' | 'non-veg' | 'vegan') => {
    setState((prev) => {
      const audit = createAuditEntry({
        entityType: 'health',
        entityId: 'diet',
        field: 'dietaryPreference',
        previousValue: prev.health.dietaryPreference,
        newValue: pref,
        changeSource: 'user_ui',
        summary: `Dietary preference changed from ${prev.health.dietaryPreference} to ${pref}`,
      });
      return {
        ...prev,
        health: { ...prev.health, dietaryPreference: pref },
        auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
      };
    });
  }, []);

  const toggleAllergy = useCallback((allergy: string) => {
    setState((prev) => {
      const exists = prev.health.allergies.includes(allergy);
      return {
        ...prev,
        health: {
          ...prev.health,
          allergies: exists
            ? prev.health.allergies.filter((a) => a !== allergy)
            : [...prev.health.allergies, allergy],
        },
      };
    });
  }, []);

  const swapMeal = useCallback((slot: 'Breakfast' | 'Lunch' | 'Evening Snack' | 'Dinner', mealId: string) => {
    setState((prev) => ({
      ...prev,
      health: {
        ...prev.health,
        activeMealIds: { ...prev.health.activeMealIds, [slot]: mealId },
      },
    }));
  }, []);

  // Focus & Screen Time Mutations
  const addFocusRecord = useCallback((record: Omit<FocusSessionRecord, 'id'>) => {
    const entry: FocusSessionRecord = { ...record, id: `foc-${Date.now()}` };
    setState((prev) => {
      const addedHours = Number((record.completedMinutes / 60).toFixed(2));
      const nextAnalytics = prev.analyticsHistory.map((pt, idx) =>
        idx === prev.analyticsHistory.length - 1
          ? { ...pt, studyHours: Number((pt.studyHours + addedHours).toFixed(2)) }
          : pt
      );
      return {
        ...prev,
        focusHistory: [entry, ...prev.focusHistory],
        analyticsHistory: nextAnalytics,
      };
    });
  }, []);

  const updateAppLimit = useCallback((appId: string, patch: Partial<AppUsageLimit>) => {
    setState((prev) => ({
      ...prev,
      appLimits: prev.appLimits.map((a) => (a.id === appId ? { ...a, ...patch } : a)),
    }));
  }, []);

  const addAppLimit = useCallback((app: Omit<AppUsageLimit, 'id'>) => {
    setState((prev) => ({
      ...prev,
      appLimits: [...prev.appLimits, { ...app, id: `app-${Date.now()}` }],
    }));
  }, []);

  const deleteAppLimit = useCallback((appId: string) => {
    setState((prev) => ({
      ...prev,
      appLimits: prev.appLimits.filter((a) => a.id !== appId),
    }));
  }, []);

  // Location Mutations
  const addLocationRule = useCallback((rule: Omit<LocationRule, 'id'>) => {
    setState((prev) => ({
      ...prev,
      locations: [...prev.locations, { ...rule, id: `loc-${Date.now()}` }],
    }));
  }, []);

  const updateLocationRule = useCallback((ruleId: string, patch: Partial<LocationRule>) => {
    setState((prev) => ({
      ...prev,
      locations: prev.locations.map((l) => (l.id === ruleId ? { ...l, ...patch } : l)),
    }));
  }, []);

  const deleteLocationRule = useCallback((ruleId: string) => {
    setState((prev) => ({
      ...prev,
      locations: prev.locations.filter((l) => l.id !== ruleId),
      settings:
        prev.settings.simulatedLocationId === ruleId
          ? { ...prev.settings, simulatedLocationId: null }
          : prev.settings,
    }));
  }, []);

  // Motivation Mutations
  const addMotivationVideo = useCallback((video: MotivationVideoMeta) => {
    setState((prev) => ({
      ...prev,
      motivationVideos: [video, ...prev.motivationVideos],
    }));
  }, []);

  const deleteMotivationVideo = useCallback((videoId: string) => {
    setState((prev) => ({
      ...prev,
      motivationVideos: prev.motivationVideos.filter((v) => v.id !== videoId),
    }));
  }, []);

  const reorderMotivationVideo = useCallback((videoId: string, direction: 'up' | 'down') => {
    setState((prev) => {
      const idx = prev.motivationVideos.findIndex((v) => v.id === videoId);
      if (idx === -1) return prev;
      const target = direction === 'up' ? idx - 1 : idx + 1;
      if (target < 0 || target >= prev.motivationVideos.length) return prev;
      const next = [...prev.motivationVideos];
      [next[idx], next[target]] = [next[target], next[idx]];
      return { ...prev, motivationVideos: next };
    });
  }, []);

  const logMotivationWatch = useCallback((videoTitle: string, seconds: number) => {
    setState((prev) => ({
      ...prev,
      settings: {
        ...prev.settings,
        motivationWatchedSecondsToday: prev.settings.motivationWatchedSecondsToday + seconds,
      },
      motivationHistory: [
        {
          id: `mh-${Date.now()}`,
          videoTitle,
          watchedAt: new Date().toISOString(),
          durationSec: seconds,
        },
        ...prev.motivationHistory,
      ].slice(0, 30),
    }));
  }, []);

  // Chat & Legacy Memory Mutations
  const appendChatMessage = useCallback((msg: Omit<ChatMessage, 'id' | 'timestamp'>) => {
    setState((prev) => ({
      ...prev,
      chatHistory: [
        ...prev.chatHistory,
        {
          ...msg,
          id: `chat-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          timestamp: new Date().toISOString(),
        },
      ].slice(-60),
    }));
  }, []);

  const clearChatHistory = useCallback(() => {
    setState((prev) => ({ ...prev, chatHistory: [] }));
  }, []);

  const appendVoiceLog = useCallback((command: string, response: string) => {
    setState((prev) => {
      if (!prev.privacyConsents.consentVoiceHistory) return prev;
      return {
        ...prev,
        voiceHistory: [
          {
            id: `vh-${Date.now()}`,
            command,
            response,
            timestamp: new Date().toISOString(),
          },
          ...prev.voiceHistory,
        ].slice(0, 40),
      };
    });
  }, []);

  const addAiMemory = useCallback((category: 'habit' | 'preference' | 'goal' | 'schedule', fact: string) => {
    const now = new Date().toISOString();
    const id = `mem-${Date.now()}`;
    const mappedCat: PersonalMemoryCategory = category === 'schedule' ? 'study_time' : category;
    setState((prev) => ({
      ...prev,
      aiMemory: [{ id, category, fact, updatedAt: now }, ...prev.aiMemory],
      personalMemories: [
        {
          id,
          category: mappedCat,
          title: `Saved ${category} note`,
          content: fact,
          memoryScope: 'long_term',
          confidence: 0.95,
          evidenceCount: 1,
          source: 'user_entered',
          pinned: true,
          createdAt: now,
          updatedAt: now,
        },
        ...prev.personalMemories,
      ],
    }));
  }, []);

  const deleteAiMemory = useCallback((id: string) => {
    setState((prev) => ({
      ...prev,
      aiMemory: prev.aiMemory.filter((m) => m.id !== id),
      personalMemories: prev.personalMemories.filter((m) => m.id !== id),
    }));
  }, []);

  // Personal Life Memory, Predictions, Goals, Feedback & Privacy Mutations
  const runMemoryAndPredictionRefresh = useCallback(async () => {
    const current = latestStateRef.current;
    try {
      const res = await apiFetch('/api/engine/analyze', {
        method: 'POST',
        body: JSON.stringify({ state: current }),
      });
      if (res.ok) {
        const data = (await res.json()) as {
          personalMemories?: PersonalMemory[];
          predictions?: SonalAppState['predictions'];
        };
        if (Array.isArray(data.personalMemories) && Array.isArray(data.predictions)) {
          setDismissedRecIds([]);
          setState((prev) => ({
            ...prev,
            personalMemories: data.personalMemories!,
            predictions: data.predictions!,
          }));
          showToast('AI Learning Engine refreshed patterns, predictions & recommendations.');
          return;
        }
      }
    } catch {
      // Offline local fallback
    }
    setDismissedRecIds([]);
    setState((prev) => ({
      ...prev,
      personalMemories: prev.privacyConsents.consentMemory
        ? extractPersonalMemories(prev)
        : prev.personalMemories,
      predictions: prev.privacyConsents.consentAnalytics
        ? generateEvidenceBasedPredictions(prev)
        : prev.predictions,
    }));
    showToast('Refreshed personal memories & evidence-based predictions locally.');
  }, [showToast]);

  const addPersonalMemory = useCallback(
    (input: {
      category: PersonalMemoryCategory;
      title: string;
      content: string;
      memoryScope: 'long_term' | 'temporary';
      pinned?: boolean;
    }) => {
      const now = new Date().toISOString();
      const newMem: PersonalMemory = {
        id: `mem-user-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        category: input.category,
        title: input.title.trim().slice(0, 140),
        content: input.content.trim().slice(0, 600),
        memoryScope: input.memoryScope,
        confidence: 0.95,
        evidenceCount: 1,
        source: 'user_entered',
        pinned: Boolean(input.pinned),
        createdAt: now,
        updatedAt: now,
      };
      const audit = createAuditEntry({
        entityType: 'memory',
        entityId: newMem.id,
        field: 'created',
        previousValue: 'none',
        newValue: `${newMem.title} (${newMem.memoryScope})`,
        changeSource: 'user_ui',
        summary: `Added ${newMem.memoryScope.replace('_', '-')} memory "${newMem.title}"`,
        timestamp: now,
      });
      setState((prev) => ({
        ...prev,
        personalMemories: [newMem, ...prev.personalMemories],
        auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
      }));
      showToast(`Saved memory "${newMem.title}".`);
    },
    [showToast]
  );

  const updatePersonalMemory = useCallback(
    (
      id: string,
      patch: Partial<Pick<PersonalMemory, 'title' | 'content' | 'category' | 'memoryScope' | 'pinned'>>
    ) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const target = prev.personalMemories.find((m) => m.id === id);
        const diffs = target
          ? diffRecordChanges(
              'memory',
              id,
              target as unknown as Record<string, unknown>,
              patch as unknown as Record<string, unknown>,
              'user_ui',
              { title: 'Memory title', content: 'Memory content', memoryScope: 'Memory scope', pinned: 'Pinned' }
            )
          : [];
        return {
          ...prev,
          personalMemories: prev.personalMemories.map((m) =>
            m.id === id ? { ...m, ...patch, updatedAt: now } : m
          ),
          auditLogs: appendAuditEntries(prev.auditLogs, diffs),
        };
      });
    },
    []
  );

  const togglePinMemory = useCallback((id: string) => {
    const now = new Date().toISOString();
    setState((prev) => ({
      ...prev,
      personalMemories: prev.personalMemories.map((m) =>
        m.id === id ? { ...m, pinned: !m.pinned, updatedAt: now } : m
      ),
    }));
  }, []);

  const promoteMemoryToLongTerm = useCallback(
    (id: string) => {
      updatePersonalMemory(id, { memoryScope: 'long_term' });
      showToast('Promoted temporary note to Long-Term Personal Memory.');
    },
    [showToast, updatePersonalMemory]
  );

  const deletePersonalMemory = useCallback(
    (id: string) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const target = prev.personalMemories.find((m) => m.id === id);
        const audit = target
          ? createAuditEntry({
              entityType: 'memory',
              entityId: id,
              field: 'deleted',
              previousValue: target.title,
              newValue: 'deleted',
              changeSource: 'user_ui',
              summary: `Deleted personal memory "${target.title}"`,
              timestamp: now,
            })
          : null;
        return {
          ...prev,
          personalMemories: prev.personalMemories.filter((m) => m.id !== id),
          aiMemory: prev.aiMemory.filter((m) => m.id !== id),
          auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
        };
      });
      showToast('Deleted personal memory.');
    },
    [showToast]
  );

  const recordFeedback = useCallback(
    (
      targetType: FeedbackCorrection['targetType'],
      targetId: string,
      verdict: FeedbackCorrection['verdict'],
      note: string
    ) => {
      const now = new Date().toISOString();
      const entry: FeedbackCorrection = {
        id: `fb-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        targetType,
        targetId,
        verdict,
        note: note.trim().slice(0, 400),
        timestamp: now,
      };
      const audit = createAuditEntry({
        entityType: 'feedback',
        entityId: targetId,
        field: 'verdict',
        previousValue: 'none',
        newValue: verdict,
        changeSource: 'ai_suggestion',
        summary: `Feedback (${verdict}) on ${targetType}: ${entry.note || targetId}`,
        timestamp: now,
      });
      setState((prev) => ({
        ...prev,
        feedbackLog: [entry, ...prev.feedbackLog].slice(0, 120),
        auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
      }));
    },
    []
  );

  const evaluatePrediction = useCallback(
    (
      id: string,
      outcome: Exclude<PredictionOutcome, 'pending'>,
      actualValue: string,
      userFeedback = ''
    ) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const target = prev.predictions.find((p) => p.id === id);
        if (!target || target.outcome !== 'pending') return prev;
        const verdict: FeedbackCorrection['verdict'] =
          outcome === 'accurate' ? 'accepted' : outcome === 'inaccurate' ? 'rejected' : 'corrected';
        const fb: FeedbackCorrection = {
          id: `fb-pred-${Date.now()}`,
          targetType: 'prediction',
          targetId: id,
          verdict,
          note: userFeedback.trim() || `Actual: ${actualValue.trim() || 'Recorded'} (${outcome})`,
          timestamp: now,
        };
        const audit = createAuditEntry({
          entityType: 'prediction',
          entityId: id,
          field: 'outcome',
          previousValue: 'pending',
          newValue: `${outcome} (actual: ${actualValue.trim() || 'n/a'})`,
          changeSource: 'ai_suggestion',
          summary: `Evaluated prediction "${target.title}" as ${outcome.replace('_', ' ')}`,
          timestamp: now,
        });
        return {
          ...prev,
          predictions: prev.predictions.map((p) =>
            p.id === id
              ? {
                  ...p,
                  outcome,
                  actualValue: actualValue.trim() || 'Confirmed by user',
                  userFeedback: userFeedback.trim(),
                  updatedAt: now,
                }
              : p
          ),
          feedbackLog: [fb, ...prev.feedbackLog].slice(0, 120),
          auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
        };
      });
      showToast('Prediction outcome recorded and calibrated for future forecasts.');
    },
    [showToast]
  );

  const applyRecommendation = useCallback(
    (rec: PersonalizedRecommendation) => {
      if (rec.actionType === 'apply_duration' && rec.targetTaskId && rec.suggestedMinutes) {
        updateTask(rec.targetTaskId, { estimatedMinutes: rec.suggestedMinutes }, 'ai_suggestion');
        recordFeedback('recommendation', rec.id, 'accepted', `Applied estimate: ${rec.suggestedMinutes}m`);
        setDismissedRecIds((prev) => [...prev, rec.id]);
        showToast(`Applied realistic estimate (${rec.suggestedMinutes}m).`);
        return;
      }
      if (rec.actionType === 'split_task' && rec.targetTaskId && rec.suggestedMinutes) {
        updateTask(rec.targetTaskId, { estimatedMinutes: rec.suggestedMinutes }, 'ai_suggestion');
        recordFeedback('recommendation', rec.id, 'accepted', `Shrank starter block to ${rec.suggestedMinutes}m`);
        setDismissedRecIds((prev) => [...prev, rec.id]);
        showToast(`Adjusted starter sprint to ${rec.suggestedMinutes}m.`);
        return;
      }
      if (rec.actionType === 'optimize_schedule') {
        const result = runQuickOptimize();
        approveOptimizedSchedule(result, 'Personalized Recommendation');
        recordFeedback('recommendation', rec.id, 'accepted', 'Applied adaptive schedule rebalance');
        setDismissedRecIds((prev) => [...prev, rec.id]);
        return;
      }
      if (rec.actionType === 'apply_break' && rec.suggestedBreakMinutes) {
        setState((prev) => {
          const audit = createAuditEntry({
            entityType: 'settings',
            entityId: 'main',
            field: 'breakMinutes',
            previousValue: prev.settings.breakMinutes,
            newValue: rec.suggestedBreakMinutes,
            changeSource: 'ai_suggestion',
            summary: `Break duration (min) changed from ${prev.settings.breakMinutes} to ${rec.suggestedBreakMinutes}`,
          });
          return {
            ...prev,
            settings: { ...prev.settings, breakMinutes: rec.suggestedBreakMinutes! },
            auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
          };
        });
        recordFeedback('recommendation', rec.id, 'accepted', `Updated break cadence to ${rec.suggestedBreakMinutes}m`);
        setDismissedRecIds((prev) => [...prev, rec.id]);
        showToast(`Updated break duration to ${rec.suggestedBreakMinutes} minutes.`);
        return;
      }
      if (rec.actionType === 'focus_revision') {
        recordFeedback('recommendation', rec.id, 'accepted', 'Navigated to AI Learning for revision');
        setDismissedRecIds((prev) => [...prev, rec.id]);
        setActiveSection('learning');
      }
    },
    [approveOptimizedSchedule, recordFeedback, runQuickOptimize, showToast, updateTask]
  );

  const dismissRecommendation = useCallback(
    (rec: PersonalizedRecommendation) => {
      recordFeedback('recommendation', rec.id, 'rejected', `Dismissed recommendation: ${rec.title}`);
      setDismissedRecIds((prev) => [...prev, rec.id]);
      showToast('Recommendation dismissed — Sonal logged your preference.');
    },
    [recordFeedback, showToast]
  );

  // Goals & Milestones Mutations
  const addGoal = useCallback(
    (input: { title: string; category: string; targetDate: string; milestones: string[] }) => {
      const now = new Date().toISOString();
      const cleanMilestones = input.milestones
        .map((m) => m.trim())
        .filter(Boolean)
        .map((title, idx) => ({
          id: `gm-${Date.now()}-${idx}`,
          title: title.slice(0, 140),
          done: false,
        }));
      const newGoal: GoalRecord = {
        id: `goal-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        title: input.title.trim().slice(0, 160),
        category: input.category.trim().slice(0, 60) || 'Academic',
        targetDate: input.targetDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
        progressPercent: 0,
        status: 'active',
        milestones: cleanMilestones.length > 0 ? cleanMilestones : [{ id: `gm-${Date.now()}-0`, title: 'Complete first milestone', done: false }],
        createdAt: now,
        updatedAt: now,
      };
      const audit = createAuditEntry({
        entityType: 'goal',
        entityId: newGoal.id,
        field: 'created',
        previousValue: 'none',
        newValue: `${newGoal.title} (target ${newGoal.targetDate})`,
        changeSource: 'user_ui',
        summary: `Created new goal "${newGoal.title}" with ${newGoal.milestones.length} milestone(s)`,
        timestamp: now,
      });
      setState((prev) => ({
        ...prev,
        goals: [newGoal, ...prev.goals],
        auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
      }));
      showToast(`Added goal "${newGoal.title}".`);
    },
    [showToast]
  );

  const toggleGoalMilestone = useCallback((goalId: string, milestoneId: string) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const goal = prev.goals.find((g) => g.id === goalId);
      if (!goal) return prev;
      const nextMilestones = goal.milestones.map((m) =>
        m.id === milestoneId ? { ...m, done: !m.done } : m
      );
      const doneCount = nextMilestones.filter((m) => m.done).length;
      const pct = nextMilestones.length > 0 ? Math.round((doneCount / nextMilestones.length) * 100) : 0;
      const nextStatus: GoalRecord['status'] = pct === 100 ? 'achieved' : goal.status === 'achieved' ? 'active' : goal.status;
      const toggled = goal.milestones.find((m) => m.id === milestoneId);
      const audit = toggled
        ? createAuditEntry({
            entityType: 'goal',
            entityId: goalId,
            field: 'milestone',
            previousValue: `${goal.progressPercent}%`,
            newValue: `${pct}%`,
            changeSource: 'user_ui',
            summary: `Goal "${goal.title}": milestone "${toggled.title}" marked ${!toggled.done ? 'done' : 'pending'} (${pct}%)`,
            timestamp: now,
          })
        : null;

      return {
        ...prev,
        goals: prev.goals.map((g) =>
          g.id === goalId
            ? { ...g, milestones: nextMilestones, progressPercent: pct, status: nextStatus, updatedAt: now }
            : g
        ),
        auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
      };
    });
  }, []);

  const updateGoalStatus = useCallback((goalId: string, status: GoalRecord['status']) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const target = prev.goals.find((g) => g.id === goalId);
      const audit = target
        ? createAuditEntry({
            entityType: 'goal',
            entityId: goalId,
            field: 'status',
            previousValue: target.status,
            newValue: status,
            changeSource: 'user_ui',
            summary: `Goal "${target.title}" status changed from ${target.status} to ${status}`,
            timestamp: now,
          })
        : null;
      return {
        ...prev,
        goals: prev.goals.map((g) => (g.id === goalId ? { ...g, status, updatedAt: now } : g)),
        auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
      };
    });
  }, []);

  const deleteGoal = useCallback(
    (goalId: string) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const target = prev.goals.find((g) => g.id === goalId);
        const audit = target
          ? createAuditEntry({
              entityType: 'goal',
              entityId: goalId,
              field: 'deleted',
              previousValue: target.title,
              newValue: 'deleted',
              changeSource: 'user_ui',
              summary: `Deleted goal "${target.title}"`,
              timestamp: now,
            })
          : null;
        return {
          ...prev,
          goals: prev.goals.filter((g) => g.id !== goalId),
          auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
        };
      });
      showToast('Goal deleted.');
    },
    [showToast]
  );

  // ---------- Daily Recurring Habits ----------
  const addHabit = useCallback(
    (input: {
      name: string;
      description?: string;
      category: HabitCategory;
      recurrence: HabitRecurrence;
      customDays?: number[];
      targetTime?: string;
      color: HabitColor;
    }): HabitRecord => {
      const now = new Date().toISOString();
      const cleanedName = input.name.trim();
      const newHabit: HabitRecord = {
        id: `hab-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: cleanedName,
        description: input.description?.trim() || undefined,
        category: input.category,
        recurrence: input.recurrence,
        customDays:
          input.recurrence === 'custom'
            ? Array.from(new Set(input.customDays || [1, 2, 3, 4, 5])).sort((a, b) => a - b)
            : undefined,
        targetTime: input.targetTime?.trim() || undefined,
        color: input.color,
        completedDates: [],
        createdAt: now,
        updatedAt: now,
      };
      setState((prev) => {
        const audit = createAuditEntry({
          entityType: 'habit',
          entityId: newHabit.id,
          field: 'created',
          previousValue: 'none',
          newValue: `${newHabit.name} (${newHabit.recurrence})`,
          changeSource: 'user_ui',
          summary: `Created recurring habit "${newHabit.name}" (${newHabit.recurrence})`,
          timestamp: now,
        });
        return {
          ...prev,
          habits: [newHabit, ...(prev.habits || [])],
          auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
        };
      });
      showToast(`Habit "${cleanedName}" added to your routine.`);
      return newHabit;
    },
    [showToast]
  );

  const updateHabit = useCallback(
    (habitId: string, patch: Partial<Omit<HabitRecord, 'id' | 'createdAt'>>) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const existing = (prev.habits || []).find((h) => h.id === habitId);
        if (!existing) return prev;
        const nextHabit: HabitRecord = {
          ...existing,
          ...patch,
          name: patch.name !== undefined ? patch.name.trim() || existing.name : existing.name,
          description:
            patch.description !== undefined ? patch.description.trim() || undefined : existing.description,
          targetTime:
            patch.targetTime !== undefined ? patch.targetTime.trim() || undefined : existing.targetTime,
          customDays:
            (patch.recurrence ?? existing.recurrence) === 'custom'
              ? Array.from(new Set(patch.customDays ?? existing.customDays ?? [1, 2, 3, 4, 5])).sort((a, b) => a - b)
              : undefined,
          completedDates: patch.completedDates
            ? normalizeCompletedDates(patch.completedDates)
            : existing.completedDates,
          updatedAt: now,
        };
        const audit = createAuditEntry({
          entityType: 'habit',
          entityId: habitId,
          field: 'updated',
          previousValue: `${existing.name} (${existing.recurrence})`,
          newValue: `${nextHabit.name} (${nextHabit.recurrence})`,
          changeSource: 'user_ui',
          summary: `Updated habit "${nextHabit.name}"`,
          timestamp: now,
        });
        return {
          ...prev,
          habits: (prev.habits || []).map((h) => (h.id === habitId ? nextHabit : h)),
          auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
        };
      });
      showToast('Habit updated.');
    },
    [showToast]
  );

  const deleteHabit = useCallback(
    (habitId: string) => {
      const now = new Date().toISOString();
      setState((prev) => {
        const target = (prev.habits || []).find((h) => h.id === habitId);
        const audit = target
          ? createAuditEntry({
              entityType: 'habit',
              entityId: habitId,
              field: 'deleted',
              previousValue: target.name,
              newValue: 'deleted',
              changeSource: 'user_ui',
              summary: `Deleted habit "${target.name}"`,
              timestamp: now,
            })
          : null;
        return {
          ...prev,
          habits: (prev.habits || []).filter((h) => h.id !== habitId),
          auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
        };
      });
      showToast('Habit removed.');
    },
    [showToast]
  );

  const toggleHabitDate = useCallback((habitId: string, dateKey: string = toDateKey()) => {
    const now = new Date().toISOString();
    setState((prev) => {
      const target = (prev.habits || []).find((h) => h.id === habitId);
      if (!target) return prev;
      const wasDone = target.completedDates.includes(dateKey);
      const updatedHabit = toggleHabitCompletion(target, dateKey, now);
      const nextHabits = (prev.habits || []).map((h) => (h.id === habitId ? updatedHabit : h));
      const audit = createAuditEntry({
        entityType: 'habit',
        entityId: habitId,
        field: `checkin:${dateKey}`,
        previousValue: wasDone ? 'completed' : 'pending',
        newValue: wasDone ? 'pending' : 'completed',
        changeSource: 'user_ui',
        summary: `${wasDone ? 'Unchecked' : 'Completed'} habit "${target.name}" for ${dateKey}`,
        timestamp: now,
      });
      return {
        ...prev,
        habits: nextHabits,
        auditLogs: audit ? appendAuditEntries(prev.auditLogs, [audit]) : prev.auditLogs,
      };
    });
  }, []);

  const updatePrivacyConsents = useCallback((patch: Partial<PrivacyConsents>) => {
    setState((prev) => {
      const diffs = diffRecordChanges(
        'privacy',
        'consents',
        prev.privacyConsents as unknown as Record<string, unknown>,
        patch as unknown as Record<string, unknown>,
        'user_ui',
        {
          consentMemory: 'Personal Memory consent',
          consentAnalytics: 'Behavioral Analytics consent',
          consentLocation: 'Location Context consent',
          consentVoiceHistory: 'Voice History consent',
        }
      );
      return {
        ...prev,
        privacyConsents: { ...prev.privacyConsents, ...patch },
        auditLogs: appendAuditEntries(prev.auditLogs, diffs),
      };
    });
  }, []);

  const updateSettings = useCallback((patch: Partial<UserSettings>, source: AuditChangeSource = 'user_ui') => {
    setState((prev) => {
      const diffs = diffRecordChanges(
        'settings',
        'main',
        prev.settings as unknown as Record<string, unknown>,
        patch as unknown as Record<string, unknown>,
        source,
        SETTINGS_AUDIT_LABELS as Record<string, string>
      );
      return {
        ...prev,
        settings: { ...prev.settings, ...patch },
        auditLogs: appendAuditEntries(prev.auditLogs, diffs),
      };
    });
  }, []);

  const startThemePreview = useCallback((themeId: AppThemeId) => {
    setPreviewThemeId(themeId);
  }, []);

  const cancelThemePreview = useCallback(() => {
    setPreviewThemeId(null);
  }, []);

  const applyTheme = useCallback(
    (themeId: AppThemeId) => {
      const target = getThemeById(themeId);
      setPreviewThemeId(null);
      setGuestThemeId(target.id);
      persistLocalThemeId(target.id);
      if (accountUserRef.current) {
        updateSettings({
          themeId: target.id,
          themeMode: target.isDark ? 'dark' : 'light',
        });
      }
      showToast(`Applied "${target.name}" theme.`);
    },
    [showToast, updateSettings]
  );

  const resetThemeToDefault = useCallback(() => {
    applyTheme(DEFAULT_THEME_ID);
  }, [applyTheme]);

  const toggleQuickLightDark = useCallback(() => {
    const current = getThemeById(previewThemeId ?? savedThemeId);
    const nextId: AppThemeId = current.isDark ? DEFAULT_THEME_ID : 'royal-galaxy';
    applyTheme(nextId);
  }, [applyTheme, previewThemeId, savedThemeId]);

  const resetAllData = useCallback(async () => {
    const current = accountUserRef.current;
    try {
      const res = await apiFetch('/api/state/reset', { method: 'POST' });
      if (res.ok) {
        const envelope = (await res.json()) as { state: SonalAppState; version: number; updatedAt: string };
        syncVersionRef.current = envelope.version;
        setSyncVersion(envelope.version);
        setLastCloudSyncAt(envelope.updatedAt);
        skipNextPersistRef.current = true;
        setState(envelope.state);
        if (current) {
          localStorage.setItem(getUserCacheKey(current.id), JSON.stringify(envelope.state));
          localStorage.removeItem(getUserPendingKey(current.id));
        }
        showToast('SONAL workspace reset to clean starter state.');
        return;
      }
    } catch {
      // fallback
    }
    const fresh = createInitialState();
    setState(fresh);
    showToast('SONAL data reset locally.');
  }, [showToast]);

  const wipeCloudAndLocalData = useCallback(async () => {
    await resetAllData();
    showToast('Workspace records cleared and reset cleanly.');
  }, [resetAllData, showToast]);

  // Derived Metrics
  const completedTasksCount = useMemo(
    () => state.tasks.filter((t) => t.status === 'completed').length,
    [state.tasks]
  );

  const pendingTasksCount = useMemo(
    () => state.tasks.filter((t) => t.status !== 'completed').length,
    [state.tasks]
  );

  const todayProductivityScore = useMemo(() => {
    if (state.tasks.length === 0) return 0;
    const mostImp = state.tasks.filter((t) => t.priority === 'MOST_IMP');
    const mostImpDone = mostImp.filter((t) => t.status === 'completed').length;
    const overallRatio = completedTasksCount / state.tasks.length;
    const mostImpRatio = mostImp.length > 0 ? mostImpDone / mostImp.length : overallRatio;
    const wellnessRatio =
      state.health.checklist.length > 0
        ? state.health.checklist.filter((c) => c.done).length / state.health.checklist.length
        : 0.5;
    return Math.min(100, Math.round(overallRatio * 45 + mostImpRatio * 40 + wellnessRatio * 15));
  }, [completedTasksCount, state.health.checklist, state.tasks]);

  const currentActiveTask = useMemo(() => {
    if (activeTimer) {
      const t = state.tasks.find((item) => item.id === activeTimer.taskId);
      if (t) return t;
    }
    return (
      state.tasks.find((t) => t.status === 'active') ||
      state.tasks.find((t) => t.status === 'pending' && t.priority === 'MOST_IMP') ||
      state.tasks.find((t) => t.status === 'pending') ||
      null
    );
  }, [activeTimer, state.tasks]);

  const nextScheduledTask = useMemo(() => {
    const remaining = state.tasks.filter(
      (t) => t.status !== 'completed' && t.status !== 'skipped' && t.id !== currentActiveTask?.id
    );
    return (
      remaining.sort(
        (a, b) => parseTimeToMinutes(a.preferredStartTime) - parseTimeToMinutes(b.preferredStartTime)
      )[0] || null
    );
  }, [currentActiveTask?.id, state.tasks]);

  const overallLearningProgress = useMemo(() => {
    let total = 0;
    let done = 0;
    for (const lp of state.learningPaths) {
      for (const sub of lp.subjects) {
        for (const ch of sub.chapters) {
          total += ch.checklist.length;
          done += ch.checklist.filter((c) => c.done).length;
        }
      }
    }
    return total > 0 ? Math.round((done / total) * 100) : 0;
  }, [state.learningPaths]);

  const activeLocationRule = useMemo(() => {
    if (!state.settings.locationPermissionEnabled || !state.settings.simulatedLocationId) return null;
    const loc = state.locations.find((l) => l.id === state.settings.simulatedLocationId && l.enabled);
    return loc || null;
  }, [state.locations, state.settings.locationPermissionEnabled, state.settings.simulatedLocationId]);

  const predictionAccuracy = useMemo(
    () => computePredictionAccuracy(state.predictions),
    [state.predictions]
  );

  const personalizedRecommendations = useMemo(
    () =>
      generatePersonalizedRecommendations(state).filter(
        (r) => !dismissedRecIds.includes(r.id)
      ),
    [dismissedRecIds, state]
  );

  // Selective, token-budgeted context retrieval (never dumps full database)
  const buildAiContextSummary = useCallback(
    (query = '') => {
      const perms = state.settings.aiPermissions;
      const lines: string[] = [
        `Student: ${state.settings.userName} | Goal: ${state.settings.studentGoal} | Wake: ${state.settings.wakeUpTime}, Sleep: ${state.settings.sleepTime}`,
        `Productivity Score Today: ${todayProductivityScore}% (${completedTasksCount}/${state.tasks.length} tasks done)`,
      ];
      if (perms.tasks) {
        const taskLines = state.tasks
          .slice(0, 8)
          .map(
            (t) =>
              `- [${t.priority}] ${t.name} (${t.estimatedMinutes}m, ${t.preferredStartTime}, status: ${t.status})`
          );
        lines.push(`Tasks:\n${taskLines.join('\n')}`);
      }
      if (perms.routine && state.habits && state.habits.length > 0) {
        const todayKey = toDateKey();
        const habitLines = state.habits
          .filter((h) => !h.archived)
          .slice(0, 6)
          .map((h) => {
            const st = calculateHabitStreak(h, todayKey);
            return `- ${h.name} (${h.recurrence}): ${st.completedToday ? 'done today' : 'pending'}, current streak ${st.currentStreak}d, 30d ${st.completionRate30d}%`;
          });
        if (habitLines.length > 0) {
          lines.push(`Daily Habits:\n${habitLines.join('\n')}`);
        }
      }
      if (perms.learning && state.learningPaths.length > 0) {
        lines.push(
          `Learning Paths: ${state.learningPaths.map((l) => `${l.goal} (${l.subjects.length} subjects)`).join(', ')} | Overall progress: ${overallLearningProgress}%`
        );
      }
      if (perms.health) {
        lines.push(
          `Health: ${state.health.waterGlassesToday}/${state.health.waterTargetGlasses} water glasses, diet: ${state.health.dietaryPreference}, allergies: ${state.health.allergies.join(', ') || 'none'}`
        );
      }
      if (perms.screenTime) {
        const distracting = state.appLimits
          .filter((a) => a.category !== 'Study')
          .map((a) => `${a.appName}: ${a.usedTodayMinutes}/${a.dailyLimitMinutes}m`)
          .join(', ');
        lines.push(
          `Screen Time: ${distracting} | Study Location: ${
            state.privacyConsents.consentLocation ? activeLocationRule?.name || 'Outside study zones' : 'Hidden by privacy consent'
          }`
        );
      }
      const selectiveMemory = buildRelevantMemoryContext(state, {
        query,
        section: activeSection,
        maxMemories: 5,
        maxPredictions: 3,
        maxAuditLogs: 4,
        maxChars: 1600,
      });
      if (selectiveMemory) {
        lines.push(selectiveMemory);
      }
      return lines.join('\n\n');
    },
    [
      activeLocationRule?.name,
      activeSection,
      completedTasksCount,
      overallLearningProgress,
      state,
      todayProductivityScore,
    ]
  );

  const value: SonalContextValue = {
    state,
    loading,
    activeSection,
    setActiveSection,
    providers,
    toastMessage,
    showToast,
    savedThemeId,
    activeThemeId,
    activeTheme,
    previewThemeId,
    startThemePreview,
    cancelThemePreview,
    applyTheme,
    resetThemeToDefault,
    toggleQuickLightDark,
    accountUser,
    authUser: accountUser,
    authReady,
    sessionResolutionReason,
    startupOffline,
    retryStartupSession,
    syncStatus,
    cloudSyncStatus,
    syncVersion,
    lastCloudSyncAt,
    pendingSyncCount,
    activeSessions,
    securityAuditLogs,
    pendingVerificationCode,
    showVerificationGate,
    dismissVerificationGate,
    openVerificationGate,
    registerWithEmail,
    loginWithEmail,
    verifyMfaChallenge,
    loginWithGoogleAccount,
    logoutCurrentDevice,
    requestPasswordReset,
    completePasswordReset,
    changePassword,
    verifyEmailCode,
    resendVerificationCode,
    startMfaSetup,
    enableMfa,
    disableMfa,
    regenerateMfaRecoveryCodes,
    refreshSessions,
    refreshSecurityAuditLogs,
    revokeSession,
    revokeOtherSessions,
    exportAccountData,
    deleteAccountPermanently,
    signInGoogle,
    signOutGoogle,
    syncNowToCloud,
    refreshWorkspaceFromServer,
    wipeCloudAndLocalData,
    isSonalDrawerOpen,
    openSonalDrawer,
    closeSonalDrawer,
    queuedSonalPrompt,
    clearQueuedSonalPrompt,
    activeTimer,
    startTaskTimer,
    pauseTaskTimer,
    resumeTaskTimer,
    stopTaskTimer,
    smartAlarm,
    triggerSmartAlarm,
    dismissSmartAlarm,
    todayProductivityScore,
    completedTasksCount,
    pendingTasksCount,
    currentActiveTask,
    nextScheduledTask,
    overallLearningProgress,
    activeLocationRule,
    predictionAccuracy,
    personalizedRecommendations,
    createTask,
    updateTask,
    deleteTask,
    duplicateTask,
    completeTask,
    postponeTask,
    toggleSubtask,
    approveOptimizedSchedule,
    runQuickOptimize,
    addHabit,
    updateHabit,
    deleteHabit,
    toggleHabitDate,
    addLearningPath,
    updateLearningPath,
    deleteLearningPath,
    logWaterGlass,
    toggleWellnessChecklist,
    updateHealthReminder,
    setDietaryPreference,
    toggleAllergy,
    swapMeal,
    addFocusRecord,
    updateAppLimit,
    addAppLimit,
    deleteAppLimit,
    addLocationRule,
    updateLocationRule,
    deleteLocationRule,
    addMotivationVideo,
    deleteMotivationVideo,
    reorderMotivationVideo,
    logMotivationWatch,
    appendChatMessage,
    clearChatHistory,
    appendVoiceLog,
    addAiMemory,
    deleteAiMemory,
    runMemoryAndPredictionRefresh,
    addPersonalMemory,
    updatePersonalMemory,
    togglePinMemory,
    promoteMemoryToLongTerm,
    deletePersonalMemory,
    evaluatePrediction,
    applyRecommendation,
    dismissRecommendation,
    recordFeedback,
    addGoal,
    toggleGoalMilestone,
    updateGoalStatus,
    deleteGoal,
    updatePrivacyConsents,
    updateSettings,
    resetAllData,
    buildAiContextSummary,
  };

  return <SonalContext.Provider value={value}>{children}</SonalContext.Provider>;
};

export function useSonal() {
  const ctx = useContext(SonalContext);
  if (!ctx) throw new Error('useSonal must be used inside SonalProvider');
  return ctx;
}
