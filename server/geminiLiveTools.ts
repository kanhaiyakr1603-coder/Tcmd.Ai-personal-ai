import crypto from 'node:crypto';
import { Type, type FunctionDeclaration } from '@google/genai';
import { and, asc, desc, eq, sql } from 'drizzle-orm';
import { db, withUserDb } from '../src/db/index.ts';
import {
  courseEnrollments,
  courseTopics,
  dailyTimetable,
  learningNotes,
  personalMemories,
  reminderPreferences,
  revisionSchedule,
  taskHistory,
  tasks,
  topicMastery,
  userWorkspaces,
} from '../src/db/schema.ts';
import type { TaskPriority, TaskStatus, UserSettings } from '../src/types/sonal.ts';
import { formatMinutesToTime, parseTimeToMinutes } from '../src/utils/adaptiveScheduler.ts';

// ============================================================================
// 24 Official Gemini Live Function Declarations for Sonal
// ============================================================================

export const SONAL_LIVE_FUNCTION_DECLARATIONS: FunctionDeclaration[] = [
  // ---- Task Management (8) ----
  {
    name: 'create_task',
    description: 'Create a new task for the authenticated user in Tcmd.A.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        name: { type: Type.STRING, description: 'Clear task title (2 to 140 characters).' },
        category: { type: Type.STRING, description: 'Category such as Study, Health, Coding, Personal, Career, or Family.' },
        description: { type: Type.STRING, description: 'Optional task description or context.' },
        priority: {
          type: Type.STRING,
          description: 'Priority level: MOST_IMP, IMP, MID, LESS, or LEAST. Defaults to IMP.',
        },
        estimated_minutes: { type: Type.NUMBER, description: 'Estimated duration in minutes (5 to 480). Defaults to 45.' },
        preferred_start_time: { type: Type.STRING, description: 'Preferred 24h start time HH:MM, e.g., 16:30.' },
        deadline: { type: Type.STRING, description: 'Optional deadline date YYYY-MM-DD or time HH:MM.' },
      },
      required: ['name'],
    },
  },
  {
    name: 'list_tasks',
    description: 'List tasks for the authenticated user, optionally filtered by status or category.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        status: {
          type: Type.STRING,
          description: 'Optional status filter: all, pending, active, completed, missed, skipped, postponed.',
        },
        category: { type: Type.STRING, description: 'Optional category name filter.' },
        limit: { type: Type.NUMBER, description: 'Maximum tasks to return (1 to 25). Defaults to 12.' },
      },
    },
  },
  {
    name: 'get_pending_tasks',
    description: 'Get all pending, active, or postponed tasks that still need attention.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        limit: { type: Type.NUMBER, description: 'Maximum tasks to return (1 to 25). Defaults to 12.' },
      },
    },
  },
  {
    name: 'get_overdue_tasks',
    description: 'Get overdue, missed, or repeatedly postponed tasks that have not been completed.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'update_task',
    description: 'Update an existing task owned by the authenticated user (matched by task_id or task_name).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        task_id: { type: Type.STRING, description: 'Exact task ID if known.' },
        task_name: { type: Type.STRING, description: 'Task title (or partial match) if task_id is not known.' },
        new_name: { type: Type.STRING, description: 'Updated task title.' },
        category: { type: Type.STRING, description: 'Updated category.' },
        priority: { type: Type.STRING, description: 'Updated priority: MOST_IMP, IMP, MID, LESS, or LEAST.' },
        estimated_minutes: { type: Type.NUMBER, description: 'Updated estimated duration in minutes.' },
        preferred_start_time: { type: Type.STRING, description: 'Updated start time HH:MM.' },
        deadline: { type: Type.STRING, description: 'Updated deadline.' },
        notes: { type: Type.STRING, description: 'Updated notes.' },
        status: { type: Type.STRING, description: 'Updated status: pending, active, postponed, skipped, missed.' },
      },
    },
  },
  {
    name: 'complete_task',
    description: 'Mark a user task as completed and log completion history.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        task_id: { type: Type.STRING, description: 'Task ID if known.' },
        task_name: { type: Type.STRING, description: 'Task title or partial match.' },
        actual_minutes: { type: Type.NUMBER, description: 'Optional actual minutes spent.' },
      },
    },
  },
  {
    name: 'reschedule_task',
    description: 'Reschedule a task to a new time and/or deadline and record the reschedule.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        task_id: { type: Type.STRING, description: 'Task ID if known.' },
        task_name: { type: Type.STRING, description: 'Task title or partial match.' },
        new_start_time: { type: Type.STRING, description: 'New 24h start time HH:MM.' },
        new_deadline: { type: Type.STRING, description: 'Optional new deadline YYYY-MM-DD.' },
        reason: { type: Type.STRING, description: 'Optional reason for rescheduling.' },
      },
      required: ['new_start_time'],
    },
  },
  {
    name: 'delete_task',
    description:
      'Permanently delete a task. DESTRUCTIVE: You MUST ask the user to explicitly confirm first, then call with confirmed=true.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        task_id: { type: Type.STRING, description: 'Task ID if known.' },
        task_name: { type: Type.STRING, description: 'Task title or partial match.' },
        confirmed: {
          type: Type.BOOLEAN,
          description: 'Must be true ONLY after the user explicitly confirms deletion.',
        },
      },
    },
  },

  // ---- Timetable Management (4) ----
  {
    name: 'get_today_schedule',
    description: "Get the user's personalized timetable slots for today (or a specified YYYY-MM-DD date).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: { type: Type.STRING, description: 'Optional date YYYY-MM-DD. Defaults to today.' },
      },
    },
  },
  {
    name: 'create_schedule_item',
    description: 'Add a new activity block to the user timetable.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Activity title.' },
        category: {
          type: Type.STRING,
          description:
            'Activity category such as Study and learning, Health and fitness, Family and relationships, Breaks and recreation, Food and nutrition, Career and skill development.',
        },
        start_time: { type: Type.STRING, description: 'Start time in 24h HH:MM format.' },
        duration_minutes: { type: Type.NUMBER, description: 'Duration in minutes (10 to 360). Defaults to 45.' },
        date: { type: Type.STRING, description: 'Optional YYYY-MM-DD date. Defaults to today.' },
        priority: { type: Type.STRING, description: 'MOST_IMP, IMP, MID, LESS, or LEAST.' },
        notes: { type: Type.STRING, description: 'Optional notes.' },
      },
      required: ['title', 'start_time'],
    },
  },
  {
    name: 'update_schedule_item',
    description: 'Update an existing timetable block time, title, status, or duration.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        item_id: { type: Type.STRING, description: 'Schedule item ID if known.' },
        title_match: { type: Type.STRING, description: 'Current title (or partial match) if item_id is not known.' },
        new_title: { type: Type.STRING, description: 'Optional new title.' },
        start_time: { type: Type.STRING, description: 'Optional new start time HH:MM.' },
        duration_minutes: { type: Type.NUMBER, description: 'Optional new duration in minutes.' },
        status: { type: Type.STRING, description: 'Optional status: planned, active, completed, missed, rescheduled, skipped.' },
      },
    },
  },
  {
    name: 'get_available_time',
    description: "Calculate open free time windows in today's schedule between wake-up and sleep times.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        date: { type: Type.STRING, description: 'Optional YYYY-MM-DD date. Defaults to today.' },
        min_minutes: { type: Type.NUMBER, description: 'Minimum contiguous free slot length in minutes. Defaults to 20.' },
      },
    },
  },

  // ---- Reminder Management (4) ----
  {
    name: 'create_reminder',
    description: 'Create a personal reminder for study, water, exercise, food, sleep, family, revision, or a task.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        label: { type: Type.STRING, description: 'Reminder title/message.' },
        time_of_day: { type: Type.STRING, description: 'Time in 24h HH:MM format, e.g. 18:00.' },
        category: {
          type: Type.STRING,
          description: 'One of: study, exercise, water, food, sleep, family, personal_task, revision, deadline.',
        },
        repeat_frequency: {
          type: Type.STRING,
          description: 'One of: once, daily, weekdays, weekends, weekly. Defaults to daily.',
        },
      },
      required: ['label', 'time_of_day'],
    },
  },
  {
    name: 'list_reminders',
    description: "List the user's configured reminders.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: { type: Type.STRING, description: 'Optional category filter.' },
        only_enabled: { type: Type.BOOLEAN, description: 'If true, return only active/enabled reminders.' },
      },
    },
  },
  {
    name: 'update_reminder',
    description: 'Update an existing reminder time, label, repeat frequency, or enabled status.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reminder_id: { type: Type.STRING, description: 'Reminder ID if known.' },
        label_match: { type: Type.STRING, description: 'Existing reminder label or partial match.' },
        new_label: { type: Type.STRING, description: 'Updated reminder label.' },
        time_of_day: { type: Type.STRING, description: 'Updated HH:MM time.' },
        repeat_frequency: { type: Type.STRING, description: 'Updated frequency: once, daily, weekdays, weekends, weekly.' },
        enabled: { type: Type.BOOLEAN, description: 'Enable or disable the reminder.' },
      },
    },
  },
  {
    name: 'cancel_reminder',
    description:
      'Delete or cancel a reminder. DESTRUCTIVE: Ask the user to explicitly confirm first, then call with confirmed=true.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reminder_id: { type: Type.STRING, description: 'Reminder ID if known.' },
        label_match: { type: Type.STRING, description: 'Reminder label or partial match.' },
        confirmed: {
          type: Type.BOOLEAN,
          description: 'Must be true ONLY after the user explicitly confirms cancelling/deleting the reminder.',
        },
      },
    },
  },

  // ---- Learning Management (5) ----
  {
    name: 'get_current_course',
    description: "Retrieve the user's active enrolled course and study target.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_current_topic',
    description: "Retrieve the current topic the user is studying and its mastery/stage progress.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'save_learning_note',
    description: "Save a learning note or concept summary into the user's learning notebook.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Short note title.' },
        content: { type: Type.STRING, description: 'Clear study note content or takeaway.' },
        topic_title: { type: Type.STRING, description: 'Optional topic name to link the note to.' },
      },
      required: ['title', 'content'],
    },
  },
  {
    name: 'get_learning_progress',
    description: "Get a summary of the user's enrolled courses, topics mastered, due revisions, and saved notes.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'schedule_revision',
    description: 'Schedule a spaced-repetition revision session for a topic.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        topic_title: { type: Type.STRING, description: 'Topic title (or partial match) to revise.' },
        days_from_now: { type: Type.NUMBER, description: 'Number of days from today (0 to 30). Defaults to 1.' },
        reason: { type: Type.STRING, description: 'Optional reason for scheduling revision.' },
      },
      required: ['topic_title'],
    },
  },

  // ---- Personal Management (3) ----
  {
    name: 'get_user_preferences',
    description: "Get the user's wake/sleep times, study window, language, goal, and top saved personal memories.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_daily_summary',
    description: "Get a complete overview of today's tasks, schedule progress, pending reminders, and due revisions.",
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
  {
    name: 'get_pending_responsibilities',
    description: 'List all unfinished responsibilities across pending/overdue tasks, due revisions, and active reminders.',
    parameters: {
      type: Type.OBJECT,
      properties: {},
    },
  },
];

