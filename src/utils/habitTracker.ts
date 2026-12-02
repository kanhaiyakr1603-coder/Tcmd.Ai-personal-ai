import type { HabitRecord } from '../types/sonal.ts';

const DAY_NAMES_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const MONTH_NAMES_SHORT = [
  'Jan',
  'Feb',
  'Mar',
  'Apr',
  'May',
  'Jun',
  'Jul',
  'Aug',
  'Sep',
  'Oct',
  'Nov',
  'Dec',
] as const;

export interface ParsedDateKey {
  year: number;
  month: number; // 1..12
  day: number; // 1..31
  dayOfWeek: number; // 0 = Sun .. 6 = Sat
}

export interface HabitStreakStats {
  currentStreak: number;
  longestStreak: number;
  completionRate30d: number;
  scheduledLast30d: number;
  completedLast30d: number;
  completedToday: boolean;
  scheduledToday: boolean;
  totalCompletions: number;
}

export interface DailyHabitTrendPoint {
  dateKey: string;
  shortDate: string;
  weekday: string;
  completedCount: number;
  scheduledCount: number;
  completionPct: number;
  isToday: boolean;
  isScheduled: boolean;
}

export interface HabitDashboardSummary {
  activeHabitCount: number;
  dueTodayCount: number;
  completedTodayCount: number;
  todayRatePct: number;
  bestActiveStreak: number;
  bestActiveHabitName: string | null;
  longestEverStreak: number;
  overall30dRatePct: number;
  totalCheckIns: number;
}

/**
 * Formats a Date in local calendar time as YYYY-MM-DD.
 */
export function toDateKey(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/**
 * Parses a YYYY-MM-DD key using UTC calendar math so DST transitions never shift days.
 */
export function parseDateKey(dateKey: string): ParsedDateKey {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateKey);
  if (!match) {
    const fallback = new Date();
    return {
      year: fallback.getFullYear(),
      month: fallback.getMonth() + 1,
      day: fallback.getDate(),
      dayOfWeek: fallback.getDay(),
    };
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const utcDate = new Date(Date.UTC(year, month - 1, day));
  return {
    year: utcDate.getUTCFullYear(),
    month: utcDate.getUTCMonth() + 1,
    day: utcDate.getUTCDate(),
    dayOfWeek: utcDate.getUTCDay(),
  };
}

/**
 * Shifts a YYYY-MM-DD key by deltaDays (positive or negative) using pure UTC date arithmetic.
 */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const { year, month, day } = parseDateKey(dateKey);
  const shifted = new Date(Date.UTC(year, month - 1, day + deltaDays));
  const y = shifted.getUTCFullYear();
  const m = String(shifted.getUTCMonth() + 1).padStart(2, '0');
  const d = String(shifted.getUTCDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Returns the trailing `days` date keys in ascending chronological order ending on `referenceDateKey`.
 */
export function getRecentDateKeys(days: number, referenceDateKey: string = toDateKey()): string[] {
  const safeDays = Math.max(1, Math.floor(days));
  const keys: string[] = [];
  for (let offset = safeDays - 1; offset >= 0; offset -= 1) {
    keys.push(shiftDateKey(referenceDateKey, -offset));
  }
  return keys;
}

export function formatShortDateLabel(dateKey: string): string {
  const { month, day } = parseDateKey(dateKey);
  return `${MONTH_NAMES_SHORT[month - 1]} ${day}`;
}

export function formatWeekdayShort(dateKey: string): string {
  const { dayOfWeek } = parseDateKey(dateKey);
  return DAY_NAMES_SHORT[dayOfWeek];
}

export function normalizeCompletedDates(dates: string[]): string[] {
  const valid = new Set<string>();
  for (const d of dates) {
    if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)) {
      valid.add(d);
    }
  }
  return Array.from(valid).sort();
}

export function isHabitScheduledOnDate(
  habit: Pick<HabitRecord, 'recurrence' | 'customDays'>,
  dateKey: string
): boolean {
  const { dayOfWeek } = parseDateKey(dateKey);
  switch (habit.recurrence) {
    case 'daily':
      return true;
    case 'weekdays':
      return dayOfWeek >= 1 && dayOfWeek <= 5;
    case 'weekends':
      return dayOfWeek === 0 || dayOfWeek === 6;
    case 'custom': {
      const days = Array.isArray(habit.customDays) ? habit.customDays : [];
      if (days.length === 0) return true;
      return days.includes(dayOfWeek);
    }
    default:
      return true;
  }
}

