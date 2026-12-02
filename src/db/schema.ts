import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  index,
  integer,
  jsonb,
  pgPolicy,
  pgTable,
  primaryKey,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// Shared PostgreSQL Row-Level Security policy builder for all private per-user tables.
// Every user-scoped database transaction sets transaction-local `app.current_user_id` via set_config().
function userIsolationPolicy(tableName: string) {
  return pgPolicy(`${tableName}_user_isolation_policy`, {
    for: 'all',
    using: sql`user_id = current_setting('app.current_user_id', true)`,
    withCheck: sql`user_id = current_setting('app.current_user_id', true)`,
  });
}

// 1. User Accounts (Authoritative identity, role & MFA security metadata)
export const users = pgTable(
  'users',
  {
    id: text('id').primaryKey(), // Firebase UID for Google accounts or generated usr_* UUID
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash'), // scrypt salt:hash (never plaintext); null for OAuth-only accounts
    displayName: text('display_name').notNull(),
    studentGoal: text('student_goal').notNull().default('AI/ML Engineer'),
    role: text('role').notNull().default('user'), // 'user' | 'admin' (authoritative server-side RBAC)
    emailVerified: boolean('email_verified').notNull().default(false),
    authProvider: text('auth_provider').notNull().default('email'), // 'email' | 'google' | 'hybrid'
    mfaEnabled: boolean('mfa_enabled').notNull().default(false),
    mfaSecretEncrypted: text('mfa_secret_encrypted'), // AES-256-GCM encrypted TOTP base32 secret
    mfaPendingSecretEncrypted: text('mfa_pending_secret_encrypted'), // Pending enrollment TOTP secret
    mfaRecoveryCodesJson: jsonb('mfa_recovery_codes_json'), // SHA-256 hashed single-use recovery codes
    passwordChangedAt: timestamp('password_changed_at', { withTimezone: true }),
    schemaVersion: integer('schema_version').notNull().default(2),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [index('users_email_idx').on(table.email), index('users_role_idx').on(table.role)]
);

// 2. Active Authenticated Device Sessions (SHA-256 hashed tokens only — never plaintext)
export const userSessions = pgTable(
  'user_sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    deviceLabel: text('device_label').notNull().default('Web Browser'),
    userAgent: text('user_agent').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    lastActiveAt: timestamp('last_active_at', { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true }),
  },
  (table) => [
    index('user_sessions_user_id_idx').on(table.userId),
    index('user_sessions_token_hash_idx').on(table.tokenHash),
  ]
);

// 3. Single-Use Auth Tokens (Email Verification, Password Recovery, MFA Login Challenge — SHA-256 hashed)
export const authTokens = pgTable(
  'auth_tokens',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    tokenType: text('token_type').notNull(), // 'email_verify' | 'password_reset' | 'mfa_challenge'
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at', { withTimezone: true }).notNull(),
    usedAt: timestamp('used_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('auth_tokens_user_type_idx').on(table.userId, table.tokenType),
    index('auth_tokens_hash_idx').on(table.tokenHash),
  ]
);

// 4. Security & Authentication Audit Logs (Never stores passwords, TOTP codes, or session tokens)
export const securityAuditLogs = pgTable(
  'security_audit_logs',
  {
    id: text('id').primaryKey(),
    userId: text('user_id').references(() => users.id, { onDelete: 'set null' }),
    actorEmail: text('actor_email'),
    eventType: text('event_type').notNull(), // e.g., 'login_failed', 'login_throttled', 'mfa_enabled', 'unauthorized_admin_attempt'
    outcome: text('outcome').notNull(), // 'success' | 'failure' | 'blocked'
    ipAddress: text('ip_address').notNull().default('unknown'),
    userAgent: text('user_agent').notNull().default(''),
    detailsJson: jsonb('details_json').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('security_audit_logs_user_idx').on(table.userId),
    index('security_audit_logs_event_time_idx').on(table.eventType, table.createdAt),
    index('security_audit_logs_created_idx').on(table.createdAt),
  ]
);

