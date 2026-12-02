import { and, desc, eq } from 'drizzle-orm';
import { db, withDbRetry, withUserDb } from './index.ts';
import {
  aiInteractions,
  auditLogs,
  feedbackLogs,
  focusSessions,
  goals,
  personalMemories,
  predictions,
  routineHistory,
  taskHistory,
  tasks,
  userWorkspaces,
  users,
} from './schema.ts';
import { createInitialState } from '../data/seedData.ts';
import { migrateSonalState } from '../utils/schemaMigrations.ts';
import type {
  AiMemoryEntry,
  AppUsageLimit,
  AuditLogEntry,
  ChatMessage,
  DailyAnalyticsPoint,
  FeedbackCorrection,
  FocusSessionRecord,
  GoalMilestoneItem,
  GoalRecord,
  HabitRecord,
  HealthState,
  LearningPath,
  LocationRule,
  MotivationHistoryEntry,
  MotivationVideoMeta,
  PersonalMemory,
  PredictionRecord,
  PrivacyConsents,
  ScheduleChangeLog,
  ScheduleSlot,
  SonalAppState,
  Subtask,
  Task,
  TaskHistoryEntry,
  UnifiedHistoryItem,
  UserSettings,
} from '../types/sonal.ts';
import { workspaceCache } from '../../server/cache.ts';

export interface WorkspaceEnvelope {
  state: SonalAppState;
  version: number;
  updatedAt: string;
}

export interface SaveWorkspaceResult {
  ok: boolean;
  conflict?: boolean;
  version: number;
  updatedAt: string;
  serverState?: SonalAppState;
}

export interface ActivityHistoryFilters {
  dateFrom?: string;
  dateTo?: string;
  activityType?: string;
  category?: string;
  search?: string;
  page?: number;
  pageSize?: number;
}

function safeDate(iso: string | undefined | null): Date {
  if (!iso) return new Date();
  const parsed = new Date(iso);
  return Number.isNaN(parsed.getTime()) ? new Date() : parsed;
}

function buildStarterStateForUser(displayName: string, studentGoal: string): SonalAppState {
  const seed = createInitialState();
  const now = new Date().toISOString();
  return {
    ...seed,
    settings: {
      ...seed.settings,
      userName: displayName.trim() || seed.settings.userName,
      studentGoal: studentGoal.trim() || seed.settings.studentGoal,
    },
    lastUpdated: now,
  };
}

function dedupeById<T extends { id: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const result: T[] = [];
  for (const item of items) {
    if (!item?.id || seen.has(item.id)) continue;
    seen.add(item.id);
    result.push(item);
  }
  return result;
}

/**
 * Loads the complete personal workspace for an authenticated user inside a
 * PostgreSQL Row-Level Security (RLS) scoped transaction.
 */