// ============================================================================
// Validation & Formatting Helpers
// ============================================================================

const VALID_PRIORITIES = new Set<TaskPriority>(['MOST_IMP', 'IMP', 'MID', 'LESS', 'LEAST']);
const VALID_TASK_STATUSES = new Set<TaskStatus>(['pending', 'active', 'completed', 'missed', 'skipped', 'postponed']);
const VALID_REMINDER_CATEGORIES = new Set([
  'study',
  'exercise',
  'water',
  'food',
  'sleep',
  'family',
  'personal_task',
  'revision',
  'deadline',
]);
const VALID_REPEAT_FREQUENCIES = new Set(['once', 'daily', 'weekdays', 'weekends', 'weekly']);
const VALID_SLOT_STATUSES = new Set(['planned', 'active', 'completed', 'missed', 'rescheduled', 'skipped']);

export function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function normalizePriority(raw: unknown, fallback: TaskPriority = 'IMP'): TaskPriority {
  if (typeof raw === 'string') {
    const upper = raw.trim().toUpperCase().replace(/\s+/g, '_');
    if (VALID_PRIORITIES.has(upper as TaskPriority)) return upper as TaskPriority;
    if (upper === 'HIGH' || upper === 'URGENT' || upper === 'CRITICAL') return 'MOST_IMP';
    if (upper === 'MEDIUM') return 'MID';
    if (upper === 'LOW') return 'LESS';
  }
  return fallback;
}

export function normalizeHHMM(raw: unknown, fallback = '09:00'): string {
  if (typeof raw !== 'string') return fallback;
  const match = raw.trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!match) return fallback;
  const h = Number(match[1]);
  const m = Number(match[2]);
  if (!Number.isFinite(h) || !Number.isFinite(m) || h < 0 || h > 23 || m < 0 || m > 59) return fallback;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function clampDurationMinutes(raw: unknown, fallback = 45, min = 5, max = 480): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return fallback;
  return Math.max(min, Math.min(max, Math.round(n)));
}

function cleanText(raw: unknown, maxLen: number): string {
  if (typeof raw !== 'string') return '';
  return raw.trim().slice(0, maxLen);
}

// ============================================================================
// Tool Store Interface (Real PostgreSQL RLS Store + Testable Abstraction)
// ============================================================================

export interface ToolTaskItem {
  id: string;
  userId: string;
  name: string;
  description: string;
  category: string;
  priority: TaskPriority;
  estimatedMinutes: number;
  actualMinutes: number;
  preferredStartTime: string;
  deadline: string | null;
  notes: string;
  status: TaskStatus;
  postponeCount: number;
  createdAt: string;
  completedAt: string | null;
}

export interface ToolScheduleItem {
  id: string;
  userId: string;
  scheduleDate: string;
  title: string;
  category: string;
  startTime: string;
  endTime: string;
  durationMinutes: number;
  priority: string;
  status: string;
  notes: string;
}

export interface ToolReminderItem {
  id: string;
  userId: string;
  category: string;
  label: string;
  timeOfDay: string;
  repeatFrequency: string;
  enabled: boolean;
}

export interface ToolCourseSummary {
  id: string;
  title: string;
  goal: string;
  level: string;
  dailyTargetMinutes: number;
  status: string;
  lastTopicId: string | null;
  lastStage: string;
}

export interface ToolTopicSummary {
  id: string;
  courseId: string;
  title: string;
  status: string;
  currentStage: string;
  difficulty: string;
  masteryScore: number;
}

export interface ToolRevisionItem {
  id: string;
  topicId: string;
  topicTitle: string;
  dueAt: string;
  intervalDays: number;
  status: string;
  reason: string;
}

export interface ToolUserPreferences {
  userName: string;
  studentGoal: string;
  wakeUpTime: string;
  sleepTime: string;
  preferredStudyStart: string;
  preferredStudyEnd: string;
  language: string;
  dailyStudyTargetHours: number;
  memories: Array<{ category: string; title: string; content: string }>;
}

export interface LiveToolStore {
  listTasks(userId: string): Promise<ToolTaskItem[]>;
  createTask(userId: string, input: Omit<ToolTaskItem, 'id' | 'userId' | 'actualMinutes' | 'postponeCount' | 'createdAt' | 'completedAt'>): Promise<ToolTaskItem>;
  updateTask(userId: string, taskId: string, patch: Partial<ToolTaskItem>, historyEvent?: { eventType: string; reason?: string }): Promise<ToolTaskItem | null>;
  deleteTask(userId: string, taskId: string): Promise<boolean>;