// 5. User Workspace Snapshot (RLS Protected)
export const userWorkspaces = pgTable(
  'user_workspaces',
  {
    userId: text('user_id')
      .primaryKey()
      .references(() => users.id, { onDelete: 'cascade' }),
    version: integer('version').notNull().default(1),
    schemaVersion: integer('schema_version').notNull().default(2),
    streakDays: integer('streak_days').notNull().default(1),
    settingsJson: jsonb('settings_json').notNull(),
    healthJson: jsonb('health_json').notNull(),
    privacyConsentsJson: jsonb('privacy_consents_json').notNull(),
    approvedScheduleJson: jsonb('approved_schedule_json').notNull(),
    habitsJson: jsonb('habits_json').notNull().default([]),
    learningPathsJson: jsonb('learning_paths_json').notNull(),
    appLimitsJson: jsonb('app_limits_json').notNull(),
    locationsJson: jsonb('locations_json').notNull(),
    motivationVideosJson: jsonb('motivation_videos_json').notNull(),
    motivationHistoryJson: jsonb('motivation_history_json').notNull(),
    analyticsHistoryJson: jsonb('analytics_history_json').notNull(),
    aiMemoryJson: jsonb('ai_memory_json').notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  () => [userIsolationPolicy('user_workspaces')]
);

// 6. Tasks (Normalized relational table per user — RLS Protected)
export const tasks = pgTable(
  'tasks',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    name: text('name').notNull(),
    description: text('description').notNull().default(''),
    category: text('category').notNull().default('General'),
    priority: text('priority').notNull().default('MID'),
    estimatedMinutes: integer('estimated_minutes').notNull().default(30),
    actualMinutes: integer('actual_minutes').notNull().default(0),
    preferredStartTime: text('preferred_start_time').notNull().default('09:00'),
    deadline: text('deadline'),
    recurrence: text('recurrence').notNull().default('none'),
    notes: text('notes').notNull().default(''),
    timerEnabled: boolean('timer_enabled').notNull().default(true),
    status: text('status').notNull().default('pending'),
    subtasksJson: jsonb('subtasks_json').notNull(),
    reminderPreferencesJson: jsonb('reminder_preferences_json'),
    postponeCount: integer('postpone_count').notNull().default(0),
    targetLabel: text('target_label'),
    createdAt: text('created_at').notNull(),
    completedAt: text('completed_at'),
    sortOrder: integer('sort_order').notNull().default(0),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.itemId] }),
    index('tasks_user_status_idx').on(table.userId, table.status),
    userIsolationPolicy('tasks'),
  ]
);

// 7. Immutable Task History (RLS Protected)
export const taskHistory = pgTable(
  'task_history',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    taskId: text('task_id').notNull(),
    taskName: text('task_name').notNull(),
    category: text('category').notNull(),
    priority: text('priority').notNull(),
    eventType: text('event_type').notNull(),
    plannedMinutes: integer('planned_minutes').notNull().default(0),
    actualMinutes: integer('actual_minutes').notNull().default(0),
    reason: text('reason'),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.itemId] }),
    index('task_history_user_time_idx').on(table.userId, table.recordedAt),
    userIsolationPolicy('task_history'),
  ]
);

// 8. Routine & Schedule Change History (RLS Protected)
export const routineHistory = pgTable(
  'routine_history',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    triggerLabel: text('trigger_label').notNull(),
    summary: text('summary').notNull(),
    changesCount: integer('changes_count').notNull().default(0),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.itemId] }),
    index('routine_history_user_time_idx').on(table.userId, table.recordedAt),
    userIsolationPolicy('routine_history'),
  ]
);

// 9. Study & Focus Sessions (RLS Protected)
export const focusSessions = pgTable(
  'focus_sessions',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    taskId: text('task_id'),
    taskName: text('task_name').notNull(),
    plannedMinutes: integer('planned_minutes').notNull().default(25),
    completedMinutes: integer('completed_minutes').notNull().default(0),
    startedAt: timestamp('started_at', { withTimezone: true }).notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }).notNull(),
    completed: boolean('completed').notNull().default(false),
    overrideUsed: boolean('override_used').notNull().default(false),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.itemId] }),
    index('focus_sessions_user_time_idx').on(table.userId, table.startedAt),
    userIsolationPolicy('focus_sessions'),
  ]
);

