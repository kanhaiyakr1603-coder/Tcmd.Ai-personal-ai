import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LiveVoiceSessionManager,
  SONAL_OPENING_GREETING,
  buildSonalLiveSystemInstruction,
} from './geminiLiveSessionManager.ts';
import {
  SONAL_LIVE_FUNCTION_DECLARATIONS,
  executeLiveVoiceTool,
  type LiveToolStore,
  type ToolCourseSummary,
  type ToolReminderItem,
  type ToolRevisionItem,
  type ToolScheduleItem,
  type ToolTaskItem,
  type ToolTopicSummary,
} from './geminiLiveTools.ts';

function createInMemoryToolStore(): LiveToolStore {
  const tasks: ToolTaskItem[] = [];
  const schedules: ToolScheduleItem[] = [];
  const reminders: ToolReminderItem[] = [];
  const notes: Array<{ id: string; userId: string; title: string; content: string }> = [];
  const revisions: Array<ToolRevisionItem & { userId: string }> = [];

  const coursesByUser = new Map<string, ToolCourseSummary[]>([
    [
      'user-a',
      [
        {
          id: 'course-1',
          title: 'GATE CS Algorithms',
          goal: 'Top 500 Rank',
          level: 'Intermediate',
          dailyTargetMinutes: 90,
          status: 'active',
          lastTopicId: 'topic-1',
          lastStage: 'C',
        },
      ],
    ],
  ]);

  const topicsByUser = new Map<string, ToolTopicSummary[]>([
    [
      'user-a',
      [
        {
          id: 'topic-1',
          courseId: 'course-1',
          title: 'Dynamic Programming Fundamentals',
          status: 'in_progress',
          currentStage: 'C',
          difficulty: 'medium',
          masteryScore: 68,
        },
      ],
    ],
  ]);

  let seq = 1;

  return {
    async listTasks(userId) {
      return tasks.filter((t) => t.userId === userId);
    },
    async createTask(userId, input) {
      const item: ToolTaskItem = {
        id: `t-${seq++}`,
        userId,
        ...input,
        actualMinutes: 0,
        postponeCount: 0,
        createdAt: new Date().toISOString(),
        completedAt: null,
      };
      tasks.push(item);
      return item;
    },
    async updateTask(userId, taskId, patch) {
      const idx = tasks.findIndex((t) => t.userId === userId && t.id === taskId);
      if (idx < 0) return null;
      tasks[idx] = { ...tasks[idx], ...patch };
      return tasks[idx];
    },
    async deleteTask(userId, taskId) {
      const idx = tasks.findIndex((t) => t.userId === userId && t.id === taskId);
      if (idx < 0) return false;
      tasks.splice(idx, 1);
      return true;
    },

    async listSchedule(userId, date) {
      return schedules.filter((s) => s.userId === userId && s.scheduleDate === date);
    },
    async createScheduleItem(userId, input) {
      const item: ToolScheduleItem = { id: `s-${seq++}`, userId, ...input };
      schedules.push(item);
      return item;
    },
    async updateScheduleItem(userId, itemId, patch) {
      const idx = schedules.findIndex((s) => s.userId === userId && s.id === itemId);
      if (idx < 0) return null;
      schedules[idx] = { ...schedules[idx], ...patch };
      return schedules[idx];
    },

    async listReminders(userId) {
      return reminders.filter((r) => r.userId === userId);
    },
    async createReminder(userId, input) {
      const item: ToolReminderItem = { id: `r-${seq++}`, userId, ...input };
      reminders.push(item);
      return item;
    },
    async updateReminder(userId, reminderId, patch) {
      const idx = reminders.findIndex((r) => r.userId === userId && r.id === reminderId);
      if (idx < 0) return null;
      reminders[idx] = { ...reminders[idx], ...patch };
      return reminders[idx];
    },
    async deleteReminder(userId, reminderId) {
      const idx = reminders.findIndex((r) => r.userId === userId && r.id === reminderId);
      if (idx < 0) return false;
      reminders.splice(idx, 1);
      return true;
    },

    async getCourses(userId) {
      return coursesByUser.get(userId) || [];
    },
    async getTopics(userId, courseId) {
      const all = topicsByUser.get(userId) || [];
      return courseId ? all.filter((t) => t.courseId === courseId) : all;
    },
    async saveLearningNote(userId, input) {
      const id = `n-${seq++}`;
      notes.push({ id, userId, title: input.title, content: input.content });
      return { id, title: input.title };
    },
    async listNotesCount(userId) {
      return notes.filter((n) => n.userId === userId).length;
    },
    async listRevisions(userId) {
      return revisions.filter((r) => r.userId === userId);
    },
    async scheduleRevision(userId, input) {
      const id = `rev-${seq++}`;
      const topic = (topicsByUser.get(userId) || []).find((t) => t.id === input.topicId);
      revisions.push({
        id,
        userId,
        topicId: input.topicId,
        topicTitle: topic?.title || 'Topic',
        dueAt: input.dueAt.toISOString(),
        intervalDays: input.intervalDays,
        status: 'scheduled',
        reason: input.reason,
      });
      return { id, dueAt: input.dueAt.toISOString() };
    },

    async getUserPreferences(userId) {
      return {
        userName: userId === 'user-a' ? 'Adi' : 'Other User',
        studentGoal: 'AI/ML Engineer',
        wakeUpTime: '06:00',
        sleepTime: '23:00',
        preferredStudyStart: '07:00',
        preferredStudyEnd: '21:00',
        language: 'en-IN',
        dailyStudyTargetHours: 4,
        memories: [{ category: 'study_time', title: 'Peak focus', content: 'Best focus is 7 AM to 11 AM' }],
      };
    },
  };
}