export function formatRecurrenceLabel(habit: Pick<HabitRecord, 'recurrence' | 'customDays'>): string {
  switch (habit.recurrence) {
    case 'daily':
      return 'Every day';
    case 'weekdays':
      return 'Weekdays (Mon–Fri)';
    case 'weekends':
      return 'Weekends (Sat–Sun)';
    case 'custom': {
      const uniqueDays = Array.from(
        new Set((habit.customDays || []).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))
      );
      if (uniqueDays.length === 0 || uniqueDays.length === 7) return 'Every day';
      // Sort Monday..Sunday for clear weekly display
      const order = [1, 2, 3, 4, 5, 6, 0];
      uniqueDays.sort((a, b) => order.indexOf(a) - order.indexOf(b));
      return uniqueDays.map((d) => DAY_NAMES_SHORT[d]).join(' · ');
    }
    default:
      return 'Every day';
  }
}

/**
 * Calculates recurrence-aware current streak, longest streak, and 30-day completion rate.
 * - Non-scheduled days (e.g. Saturday/Sunday for a weekdays habit) do not break a streak.
 * - If today is scheduled and not yet completed, the streak stays active based on yesterday's chain.
 */
export function calculateHabitStreak(
  habit: HabitRecord,
  referenceDateKey: string = toDateKey()
): HabitStreakStats {
  const completedDates = normalizeCompletedDates(habit.completedDates || []);
  const completedSet = new Set(completedDates);
  const completedToday = completedSet.has(referenceDateKey);
  const scheduledToday = isHabitScheduledOnDate(habit, referenceDateKey);

  // 1. Current streak: walk backward up to 730 days
  let currentStreak = 0;
  let cursor = referenceDateKey;
  if (!completedToday) {
    // Allow today to remain uncompleted without breaking an active streak from yesterday
    cursor = shiftDateKey(referenceDateKey, -1);
  }

  for (let i = 0; i < 730; i += 1) {
    const done = completedSet.has(cursor);
    const scheduled = isHabitScheduledOnDate(habit, cursor);
    if (done) {
      currentStreak += 1;
    } else if (scheduled) {
      break;
    }
    cursor = shiftDateKey(cursor, -1);
  }

  // 2. Longest streak: walk forward from earliest completion up to referenceDateKey
  let longestStreak = 0;
  if (completedDates.length > 0) {
    const earliest = completedDates[0];
    const latest = completedDates[completedDates.length - 1] > referenceDateKey
      ? completedDates[completedDates.length - 1]
      : referenceDateKey;

    let running = 0;
    let scan = earliest;
    // Guard upper bound at 1825 days (5 years)
    for (let i = 0; i < 1825; i += 1) {
      const done = completedSet.has(scan);
      const scheduled = isHabitScheduledOnDate(habit, scan);
      if (done) {
        running += 1;
        if (running > longestStreak) longestStreak = running;
      } else if (scheduled) {
        running = 0;
      }
      if (scan === latest) break;
      scan = shiftDateKey(scan, 1);
    }
  }

  // 3. Trailing 30-day completion rate (respecting recurrence schedule)
  const last30Keys = getRecentDateKeys(30, referenceDateKey);
  let scheduledLast30d = 0;
  let completedLast30d = 0;
  for (const key of last30Keys) {
    const scheduled = isHabitScheduledOnDate(habit, key);
    const done = completedSet.has(key);
    if (scheduled) {
      scheduledLast30d += 1;
      if (done) completedLast30d += 1;
    } else if (done) {
      // Bonus off-day completions still count in totalCompletions, not inflating denominator
    }
  }

  const completionRate30d =
    scheduledLast30d > 0 ? Math.min(100, Math.round((completedLast30d / scheduledLast30d) * 100)) : 0;

  return {
    currentStreak,
    longestStreak: Math.max(longestStreak, currentStreak),
    completionRate30d,
    scheduledLast30d,
    completedLast30d,
    completedToday,
    scheduledToday,
    totalCompletions: completedDates.length,
  };
}