// 10. Goals & Milestones (RLS Protected)
export const goals = pgTable(
  'goals',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    title: text('title').notNull(),
    category: text('category').notNull(),
    targetDate: text('target_date').notNull(),
    progressPercent: integer('progress_percent').notNull().default(0),
    status: text('status').notNull().default('active'),
    milestonesJson: jsonb('milestones_json').notNull(),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.itemId] }),
    index('goals_user_status_idx').on(table.userId, table.status),
    userIsolationPolicy('goals'),
  ]
);

// 11. Long-Term & Temporary Personal Memories (RLS Protected)
export const personalMemories = pgTable(
  'personal_memories',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    category: text('category').notNull(),
    title: text('title').notNull(),
    content: text('content').notNull(),
    memoryScope: text('memory_scope').notNull().default('long_term'),
    confidence: doublePrecision('confidence').notNull().default(0.8),
    evidenceCount: integer('evidence_count').notNull().default(1),
    source: text('source').notNull().default('auto_extracted'),
    pinned: boolean('pinned').notNull().default(false),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.itemId] }),
    index('personal_memories_user_cat_idx').on(table.userId, table.category),
    userIsolationPolicy('personal_memories'),
  ]
);

// 12. Evidence-Based Predictions & Outcomes (RLS Protected)
export const predictions = pgTable(
  'predictions',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    category: text('category').notNull(),
    title: text('title').notNull(),
    predictionText: text('prediction_text').notNull(),
    evidenceSummary: text('evidence_summary').notNull(),
    confidence: doublePrecision('confidence').notNull().default(0.6),
    predictedValue: text('predicted_value').notNull(),
    actualValue: text('actual_value'),
    outcome: text('outcome').notNull().default('pending'),
    userFeedback: text('user_feedback'),
    createdAt: text('created_at').notNull(),
    updatedAt: text('updated_at').notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.itemId] }),
    index('predictions_user_outcome_idx').on(table.userId, table.outcome),
    userIsolationPolicy('predictions'),
  ]
);

// 13. AI Chat & Voice Interaction History (RLS Protected)
export const aiInteractions = pgTable(
  'ai_interactions',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    interactionType: text('interaction_type').notNull(), // 'chat' | 'voice'
    role: text('role').notNull(), // 'user' | 'assistant' | 'voice'
    content: text('content').notNull(),
    responseText: text('response_text'),
    provider: text('provider'),
    sectionContext: text('section_context'),
    actionSummary: text('action_summary'),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.itemId] }),
    index('ai_interactions_user_time_idx').on(table.userId, table.recordedAt),
    userIsolationPolicy('ai_interactions'),
  ]
);

// 14. User Feedback & Corrections (RLS Protected)
export const feedbackLogs = pgTable(
  'feedback_logs',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    targetType: text('target_type').notNull(),
    targetId: text('target_id').notNull(),
    verdict: text('verdict').notNull(),
    note: text('note').notNull().default(''),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.itemId] }),
    index('feedback_logs_user_time_idx').on(table.userId, table.recordedAt),
    userIsolationPolicy('feedback_logs'),
  ]
);

// 15. Immutable Audit Change Logs (RLS Protected)
export const auditLogs = pgTable(
  'audit_logs',
  {
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    itemId: text('item_id').notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    field: text('field').notNull(),
    previousValue: text('previous_value').notNull(),
    newValue: text('new_value').notNull(),
    changeSource: text('change_source').notNull(),
    summary: text('summary').notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.userId, table.itemId] }),
    index('audit_logs_user_time_idx').on(table.userId, table.recordedAt),
    index('audit_logs_user_entity_idx').on(table.userId, table.entityType),
    userIsolationPolicy('audit_logs'),
  ]
);

// ============================================================================
// MODULE 1: SONAL PERSONAL LIFE MANAGER (6 RLS-Protected Tables)
// ============================================================================