  listSchedule(userId: string, date: string): Promise<ToolScheduleItem[]>;
  createScheduleItem(userId: string, input: Omit<ToolScheduleItem, 'id' | 'userId'>): Promise<ToolScheduleItem>;
  updateScheduleItem(userId: string, itemId: string, patch: Partial<ToolScheduleItem>): Promise<ToolScheduleItem | null>;

  listReminders(userId: string): Promise<ToolReminderItem[]>;
  createReminder(userId: string, input: Omit<ToolReminderItem, 'id' | 'userId'>): Promise<ToolReminderItem>;
  updateReminder(userId: string, reminderId: string, patch: Partial<ToolReminderItem>): Promise<ToolReminderItem | null>;
  deleteReminder(userId: string, reminderId: string): Promise<boolean>;

  getCourses(userId: string): Promise<ToolCourseSummary[]>;
  getTopics(userId: string, courseId?: string): Promise<ToolTopicSummary[]>;
  saveLearningNote(userId: string, input: { title: string; content: string; courseId?: string | null; topicId?: string | null }): Promise<{ id: string; title: string }>;
  listNotesCount(userId: string): Promise<number>;
  listRevisions(userId: string): Promise<ToolRevisionItem[]>;
  scheduleRevision(userId: string, input: { topicId: string; dueAt: Date; intervalDays: number; reason: string }): Promise<{ id: string; dueAt: string }>;

  getUserPreferences(userId: string): Promise<ToolUserPreferences>;
}

// ============================================================================
// Real Cloud SQL PostgreSQL Implementation (Strict Per-User RLS via withUserDb)
// ============================================================================