test('declares all 24 required Sonal Live Voice tools', () => {
  const names = new Set(SONAL_LIVE_FUNCTION_DECLARATIONS.map((d) => d.name));
  const expected = [
    'create_task',
    'list_tasks',
    'get_pending_tasks',
    'get_overdue_tasks',
    'update_task',
    'complete_task',
    'reschedule_task',
    'delete_task',
    'get_today_schedule',
    'create_schedule_item',
    'update_schedule_item',
    'get_available_time',
    'create_reminder',
    'list_reminders',
    'update_reminder',
    'cancel_reminder',
    'get_current_course',
    'get_current_topic',
    'save_learning_note',
    'get_learning_progress',
    'schedule_revision',
    'get_user_preferences',
    'get_daily_summary',
    'get_pending_responsibilities',
  ];
  assert.equal(names.size, 24);
  for (const name of expected) {
    assert.ok(names.has(name), `Missing required tool declaration: ${name}`);
  }
});

test('task lifecycle tools enforce destructive confirmation and strict cross-user isolation', async () => {
  const store = createInMemoryToolStore();

  // Create task for user-a (even if model attempts to pass malicious user_id: 'user-b')
  const created = await executeLiveVoiceTool({
    authenticatedUserId: 'user-a',
    toolName: 'create_task',
    rawArgs: {
      user_id: 'user-b',
      name: 'Revise Dynamic Programming',
      priority: 'MOST_IMP',
      estimated_minutes: 60,
      preferred_start_time: '17:00',
    },
    store,
  });
  assert.equal(created.ok, true);
  assert.equal(created.mutatedWorkspace, true);

  // Cross-user isolation: user-b sees 0 tasks
  const userBList = await executeLiveVoiceTool({
    authenticatedUserId: 'user-b',
    toolName: 'list_tasks',
    rawArgs: {},
    store,
  });
  assert.equal(userBList.ok, true);
  assert.equal((userBList.data as { total: number }).total, 0);

  // user-b cannot delete user-a's task even with confirmed: true
  const crossDelete = await executeLiveVoiceTool({
    authenticatedUserId: 'user-b',
    toolName: 'delete_task',
    rawArgs: { task_name: 'Dynamic Programming', confirmed: true },
    store,
  });
  assert.equal(crossDelete.ok, false);

  // Destructive confirmation gate for user-a
  const unconfirmedDelete = await executeLiveVoiceTool({
    authenticatedUserId: 'user-a',
    toolName: 'delete_task',
    rawArgs: { task_name: 'Dynamic Programming' },
    store,
  });
  assert.equal(unconfirmedDelete.ok, false);
  assert.equal(unconfirmedDelete.requiresConfirmation, true);

  // Reschedule & complete
  const rescheduled = await executeLiveVoiceTool({
    authenticatedUserId: 'user-a',
    toolName: 'reschedule_task',
    rawArgs: { task_name: 'Dynamic Programming', new_start_time: '19:30' },
    store,
  });
  assert.equal(rescheduled.ok, true);

  const completed = await executeLiveVoiceTool({
    authenticatedUserId: 'user-a',
    toolName: 'complete_task',
    rawArgs: { task_name: 'Dynamic Programming', actual_minutes: 55 },
    store,
  });
  assert.equal(completed.ok, true);

  // Confirmed delete succeeds
  const confirmedDelete = await executeLiveVoiceTool({
    authenticatedUserId: 'user-a',
    toolName: 'delete_task',
    rawArgs: { task_name: 'Dynamic Programming', confirmed: true },
    store,
  });
  assert.equal(confirmedDelete.ok, true);
  assert.equal(confirmedDelete.mutatedWorkspace, true);
});