/**
 * Immutably toggles completion of a habit on a specific YYYY-MM-DD date key.
 */
export function toggleHabitCompletion(
  habit: HabitRecord,
  dateKey: string,
  nowIso: string = new Date().toISOString()
): HabitRecord {
  const existing = normalizeCompletedDates(habit.completedDates || []);
  const set = new Set(existing);
  if (set.has(dateKey)) {
    set.delete(dateKey);
  } else {
    set.add(dateKey);
  }
  return {
    ...habit,
    completedDates: Array.from(set).sort(),
    updatedAt: nowIso,
  };
}

/**
 * Builds daily habit completion trend points over the trailing N days.
 * Works both for an aggregate view (all active habits) and a single selected habit.
 */
export function buildDailyHabitTrend(
  habits: HabitRecord[],
  days: number,
  referenceDateKey: string = toDateKey(),
  filterHabitId?: string | null
): DailyHabitTrendPoint[] {
  const active = habits.filter((h) => !h.archived && (!filterHabitId || h.id === filterHabitId));
  const dateKeys = getRecentDateKeys(days, referenceDateKey);

  return dateKeys.map((dateKey) => {
    let scheduledCount = 0;
    let completedCount = 0;
    let bonusCount = 0;

    for (const habit of active) {
      const scheduled = isHabitScheduledOnDate(habit, dateKey);
      const done = habit.completedDates.includes(dateKey);
      if (scheduled) {
        scheduledCount += 1;
        if (done) completedCount += 1;
      } else if (done) {
        bonusCount += 1;
      }
    }

    const effectiveCompleted = scheduledCount > 0 ? completedCount : bonusCount;
    const completionPct =
      scheduledCount > 0
        ? Math.min(100, Math.round((completedCount / scheduledCount) * 100))
        : bonusCount > 0
          ? 100
          : 0;

    return {
      dateKey,
      shortDate: formatShortDateLabel(dateKey),
      weekday: formatWeekdayShort(dateKey),
      completedCount: effectiveCompleted,
      scheduledCount,
      completionPct,
      isToday: dateKey === referenceDateKey,
      isScheduled: scheduledCount > 0,
    };
  });
}

/**
 * Computes headline KPIs across all active recurring habits.
 */
export function computeHabitDashboardSummary(
  habits: HabitRecord[],
  referenceDateKey: string = toDateKey()
): HabitDashboardSummary {
  const active = habits.filter((h) => !h.archived);
  if (active.length === 0) {
    return {
      activeHabitCount: 0,
      dueTodayCount: 0,
      completedTodayCount: 0,
      todayRatePct: 0,
      bestActiveStreak: 0,
      bestActiveHabitName: null,
      longestEverStreak: 0,
      overall30dRatePct: 0,
      totalCheckIns: 0,
    };
  }

  let dueTodayCount = 0;
  let completedTodayCount = 0;
  let bestActiveStreak = 0;
  let bestActiveHabitName: string | null = null;
  let longestEverStreak = 0;
  let scheduled30Total = 0;
  let completed30Total = 0;
  let totalCheckIns = 0;

  for (const habit of active) {
    const stats = calculateHabitStreak(habit, referenceDateKey);
    if (stats.scheduledToday) {
      dueTodayCount += 1;
      if (stats.completedToday) completedTodayCount += 1;
    }
    if (stats.currentStreak > bestActiveStreak) {
      bestActiveStreak = stats.currentStreak;
      bestActiveHabitName = habit.name;
    }
    if (stats.longestStreak > longestEverStreak) {
      longestEverStreak = stats.longestStreak;
    }
    scheduled30Total += stats.scheduledLast30d;
    completed30Total += stats.completedLast30d;
    totalCheckIns += stats.totalCompletions;
  }

  const todayRatePct =
    dueTodayCount > 0 ? Math.round((completedTodayCount / dueTodayCount) * 100) : 0;
  const overall30dRatePct =
    scheduled30Total > 0 ? Math.round((completed30Total / scheduled30Total) * 100) : 0;

  return {
    activeHabitCount: active.length,
    dueTodayCount,
    completedTodayCount,
    todayRatePct,
    bestActiveStreak,
    bestActiveHabitName,
    longestEverStreak,
    overall30dRatePct,
    totalCheckIns,
  };
}