export function createPgLiveToolStore(): LiveToolStore {
  async function bumpWorkspaceVersion(tx: Parameters<Parameters<typeof db.transaction>[0]>[0], userId: string) {
    await tx
      .update(userWorkspaces)
      .set({
        version: sql`${userWorkspaces.version} + 1`,
        updatedAt: new Date(),
      })
      .where(eq(userWorkspaces.userId, userId));
  }

  return {
    async listTasks(userId) {
      return withUserDb(userId, async (tx) => {
        const rows = await tx
          .select()
          .from(tasks)
          .where(eq(tasks.userId, userId))
          .orderBy(asc(tasks.sortOrder), asc(tasks.preferredStartTime));
        return rows.map((r) => ({
          id: r.itemId,
          userId: r.userId,
          name: r.name,
          description: r.description,
          category: r.category,
          priority: normalizePriority(r.priority, 'MID'),
          estimatedMinutes: r.estimatedMinutes,
          actualMinutes: r.actualMinutes,
          preferredStartTime: r.preferredStartTime,
          deadline: r.deadline ?? null,
          notes: r.notes,
          status: (VALID_TASK_STATUSES.has(r.status as TaskStatus) ? r.status : 'pending') as TaskStatus,
          postponeCount: r.postponeCount,
          createdAt: r.createdAt,
          completedAt: r.completedAt ?? null,
        }));
      });
    },

    async createTask(userId, input) {
      return withUserDb(userId, async (tx) => {
        const itemId = `task-voice-${crypto.randomUUID().slice(0, 8)}`;
        const nowIso = new Date().toISOString();
        await tx.insert(tasks).values({
          userId,
          itemId,
          name: input.name,
          description: input.description,
          category: input.category,
          priority: input.priority,
          estimatedMinutes: input.estimatedMinutes,
          actualMinutes: 0,
          preferredStartTime: input.preferredStartTime,
          deadline: input.deadline,
          recurrence: 'none',
          notes: input.notes,
          timerEnabled: true,
          status: input.status,
          subtasksJson: [],
          postponeCount: 0,
          createdAt: nowIso,
          completedAt: null,
          sortOrder: 0,
        });
        await tx.insert(taskHistory).values({
          userId,
          itemId: `th-${crypto.randomUUID().slice(0, 10)}`,
          taskId: itemId,
          taskName: input.name,
          category: input.category,
          priority: input.priority,
          eventType: 'created',
          plannedMinutes: input.estimatedMinutes,
          actualMinutes: 0,
          reason: 'Created via Sonal Live Voice',
          recordedAt: new Date(),
        });
        await bumpWorkspaceVersion(tx, userId);
        return {
          id: itemId,
          userId,
          ...input,
          actualMinutes: 0,
          postponeCount: 0,
          createdAt: nowIso,
          completedAt: null,
        };
      });
    },

    async updateTask(userId, taskId, patch, historyEvent) {
      return withUserDb(userId, async (tx) => {
        const existingRows = await tx
          .select()
          .from(tasks)
          .where(and(eq(tasks.userId, userId), eq(tasks.itemId, taskId)))
          .limit(1);
        const existing = existingRows[0];
        if (!existing) return null;

        const nextName = patch.name ?? existing.name;
        const nextCategory = patch.category ?? existing.category;
        const nextPriority = patch.priority ?? normalizePriority(existing.priority, 'MID');
        const nextEstimated = patch.estimatedMinutes ?? existing.estimatedMinutes;
        const nextActual = patch.actualMinutes ?? existing.actualMinutes;
        const nextStart = patch.preferredStartTime ?? existing.preferredStartTime;
        const nextDeadline = patch.deadline !== undefined ? patch.deadline : existing.deadline;
        const nextNotes = patch.notes ?? existing.notes;
        const nextStatus = patch.status ?? (existing.status as TaskStatus);
        const nextPostponeCount = patch.postponeCount ?? existing.postponeCount;
        const nextCompletedAt = patch.completedAt !== undefined ? patch.completedAt : existing.completedAt;

        await tx
          .update(tasks)
          .set({
            name: nextName,
            category: nextCategory,
            priority: nextPriority,
            estimatedMinutes: nextEstimated,
            actualMinutes: nextActual,
            preferredStartTime: nextStart,
            deadline: nextDeadline,
            notes: nextNotes,
            status: nextStatus,
            postponeCount: nextPostponeCount,
            completedAt: nextCompletedAt,
          })
          .where(and(eq(tasks.userId, userId), eq(tasks.itemId, taskId)));

        if (historyEvent) {
          await tx.insert(taskHistory).values({
            userId,
            itemId: `th-${crypto.randomUUID().slice(0, 10)}`,
            taskId,
            taskName: nextName,
            category: nextCategory,
            priority: nextPriority,
            eventType: historyEvent.eventType,
            plannedMinutes: nextEstimated,
            actualMinutes: nextActual,
            reason: historyEvent.reason || 'Updated via Sonal Live Voice',
            recordedAt: new Date(),
          });
        }
        await bumpWorkspaceVersion(tx, userId);

        return {
          id: taskId,
          userId,
          name: nextName,
          description: existing.description,
          category: nextCategory,
          priority: nextPriority,
          estimatedMinutes: nextEstimated,
          actualMinutes: nextActual,
          preferredStartTime: nextStart,
          deadline: nextDeadline ?? null,
          notes: nextNotes,
          status: nextStatus,
          postponeCount: nextPostponeCount,
          createdAt: existing.createdAt,
          completedAt: nextCompletedAt ?? null,
        };
      });
    },

    async deleteTask(userId, taskId) {
      return withUserDb(userId, async (tx) => {
        const existingRows = await tx
          .select()
          .from(tasks)
          .where(and(eq(tasks.userId, userId), eq(tasks.itemId, taskId)))
          .limit(1);
        const existing = existingRows[0];
        if (!existing) return false;

        await tx.delete(tasks).where(and(eq(tasks.userId, userId), eq(tasks.itemId, taskId)));
        await tx.insert(taskHistory).values({
          userId,
          itemId: `th-${crypto.randomUUID().slice(0, 10)}`,
          taskId,
          taskName: existing.name,
          category: existing.category,
          priority: existing.priority,
          eventType: 'cancelled',
          plannedMinutes: existing.estimatedMinutes,
          actualMinutes: existing.actualMinutes,
          reason: 'Confirmed deletion via Sonal Live Voice',
          recordedAt: new Date(),
        });
        await bumpWorkspaceVersion(tx, userId);
        return true;
      });
    },

    async listSchedule(userId, date) {
      return withUserDb(userId, async (tx) => {
        const rows = await tx
          .select()
          .from(dailyTimetable)
          .where(and(eq(dailyTimetable.userId, userId), eq(dailyTimetable.scheduleDate, date)))
          .orderBy(asc(dailyTimetable.startTime), asc(dailyTimetable.sortOrder));
        if (rows.length > 0) {
          return rows.map((r) => ({
            id: r.id,
            userId: r.userId,
            scheduleDate: r.scheduleDate,
            title: r.title,
            category: r.category,
            startTime: r.startTime,
            endTime: r.endTime,
            durationMinutes: r.durationMinutes,
            priority: r.priority,
            status: r.status,
            notes: r.notes,
          }));
        }

        // Fall back to workspace approvedScheduleJson for today if daily_timetable table has no rows yet
        const wsRows = await tx
          .select({ approvedScheduleJson: userWorkspaces.approvedScheduleJson })
          .from(userWorkspaces)
          .where(eq(userWorkspaces.userId, userId))
          .limit(1);
        const approved = Array.isArray(wsRows[0]?.approvedScheduleJson)
          ? (wsRows[0].approvedScheduleJson as Array<Record<string, unknown>>)
          : [];
        return approved.map((s, idx) => ({
          id: String(s.id || `slot-${idx}`),
          userId,
          scheduleDate: date,
          title: String(s.title || 'Scheduled Block'),
          category: String(s.category || 'General'),
          startTime: String(s.startTime || '09:00'),
          endTime: String(s.endTime || '09:45'),
          durationMinutes: Number(s.durationMinutes || 45),
          priority: String(s.priority || 'MID'),
          status: String(s.status || 'planned'),
          notes: String(s.adjustmentNote || ''),
        }));
      });
    },

    async createScheduleItem(userId, input) {
      return withUserDb(userId, async (tx) => {
        const id = `slot-voice-${crypto.randomUUID().slice(0, 8)}`;
        await tx.insert(dailyTimetable).values({
          id,
          userId,
          scheduleDate: input.scheduleDate,
          scope: 'daily',
          title: input.title,
          category: input.category,
          startTime: input.startTime,
          endTime: input.endTime,
          durationMinutes: input.durationMinutes,
          priority: input.priority,
          isFixed: false,
          status: input.status,
          energyWindow: 'balanced',
          notes: input.notes,
          sortOrder: 0,
        });
        await bumpWorkspaceVersion(tx, userId);
        return { id, userId, ...input };
      });
    },

    async updateScheduleItem(userId, itemId, patch) {
      return withUserDb(userId, async (tx) => {
        const existingRows = await tx
          .select()
          .from(dailyTimetable)
          .where(and(eq(dailyTimetable.userId, userId), eq(dailyTimetable.id, itemId)))
          .limit(1);
        const existing = existingRows[0];
        if (!existing) return null;

        const nextTitle = patch.title ?? existing.title;
        const nextStart = patch.startTime ?? existing.startTime;
        const nextDuration = patch.durationMinutes ?? existing.durationMinutes;
        const nextEnd = patch.endTime ?? formatMinutesToTime(parseTimeToMinutes(nextStart) + nextDuration);
        const nextStatus = patch.status ?? existing.status;

        await tx
          .update(dailyTimetable)
          .set({
            title: nextTitle,
            startTime: nextStart,
            endTime: nextEnd,
            durationMinutes: nextDuration,
            status: nextStatus,
            updatedAt: new Date(),
          })
          .where(and(eq(dailyTimetable.userId, userId), eq(dailyTimetable.id, itemId)));
        await bumpWorkspaceVersion(tx, userId);

        return {
          id: existing.id,
          userId,
          scheduleDate: existing.scheduleDate,
          title: nextTitle,
          category: existing.category,
          startTime: nextStart,
          endTime: nextEnd,
          durationMinutes: nextDuration,
          priority: existing.priority,
          status: nextStatus,
          notes: existing.notes,
        };
      });
    },

    async listReminders(userId) {
      return withUserDb(userId, async (tx) => {
        const rows = await tx
          .select()
          .from(reminderPreferences)
          .where(eq(reminderPreferences.userId, userId))
          .orderBy(asc(reminderPreferences.timeOfDay));
        return rows.map((r) => ({
          id: r.id,
          userId: r.userId,
          category: r.category,
          label: r.label,
          timeOfDay: r.timeOfDay,
          repeatFrequency: r.repeatFrequency,
          enabled: r.enabled,
        }));
      });
    },

    async createReminder(userId, input) {
      return withUserDb(userId, async (tx) => {
        const id = `rem-voice-${crypto.randomUUID().slice(0, 8)}`;
        await tx.insert(reminderPreferences).values({
          id,
          userId,
          category: input.category,
          label: input.label,
          timeOfDay: input.timeOfDay,
          repeatFrequency: input.repeatFrequency,
          daysOfWeekJson: [0, 1, 2, 3, 4, 5, 6],
          notificationStyle: 'both',
          soundName: 'soft_chime',
          snoozeMinutes: 10,
          leadMinutes: 5,
          enabled: input.enabled,
        });
        return { id, userId, ...input };
      });
    },

    async updateReminder(userId, reminderId, patch) {
      return withUserDb(userId, async (tx) => {
        const rows = await tx
          .select()
          .from(reminderPreferences)
          .where(and(eq(reminderPreferences.userId, userId), eq(reminderPreferences.id, reminderId)))
          .limit(1);
        const existing = rows[0];
        if (!existing) return null;

        const nextLabel = patch.label ?? existing.label;
        const nextTime = patch.timeOfDay ?? existing.timeOfDay;
        const nextFreq = patch.repeatFrequency ?? existing.repeatFrequency;
        const nextEnabled = patch.enabled !== undefined ? patch.enabled : existing.enabled;

        await tx
          .update(reminderPreferences)
          .set({
            label: nextLabel,
            timeOfDay: nextTime,
            repeatFrequency: nextFreq,
            enabled: nextEnabled,
            updatedAt: new Date(),
          })
          .where(and(eq(reminderPreferences.userId, userId), eq(reminderPreferences.id, reminderId)));

        return {
          id: existing.id,
          userId,
          category: existing.category,
          label: nextLabel,
          timeOfDay: nextTime,
          repeatFrequency: nextFreq,
          enabled: nextEnabled,
        };
      });
    },

    async deleteReminder(userId, reminderId) {
      return withUserDb(userId, async (tx) => {
        const rows = await tx
          .select({ id: reminderPreferences.id })
          .from(reminderPreferences)
          .where(and(eq(reminderPreferences.userId, userId), eq(reminderPreferences.id, reminderId)))
          .limit(1);
        if (!rows[0]) return false;
        await tx
          .delete(reminderPreferences)
          .where(and(eq(reminderPreferences.userId, userId), eq(reminderPreferences.id, reminderId)));
        return true;
      });
    },

    async getCourses(userId) {
      return withUserDb(userId, async (tx) => {
        const rows = await tx
          .select()
          .from(courseEnrollments)
          .where(eq(courseEnrollments.userId, userId))
          .orderBy(desc(courseEnrollments.updatedAt));
        return rows.map((r) => ({
          id: r.id,
          title: r.title,
          goal: r.goal,
          level: r.level,
          dailyTargetMinutes: r.dailyTargetMinutes,
          status: r.status,
          lastTopicId: r.lastTopicId ?? null,
          lastStage: r.lastStage,
        }));
      });
    },

    async getTopics(userId, courseId) {
      return withUserDb(userId, async (tx) => {
        const topicRows = courseId
          ? await tx
              .select()
              .from(courseTopics)
              .where(and(eq(courseTopics.userId, userId), eq(courseTopics.courseId, courseId)))
              .orderBy(asc(courseTopics.sortOrder))
          : await tx
              .select()
              .from(courseTopics)
              .where(eq(courseTopics.userId, userId))
              .orderBy(asc(courseTopics.sortOrder));

        const masteryRows = await tx
          .select()
          .from(topicMastery)
          .where(eq(topicMastery.userId, userId));
        const masteryByTopic = new Map(masteryRows.map((m) => [m.topicId, m.masteryScore]));

        return topicRows.map((t) => ({
          id: t.id,
          courseId: t.courseId,
          title: t.title,
          status: t.status,
          currentStage: t.currentStage,
          difficulty: t.difficulty,
          masteryScore: masteryByTopic.get(t.id) ?? 0,
        }));
      });
    },

    async saveLearningNote(userId, input) {
      return withUserDb(userId, async (tx) => {
        const id = `note-voice-${crypto.randomUUID().slice(0, 8)}`;
        await tx.insert(learningNotes).values({
          id,
          userId,
          courseId: input.courseId ?? null,
          topicId: input.topicId ?? null,
          title: input.title,
          stage: 'C',
          content: input.content,
          keyFormulasJson: [],
          isUserEdited: true,
        });
        return { id, title: input.title };
      });
    },

    async listNotesCount(userId) {
      return withUserDb(userId, async (tx) => {
        const rows = await tx.select({ id: learningNotes.id }).from(learningNotes).where(eq(learningNotes.userId, userId));
        return rows.length;
      });
    },

    async listRevisions(userId) {
      return withUserDb(userId, async (tx) => {
        const revRows = await tx
          .select()
          .from(revisionSchedule)
          .where(eq(revisionSchedule.userId, userId))
          .orderBy(asc(revisionSchedule.dueAt));
        const topicRows = await tx
          .select({ id: courseTopics.id, title: courseTopics.title })
          .from(courseTopics)
          .where(eq(courseTopics.userId, userId));
        const titleMap = new Map(topicRows.map((t) => [t.id, t.title]));
        return revRows.map((r) => ({
          id: r.id,
          topicId: r.topicId,
          topicTitle: titleMap.get(r.topicId) || 'Study Topic',
          dueAt: r.dueAt.toISOString(),
          intervalDays: r.intervalDays,
          status: r.status,
          reason: r.reason,
        }));
      });
    },

    async scheduleRevision(userId, input) {
      return withUserDb(userId, async (tx) => {
        const id = `rev-voice-${crypto.randomUUID().slice(0, 8)}`;
        await tx.insert(revisionSchedule).values({
          id,
          userId,
          topicId: input.topicId,
          dueAt: input.dueAt,
          intervalDays: input.intervalDays,
          easeFactor: 2.5,
          repetitionCount: 0,
          priorityScore: 70,
          status: 'scheduled',
          reason: input.reason,
        });
        return { id, dueAt: input.dueAt.toISOString() };
      });
    },

    async getUserPreferences(userId) {
      return withUserDb(userId, async (tx) => {
        const wsRows = await tx
          .select({ settingsJson: userWorkspaces.settingsJson })
          .from(userWorkspaces)
          .where(eq(userWorkspaces.userId, userId))
          .limit(1);
        const settings = (wsRows[0]?.settingsJson || {}) as Partial<UserSettings>;

        const memRows = await tx
          .select()
          .from(personalMemories)
          .where(eq(personalMemories.userId, userId))
          .orderBy(desc(personalMemories.pinned), desc(personalMemories.confidence))
          .limit(10);

        return {
          userName: settings.userName || 'Student',
          studentGoal: settings.studentGoal || 'Personal Growth',
          wakeUpTime: settings.wakeUpTime || '06:00',
          sleepTime: settings.sleepTime || '23:00',
          preferredStudyStart: settings.preferredStudyStart || '06:30',
          preferredStudyEnd: settings.preferredStudyEnd || '22:00',
          language: settings.language || 'en-IN',
          dailyStudyTargetHours: settings.dailyStudyTargetHours || 4,
          memories: memRows.map((m) => ({
            category: m.category,
            title: m.title,
            content: m.content,
          })),
        };
      });
    },
  };
}