// 16. Family & Important Relationship Contacts (RLS Protected)
export const familyContacts = pgTable(
  'family_contacts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    name: text('name').notNull(),
    relationship: text('relationship').notNull(), // e.g., 'Mother', 'Father', 'Sister', 'Mentor'
    phoneOrHandle: text('phone_or_handle').notNull().default(''),
    preferredFrequencyDays: integer('preferred_frequency_days').notNull().default(7),
    preferredChannel: text('preferred_channel').notNull().default('call'), // 'call' | 'visit' | 'video' | 'message'
    birthday: text('birthday'), // YYYY-MM-DD or MM-DD
    anniversary: text('anniversary'),
    importantDatesJson: jsonb('important_dates_json').notNull().default([]),
    lastContactedAt: timestamp('last_contacted_at', { withTimezone: true }),
    lastContactMethod: text('last_contact_method'),
    lastContactNote: text('last_contact_note').notNull().default(''),
    nextPlannedAt: timestamp('next_planned_at', { withTimezone: true }),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('family_contacts_user_idx').on(table.userId),
    userIsolationPolicy('family_contacts'),
  ]
);

// 17. Relationship Reminders & Logged Calls/Visits (RLS Protected)
export const relationshipReminders = pgTable(
  'relationship_reminders',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    contactId: text('contact_id')
      .notNull()
      .references(() => familyContacts.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    reminderType: text('reminder_type').notNull().default('planned_call'), // 'planned_call' | 'visit' | 'birthday' | 'anniversary' | 'check_in' | 'event'
    scheduledFor: timestamp('scheduled_for', { withTimezone: true }).notNull(),
    status: text('status').notNull().default('pending'), // 'pending' | 'completed' | 'snoozed' | 'dismissed'
    completedAt: timestamp('completed_at', { withTimezone: true }),
    interactionSummary: text('interaction_summary').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('relationship_reminders_user_idx').on(table.userId, table.scheduledFor),
    index('relationship_reminders_contact_idx').on(table.contactId),
    userIsolationPolicy('relationship_reminders'),
  ]
);

// 18. Independent Multi-Category Reminder Preferences (RLS Protected)
export const reminderPreferences = pgTable(
  'reminder_preferences',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    category: text('category').notNull(), // 'study' | 'exercise' | 'water' | 'food' | 'sleep' | 'family' | 'personal_task' | 'revision' | 'deadline'
    label: text('label').notNull(),
    timeOfDay: text('time_of_day').notNull(), // HH:MM
    repeatFrequency: text('repeat_frequency').notNull().default('daily'), // 'once' | 'daily' | 'weekdays' | 'weekends' | 'weekly' | 'custom' | 'interval'
    daysOfWeekJson: jsonb('days_of_week_json').notNull().default([0, 1, 2, 3, 4, 5, 6]),
    intervalMinutes: integer('interval_minutes'),
    notificationStyle: text('notification_style').notNull().default('both'), // 'browser' | 'in_app' | 'both' | 'silent'
    soundName: text('sound_name').notNull().default('soft_chime'), // 'soft_chime' | 'clear_bell' | 'focus_pulse' | 'gentle_bell' | 'silent'
    snoozeMinutes: integer('snooze_minutes').notNull().default(10),
    leadMinutes: integer('lead_minutes').notNull().default(5),
    enabled: boolean('enabled').notNull().default(true),
    lastTriggeredAt: timestamp('last_triggered_at', { withTimezone: true }),
    snoozedUntil: timestamp('snoozed_until', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('reminder_preferences_user_cat_idx').on(table.userId, table.category),
    userIsolationPolicy('reminder_preferences'),
  ]
);

// 19. Reminder Delivery, Snooze & Acknowledgement History (RLS Protected)
export const reminderHistory = pgTable(
  'reminder_history',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    preferenceId: text('preference_id').references(() => reminderPreferences.id, { onDelete: 'set null' }),
    category: text('category').notNull(),
    title: text('title').notNull(),
    channel: text('channel').notNull().default('in_app'), // 'browser' | 'in_app' | 'manual_test'
    status: text('status').notNull().default('triggered'), // 'triggered' | 'acknowledged' | 'snoozed' | 'dismissed'
    note: text('note').notNull().default(''),
    triggeredAt: timestamp('triggered_at', { withTimezone: true }).defaultNow().notNull(),
    respondedAt: timestamp('responded_at', { withTimezone: true }),
  },
  (table) => [
    index('reminder_history_user_time_idx').on(table.userId, table.triggeredAt),
    userIsolationPolicy('reminder_history'),
  ]
);

