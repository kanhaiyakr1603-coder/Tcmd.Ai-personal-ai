import type { AppThemeId } from '../themes/themeCatalog';

export type TaskPriority = 'MOST_IMP' | 'IMP' | 'MID' | 'LESS' | 'LEAST';

export type TaskStatus = 'pending' | 'active' | 'completed' | 'missed' | 'skipped' | 'postponed';

export type NavSection =
  | 'dashboard'
  | 'routine'
  | 'tasks'
  | 'sonal'
  | 'memory'
  | 'history'
  | 'learning'
  | 'health'
  | 'focus'
  | 'motivation'
  | 'analytics'
  | 'settings';

export interface Subtask {
  id: string;
  title: string;
  done: boolean;
}

export interface Task {
  id: string;
  name: string;
  description: string;
  category: string;
  priority: TaskPriority;
  estimatedMinutes: number;
  actualMinutes: number;
  preferredStartTime: string; // HH:MM 24h
  deadline?: string; // ISO date or HH:MM
  recurrence: 'none' | 'daily' | 'weekdays' | 'weekly';
  notes: string;
  timerEnabled: boolean;
  status: TaskStatus;
  subtasks: Subtask[];
  createdAt: string;
  completedAt?: string;
  postponeCount: number;
  targetLabel?: string;
}

export interface ScheduleSlot {
  id: string;
  taskId?: string;
  title: string;
  category: string;
  priority?: TaskPriority;
  startTime: string; // HH:MM
  endTime: string; // HH:MM
  durationMinutes: number;
  originalDurationMinutes?: number;
  type: 'task' | 'break' | 'meal' | 'sleep';
  status: 'scheduled' | 'active' | 'completed' | 'reduced' | 'skipped';
  adjustmentNote?: string;
}

export interface ScheduleOptimizationResult {
  generatedAt: string;
  effectiveStartTime: string;
  sleepTime: string;
  remainingAvailableMinutes: number;
  originalSlots: ScheduleSlot[];
  updatedSlots: ScheduleSlot[];
  skippedTasks: Array<{
    taskId: string;
    name: string;
    priority: TaskPriority;
    originalMinutes: number;
    reason: string;
  }>;
  explanations: string[];
  warnings: string[];
  summary: string;
}

export interface ScheduleChangeLog {
  id: string;
  timestamp: string;
  trigger: string;
  summary: string;
  changesCount: number;
}

export interface PracticeQuestion {
  id: string;
  type: 'mcq' | 'numerical' | 'coding' | 'conceptual';
  prompt: string;
  options?: string[];
  correctAnswer: string;
  hint: string;
  explanation: string;
  difficulty: 'Beginner' | 'Intermediate' | 'Advanced';
  userAttempt?: string;
  isCorrect?: boolean;
  feedback?: string;
}

export interface VideoRecommendation {
  title: string;
  channel: string;
  platform: string;
  url: string;
  duration: string;
  reason: string;
  verified?: boolean;
}

export interface ChapterChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface ChapterNote {
  introduction: string;
  detailedExplanation: string;
  definitions: Array<{ term: string; meaning: string }>;
  formulas: Array<{ name: string; expression: string; explanation: string }>;
  realWorldExamples: string[];
  practicalApplications: string[];
  codeExample?: { language: string; title: string; code: string };
  commonMistakes: string[];
  interviewQuestions: Array<{ question: string; guidance: string }>;
  chapterSummary: string;
  revisionNotes: string[];
}

export interface Chapter {
  id: string;
  title: string;
  topics: string[];
  bookmarked?: boolean;
  notes: ChapterNote;
  practiceQuestions: PracticeQuestion[];
  videos: VideoRecommendation[];
  checklist: ChapterChecklistItem[];
}

export interface Subject {
  id: string;
  name: string;
  level: 'Beginner' | 'Intermediate' | 'Advanced' | 'Expert';
  whyNecessary: string;
  prerequisites: string[];
  estimatedHours: number;
  chapters: Chapter[];
}