// ============================================================================
// Server-Side Tool Executor (Strictly Bound to Authenticated User ID)
// ============================================================================

export interface LiveToolExecutionResult {
  ok: boolean;
  toolName: string;
  mutatedWorkspace: boolean;
  requiresConfirmation?: boolean;
  summary: string;
  data?: unknown;
  error?: string;
}

function findMatchingTask(list: ToolTaskItem[], taskId?: unknown, taskName?: unknown): ToolTaskItem | null {
  if (typeof taskId === 'string' && taskId.trim()) {
    const exact = list.find((t) => t.id === taskId.trim());
    if (exact) return exact;
  }
  if (typeof taskName === 'string' && taskName.trim()) {
    const q = taskName.trim().toLowerCase();
    const exactTitle = list.find((t) => t.name.toLowerCase() === q);
    if (exactTitle) return exactTitle;
    const partial = list.find((t) => t.name.toLowerCase().includes(q));
    if (partial) return partial;
  }
  return null;
}

function findMatchingReminder(list: ToolReminderItem[], id?: unknown, labelMatch?: unknown): ToolReminderItem | null {
  if (typeof id === 'string' && id.trim()) {
    const exact = list.find((r) => r.id === id.trim());
    if (exact) return exact;
  }
  if (typeof labelMatch === 'string' && labelMatch.trim()) {
    const q = labelMatch.trim().toLowerCase();
    return list.find((r) => r.label.toLowerCase() === q) || list.find((r) => r.label.toLowerCase().includes(q)) || null;
  }
  return null;
}