// 20. Personalized Daily / Weekly / Monthly Timetable Slots (RLS Protected)
export const dailyTimetable = pgTable(
  'daily_timetable',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    scheduleDate: text('schedule_date').notNull(), // YYYY-MM-DD
    scope: text('scope').notNull().default('daily'), // 'daily' | 'weekly' | 'monthly'
    title: text('title').notNull(),
    category: text('category').notNull(), // One of the 10 standardized life categories
    startTime: text('start_time').notNull(), // HH:MM
    endTime: text('end_time').notNull(), // HH:MM
    durationMinutes: integer('duration_minutes').notNull().default(30),
    priority: text('priority').notNull().default('MID'), // MOST_IMP | IMP | MID | LESS | LEAST
    isFixed: boolean('is_fixed').notNull().default(false),
    linkedTaskId: text('linked_task_id'),
    status: text('status').notNull().default('planned'), // 'planned' | 'active' | 'completed' | 'missed' | 'rescheduled' | 'skipped'
    energyWindow: text('energy_window').notNull().default('balanced'), // 'peak' | 'balanced' | 'recovery'
    notes: text('notes').notNull().default(''),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('daily_timetable_user_date_idx').on(table.userId, table.scheduleDate),
    userIsolationPolicy('daily_timetable'),
  ]
);

// 21. Timetable Version & Recovery Audit History (RLS Protected)
export const timetableHistory = pgTable(
  'timetable_history',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    scheduleDate: text('schedule_date').notNull(),
    changeReason: text('change_reason').notNull(),
    summary: text('summary').notNull(),
    snapshotJson: jsonb('snapshot_json').notNull(),
    recordedAt: timestamp('recorded_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('timetable_history_user_time_idx').on(table.userId, table.recordedAt),
    userIsolationPolicy('timetable_history'),
  ]
);

// ============================================================================
// MODULE 2: AI MASTER TEACHER & LEARNING MEMORY (13 RLS-Protected Tables)
// ============================================================================

// 22. Course Enrollments (RLS Protected)
export const courseEnrollments = pgTable(
  'course_enrollments',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    goal: text('goal').notNull(),
    level: text('level').notNull().default('Intermediate'),
    description: text('description').notNull().default(''),
    syllabusUncertainFlag: boolean('syllabus_uncertain_flag').notNull().default(false),
    syllabusDisclosure: text('syllabus_disclosure').notNull().default(''),
    dailyTargetMinutes: integer('daily_target_minutes').notNull().default(90),
    status: text('status').notNull().default('active'), // 'active' | 'paused' | 'completed'
    lastTopicId: text('last_topic_id'),
    lastStage: text('last_stage').notNull().default('A'), // 'A'..'G'
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('course_enrollments_user_idx').on(table.userId),
    userIsolationPolicy('course_enrollments'),
  ]
);

// 23. Course Modules (RLS Protected)
export const courseModules = pgTable(
  'course_modules',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: text('course_id')
      .notNull()
      .references(() => courseEnrollments.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    description: text('description').notNull().default(''),
    prerequisitesJson: jsonb('prerequisites_json').notNull().default([]),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('course_modules_course_idx').on(table.userId, table.courseId),
    userIsolationPolicy('course_modules'),
  ]
);

// 24. Course Chapters (RLS Protected)
export const courseChapters = pgTable(
  'course_chapters',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: text('course_id')
      .notNull()
      .references(() => courseEnrollments.id, { onDelete: 'cascade' }),
    moduleId: text('module_id')
      .notNull()
      .references(() => courseModules.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    estimatedMinutes: integer('estimated_minutes').notNull().default(60),
    sortOrder: integer('sort_order').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('course_chapters_module_idx').on(table.userId, table.moduleId),
    userIsolationPolicy('course_chapters'),
  ]
);