export interface LearningPath {
  id: string;
  goal: string;
  summary: string;
  dailyStudyHours: number;
  pace: 'Relaxed' | 'Balanced' | 'Intensive';
  languages: string[];
  tools: string[];
  projects: Array<{ title: string; level: string; description: string }>;
  milestones: string[];
  subjects: Subject[];
  createdAt: string;
}

export interface MealRecommendation {
  id: string;
  slot: 'Breakfast' | 'Lunch' | 'Evening Snack' | 'Dinner';
  name: string;
  dietType: 'veg' | 'non-veg' | 'vegan';
  prepMinutes: number;
  approxCostInr: number;
  calories: number;
  proteinGrams: number;
  benefit: string;
  highlights: string[];
  allergens: string[];
}

export interface HealthReminderConfig {
  id: string;
  type: 'water' | 'eye_rest' | 'posture' | 'stretch' | 'walk' | 'exercise' | 'sleep' | 'meal';
  label: string;
  intervalMinutes: number;
  enabled: boolean;
  respectFocusBlocks: boolean;
  lastTriggeredAt?: string;
}

export interface WellnessChecklistItem {
  id: string;
  label: string;
  done: boolean;
}

export interface HealthState {
  waterGlassesToday: number;
  waterTargetGlasses: number;
  dietaryPreference: 'veg' | 'non-veg' | 'vegan';
  allergies: string[];
  reminders: HealthReminderConfig[];
  checklist: WellnessChecklistItem[];
  activeMealIds: Record<'Breakfast' | 'Lunch' | 'Evening Snack' | 'Dinner', string>;
}

export interface FocusSessionRecord {
  id: string;
  taskId?: string;
  taskName: string;
  plannedMinutes: number;
  completedMinutes: number;
  startedAt: string;
  endedAt: string;
  completed: boolean;
  overrideUsed: boolean;
}

export interface AppUsageLimit {
  id: string;
  appName: string;
  category: 'Social' | 'Video' | 'Gaming' | 'Study' | 'Communication';
  dailyLimitMinutes: number;
  usedTodayMinutes: number;
  weeklyMinutes: number[];
  restrictedInFocus: boolean;
  warned: boolean;
}

export interface LocationRule {
  id: string;
  name: string;
  addressLabel: string;
  latitude: number;
  longitude: number;
  radiusMeters: number;
  enabled: boolean;
  allowedHoursStart: string;
  allowedHoursEnd: string;
  appLimits: Array<{ appName: string; limitMinutes: number }>;
  productivityNotifications: boolean;
}

export interface MotivationVideoMeta {
  id: string;
  title: string;
  creator: string;
  durationSec: number;
  source: 'uploaded' | 'builtin';
  themeColor: string;
  quote: string;
  subtext: string;
  mimeType?: string;
  addedAt: string;
}

export interface MotivationHistoryEntry {
  id: string;
  videoTitle: string;
  watchedAt: string;
  durationSec: number;
}

export interface DailyAnalyticsPoint {
  date: string; // e.g., Mon, Tue
  productivityScore: number;
  tasksCompleted: number;
  tasksTotal: number;
  studyHours: number;
  screenTimeMinutes: number;
  distractingMinutes: number;
  mostImpRate: number;
  wakeUpHour: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  provider?: string;
  sectionContext?: NavSection;
  actionSummary?: string;
}

export interface AiMemoryEntry {
  id: string;
  category: 'habit' | 'preference' | 'goal' | 'schedule';
  fact: string;
  updatedAt: string;
}

export type AiProviderId = 'gemini' | 'claude' | 'grok';

export type LiveVoiceName = 'Zephyr' | 'Kore' | 'Puck' | 'Charon' | 'Fenrir';

export interface VoiceTranscriptEntry {
  id: string;
  role: 'user' | 'sonal' | 'tool';
  text: string;
  timestamp: string;
  toolName?: string;
}

export interface VoiceConversationRecord {
  id: string;
  voiceName: LiveVoiceName | string;
  language: string;
  status: 'active' | 'ended' | 'error';
  turnCount: number;
  toolCallsCount: number;
  durationSeconds: number;
  summary: string;
  transcripts: VoiceTranscriptEntry[];
  startedAt: string;
  endedAt: string | null;
}