test('timetable, reminder, learning, and summary tools operate end-to-end', async () => {
  const store = createInMemoryToolStore();

  const sched = await executeLiveVoiceTool({
    authenticatedUserId: 'user-a',
    toolName: 'create_schedule_item',
    rawArgs: { title: 'Morning DSA Block', start_time: '08:00', duration_minutes: 90, date: '2026-11-30' },
    store,
  });
  assert.equal(sched.ok, true);

  const avail = await executeLiveVoiceTool({
    authenticatedUserId: 'user-a',
    toolName: 'get_available_time',
    rawArgs: { date: '2026-11-30', min_minutes: 30 },
    store,
  });
  assert.equal(avail.ok, true);
  assert.ok((avail.data as { totalFreeMinutes: number }).totalFreeMinutes > 500);

  const rem = await executeLiveVoiceTool({
    authenticatedUserId: 'user-a',
    toolName: 'create_reminder',
    rawArgs: { label: 'Drink water', time_of_day: '15:00', category: 'water' },
    store,
  });
  assert.equal(rem.ok, true);

  const cancelBlocked = await executeLiveVoiceTool({
    authenticatedUserId: 'user-a',
    toolName: 'cancel_reminder',
    rawArgs: { label_match: 'Drink water' },
    store,
  });
  assert.equal(cancelBlocked.ok, false);
  assert.equal(cancelBlocked.requiresConfirmation, true);

  const note = await executeLiveVoiceTool({
    authenticatedUserId: 'user-a',
    toolName: 'save_learning_note',
    rawArgs: {
      title: 'DP State Transition',
      content: 'Identify overlapping subproblems and optimal substructure before coding tabulation.',
      topic_title: 'Dynamic Programming',
    },
    store,
  });
  assert.equal(note.ok, true);

  const rev = await executeLiveVoiceTool({
    authenticatedUserId: 'user-a',
    toolName: 'schedule_revision',
    rawArgs: { topic_title: 'Dynamic Programming', days_from_now: 2 },
    store,
  });
  assert.equal(rev.ok, true);

  const summary = await executeLiveVoiceTool({
    authenticatedUserId: 'user-a',
    toolName: 'get_daily_summary',
    rawArgs: {},
    store,
  });
  assert.equal(summary.ok, true);
});

test('LiveVoiceSessionManager enforces single-use tickets, user binding, rate limits, and single active session', () => {
  let fakeNow = 1_700_000_000_000;
  const mgr = new LiveVoiceSessionManager({
    ticketTtlMs: 30_000,
    rateLimitMax: 2,
    rateLimitWindowMs: 60_000,
    nowFn: () => fakeNow,
  });

  const minted1 = mgr.mintTicket({ userId: 'u1', displayName: 'Adi', voiceName: 'Kore', language: 'hi-IN' });
  assert.equal(minted1.ok, true);
  if (!minted1.ok) return;

  // Wrong user cannot consume ticket (and ticket is burned immediately)
  assert.equal(mgr.consumeTicket(minted1.ticket.ticket, 'u2'), null);
  // Replay by real user also fails because ticket was burned
  assert.equal(mgr.consumeTicket(minted1.ticket.ticket, 'u1'), null);

  // Second ticket succeeds and can be consumed once by u1
  const minted2 = mgr.mintTicket({ userId: 'u1', displayName: 'Adi' });
  assert.equal(minted2.ok, true);
  if (!minted2.ok) return;
  const consumed = mgr.consumeTicket(minted2.ticket.ticket, 'u1');
  assert.ok(consumed);
  assert.equal(consumed.voiceName, 'Zephyr');

  // Third ticket within window is rate-limited
  const minted3 = mgr.mintTicket({ userId: 'u1', displayName: 'Adi' });
  assert.equal(minted3.ok, false);

  // Active session replacement closes prior session
  let closedOld = false;
  mgr.registerActiveSession({
    sessionId: 's1',
    userId: 'u1',
    startedAt: fakeNow,
    close: () => {
      closedOld = true;
    },
  });
  mgr.registerActiveSession({
    sessionId: 's2',
    userId: 'u1',
    startedAt: fakeNow + 1000,
    close: () => {},
  });
  assert.equal(closedOld, true);
  assert.equal(mgr.getActiveSessionCount(), 1);

  // System instruction includes Tcmd.A product branding, Sonal identity, and opening greeting
  const prompt = buildSonalLiveSystemInstruction({
    displayName: 'Adi',
    studentGoal: 'GATE CS',
    language: 'en-IN',
    wakeUpTime: '06:00',
    sleepTime: '23:00',
    preferredStudyStart: '07:00',
    preferredStudyEnd: '21:00',
    pendingTasksCount: 2,
    overdueTasksCount: 0,
    topPendingTasks: [],
    todayScheduleCount: 4,
    memories: ['Prefers morning math sessions'],
    currentTimeLabel: 'Monday 09:00',
  });
  assert.ok(prompt.includes('Tcmd.A'));
  assert.ok(prompt.includes('Sonal'));
  assert.ok(prompt.includes(SONAL_OPENING_GREETING));
});