// 25. Course Topics & Subtopics (RLS Protected)
export const courseTopics = pgTable(
  'course_topics',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: text('course_id')
      .notNull()
      .references(() => courseEnrollments.id, { onDelete: 'cascade' }),
    moduleId: text('module_id')
      .notNull()
      .references(() => courseModules.id, { onDelete: 'cascade' }),
    chapterId: text('chapter_id')
      .notNull()
      .references(() => courseChapters.id, { onDelete: 'cascade' }),
    title: text('title').notNull(),
    subtopicsJson: jsonb('subtopics_json').notNull().default([]),
    prerequisitesJson: jsonb('prerequisites_json').notNull().default([]),
    difficulty: text('difficulty').notNull().default('medium'), // 'easy' | 'medium' | 'hard'
    estimatedMinutes: integer('estimated_minutes').notNull().default(30),
    status: text('status').notNull().default('not_started'), // 'not_started' | 'in_progress' | 'practiced' | 'revised' | 'mastered'
    currentStage: text('current_stage').notNull().default('A'), // 'A'..'G'
    lessonContentJson: jsonb('lesson_content_json'), // Cached structured 7-stage lesson payload
    sortOrder: integer('sort_order').notNull().default(0),
    lastStudiedAt: timestamp('last_studied_at', { withTimezone: true }),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('course_topics_chapter_idx').on(table.userId, table.chapterId),
    index('course_topics_status_idx').on(table.userId, table.status),
    userIsolationPolicy('course_topics'),
  ]
);

// 26. Learning Sessions & Time Tracking (RLS Protected)
export const learningSessions = pgTable(
  'learning_sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: text('course_id').references(() => courseEnrollments.id, { onDelete: 'set null' }),
    topicId: text('topic_id').references(() => courseTopics.id, { onDelete: 'set null' }),
    stageReached: text('stage_reached').notNull().default('A'),
    durationMinutes: integer('duration_minutes').notNull().default(0),
    notesSummary: text('notes_summary').notNull().default(''),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
  },
  (table) => [
    index('learning_sessions_user_time_idx').on(table.userId, table.startedAt),
    userIsolationPolicy('learning_sessions'),
  ]
);

// 27. Detailed Learning Notes & Concepts Taught (RLS Protected)
export const learningNotes = pgTable(
  'learning_notes',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: text('course_id').references(() => courseEnrollments.id, { onDelete: 'set null' }),
    topicId: text('topic_id').references(() => courseTopics.id, { onDelete: 'set null' }),
    title: text('title').notNull(),
    stage: text('stage').notNull().default('C'),
    content: text('content').notNull(),
    keyFormulasJson: jsonb('key_formulas_json').notNull().default([]),
    isUserEdited: boolean('is_user_edited').notNull().default(false),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('learning_notes_user_topic_idx').on(table.userId, table.topicId),
    userIsolationPolicy('learning_notes'),
  ]
);

// 28. Student Answers, Questions & Misconception Memory (RLS Protected)
export const studentAnswers = pgTable(
  'student_answers',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    topicId: text('topic_id').references(() => courseTopics.id, { onDelete: 'set null' }),
    stage: text('stage').notNull().default('E'), // 'E' (knowledge check) | 'F' (practice) | 'R' (active recall revision)
    questionPrompt: text('question_prompt').notNull(),
    studentResponse: text('student_response').notNull(),
    isCorrect: boolean('is_correct').notNull().default(false),
    scorePct: integer('score_pct').notNull().default(0),
    aiFeedback: text('ai_feedback').notNull().default(''),
    misconceptionDetected: text('misconception_detected').notNull().default(''),
    answeredAt: timestamp('answered_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('student_answers_user_topic_idx').on(table.userId, table.topicId),
    userIsolationPolicy('student_answers'),
  ]
);