export interface UserSettings {
  userName: string;
  studentGoal: string;
  assistantName: string;
  wakeUpTime: string; // HH:MM
  sleepTime: string; // HH:MM
  preferredStudyStart: string;
  preferredStudyEnd: string;
  breakMinutes: number;
  autoOptimizeOnLateWake: boolean;
  voiceEnabled: boolean;
  voiceRate: number;
  language: 'en-IN' | 'en-US' | 'hi-IN';
  liveVoiceName?: LiveVoiceName;
  liveAutoListen?: boolean;
  liveSaveTranscripts?: boolean;
  liveOutputVolume?: number;
  liveInputDeviceId?: string;
  aiProvider: AiProviderId;
  aiResponseStyle: 'concise' | 'mentor' | 'storyteller';
  aiMemoryEnabled: boolean;
  teachingStyle: 'story' | 'exam-focused' | 'first-principles';
  difficultyPreference: 'Beginner' | 'Intermediate' | 'Advanced';
  dailyStudyTargetHours: number;
  themeId?: AppThemeId;
  themeMode: 'light' | 'dark';
  accentTheme: 'navy' | 'emerald' | 'indigo' | 'amber';
  fontSize: 'small' | 'medium' | 'large';
  alarmVoiceAnnouncement: boolean;
  alarmRingtoneType: 'chime' | 'pulse' | 'bell';
  alarmRepeatMinutes: number;
  taskNotifications: boolean;
  healthNotifications: boolean;
  motivationDailyLimitMinutes: number;
  motivationWatchedSecondsToday: number;
  locationPermissionEnabled: boolean;
  simulatedLocationId: string | null;
  focusEmergencyOverrideEnabled: boolean;
  aiPermissions: {
    tasks: boolean;
    routine: boolean;
    learning: boolean;
    health: boolean;
    screenTime: boolean;
  };
}

export type PersonalMemoryCategory =
  | 'habit'
  | 'productivity'
  | 'study_time'
  | 'duration'
  | 'distraction'
  | 'procrastination'
  | 'learning'
  | 'sleep'
  | 'goal'
  | 'preference';