export async function loadUserWorkspace(
  userId: string,
  profileDefaults?: { displayName: string; studentGoal: string }
): Promise<WorkspaceEnvelope> {
  const cacheKey = `ws:${userId}`;
  const cached = workspaceCache.get(cacheKey) as WorkspaceEnvelope | undefined;
  if (cached) return cached;

  try {
    const loaded = await withUserDb(userId, async (tx) => {
      const wsRows = await tx
        .select()
        .from(userWorkspaces)
        .where(eq(userWorkspaces.userId, userId))
        .limit(1);

      if (!wsRows[0]) {
        return null;
      }

      const ws = wsRows[0];

      const [
        taskRows,
        taskHistRows,
        routineHistRows,
        focusRows,
        goalRows,
        memoryRows,
        predictionRows,
        interactionRows,
        feedbackRows,
        auditRows,
      ] = await Promise.all([
        tx.select().from(tasks).where(eq(tasks.userId, userId)).orderBy(tasks.sortOrder),
        tx
          .select()
          .from(taskHistory)
          .where(eq(taskHistory.userId, userId))
          .orderBy(desc(taskHistory.recordedAt))
          .limit(250),
        tx
          .select()
          .from(routineHistory)
          .where(eq(routineHistory.userId, userId))
          .orderBy(desc(routineHistory.recordedAt))
          .limit(100),
        tx
          .select()
          .from(focusSessions)
          .where(eq(focusSessions.userId, userId))
          .orderBy(desc(focusSessions.startedAt))
          .limit(150),
        tx.select().from(goals).where(eq(goals.userId, userId)),
        tx.select().from(personalMemories).where(eq(personalMemories.userId, userId)),
        tx.select().from(predictions).where(eq(predictions.userId, userId)),
        tx
          .select()
          .from(aiInteractions)
          .where(eq(aiInteractions.userId, userId))
          .orderBy(desc(aiInteractions.recordedAt))
          .limit(120),
        tx
          .select()
          .from(feedbackLogs)
          .where(eq(feedbackLogs.userId, userId))
          .orderBy(desc(feedbackLogs.recordedAt))
          .limit(150),
        tx
          .select()
          .from(auditLogs)
          .where(eq(auditLogs.userId, userId))
          .orderBy(desc(auditLogs.recordedAt))
          .limit(250),
      ]);

      return {
        ws,
        taskRows,
        taskHistRows,
        routineHistRows,
        focusRows,
        goalRows,
        memoryRows,
        predictionRows,
        interactionRows,
        feedbackRows,
        auditRows,
      };
    });

    if (!loaded) {
      const userRows = await withDbRetry(() =>
        db.select().from(users).where(eq(users.id, userId)).limit(1)
      );
      const displayName = profileDefaults?.displayName || userRows[0]?.displayName || 'Student';
      const studentGoal = profileDefaults?.studentGoal || userRows[0]?.studentGoal || 'AI/ML Engineer';
      const starter = buildStarterStateForUser(displayName, studentGoal);
      const saved = await saveUserWorkspace(userId, starter, { force: true });
      const envelope: WorkspaceEnvelope = {
        state: { ...starter, lastUpdated: saved.updatedAt },
        version: saved.version,
        updatedAt: saved.updatedAt,
      };
      workspaceCache.set(cacheKey, envelope, 15_000);
      return envelope;
    }

    const {
      ws,
      taskRows,
      taskHistRows,
      routineHistRows,
      focusRows,
      goalRows,
      memoryRows,
      predictionRows,
      interactionRows,
      feedbackRows,
      auditRows,
    } = loaded;

    const mappedTasks: Task[] = taskRows.map((r) => ({
      id: r.itemId,
      name: r.name,
      description: r.description,
      category: r.category,
      priority: r.priority as Task['priority'],
      estimatedMinutes: r.estimatedMinutes,
      actualMinutes: r.actualMinutes,
      preferredStartTime: r.preferredStartTime,
      deadline: r.deadline ?? undefined,
      recurrence: r.recurrence as Task['recurrence'],
      notes: r.notes,
      timerEnabled: r.timerEnabled,
      status: r.status as Task['status'],
      subtasks: (r.subtasksJson as Subtask[]) || [],
      postponeCount: r.postponeCount,
      targetLabel: r.targetLabel ?? undefined,
      createdAt: r.createdAt,
      completedAt: r.completedAt ?? undefined,
    }));

    const mappedTaskHistory: TaskHistoryEntry[] = taskHistRows.map((r) => ({
      id: r.itemId,
      taskId: r.taskId,
      taskName: r.taskName,
      category: r.category,
      priority: r.priority as TaskHistoryEntry['priority'],
      eventType: r.eventType as TaskHistoryEntry['eventType'],
      plannedMinutes: r.plannedMinutes,
      actualMinutes: r.actualMinutes,
      reason: r.reason ?? undefined,
      timestamp: r.recordedAt.toISOString(),
    }));

    const mappedRoutineHistory: ScheduleChangeLog[] = routineHistRows.map((r) => ({
      id: r.itemId,
      trigger: r.triggerLabel,
      summary: r.summary,
      changesCount: r.changesCount,
      timestamp: r.recordedAt.toISOString(),
    }));

    const mappedFocus: FocusSessionRecord[] = focusRows.map((r) => ({
      id: r.itemId,
      taskId: r.taskId ?? undefined,
      taskName: r.taskName,
      plannedMinutes: r.plannedMinutes,
      completedMinutes: r.completedMinutes,
      startedAt: r.startedAt.toISOString(),
      endedAt: r.endedAt.toISOString(),
      completed: r.completed,
      overrideUsed: r.overrideUsed,
    }));

    const mappedGoals: GoalRecord[] = goalRows.map((r) => ({
      id: r.itemId,
      title: r.title,
      category: r.category,
      targetDate: r.targetDate,
      progressPercent: r.progressPercent,
      status: r.status as GoalRecord['status'],
      milestones: (r.milestonesJson as GoalMilestoneItem[]) || [],
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));

    const mappedMemories: PersonalMemory[] = memoryRows.map((r) => ({
      id: r.itemId,
      category: r.category as PersonalMemory['category'],
      title: r.title,
      content: r.content,
      memoryScope: r.memoryScope as PersonalMemory['memoryScope'],
      confidence: r.confidence,
      evidenceCount: r.evidenceCount,
      source: r.source as PersonalMemory['source'],
      pinned: r.pinned,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));

    const mappedPredictions: PredictionRecord[] = predictionRows.map((r) => ({
      id: r.itemId,
      category: r.category as PredictionRecord['category'],
      title: r.title,
      predictionText: r.predictionText,
      evidenceSummary: r.evidenceSummary,
      confidence: r.confidence,
      predictedValue: r.predictedValue,
      actualValue: r.actualValue ?? undefined,
      outcome: r.outcome as PredictionRecord['outcome'],
      userFeedback: r.userFeedback ?? undefined,
      createdAt: r.createdAt,
      updatedAt: r.updatedAt,
    }));

    const chatHistory: ChatMessage[] = interactionRows
      .filter((r) => r.interactionType === 'chat')
      .reverse()
      .map((r) => ({
        id: r.itemId,
        role: (r.role === 'user' ? 'user' : 'assistant') as ChatMessage['role'],
        text: r.content,
        timestamp: r.recordedAt.toISOString(),
        provider: r.provider ?? undefined,
        sectionContext: (r.sectionContext as ChatMessage['sectionContext']) ?? undefined,
        actionSummary: r.actionSummary ?? undefined,
      }));

    const voiceHistory = interactionRows
      .filter((r) => r.interactionType === 'voice')
      .map((r) => ({
        id: r.itemId,
        command: r.content,
        response: r.responseText || '',
        timestamp: r.recordedAt.toISOString(),
      }));

    const mappedFeedback: FeedbackCorrection[] = feedbackRows.map((r) => ({
      id: r.itemId,
      targetType: r.targetType as FeedbackCorrection['targetType'],
      targetId: r.targetId,
      verdict: r.verdict as FeedbackCorrection['verdict'],
      note: r.note,
      timestamp: r.recordedAt.toISOString(),
    }));

    const mappedAudit: AuditLogEntry[] = auditRows.map((r) => ({
      id: r.itemId,
      entityType: r.entityType,
      entityId: r.entityId,
      field: r.field,
      previousValue: r.previousValue,
      newValue: r.newValue,
      changeSource: r.changeSource as AuditLogEntry['changeSource'],
      summary: r.summary,
      timestamp: r.recordedAt.toISOString(),
    }));

    const assembled: Partial<SonalAppState> = {
      schemaVersion: ws.schemaVersion,
      tasks: mappedTasks,
      taskHistory: mappedTaskHistory,
      approvedSchedule: (ws.approvedScheduleJson as ScheduleSlot[]) || [],
      scheduleHistory: mappedRoutineHistory,
      habits: Array.isArray(ws.habitsJson) ? (ws.habitsJson as HabitRecord[]) : undefined,
      learningPaths: (ws.learningPathsJson as LearningPath[]) || [],
      health: ws.healthJson as HealthState,
      focusHistory: mappedFocus,
      appLimits: (ws.appLimitsJson as AppUsageLimit[]) || [],
      locations: (ws.locationsJson as LocationRule[]) || [],
      goals: mappedGoals,
      motivationVideos: (ws.motivationVideosJson as MotivationVideoMeta[]) || [],
      motivationHistory: (ws.motivationHistoryJson as MotivationHistoryEntry[]) || [],
      analyticsHistory: (ws.analyticsHistoryJson as DailyAnalyticsPoint[]) || [],
      chatHistory,
      voiceHistory,
      aiMemory: (ws.aiMemoryJson as AiMemoryEntry[]) || [],
      personalMemories: mappedMemories,
      predictions: mappedPredictions,
      feedbackLog: mappedFeedback,
      auditLogs: mappedAudit,
      privacyConsents: ws.privacyConsentsJson as PrivacyConsents,
      settings: ws.settingsJson as UserSettings,
      streakDays: ws.streakDays,
      lastUpdated: ws.updatedAt.toISOString(),
    };

    const { state: migrated } = migrateSonalState(assembled, createInitialState());
    const envelope: WorkspaceEnvelope = {
      state: migrated,
      version: ws.version,
      updatedAt: ws.updatedAt.toISOString(),
    };
    workspaceCache.set(cacheKey, envelope, 15_000);
    return envelope;
  } catch (error) {
    console.error('Failed to load user workspace from PostgreSQL:', error);
    throw new Error('Could not load your personal workspace. Please try again.', { cause: error });
  }
}

/**
 * Transactionally persists all user workspace data and append-only histories to PostgreSQL
 * under PostgreSQL RLS (`withUserDb`) with optimistic version conflict detection.
 */
export async function saveUserWorkspace(
  userId: string,
  incoming: SonalAppState,
  options?: { baseVersion?: number; force?: boolean }
): Promise<SaveWorkspaceResult> {
  try {
    const now = new Date();
    const { state } = migrateSonalState(incoming, createInitialState());

    const result = await withUserDb(userId, async (tx) => {
      const existingRows = await tx
        .select({ version: userWorkspaces.version, updatedAt: userWorkspaces.updatedAt })
        .from(userWorkspaces)
        .where(eq(userWorkspaces.userId, userId))
        .limit(1);

      const currentVersion = existingRows[0]?.version ?? 0;

      if (
        !options?.force &&
        typeof options?.baseVersion === 'number' &&
        currentVersion > 0 &&
        currentVersion > options.baseVersion
      ) {
        return {
          conflict: true,
          version: currentVersion,
          updatedAt: existingRows[0].updatedAt.toISOString(),
        };
      }

      const nextVersion = currentVersion + 1;

      await tx
        .insert(userWorkspaces)
        .values({
          userId,
          version: nextVersion,
          schemaVersion: state.schemaVersion || 2,
          streakDays: state.streakDays || 1,
          settingsJson: state.settings,
          healthJson: state.health,
          privacyConsentsJson: state.privacyConsents,
          approvedScheduleJson: state.approvedSchedule,
          habitsJson: state.habits || [],
          learningPathsJson: state.learningPaths,
          appLimitsJson: state.appLimits,
          locationsJson: state.locations,
          motivationVideosJson: state.motivationVideos,
          motivationHistoryJson: state.motivationHistory,
          analyticsHistoryJson: state.analyticsHistory,
          aiMemoryJson: state.aiMemory,
          updatedAt: now,
        })
        .onConflictDoUpdate({
          target: userWorkspaces.userId,
          set: {
            version: nextVersion,
            schemaVersion: state.schemaVersion || 2,
            streakDays: state.streakDays || 1,
            settingsJson: state.settings,
            healthJson: state.health,
            privacyConsentsJson: state.privacyConsents,
            approvedScheduleJson: state.approvedSchedule,
            habitsJson: state.habits || [],
            learningPathsJson: state.learningPaths,
            appLimitsJson: state.appLimits,
            locationsJson: state.locations,
            motivationVideosJson: state.motivationVideos,
            motivationHistoryJson: state.motivationHistory,
            analyticsHistoryJson: state.analyticsHistory,
            aiMemoryJson: state.aiMemory,
            updatedAt: now,
          },
        });

      // Keep user profile displayName/studentGoal synced (never touches role/security fields)
      if (state.settings?.userName || state.settings?.studentGoal) {
        await tx
          .update(users)
          .set({
            displayName: state.settings.userName?.trim().slice(0, 80) || 'Student',
            studentGoal: state.settings.studentGoal?.trim().slice(0, 120) || 'AI/ML Engineer',
            updatedAt: now,
          })
          .where(eq(users.id, userId));
      }

      const cleanTasks = dedupeById(state.tasks || []);
      await tx.delete(tasks).where(eq(tasks.userId, userId));
      if (cleanTasks.length > 0) {
        await tx.insert(tasks).values(
          cleanTasks.map((t, idx) => ({
            userId,
            itemId: t.id,
            name: t.name,
            description: t.description || '',
            category: t.category || 'General',
            priority: t.priority || 'MID',
            estimatedMinutes: Number(t.estimatedMinutes) || 30,
            actualMinutes: Number(t.actualMinutes) || 0,
            preferredStartTime: t.preferredStartTime || '09:00',
            deadline: t.deadline ?? null,
            recurrence: t.recurrence || 'none',
            notes: t.notes || '',
            timerEnabled: Boolean(t.timerEnabled),
            status: t.status || 'pending',
            subtasksJson: t.subtasks || [],
            postponeCount: Number(t.postponeCount) || 0,
            targetLabel: t.targetLabel ?? null,
            createdAt: t.createdAt || now.toISOString(),
            completedAt: t.completedAt ?? null,
            sortOrder: idx,
          }))
        );
      }

      const cleanGoals = dedupeById(state.goals || []);
      await tx.delete(goals).where(eq(goals.userId, userId));
      if (cleanGoals.length > 0) {
        await tx.insert(goals).values(
          cleanGoals.map((g) => ({
            userId,
            itemId: g.id,
            title: g.title,
            category: g.category || 'Academic',
            targetDate: g.targetDate || now.toISOString().slice(0, 10),
            progressPercent: Number(g.progressPercent) || 0,
            status: g.status || 'active',
            milestonesJson: g.milestones || [],
            createdAt: g.createdAt || now.toISOString(),
            updatedAt: g.updatedAt || now.toISOString(),
          }))
        );
      }

      const cleanMemories = dedupeById(state.personalMemories || []);
      await tx.delete(personalMemories).where(eq(personalMemories.userId, userId));
      if (cleanMemories.length > 0) {
        await tx.insert(personalMemories).values(
          cleanMemories.map((m) => ({
            userId,
            itemId: m.id,
            category: m.category,
            title: m.title,
            content: m.content,
            memoryScope: m.memoryScope || 'long_term',
            confidence: Number(m.confidence) || 0.8,
            evidenceCount: Number(m.evidenceCount) || 1,
            source: m.source || 'auto_extracted',
            pinned: Boolean(m.pinned),
            createdAt: m.createdAt || now.toISOString(),
            updatedAt: m.updatedAt || now.toISOString(),
          }))
        );
      }

      const cleanPredictions = dedupeById(state.predictions || []);
      await tx.delete(predictions).where(eq(predictions.userId, userId));
      if (cleanPredictions.length > 0) {
        await tx.insert(predictions).values(
          cleanPredictions.map((p) => ({
            userId,
            itemId: p.id,
            category: p.category,
            title: p.title,
            predictionText: p.predictionText,
            evidenceSummary: p.evidenceSummary,
            confidence: Number(p.confidence) || 0.6,
            predictedValue: p.predictedValue || '',
            actualValue: p.actualValue ?? null,
            outcome: p.outcome || 'pending',
            userFeedback: p.userFeedback ?? null,
            createdAt: p.createdAt || now.toISOString(),
            updatedAt: p.updatedAt || now.toISOString(),
          }))
        );
      }

      // Append-only historical tables: NEVER delete history
      const cleanTaskHistory = dedupeById(state.taskHistory || []);
      if (cleanTaskHistory.length > 0) {
        await tx
          .insert(taskHistory)
          .values(
            cleanTaskHistory.map((h) => ({
              userId,
              itemId: h.id,
              taskId: h.taskId,
              taskName: h.taskName,
              category: h.category || 'General',
              priority: h.priority || 'MID',
              eventType: h.eventType,
              plannedMinutes: Number(h.plannedMinutes) || 0,
              actualMinutes: Number(h.actualMinutes) || 0,
              reason: h.reason ?? null,
              recordedAt: safeDate(h.timestamp),
            }))
          )
          .onConflictDoNothing();
      }

      const cleanRoutineHist = dedupeById(state.scheduleHistory || []);
      if (cleanRoutineHist.length > 0) {
        await tx
          .insert(routineHistory)
          .values(
            cleanRoutineHist.map((r) => ({
              userId,
              itemId: r.id,
              triggerLabel: r.trigger,
              summary: r.summary,
              changesCount: Number(r.changesCount) || 0,
              recordedAt: safeDate(r.timestamp),
            }))
          )
          .onConflictDoNothing();
      }

      const cleanFocus = dedupeById(state.focusHistory || []);
      if (cleanFocus.length > 0) {
        await tx
          .insert(focusSessions)
          .values(
            cleanFocus.map((f) => ({
              userId,
              itemId: f.id,
              taskId: f.taskId ?? null,
              taskName: f.taskName,
              plannedMinutes: Number(f.plannedMinutes) || 25,
              completedMinutes: Number(f.completedMinutes) || 0,
              startedAt: safeDate(f.startedAt),
              endedAt: safeDate(f.endedAt),
              completed: Boolean(f.completed),
              overrideUsed: Boolean(f.overrideUsed),
            }))
          )
          .onConflictDoNothing();
      }

      const chatItems = dedupeById(state.chatHistory || []).map((c) => ({
        userId,
        itemId: c.id,
        interactionType: 'chat',
        role: c.role,
        content: c.text,
        responseText: null as string | null,
        provider: c.provider ?? null,
        sectionContext: c.sectionContext ?? null,
        actionSummary: c.actionSummary ?? null,
        recordedAt: safeDate(c.timestamp),
      }));

      const voiceItems = dedupeById(state.voiceHistory || []).map((v) => ({
        userId,
        itemId: v.id,
        interactionType: 'voice',
        role: 'voice',
        content: v.command,
        responseText: v.response || '',
        provider: 'voice',
        sectionContext: null as string | null,
        actionSummary: null as string | null,
        recordedAt: safeDate(v.timestamp),
      }));

      const allInteractions = [...chatItems, ...voiceItems];
      if (allInteractions.length > 0) {
        await tx.insert(aiInteractions).values(allInteractions).onConflictDoNothing();
      }

      const cleanFeedback = dedupeById(state.feedbackLog || []);
      if (cleanFeedback.length > 0) {
        await tx
          .insert(feedbackLogs)
          .values(
            cleanFeedback.map((fb) => ({
              userId,
              itemId: fb.id,
              targetType: fb.targetType,
              targetId: fb.targetId,
              verdict: fb.verdict,
              note: fb.note || '',
              recordedAt: safeDate(fb.timestamp),
            }))
          )
          .onConflictDoNothing();
      }

      const cleanAudits = dedupeById(state.auditLogs || []);
      if (cleanAudits.length > 0) {
        await tx
          .insert(auditLogs)
          .values(
            cleanAudits.map((a) => ({
              userId,
              itemId: a.id,
              entityType: a.entityType,
              entityId: a.entityId,
              field: a.field,
              previousValue: a.previousValue,
              newValue: a.newValue,
              changeSource: a.changeSource,
              summary: a.summary,
              recordedAt: safeDate(a.timestamp),
            }))
          )
          .onConflictDoNothing();
      }

      return {
        conflict: false,
        version: nextVersion,
        updatedAt: now.toISOString(),
      };
    });

    workspaceCache.delete(`ws:${userId}`);

    if (result.conflict) {
      const latest = await loadUserWorkspace(userId);
      return {
        ok: false,
        conflict: true,
        version: latest.version,
        updatedAt: latest.updatedAt,
        serverState: latest.state,
      };
    }

    return {
      ok: true,
      version: result.version,
      updatedAt: result.updatedAt,
    };
  } catch (error) {
    console.error('Failed to save user workspace to PostgreSQL:', error);
    throw new Error('Could not save your changes to the database. Please try again.', { cause: error });
  }
}

/**
 * Direct-object Task lookup strictly scoped to authenticated userId via PostgreSQL RLS + WHERE clause (IDOR-proof).
 */
export async function getUserTaskById(userId: string, itemId: string) {
  return withUserDb(userId, async (tx) => {
    const rows = await tx
      .select()
      .from(tasks)
      .where(and(eq(tasks.userId, userId), eq(tasks.itemId, itemId)))
      .limit(1);
    return rows[0] || null;
  });
}

export async function deleteUserTaskById(userId: string, itemId: string): Promise<boolean> {
  const deleted = await withUserDb(userId, async (tx) => {
    return tx
      .delete(tasks)
      .where(and(eq(tasks.userId, userId), eq(tasks.itemId, itemId)))
      .returning({ itemId: tasks.itemId });
  });
  workspaceCache.delete(`ws:${userId}`);
  return deleted.length > 0;
}

export async function resetUserWorkspace(userId: string): Promise<WorkspaceEnvelope> {
  try {
    const userRows = await withDbRetry(() =>
      db.select().from(users).where(eq(users.id, userId)).limit(1)
    );
    const displayName = userRows[0]?.displayName || 'Student';
    const studentGoal = userRows[0]?.studentGoal || 'AI/ML Engineer';

    await withUserDb(userId, async (tx) => {
      await tx.delete(tasks).where(eq(tasks.userId, userId));
      await tx.delete(taskHistory).where(eq(taskHistory.userId, userId));
      await tx.delete(routineHistory).where(eq(routineHistory.userId, userId));
      await tx.delete(focusSessions).where(eq(focusSessions.userId, userId));
      await tx.delete(goals).where(eq(goals.userId, userId));
      await tx.delete(personalMemories).where(eq(personalMemories.userId, userId));
      await tx.delete(predictions).where(eq(predictions.userId, userId));
      await tx.delete(aiInteractions).where(eq(aiInteractions.userId, userId));
      await tx.delete(feedbackLogs).where(eq(feedbackLogs.userId, userId));
      await tx.delete(auditLogs).where(eq(auditLogs.userId, userId));
    });

    workspaceCache.delete(`ws:${userId}`);
    const starter = buildStarterStateForUser(displayName, studentGoal);
    const saved = await saveUserWorkspace(userId, starter, { force: true });
    return {
      state: { ...starter, lastUpdated: saved.updatedAt },
      version: saved.version,
      updatedAt: saved.updatedAt,
    };
  } catch (error) {
    console.error('Failed to reset user workspace:', error);
    throw new Error('Could not reset workspace.', { cause: error });
  }
}

export async function getUserSyncStatus(userId: string): Promise<{ version: number; updatedAt: string }> {
  try {
    const rows = await withUserDb(userId, async (tx) =>
      tx
        .select({ version: userWorkspaces.version, updatedAt: userWorkspaces.updatedAt })
        .from(userWorkspaces)
        .where(eq(userWorkspaces.userId, userId))
        .limit(1)
    );

    if (!rows[0]) {
      return { version: 0, updatedAt: new Date().toISOString() };
    }
    return {
      version: rows[0].version,
      updatedAt: rows[0].updatedAt.toISOString(),
    };
  } catch (error) {
    console.error('Failed to check sync status:', error);
    throw new Error('Could not check synchronization status.', { cause: error });
  }
}

export async function queryUserActivityHistory(userId: string, filters: ActivityHistoryFilters) {
  try {
    const {
      taskHistRows,
      routineHistRows,
      focusRows,
      interactionRows,
      predictionRows,
      auditRows,
      goalRows,
    } = await withUserDb(userId, async (tx) => {
      const [th, rh, fs, ai, pr, au, gl] = await Promise.all([
        tx.select().from(taskHistory).where(eq(taskHistory.userId, userId)).orderBy(desc(taskHistory.recordedAt)).limit(300),
        tx.select().from(routineHistory).where(eq(routineHistory.userId, userId)).orderBy(desc(routineHistory.recordedAt)).limit(150),
        tx.select().from(focusSessions).where(eq(focusSessions.userId, userId)).orderBy(desc(focusSessions.startedAt)).limit(200),
        tx.select().from(aiInteractions).where(eq(aiInteractions.userId, userId)).orderBy(desc(aiInteractions.recordedAt)).limit(200),
        tx.select().from(predictions).where(eq(predictions.userId, userId)),
        tx.select().from(auditLogs).where(eq(auditLogs.userId, userId)).orderBy(desc(auditLogs.recordedAt)).limit(300),
        tx.select().from(goals).where(eq(goals.userId, userId)),
      ]);
      return {
        taskHistRows: th,
        routineHistRows: rh,
        focusRows: fs,
        interactionRows: ai,
        predictionRows: pr,
        auditRows: au,
        goalRows: gl,
      };
    });

    const items: UnifiedHistoryItem[] = [];

    for (const r of taskHistRows) {
      items.push({
        id: `th:${r.itemId}`,
        activityType: 'task',
        subType: r.eventType,
        category: r.category,
        title: `${r.taskName} (${r.eventType})`,
        summary:
          r.eventType === 'completed'
            ? `Completed in ${r.actualMinutes}m vs ${r.plannedMinutes}m planned${r.reason ? ` — ${r.reason}` : ''}`
            : r.reason || `Task ${r.eventType} (${r.priority}, ${r.plannedMinutes}m)`,
        timestamp: r.recordedAt.toISOString(),
        metadata: {
          priority: r.priority,
          plannedMinutes: r.plannedMinutes,
          actualMinutes: r.actualMinutes,
        },
      });
    }

    for (const r of routineHistRows) {
      items.push({
        id: `rh:${r.itemId}`,
        activityType: 'routine',
        subType: r.triggerLabel,
        category: 'Routine',
        title: `Routine adjusted: ${r.triggerLabel}`,
        summary: `${r.summary} (${r.changesCount} change${r.changesCount === 1 ? '' : 's'})`,
        timestamp: r.recordedAt.toISOString(),
        metadata: { changesCount: r.changesCount },
      });
    }

    for (const f of focusRows) {
      items.push({
        id: `fs:${f.itemId}`,
        activityType: 'study',
        subType: f.completed ? 'completed' : 'interrupted',
        category: 'Study',
        title: `Study / Focus block: ${f.taskName}`,
        summary: `${f.completedMinutes}m completed out of ${f.plannedMinutes}m planned${f.overrideUsed ? ' (override used)' : ''}`,
        timestamp: f.startedAt.toISOString(),
        metadata: { plannedMinutes: f.plannedMinutes, completedMinutes: f.completedMinutes },
      });
    }

    for (const ai of interactionRows) {
      items.push({
        id: `ai:${ai.itemId}`,
        activityType: 'ai',
        subType: ai.interactionType,
        category: ai.interactionType === 'voice' ? 'Voice' : 'AI Chat',
        title: ai.interactionType === 'voice' ? `Voice command: "${ai.content.slice(0, 72)}"` : `Sonal AI (${ai.role})`,
        summary: ai.interactionType === 'voice' ? ai.responseText || ai.content : ai.content.slice(0, 220),
        timestamp: ai.recordedAt.toISOString(),
        metadata: { provider: ai.provider || 'gemini', section: ai.sectionContext || 'dashboard' },
      });
    }

    for (const p of predictionRows) {
      items.push({
        id: `pr:${p.itemId}`,
        activityType: 'prediction',
        subType: p.outcome,
        category: 'Predictions',
        title: p.title,
        summary: `${p.predictionText}${p.actualValue ? ` | Actual: ${p.actualValue}` : ''}`,
        timestamp: p.updatedAt,
        metadata: { outcome: p.outcome, confidence: Math.round(p.confidence * 100) },
      });
    }

    for (const g of goalRows) {
      items.push({
        id: `gl:${g.itemId}`,
        activityType: 'goal',
        subType: g.status,
        category: g.category,
        title: `Goal: ${g.title}`,
        summary: `${g.progressPercent}% complete · Target ${g.targetDate} (${g.status})`,
        timestamp: g.updatedAt,
        metadata: { progressPercent: g.progressPercent, status: g.status },
      });
    }

    for (const a of auditRows) {
      const mappedType: UnifiedHistoryItem['activityType'] =
        a.entityType === 'settings' || a.entityType === 'privacy'
          ? 'settings'
          : a.entityType === 'routine' || a.entityType === 'habit'
            ? 'routine'
            : a.entityType === 'goal'
              ? 'goal'
              : a.entityType === 'task'
                ? 'task'
                : 'settings';
      items.push({
        id: `au:${a.itemId}`,
        activityType: mappedType,
        subType: a.changeSource,
        category: a.entityType,
        title: a.summary,
        summary: `${a.field}: ${a.previousValue} → ${a.newValue}`,
        previousValue: a.previousValue,
        newValue: a.newValue,
        timestamp: a.recordedAt.toISOString(),
        metadata: { entityType: a.entityType, changeSource: a.changeSource },
      });
    }

    items.sort((a, b) => new Date(b.timestamp).getTime() - new Date(a.timestamp).getTime());

    const summary = {
      totalEvents: items.length,
      tasksCompleted: taskHistRows.filter((r) => r.eventType === 'completed').length,
      tasksSkippedOrPostponed: taskHistRows.filter((r) => ['skipped', 'postponed', 'missed'].includes(r.eventType)).length,
      routineChanges: routineHistRows.length,
      studyMinutes: focusRows.reduce((acc, f) => acc + f.completedMinutes, 0),
      aiInteractionsCount: interactionRows.length,
      auditChangesCount: auditRows.length,
    };

    const categories = Array.from(new Set(items.map((i) => i.category).filter(Boolean))).sort();

    const fromTime = filters.dateFrom ? new Date(`${filters.dateFrom}T00:00:00.000Z`).getTime() : null;
    const toTime = filters.dateTo ? new Date(`${filters.dateTo}T23:59:59.999Z`).getTime() : null;
    const searchLower = (filters.search || '').trim().toLowerCase();
    const typeFilter = (filters.activityType || 'all').toLowerCase();
    const categoryFilter = (filters.category || 'all').toLowerCase();

    const filtered = items.filter((item) => {
      if (typeFilter !== 'all' && item.activityType !== typeFilter) return false;
      if (categoryFilter !== 'all' && item.category.toLowerCase() !== categoryFilter) return false;
      const ts = new Date(item.timestamp).getTime();
      if (fromTime !== null && !Number.isNaN(fromTime) && ts < fromTime) return false;
      if (toTime !== null && !Number.isNaN(toTime) && ts > toTime) return false;
      if (searchLower) {
        const hay = `${item.title} ${item.summary} ${item.category} ${item.subType} ${item.previousValue || ''} ${item.newValue || ''}`.toLowerCase();
        if (!hay.includes(searchLower)) return false;
      }
      return true;
    });

    const page = Math.max(1, Number(filters.page) || 1);
    const pageSize = Math.min(100, Math.max(10, Number(filters.pageSize) || 30));
    const start = (page - 1) * pageSize;
    const pagedItems = filtered.slice(start, start + pageSize);

    return {
      items: pagedItems,
      totalFiltered: filtered.length,
      page,
      pageSize,
      totalPages: Math.max(1, Math.ceil(filtered.length / pageSize)),
      categories,
      summary,
    };
  } catch (error) {
    console.error('Failed to query activity history:', error);
    throw new Error('Could not load activity history. Please try again.', { cause: error });
  }
}

export async function exportUserAccountData(userId: string) {
  try {
    const [userRow] = await withDbRetry(() =>
      db
        .select({
          id: users.id,
          email: users.email,
          displayName: users.displayName,
          studentGoal: users.studentGoal,
          role: users.role,
          emailVerified: users.emailVerified,
          mfaEnabled: users.mfaEnabled,
          authProvider: users.authProvider,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.id, userId))
        .limit(1)
    );

    const workspace = await loadUserWorkspace(userId);
    const history = await queryUserActivityHistory(userId, { page: 1, pageSize: 100 });

    return {
      exportedAt: new Date().toISOString(),
      account: userRow || null,
      syncVersion: workspace.version,
      workspace: workspace.state,
      activitySummary: history.summary,
    };
  } catch (error) {
    console.error('Failed to export account data:', error);
    throw new Error('Could not export account data.', { cause: error });
  }
}

export async function deleteUserAccount(userId: string): Promise<boolean> {
  try {
    const deleted = await withUserDb(userId, async (tx) =>
      tx.delete(users).where(eq(users.id, userId)).returning({ id: users.id })
    );
    workspaceCache.delete(`ws:${userId}`);
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed to delete user account:', error);
    throw new Error('Could not delete account. Please try again.', { cause: error });
  }
}