// 29. Persisted Quiz & Practice Questions (Easy / Medium / Hard — RLS Protected)
export const quizQuestions = pgTable(
  'quiz_questions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    topicId: text('topic_id')
      .notNull()
      .references(() => courseTopics.id, { onDelete: 'cascade' }),
    difficulty: text('difficulty').notNull(), // 'easy' | 'medium' | 'hard'
    questionType: text('question_type').notNull().default('short_answer'), // 'mcq' | 'short_answer' | 'applied'
    prompt: text('prompt').notNull(),
    optionsJson: jsonb('options_json').notNull().default([]),
    correctAnswer: text('correct_answer').notNull(),
    solutionExplanation: text('solution_explanation').notNull(),
    hint: text('hint').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('quiz_questions_topic_idx').on(table.userId, table.topicId),
    userIsolationPolicy('quiz_questions'),
  ]
);

// 30. Quiz Attempts & Score History (RLS Protected)
export const quizAttempts = pgTable(
  'quiz_attempts',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    topicId: text('topic_id')
      .notNull()
      .references(() => courseTopics.id, { onDelete: 'cascade' }),
    questionId: text('question_id').references(() => quizQuestions.id, { onDelete: 'set null' }),
    difficulty: text('difficulty').notNull().default('medium'),
    submittedAnswer: text('submitted_answer').notNull(),
    isCorrect: boolean('is_correct').notNull().default(false),
    scorePct: integer('score_pct').notNull().default(0),
    timeSpentSeconds: integer('time_spent_seconds').notNull().default(0),
    feedback: text('feedback').notNull().default(''),
    attemptedAt: timestamp('attempted_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('quiz_attempts_user_topic_idx').on(table.userId, table.topicId),
    index('quiz_attempts_user_time_idx').on(table.userId, table.attemptedAt),
    userIsolationPolicy('quiz_attempts'),
  ]
);

// 31. Topic Mastery, Confidence & Weak/Strong Area Memory (RLS Protected)
export const topicMastery = pgTable(
  'topic_mastery',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    topicId: text('topic_id')
      .notNull()
      .references(() => courseTopics.id, { onDelete: 'cascade' }),
    masteryScore: integer('mastery_score').notNull().default(0), // 0..100
    confidenceLevel: doublePrecision('confidence_level').notNull().default(0.25), // 0..1
    knowledgeCheckPassed: boolean('knowledge_check_passed').notNull().default(false),
    easyPassed: boolean('easy_passed').notNull().default(false),
    mediumPassed: boolean('medium_passed').notNull().default(false),
    hardPassed: boolean('hard_passed').notNull().default(false),
    attemptsCount: integer('attempts_count').notNull().default(0),
    wrongAnswersCount: integer('wrong_answers_count').notNull().default(0),
    forgettingRate: doublePrecision('forgetting_rate').notNull().default(0.25),
    weakAreasJson: jsonb('weak_areas_json').notNull().default([]),
    strongAreasJson: jsonb('strong_areas_json').notNull().default([]),
    lastTestedAt: timestamp('last_tested_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('topic_mastery_user_topic_idx').on(table.userId, table.topicId),
    userIsolationPolicy('topic_mastery'),
  ]
);

// 32. Spaced Repetition Revision Schedule (RLS Protected)
export const revisionSchedule = pgTable(
  'revision_schedule',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    topicId: text('topic_id')
      .notNull()
      .references(() => courseTopics.id, { onDelete: 'cascade' }),
    dueAt: timestamp('due_at', { withTimezone: true }).notNull(),
    intervalDays: integer('interval_days').notNull().default(1),
    easeFactor: doublePrecision('ease_factor').notNull().default(2.5),
    repetitionCount: integer('repetition_count').notNull().default(0),
    priorityScore: integer('priority_score').notNull().default(50),
    status: text('status').notNull().default('scheduled'), // 'scheduled' | 'due' | 'completed' | 'overdue' | 'needs_re_explanation'
    reason: text('reason').notNull().default('Initial spaced repetition interval'),
    lastReviewedAt: timestamp('last_reviewed_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('revision_schedule_user_due_idx').on(table.userId, table.dueAt),
    userIsolationPolicy('revision_schedule'),
  ]
);