export interface PersonalMemory {
  id: string;
  category: PersonalMemoryCategory;
  title: string;
  content: string;
  memoryScope: 'long_term' | 'temporary';
  confidence: number; // 0..1
  evidenceCount: number;
  source: 'auto_extracted' | 'user_entered' | 'audit_learned';
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export type PredictionCategory =
  | 'task_duration'
  | 'study_window'
  | 'routine_risk'
  | 'procrastination'
  | 'break_cadence'
  | 'revision_need'
  | 'habit_shift';

export type PredictionOutcome = 'pending' | 'accurate' | 'partially_accurate' | 'inaccurate';

export interface PredictionRecord {
  id: string;
  category: PredictionCategory;
  title: string;
  predictionText: string;
  evidenceSummary: string;
  confidence: number; // 0..1
  predictedValue: string;
  actualValue?: string;
  outcome: PredictionOutcome;
  userFeedback?: string;
  createdAt: string;
  updatedAt: string;
}

export interface TaskHistoryEntry {
  id: string;
  taskId: string;
  taskName: string;
  category: string;
  priority: TaskPriority;
  eventType: 'completed' | 'postponed' | 'skipped' | 'cancelled' | 'missed' | 'created';
  plannedMinutes: number;
  actualMinutes: number;
  reason?: string;
  timestamp: string;
}

export interface GoalMilestoneItem {
  id: string;
  title: string;
  done: boolean;
}

export interface GoalRecord {
  id: string;
  title: string;
  category: string;
  targetDate: string;
  progressPercent: number;
  status: 'active' | 'achieved' | 'paused';
  milestones: GoalMilestoneItem[];
  createdAt: string;
  updatedAt: string;
}

export type AuditChangeSource =
  | 'user_ui'
  | 'voice_command'
  | 'ai_suggestion'
  | 'adaptive_scheduler'
  | 'system_migration';

export interface AuditLogEntry {
  id: string;
  entityType: string;
  entityId: string;
  field: string;
  previousValue: string;
  newValue: string;
  changeSource: AuditChangeSource;
  summary: string;
  timestamp: string;
}

export interface FeedbackCorrection {
  id: string;
  targetType: 'prediction' | 'memory' | 'recommendation' | 'schedule' | 'chat';
  targetId: string;
  verdict: 'accepted' | 'rejected' | 'corrected';
  note: string;
  timestamp: string;
}

export type HabitRecurrence = 'daily' | 'weekdays' | 'weekends' | 'custom';

export type HabitCategory = 'Study' | 'Coding' | 'Health' | 'Mindfulness' | 'Productivity';

export type HabitColor = 'navy' | 'emerald' | 'amber' | 'indigo' | 'rose';

export interface HabitRecord {
  id: string;
  name: string;
  description?: string;
  category: HabitCategory;
  recurrence: HabitRecurrence;
  customDays?: number[]; // 0 = Sun .. 6 = Sat
  targetTime?: string; // HH:MM 24h optional preferred time
  color: HabitColor;
  completedDates: string[]; // Sorted unique YYYY-MM-DD local date keys
  archived?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface PrivacyConsents {
  consentMemory: boolean;
  consentAnalytics: boolean;
  consentLocation: boolean;
  consentVoiceHistory: boolean;
}

export interface SonalAppState {
  schemaVersion: number;
  tasks: Task[];
  taskHistory: TaskHistoryEntry[];
  approvedSchedule: ScheduleSlot[];
  scheduleHistory: ScheduleChangeLog[];
  habits: HabitRecord[];
  learningPaths: LearningPath[];
  health: HealthState;
  focusHistory: FocusSessionRecord[];
  appLimits: AppUsageLimit[];
  locations: LocationRule[];
  goals: GoalRecord[];
  motivationVideos: MotivationVideoMeta[];
  motivationHistory: MotivationHistoryEntry[];
  analyticsHistory: DailyAnalyticsPoint[];
  chatHistory: ChatMessage[];
  voiceHistory: Array<{ id: string; command: string; response: string; timestamp: string }>;
  aiMemory: AiMemoryEntry[];
  personalMemories: PersonalMemory[];
  predictions: PredictionRecord[];
  feedbackLog: FeedbackCorrection[];
  auditLogs: AuditLogEntry[];
  privacyConsents: PrivacyConsents;
  settings: UserSettings;
  streakDays: number;
  lastUpdated: string;
}

export interface AuthAccountUser {
  id: string;
  email: string;
  displayName: string;
  studentGoal: string;
  role: 'user' | 'admin';
  emailVerified: boolean;
  mfaEnabled: boolean;
  authProvider: string;
  sessionId: string | null;
}

export interface MfaSetupPayload {
  secret: string;
  otpauthUri: string;
  issuer: string;
  accountName: string;
}

export interface SecurityAuditEvent {
  id: string;
  eventType: string;
  outcome: 'success' | 'failure' | 'blocked';
  ipAddress: string;
  details: Record<string, unknown>;
  createdAt: string;
}

export interface ActiveSessionInfo {
  id: string;
  deviceLabel: string;
  createdAt: string;
  lastActiveAt: string;
  expiresAt: string;
  isCurrent: boolean;
}

export type SyncStatus = 'synced' | 'syncing' | 'offline' | 'conflict' | 'error';

export type UnifiedHistoryActivityType =
  | 'task'
  | 'routine'
  | 'study'
  | 'ai'
  | 'prediction'
  | 'goal'
  | 'settings';

export interface UnifiedHistoryItem {
  id: string;
  activityType: UnifiedHistoryActivityType;
  subType: string;
  category: string;
  title: string;
  summary: string;
  previousValue?: string;
  newValue?: string;
  timestamp: string;
  metadata?: Record<string, string | number | boolean>;
}

export interface ActivityHistoryResponse {
  items: UnifiedHistoryItem[];
  totalFiltered: number;
  page: number;
  pageSize: number;
  totalPages: number;
  categories: string[];
  summary: {
    totalEvents: number;
    tasksCompleted: number;
    tasksSkippedOrPostponed: number;
    routineChanges: number;
    studyMinutes: number;
    aiInteractionsCount: number;
    auditChangesCount: number;
  };
}