export async function executeLiveVoiceTool(params: {
  authenticatedUserId: string;
  toolName: string;
  rawArgs: Record<string, unknown> | undefined;
  store: LiveToolStore;
}): Promise<LiveToolExecutionResult> {
  // SECURITY: Always use server-authenticated userId; ignore any user_id supplied in model arguments.
  const userId = params.authenticatedUserId;
  if (!userId) {
    return {
      ok: false,
      toolName: params.toolName,
      mutatedWorkspace: false,
      summary: 'Unauthorized tool request.',
      error: 'Authentication required.',
    };
  }

  const args = params.rawArgs && typeof params.rawArgs === 'object' ? params.rawArgs : {};
  const { store, toolName } = params;

  try {
    switch (toolName) {
      // -------------------- TASKS --------------------
      case 'create_task': {
        const name = cleanText(args.name, 140);
        if (name.length < 2) {
          return { ok: false, toolName, mutatedWorkspace: false, summary: 'Task name is required.', error: 'Please provide a task name of at least 2 characters.' };
        }
        const created = await store.createTask(userId, {
          name,
          description: cleanText(args.description, 400) || 'Created via Sonal Live Voice',
          category: cleanText(args.category, 60) || 'Study',
          priority: normalizePriority(args.priority, 'IMP'),
          estimatedMinutes: clampDurationMinutes(args.estimated_minutes, 45),
          preferredStartTime: normalizeHHMM(args.preferred_start_time, '09:00'),
          deadline: cleanText(args.deadline, 40) || null,
          notes: '',
          status: 'pending',
        });
        return {
          ok: true,
          toolName,
          mutatedWorkspace: true,
          summary: `Created task "${created.name}" (${created.priority}, ${created.estimatedMinutes}m)`,
          data: created,
        };
      }

      case 'list_tasks': {
        const all = await store.listTasks(userId);
        const statusFilter = cleanText(args.status, 24).toLowerCase();
        const catFilter = cleanText(args.category, 60).toLowerCase();
        const limit = clampDurationMinutes(args.limit, 12, 1, 25);
        const filtered = all.filter((t) => {
          if (statusFilter && statusFilter !== 'all' && t.status !== statusFilter) return false;
          if (catFilter && !t.category.toLowerCase().includes(catFilter)) return false;
          return true;
        });
        return {
          ok: true,
          toolName,
          mutatedWorkspace: false,
          summary: `Found ${filtered.length} task(s)`,
          data: { total: filtered.length, tasks: filtered.slice(0, limit) },
        };
      }

      case 'get_pending_tasks': {
        const all = await store.listTasks(userId);
        const limit = clampDurationMinutes(args.limit, 12, 1, 25);
        const pending = all.filter((t) => t.status === 'pending' || t.status === 'active' || t.status === 'postponed');
        return {
          ok: true,
          toolName,
          mutatedWorkspace: false,
          summary: `${pending.length} pending task(s)`,
          data: { total: pending.length, tasks: pending.slice(0, limit) },
        };
      }

      case 'get_overdue_tasks': {
        const all = await store.listTasks(userId);
        const today = todayIsoDate();
        const overdue = all.filter((t) => {
          if (t.status === 'completed') return false;
          if (t.status === 'missed' || t.status === 'postponed' || t.postponeCount > 0) return true;
          if (t.deadline && /^\d{4}-\d{2}-\d{2}/.test(t.deadline) && t.deadline.slice(0, 10) < today) return true;
          return false;
        });
        return {
          ok: true,
          toolName,
          mutatedWorkspace: false,
          summary: `${overdue.length} overdue or missed task(s)`,
          data: { total: overdue.length, tasks: overdue },
        };
      }

      case 'update_task': {
        const all = await store.listTasks(userId);
        const target = findMatchingTask(all, args.task_id, args.task_name);
        if (!target) {
          return { ok: false, toolName, mutatedWorkspace: false, summary: 'Task not found.', error: 'Could not find a matching task.' };
        }
        const patch: Partial<ToolTaskItem> = {};
        if (typeof args.new_name === 'string' && args.new_name.trim().length >= 2) patch.name = cleanText(args.new_name, 140);
        if (typeof args.category === 'string' && args.category.trim()) patch.category = cleanText(args.category, 60);
        if (args.priority !== undefined) patch.priority = normalizePriority(args.priority, target.priority);
        if (args.estimated_minutes !== undefined) patch.estimatedMinutes = clampDurationMinutes(args.estimated_minutes, target.estimatedMinutes);
        if (typeof args.preferred_start_time === 'string') patch.preferredStartTime = normalizeHHMM(args.preferred_start_time, target.preferredStartTime);
        if (typeof args.deadline === 'string') patch.deadline = cleanText(args.deadline, 40) || null;
        if (typeof args.notes === 'string') patch.notes = cleanText(args.notes, 600);
        if (typeof args.status === 'string' && VALID_TASK_STATUSES.has(args.status as TaskStatus) && args.status !== 'completed') {
          patch.status = args.status as TaskStatus;
        }
        const updated = await store.updateTask(userId, target.id, patch);
        return {
          ok: true,
          toolName,
          mutatedWorkspace: true,
          summary: `Updated task "${updated?.name || target.name}"`,
          data: updated,
        };
      }

      case 'complete_task': {
        const all = await store.listTasks(userId);
        const target = findMatchingTask(all, args.task_id, args.task_name);
        if (!target) {
          return { ok: false, toolName, mutatedWorkspace: false, summary: 'Task not found.', error: 'Could not find that task to complete.' };
        }
        const actualMinutes =
          args.actual_minutes !== undefined
            ? clampDurationMinutes(args.actual_minutes, target.estimatedMinutes, 1, 600)
            : target.actualMinutes || target.estimatedMinutes;
        const updated = await store.updateTask(
          userId,
          target.id,
          { status: 'completed', actualMinutes, completedAt: new Date().toISOString() },
          { eventType: 'completed', reason: 'Completed via Sonal Live Voice' }
        );
        return {
          ok: true,
          toolName,
          mutatedWorkspace: true,
          summary: `Completed "${target.name}"`,
          data: updated,
        };
      }

      case 'reschedule_task': {
        const all = await store.listTasks(userId);
        const target = findMatchingTask(all, args.task_id, args.task_name);
        if (!target) {
          return { ok: false, toolName, mutatedWorkspace: false, summary: 'Task not found.', error: 'Could not find that task to reschedule.' };
        }
        const newStart = normalizeHHMM(args.new_start_time, target.preferredStartTime);
        const newDeadline = typeof args.new_deadline === 'string' && args.new_deadline.trim() ? cleanText(args.new_deadline, 40) : target.deadline;
        const reason = cleanText(args.reason, 200) || `Rescheduled to ${newStart} via Sonal Live Voice`;
        const updated = await store.updateTask(
          userId,
          target.id,
          {
            preferredStartTime: newStart,
            deadline: newDeadline,
            status: 'pending',
            postponeCount: target.postponeCount + 1,
          },
          { eventType: 'postponed', reason }
        );
        return {
          ok: true,
          toolName,
          mutatedWorkspace: true,
          summary: `Rescheduled "${target.name}" to ${newStart}`,
          data: updated,
        };
      }

      case 'delete_task': {
        const all = await store.listTasks(userId);
        const target = findMatchingTask(all, args.task_id, args.task_name);
        if (!target) {
          return { ok: false, toolName, mutatedWorkspace: false, summary: 'Task not found.', error: 'Could not find that task.' };
        }
        if (args.confirmed !== true) {
          return {
            ok: false,
            toolName,
            mutatedWorkspace: false,
            requiresConfirmation: true,
            summary: `Confirmation required to delete "${target.name}"`,
            error: `Explicit user confirmation is required before deleting "${target.name}". Ask the user to confirm, then call delete_task again with confirmed=true.`,
            data: { taskId: target.id, taskName: target.name, priority: target.priority },
          };
        }
        const deleted = await store.deleteTask(userId, target.id);
        return {
          ok: deleted,
          toolName,
          mutatedWorkspace: deleted,
          summary: deleted ? `Deleted task "${target.name}"` : 'Could not delete task.',
          data: { deleted, taskName: target.name },
        };
      }

      // -------------------- TIMETABLE --------------------
      case 'get_today_schedule': {
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(args.date || '')) ? String(args.date) : todayIsoDate();
        const slots = await store.listSchedule(userId, date);
        return {
          ok: true,
          toolName,
          mutatedWorkspace: false,
          summary: `${slots.length} timetable block(s) for ${date}`,
          data: { date, count: slots.length, schedule: slots },
        };
      }

      case 'create_schedule_item': {
        const title = cleanText(args.title, 140);
        if (title.length < 2) {
          return { ok: false, toolName, mutatedWorkspace: false, summary: 'Activity title required.', error: 'Please provide an activity title.' };
        }
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(args.date || '')) ? String(args.date) : todayIsoDate();
        const startTime = normalizeHHMM(args.start_time, '10:00');
        const durationMinutes = clampDurationMinutes(args.duration_minutes, 45, 10, 360);
        const endTime = formatMinutesToTime(parseTimeToMinutes(startTime) + durationMinutes);
        const created = await store.createScheduleItem(userId, {
          scheduleDate: date,
          title,
          category: cleanText(args.category, 60) || 'Study and learning',
          startTime,
          endTime,
          durationMinutes,
          priority: normalizePriority(args.priority, 'IMP'),
          status: 'planned',
          notes: cleanText(args.notes, 300),
        });
        return {
          ok: true,
          toolName,
          mutatedWorkspace: true,
          summary: `Scheduled "${created.title}" (${created.startTime}–${created.endTime})`,
          data: created,
        };
      }

      case 'update_schedule_item': {
        const date = todayIsoDate();
        const slots = await store.listSchedule(userId, date);
        const idStr = cleanText(args.item_id, 80);
        const titleQ = cleanText(args.title_match, 120).toLowerCase();
        const target =
          (idStr ? slots.find((s) => s.id === idStr) : null) ||
          (titleQ ? slots.find((s) => s.title.toLowerCase().includes(titleQ)) : null);
        if (!target) {
          return { ok: false, toolName, mutatedWorkspace: false, summary: 'Schedule item not found.', error: 'Could not find that timetable item.' };
        }
        const nextStart = typeof args.start_time === 'string' ? normalizeHHMM(args.start_time, target.startTime) : target.startTime;
        const nextDur = args.duration_minutes !== undefined ? clampDurationMinutes(args.duration_minutes, target.durationMinutes, 10, 360) : target.durationMinutes;
        const nextStatus = typeof args.status === 'string' && VALID_SLOT_STATUSES.has(args.status) ? args.status : target.status;
        const updated = await store.updateScheduleItem(userId, target.id, {
          title: typeof args.new_title === 'string' && args.new_title.trim() ? cleanText(args.new_title, 140) : target.title,
          startTime: nextStart,
          durationMinutes: nextDur,
          endTime: formatMinutesToTime(parseTimeToMinutes(nextStart) + nextDur),
          status: nextStatus,
        });
        if (!updated) {
          return {
            ok: false,
            toolName,
            mutatedWorkspace: false,
            summary: 'Schedule item is read-only baseline.',
            error: 'That slot is from a baseline template; create a dedicated timetable entry to customize it.',
          };
        }
        return {
          ok: true,
          toolName,
          mutatedWorkspace: true,
          summary: `Updated "${updated.title}" (${updated.startTime}–${updated.endTime})`,
          data: updated,
        };
      }

      case 'get_available_time': {
        const date = /^\d{4}-\d{2}-\d{2}$/.test(String(args.date || '')) ? String(args.date) : todayIsoDate();
        const minMinutes = clampDurationMinutes(args.min_minutes, 20, 10, 240);
        const [prefs, slots] = await Promise.all([store.getUserPreferences(userId), store.listSchedule(userId, date)]);
        const wakeMin = parseTimeToMinutes(prefs.wakeUpTime || '06:00');
        const sleepMin = parseTimeToMinutes(prefs.sleepTime || '23:00');
        const busy = slots
          .filter((s) => s.status !== 'skipped')
          .map((s) => ({ start: parseTimeToMinutes(s.startTime), end: parseTimeToMinutes(s.endTime) }))
          .filter((b) => b.end > b.start)
          .sort((a, b) => a.start - b.start);

        const freeWindows: Array<{ startTime: string; endTime: string; minutes: number }> = [];
        let cursor = wakeMin;
        for (const block of busy) {
          if (block.start - cursor >= minMinutes) {
            freeWindows.push({
              startTime: formatMinutesToTime(cursor),
              endTime: formatMinutesToTime(block.start),
              minutes: block.start - cursor,
            });
          }
          cursor = Math.max(cursor, block.end);
        }
        if (sleepMin - cursor >= minMinutes) {
          freeWindows.push({
            startTime: formatMinutesToTime(cursor),
            endTime: formatMinutesToTime(sleepMin),
            minutes: sleepMin - cursor,
          });
        }
        const totalFreeMinutes = freeWindows.reduce((acc, w) => acc + w.minutes, 0);
        return {
          ok: true,
          toolName,
          mutatedWorkspace: false,
          summary: `${Math.floor(totalFreeMinutes / 60)}h ${totalFreeMinutes % 60}m open across ${freeWindows.length} window(s)`,
          data: { date, totalFreeMinutes, freeWindows },
        };
      }

      // -------------------- REMINDERS --------------------
      case 'create_reminder': {
        const label = cleanText(args.label, 140);
        if (label.length < 2) {
          return { ok: false, toolName, mutatedWorkspace: false, summary: 'Reminder label required.', error: 'Please specify what to remind you about.' };
        }
        const rawCat = cleanText(args.category, 30).toLowerCase();
        const category = VALID_REMINDER_CATEGORIES.has(rawCat) ? rawCat : 'personal_task';
        const rawFreq = cleanText(args.repeat_frequency, 20).toLowerCase();
        const repeatFrequency = VALID_REPEAT_FREQUENCIES.has(rawFreq) ? rawFreq : 'daily';
        const created = await store.createReminder(userId, {
          label,
          category,
          timeOfDay: normalizeHHMM(args.time_of_day, '18:00'),
          repeatFrequency,
          enabled: true,
        });
        return {
          ok: true,
          toolName,
          mutatedWorkspace: true,
          summary: `Created reminder "${created.label}" at ${created.timeOfDay}`,
          data: created,
        };
      }

      case 'list_reminders': {
        const all = await store.listReminders(userId);
        const catFilter = cleanText(args.category, 30).toLowerCase();
        const onlyEnabled = Boolean(args.only_enabled);
        const filtered = all.filter((r) => {
          if (catFilter && r.category !== catFilter) return false;
          if (onlyEnabled && !r.enabled) return false;
          return true;
        });
        return {
          ok: true,
          toolName,
          mutatedWorkspace: false,
          summary: `${filtered.length} reminder(s) found`,
          data: { total: filtered.length, reminders: filtered },
        };
      }

      case 'update_reminder': {
        const all = await store.listReminders(userId);
        const target = findMatchingReminder(all, args.reminder_id, args.label_match);
        if (!target) {
          return { ok: false, toolName, mutatedWorkspace: false, summary: 'Reminder not found.', error: 'Could not find a matching reminder.' };
        }
        const patch: Partial<ToolReminderItem> = {};
        if (typeof args.new_label === 'string' && args.new_label.trim()) patch.label = cleanText(args.new_label, 140);
        if (typeof args.time_of_day === 'string') patch.timeOfDay = normalizeHHMM(args.time_of_day, target.timeOfDay);
        if (typeof args.repeat_frequency === 'string' && VALID_REPEAT_FREQUENCIES.has(args.repeat_frequency.toLowerCase())) {
          patch.repeatFrequency = args.repeat_frequency.toLowerCase();
        }
        if (typeof args.enabled === 'boolean') patch.enabled = args.enabled;
        const updated = await store.updateReminder(userId, target.id, patch);
        return {
          ok: true,
          toolName,
          mutatedWorkspace: true,
          summary: `Updated reminder "${updated?.label || target.label}"`,
          data: updated,
        };
      }

      case 'cancel_reminder': {
        const all = await store.listReminders(userId);
        const target = findMatchingReminder(all, args.reminder_id, args.label_match);
        if (!target) {
          return { ok: false, toolName, mutatedWorkspace: false, summary: 'Reminder not found.', error: 'Could not find a matching reminder.' };
        }
        if (args.confirmed !== true) {
          return {
            ok: false,
            toolName,
            mutatedWorkspace: false,
            requiresConfirmation: true,
            summary: `Confirmation required to cancel "${target.label}"`,
            error: `Ask the user to explicitly confirm cancelling reminder "${target.label}", then call cancel_reminder with confirmed=true.`,
            data: { reminderId: target.id, label: target.label, timeOfDay: target.timeOfDay },
          };
        }
        const deleted = await store.deleteReminder(userId, target.id);
        return {
          ok: deleted,
          toolName,
          mutatedWorkspace: deleted,
          summary: deleted ? `Cancelled reminder "${target.label}"` : 'Could not cancel reminder.',
          data: { deleted, label: target.label },
        };
      }

      // -------------------- LEARNING --------------------
      case 'get_current_course': {
        const courses = await store.getCourses(userId);
        const active = courses.find((c) => c.status === 'active') || courses[0] || null;
        return {
          ok: true,
          toolName,
          mutatedWorkspace: false,
          summary: active ? `Active course: ${active.title}` : 'No active course enrolled yet',
          data: { activeCourse: active, totalCourses: courses.length },
        };
      }

      case 'get_current_topic': {
        const courses = await store.getCourses(userId);
        const activeCourse = courses.find((c) => c.status === 'active') || courses[0] || null;
        const topics = await store.getTopics(userId, activeCourse?.id);
        const current =
          (activeCourse?.lastTopicId ? topics.find((t) => t.id === activeCourse.lastTopicId) : null) ||
          topics.find((t) => t.status === 'in_progress') ||
          topics.find((t) => t.status === 'not_started') ||
          topics[0] ||
          null;
        return {
          ok: true,
          toolName,
          mutatedWorkspace: false,
          summary: current ? `Current topic: ${current.title}` : 'No active study topic yet',
          data: { course: activeCourse, currentTopic: current },
        };
      }

      case 'save_learning_note': {
        const title = cleanText(args.title, 140);
        const content = cleanText(args.content, 2000);
        if (title.length < 2 || content.length < 2) {
          return { ok: false, toolName, mutatedWorkspace: false, summary: 'Note title and content required.', error: 'Provide both note title and content.' };
        }
        const topics = await store.getTopics(userId);
        const topicQ = cleanText(args.topic_title, 120).toLowerCase();
        const matchedTopic = topicQ ? topics.find((t) => t.title.toLowerCase().includes(topicQ)) : null;
        const saved = await store.saveLearningNote(userId, {
          title,
          content,
          courseId: matchedTopic?.courseId ?? null,
          topicId: matchedTopic?.id ?? null,
        });
        return {
          ok: true,
          toolName,
          mutatedWorkspace: true,
          summary: `Saved learning note "${saved.title}"`,
          data: saved,
        };
      }

      case 'get_learning_progress': {
        const [courses, topics, revisions, notesCount] = await Promise.all([
          store.getCourses(userId),
          store.getTopics(userId),
          store.listRevisions(userId),
          store.listNotesCount(userId),
        ]);
        const masteredCount = topics.filter((t) => t.status === 'mastered').length;
        const inProgressCount = topics.filter((t) => t.status === 'in_progress' || t.status === 'practiced' || t.status === 'revised').length;
        const nowIso = new Date().toISOString();
        const dueRevisions = revisions.filter((r) => r.status !== 'completed' && r.dueAt <= nowIso);
        return {
          ok: true,
          toolName,
          mutatedWorkspace: false,
          summary: `${courses.length} course(s), ${masteredCount}/${topics.length} topics mastered, ${dueRevisions.length} revision(s) due`,
          data: {
            coursesCount: courses.length,
            activeCourse: courses.find((c) => c.status === 'active') || courses[0] || null,
            topicsTotal: topics.length,
            topicsMastered: masteredCount,
            topicsInProgress: inProgressCount,
            notesCount,
            dueRevisionsCount: dueRevisions.length,
            dueRevisions: dueRevisions.slice(0, 5),
          },
        };
      }

      case 'schedule_revision': {
        const topicQ = cleanText(args.topic_title, 120);
        if (!topicQ) {
          return { ok: false, toolName, mutatedWorkspace: false, summary: 'Topic title required.', error: 'Specify which topic to revise.' };
        }
        const topics = await store.getTopics(userId);
        const match = topics.find((t) => t.title.toLowerCase().includes(topicQ.toLowerCase()));
        if (!match) {
          return {
            ok: false,
            toolName,
            mutatedWorkspace: false,
            summary: `Topic "${topicQ}" not found in enrolled courses.`,
            error: `I couldn't find a course topic matching "${topicQ}". Ask the user if they want to create a study task or reminder for it instead.`,
          };
        }
        const days = clampDurationMinutes(args.days_from_now, 1, 0, 30);
        const dueAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
        const reason = cleanText(args.reason, 200) || 'Scheduled via Sonal Live Voice';
        const rev = await store.scheduleRevision(userId, {
          topicId: match.id,
          dueAt,
          intervalDays: Math.max(1, days),
          reason,
        });
        return {
          ok: true,
          toolName,
          mutatedWorkspace: true,
          summary: `Scheduled revision for "${match.title}" in ${days} day(s)`,
          data: { ...rev, topicTitle: match.title },
        };
      }

      // -------------------- PERSONAL MANAGEMENT --------------------
      case 'get_user_preferences': {
        const prefs = await store.getUserPreferences(userId);
        return {
          ok: true,
          toolName,
          mutatedWorkspace: false,
          summary: `Loaded preferences for ${prefs.userName}`,
          data: prefs,
        };
      }

      case 'get_daily_summary': {
        const date = todayIsoDate();
        const [allTasks, schedule, reminders, revisions] = await Promise.all([
          store.listTasks(userId),
          store.listSchedule(userId, date),
          store.listReminders(userId),
          store.listRevisions(userId),
        ]);
        const completedTasks = allTasks.filter((t) => t.status === 'completed');
        const pendingTasks = allTasks.filter((t) => t.status === 'pending' || t.status === 'active');
        const missedTasks = allTasks.filter((t) => t.status === 'missed' || t.status === 'postponed');
        const activeReminders = reminders.filter((r) => r.enabled);
        const dueRevisions = revisions.filter((r) => r.status !== 'completed' && r.dueAt <= new Date().toISOString());
        return {
          ok: true,
          toolName,
          mutatedWorkspace: false,
          summary: `${completedTasks.length} completed, ${pendingTasks.length} pending, ${schedule.length} scheduled blocks`,
          data: {
            date,
            tasks: {
              completed: completedTasks.length,
              pending: pendingTasks.length,
              missedOrPostponed: missedTasks.length,
              topPriorityPending: pendingTasks.slice(0, 5),
            },
            scheduleCount: schedule.length,
            nextBlocks: schedule.filter((s) => s.status !== 'completed').slice(0, 4),
            activeRemindersCount: activeReminders.length,
            dueRevisionsCount: dueRevisions.length,
          },
        };
      }

      case 'get_pending_responsibilities': {
        const [allTasks, reminders, revisions] = await Promise.all([
          store.listTasks(userId),
          store.listReminders(userId),
          store.listRevisions(userId),
        ]);
        const unfinishedTasks = allTasks.filter((t) => t.status !== 'completed' && t.status !== 'skipped');
        const enabledReminders = reminders.filter((r) => r.enabled);
        const dueRevisions = revisions.filter((r) => r.status !== 'completed' && r.dueAt <= new Date().toISOString());
        return {
          ok: true,
          toolName,
          mutatedWorkspace: false,
          summary: `${unfinishedTasks.length} unfinished tasks, ${dueRevisions.length} due revisions, ${enabledReminders.length} active reminders`,
          data: {
            unfinishedTasks: unfinishedTasks.slice(0, 10),
            dueRevisions: dueRevisions.slice(0, 6),
            activeReminders: enabledReminders.slice(0, 8),
          },
        };
      }

      default:
        return {
          ok: false,
          toolName,
          mutatedWorkspace: false,
          summary: `Unknown tool "${toolName}"`,
          error: `Tool "${toolName}" is not supported.`,
        };
    }
  } catch (err) {
    console.error(`[SonalLiveTool] Error executing ${toolName}:`, err instanceof Error ? err.message : 'unknown');
    return {
      ok: false,
      toolName,
      mutatedWorkspace: false,
      summary: `Could not complete ${toolName}.`,
      error: err instanceof Error ? err.message : 'Tool execution failed.',
    };
  }
}