// 33. Revision & Active-Recall Forgetting Recovery History (RLS Protected)
export const revisionHistory = pgTable(
  'revision_history',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    topicId: text('topic_id')
      .notNull()
      .references(() => courseTopics.id, { onDelete: 'cascade' }),
    recallPrompt: text('recall_prompt').notNull(),
    studentAnswer: text('student_answer').notNull(),
    recalledSuccessfully: boolean('recalled_successfully').notNull().default(false),
    scorePct: integer('score_pct').notNull().default(0),
    diagnosedMisconception: text('diagnosed_misconception').notNull().default(''),
    reExplanationProvided: text('re_explanation_provided').notNull().default(''),
    previousIntervalDays: integer('previous_interval_days').notNull().default(1),
    nextIntervalDays: integer('next_interval_days').notNull().default(1),
    reviewedAt: timestamp('reviewed_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('revision_history_user_time_idx').on(table.userId, table.reviewedAt),
    userIsolationPolicy('revision_history'),
  ]
);

// 34. Learning Bookmarks (RLS Protected)
export const learningBookmarks = pgTable(
  'learning_bookmarks',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    courseId: text('course_id').references(() => courseEnrollments.id, { onDelete: 'set null' }),
    topicId: text('topic_id')
      .notNull()
      .references(() => courseTopics.id, { onDelete: 'cascade' }),
    stage: text('stage').notNull().default('C'),
    label: text('label').notNull(),
    note: text('note').notNull().default(''),
    createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('learning_bookmarks_user_idx').on(table.userId),
    userIsolationPolicy('learning_bookmarks'),
  ]
);

// 35. Sonal Live Voice Conversation Sessions & Consented Transcripts (RLS Protected — Never stores raw audio)
export const voiceConversations = pgTable(
  'voice_conversations',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    voiceName: text('voice_name').notNull().default('Zephyr'),
    language: text('language').notNull().default('en-IN'),
    status: text('status').notNull().default('active'), // 'active' | 'ended' | 'error'
    turnCount: integer('turn_count').notNull().default(0),
    toolCallsCount: integer('tool_calls_count').notNull().default(0),
    durationSeconds: integer('duration_seconds').notNull().default(0),
    summary: text('summary').notNull().default(''),
    transcriptsJson: jsonb('transcripts_json').notNull().default([]),
    startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
    endedAt: timestamp('ended_at', { withTimezone: true }),
    updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    index('voice_conversations_user_started_idx').on(table.userId, table.startedAt),
    userIsolationPolicy('voice_conversations'),
  ]
);

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  workspace: one(userWorkspaces, {
    fields: [users.id],
    references: [userWorkspaces.userId],
  }),
  sessions: many(userSessions),
  tokens: many(authTokens),
  securityAuditLogs: many(securityAuditLogs),
  tasks: many(tasks),
  taskHistory: many(taskHistory),
  routineHistory: many(routineHistory),
  focusSessions: many(focusSessions),
  goals: many(goals),
  personalMemories: many(personalMemories),
  predictions: many(predictions),
  aiInteractions: many(aiInteractions),
  feedbackLogs: many(feedbackLogs),
  auditLogs: many(auditLogs),
  familyContacts: many(familyContacts),
  relationshipReminders: many(relationshipReminders),
  reminderPreferences: many(reminderPreferences),
  reminderHistory: many(reminderHistory),
  dailyTimetable: many(dailyTimetable),
  timetableHistory: many(timetableHistory),
  courseEnrollments: many(courseEnrollments),
  learningSessions: many(learningSessions),
  learningNotes: many(learningNotes),
  studentAnswers: many(studentAnswers),
  quizAttempts: many(quizAttempts),
  topicMastery: many(topicMastery),
  revisionSchedule: many(revisionSchedule),
  revisionHistory: many(revisionHistory),
  learningBookmarks: many(learningBookmarks),
  voiceConversations: many(voiceConversations),
}));

export const userSessionsRelations = relations(userSessions, ({ one }) => ({
  user: one(users, { fields: [userSessions.userId], references: [users.id] }),
}));

export const authTokensRelations = relations(authTokens, ({ one }) => ({
  user: one(users, { fields: [authTokens.userId], references: [users.id] }),
}));

export const securityAuditLogsRelations = relations(securityAuditLogs, ({ one }) => ({
  user: one(users, { fields: [securityAuditLogs.userId], references: [users.id] }),
}));
