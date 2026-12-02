import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Flame,
  Pencil,
  Plus,
  Repeat,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useSonal } from '../context/SonalContext';
import type {
  HabitCategory,
  HabitColor,
  HabitRecord,
  HabitRecurrence,
} from '../types/sonal';
import {
  buildDailyHabitTrend,
  calculateHabitStreak,
  computeHabitDashboardSummary,
  formatRecurrenceLabel,
  formatShortDateLabel,
  formatWeekdayShort,
  getRecentDateKeys,
  isHabitScheduledOnDate,
  toDateKey,
  type DailyHabitTrendPoint,
} from '../utils/habitTracker';

const HABIT_CATEGORIES: HabitCategory[] = [
  'Study',
  'Coding',
  'Health',
  'Mindfulness',
  'Productivity',
];

const RECURRENCE_OPTIONS: Array<{ value: HabitRecurrence; label: string }> = [
  { value: 'daily', label: 'Daily' },
  { value: 'weekdays', label: 'Weekdays' },
  { value: 'weekends', label: 'Weekends' },
  { value: 'custom', label: 'Custom days' },
];

const CUSTOM_WEEKDAY_CHOICES: Array<{ dayIndex: number; short: string; full: string }> = [
  { dayIndex: 1, short: 'Mon', full: 'Monday' },
  { dayIndex: 2, short: 'Tue', full: 'Tuesday' },
  { dayIndex: 3, short: 'Wed', full: 'Wednesday' },
  { dayIndex: 4, short: 'Thu', full: 'Thursday' },
  { dayIndex: 5, short: 'Fri', full: 'Friday' },
  { dayIndex: 6, short: 'Sat', full: 'Saturday' },
  { dayIndex: 0, short: 'Sun', full: 'Sunday' },
];

const COLOR_OPTIONS: Array<{
  id: HabitColor;
  label: string;
  swatchClass: string;
  barClass: string;
  checkActiveClass: string;
}> = [
  {
    id: 'navy',
    label: 'Slate Blue',
    swatchClass: 'bg-blue-700',
    barClass: 'bg-blue-600 dark:bg-blue-500',
    checkActiveClass: 'bg-blue-600 border-blue-600 text-white',
  },
  {
    id: 'emerald',
    label: 'Emerald',
    swatchClass: 'bg-emerald-600',
    barClass: 'bg-emerald-600 dark:bg-emerald-500',
    checkActiveClass: 'bg-emerald-600 border-emerald-600 text-white',
  },
  {
    id: 'indigo',
    label: 'Indigo',
    swatchClass: 'bg-indigo-600',
    barClass: 'bg-indigo-600 dark:bg-indigo-500',
    checkActiveClass: 'bg-indigo-600 border-indigo-600 text-white',
  },
  {
    id: 'amber',
    label: 'Amber',
    swatchClass: 'bg-amber-600',
    barClass: 'bg-amber-500 dark:bg-amber-400',
    checkActiveClass: 'bg-amber-600 border-amber-600 text-white',
  },
  {
    id: 'rose',
    label: 'Rose',
    swatchClass: 'bg-rose-600',
    barClass: 'bg-rose-600 dark:bg-rose-500',
    checkActiveClass: 'bg-rose-600 border-rose-600 text-white',
  },
];

function getColorMeta(color: HabitColor) {
  return COLOR_OPTIONS.find((c) => c.id === color) || COLOR_OPTIONS[0];
}

function getHeatmapCellClass(point: DailyHabitTrendPoint): string {
  if (!point.isScheduled && point.completedCount === 0) {
    return 'bg-slate-100/70 dark:bg-slate-800/40 border-slate-200/70 dark:border-slate-800/70';
  }
  if (point.completedCount === 0) {
    return 'bg-slate-100 dark:bg-slate-800/80 border-slate-200 dark:border-slate-700/80';
  }
  if (point.completionPct >= 100) {
    return 'bg-emerald-600 dark:bg-emerald-500 border-emerald-700 dark:border-emerald-400';
  }
  if (point.completionPct >= 65) {
    return 'bg-emerald-400 dark:bg-emerald-600 border-emerald-500 dark:border-emerald-500';
  }
  return 'bg-emerald-200 dark:bg-emerald-900/90 border-emerald-300 dark:border-emerald-700';
}

interface HabitFormState {
  name: string;
  description: string;
  category: HabitCategory;
  recurrence: HabitRecurrence;
  customDays: number[];
  targetTime: string;
  color: HabitColor;
}

const DEFAULT_FORM: HabitFormState = {
  name: '',
  description: '',
  category: 'Study',
  recurrence: 'daily',
  customDays: [1, 3, 5],
  targetTime: '07:30',
  color: 'emerald',
};

type HabitFilter = 'all' | 'due_today' | HabitCategory;
type HeatmapWindow = 30 | 60 | 90;

export const HabitTrackerModule: React.FC = () => {
  const { state, addHabit, updateHabit, deleteHabit, toggleHabitDate } = useSonal();
  const habits = useMemo(() => (state.habits || []).filter((h) => !h.archived), [state.habits]);

  const todayKey = useMemo(() => toDateKey(new Date()), []);
  const recent7Keys = useMemo(() => getRecentDateKeys(7, todayKey), [todayKey]);

  const [filter, setFilter] = useState<HabitFilter>('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editingHabitId, setEditingHabitId] = useState<string | null>(null);
  const [form, setForm] = useState<HabitFormState>(DEFAULT_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [heatmapScope, setHeatmapScope] = useState<string>('all');
  const [heatmapWindow, setHeatmapWindow] = useState<HeatmapWindow>(60);
  const [inspectedDateKey, setInspectedDateKey] = useState<string>(todayKey);

  const summary = useMemo(
    () => computeHabitDashboardSummary(habits, todayKey),
    [habits, todayKey]
  );

  const habitStatsMap = useMemo(() => {
    const map = new Map<string, ReturnType<typeof calculateHabitStreak>>();
    for (const h of habits) {
      map.set(h.id, calculateHabitStreak(h, todayKey));
    }
    return map;
  }, [habits, todayKey]);

  const filteredHabits = useMemo(() => {
    return habits.filter((h) => {
      if (filter === 'all') return true;
      if (filter === 'due_today') return isHabitScheduledOnDate(h, todayKey);
      return h.category === filter;
    });
  }, [filter, habits, todayKey]);

  const resolvedScopeId = useMemo(() => {
    if (heatmapScope === 'all') return null;
    return habits.some((h) => h.id === heatmapScope) ? heatmapScope : null;
  }, [habits, heatmapScope]);

  const heatmapSeries = useMemo(
    () => buildDailyHabitTrend(habits, heatmapWindow, todayKey, resolvedScopeId),
    [habits, heatmapWindow, resolvedScopeId, todayKey]
  );

  const trend14Series = useMemo(
    () => buildDailyHabitTrend(habits, 14, todayKey, resolvedScopeId),
    [habits, resolvedScopeId, todayKey]
  );

  // Organize heatmap points into Sunday-to-Saturday weekly columns for scannable calendar reading
  const heatmapWeeks = useMemo(() => {
    if (heatmapSeries.length === 0) return [];
    const firstDate = heatmapSeries[0].dateKey;
    const firstDow = new Date(`${firstDate}T00:00:00Z`).getUTCDay(); // 0=Sun..6=Sat
    const padded: Array<DailyHabitTrendPoint | null> = [
      ...Array.from({ length: firstDow }, () => null),
      ...heatmapSeries,
    ];
    const weeks: Array<Array<DailyHabitTrendPoint | null>> = [];
    for (let i = 0; i < padded.length; i += 7) {
      const slice = padded.slice(i, i + 7);
      while (slice.length < 7) slice.push(null);
      weeks.push(slice);
    }
    return weeks;
  }, [heatmapSeries]);

  const inspectedPoint = useMemo(() => {
    return (
      heatmapSeries.find((p) => p.dateKey === inspectedDateKey) ||
      heatmapSeries[heatmapSeries.length - 1] ||
      null
    );
  }, [heatmapSeries, inspectedDateKey]);

  const heatmapSummary = useMemo(() => {
    let scheduledDays = 0;
    let completedScheduled = 0;
    let perfectDays = 0;
    for (const pt of heatmapSeries) {
      if (pt.scheduledCount > 0) {
        scheduledDays += pt.scheduledCount;
        completedScheduled += pt.completedCount;
        if (pt.completionPct >= 100) perfectDays += 1;
      }
    }
    const ratePct =
      scheduledDays > 0 ? Math.min(100, Math.round((completedScheduled / scheduledDays) * 100)) : 0;
    return { scheduledDays, completedScheduled, perfectDays, ratePct };
  }, [heatmapSeries]);

  const maxStreakAcrossHabits = useMemo(() => {
    let maxVal = 1;
    for (const st of habitStatsMap.values()) {
      if (st.longestStreak > maxVal) maxVal = st.longestStreak;
    }
    return maxVal;
  }, [habitStatsMap]);

  const openCreateForm = () => {
    setEditingHabitId(null);
    setForm(DEFAULT_FORM);
    setFormError(null);
    setFormOpen(true);
  };

  const openEditForm = (habit: HabitRecord) => {
    setEditingHabitId(habit.id);
    setForm({
      name: habit.name,
      description: habit.description || '',
      category: habit.category,
      recurrence: habit.recurrence,
      customDays: habit.customDays && habit.customDays.length > 0 ? [...habit.customDays] : [1, 3, 5],
      targetTime: habit.targetTime || '07:30',
      color: habit.color || 'emerald',
    });
    setFormError(null);
    setFormOpen(true);
  };

  const handleToggleCustomDay = (dayIndex: number) => {
    setForm((prev) => {
      const exists = prev.customDays.includes(dayIndex);
      if (exists && prev.customDays.length === 1) {
        return prev; // Always keep at least one active day
      }
      return {
        ...prev,
        customDays: exists
          ? prev.customDays.filter((d) => d !== dayIndex)
          : [...prev.customDays, dayIndex],
      };
    });
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = form.name.trim();
    if (!trimmed) {
      setFormError('Please enter a habit title.');
      return;
    }
    if (form.recurrence === 'custom' && form.customDays.length === 0) {
      setFormError('Select at least one day of the week for a custom recurrence.');
      return;
    }

    if (editingHabitId) {
      updateHabit(editingHabitId, {
        name: trimmed,
        description: form.description.trim() || undefined,
        category: form.category,
        recurrence: form.recurrence,
        customDays: form.recurrence === 'custom' ? form.customDays : undefined,
        targetTime: form.targetTime || undefined,
        color: form.color,
      });
    } else {
      addHabit({
        name: trimmed,
        description: form.description.trim() || undefined,
        category: form.category,
        recurrence: form.recurrence,
        customDays: form.recurrence === 'custom' ? form.customDays : undefined,
        targetTime: form.targetTime || undefined,
        color: form.color,
      });
    }

    setFormOpen(false);
    setEditingHabitId(null);
    setForm(DEFAULT_FORM);
    setFormError(null);
  };

  const selectedScopeLabel = useMemo(() => {
    if (!resolvedScopeId) return 'All Recurring Habits';
    return habits.find((h) => h.id === resolvedScopeId)?.name || 'All Recurring Habits';
  }, [habits, resolvedScopeId]);

  return (
    <div className="space-y-6" data-testid="habit-tracker-module">
      {/* Unboxed KPI Strip — single-elevation hairline-divided metrics */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 divide-x divide-slate-100 dark:divide-slate-800">
          <div className="p-5 space-y-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Due Today</p>
            <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {summary.completedTodayCount}
              <span className="text-slate-400 dark:text-slate-500 text-lg font-medium">
                /{summary.dueTodayCount}
              </span>
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {summary.dueTodayCount > 0
                ? `${summary.todayRatePct}% completed today`
                : 'No habits scheduled today'}
            </p>
          </div>

          <div className="p-5 space-y-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Active Best Streak</p>
            <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white flex items-center gap-1.5">
              <Flame className="w-5 h-5 text-amber-500 shrink-0" />
              <span>{summary.bestActiveStreak}d</span>
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {summary.bestActiveHabitName || 'Check in to start a streak'}
            </p>
          </div>

          <div className="p-5 space-y-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">30-Day Consistency</p>
            <p className="font-mono text-2xl font-bold tabular-nums text-emerald-600 dark:text-emerald-400">
              {summary.overall30dRatePct}%
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              Across {summary.activeHabitCount} active habit{summary.activeHabitCount === 1 ? '' : 's'}
            </p>
          </div>

          <div className="p-5 space-y-1">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">All-Time Record</p>
            <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
              {summary.longestEverStreak}d
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {summary.totalCheckIns} total check-ins logged
            </p>
          </div>
        </div>
      </section>

      {/* Recurring Habits Checklist & 7-Day Interactive Strip */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
          <div>
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Daily Recurring Habits
            </h3>
            <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 mt-0.5">
              Define recurring commitments and tap any day in the trailing 7-day strip to log completion.
            </p>
          </div>
          <button
            type="button"
            onClick={() => (formOpen && !editingHabitId ? setFormOpen(false) : openCreateForm())}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            {formOpen && !editingHabitId ? (
              <>
                <X className="w-4 h-4" />
                <span>Close Form</span>
              </>
            ) : (
              <>
                <Plus className="w-4 h-4" />
                <span>New Habit</span>
              </>
            )}
          </button>
        </div>

        {/* Inline Create / Edit Recurring Habit Form */}
        {formOpen && (
          <form
            onSubmit={handleSubmitForm}
            className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950/60 p-5 space-y-4"
            aria-label={editingHabitId ? 'Edit recurring habit' : 'Create recurring habit'}
          >
            <div className="flex items-center justify-between gap-3">
              <h4 className="font-display text-sm font-bold text-slate-900 dark:text-white">
                {editingHabitId ? 'Edit Recurring Habit' : 'Define a New Recurring Habit'}
              </h4>
              <button
                type="button"
                onClick={() => {
                  setFormOpen(false);
                  setEditingHabitId(null);
                  setFormError(null);
                }}
                aria-label="Cancel habit form"
                className="text-slate-500 hover:text-slate-900 dark:hover:text-white p-1 rounded-lg"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Habit Name
                </span>
                <input
                  type="text"
                  value={form.name}
                  onChange={(e) => {
                    setForm((prev) => ({ ...prev, name: e.target.value }));
                    if (formError) setFormError(null);
                  }}
                  placeholder="e.g., Read 15 pages of ML research"
                  maxLength={80}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Short Cue / Note (optional)
                </span>
                <input
                  type="text"
                  value={form.description}
                  onChange={(e) => setForm((prev) => ({ ...prev, description: e.target.value }))}
                  placeholder="e.g., Right after breakfast before opening social apps"
                  maxLength={140}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-500/40"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Category
                </span>
                <select
                  value={form.category}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, category: e.target.value as HabitCategory }))
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  {HABIT_CATEGORIES.map((cat) => (
                    <option key={cat} value={cat}>
                      {cat}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Recurrence Cadence
                </span>
                <select
                  value={form.recurrence}
                  onChange={(e) =>
                    setForm((prev) => ({
                      ...prev,
                      recurrence: e.target.value as HabitRecurrence,
                    }))
                  }
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  {RECURRENCE_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block space-y-1">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Preferred Time
                </span>
                <input
                  type="time"
                  value={form.targetTime}
                  onChange={(e) => setForm((prev) => ({ ...prev, targetTime: e.target.value }))}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </label>
            </div>

            {form.recurrence === 'custom' && (
              <div className="space-y-1.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300 block">
                  Active Days of Week
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  {CUSTOM_WEEKDAY_CHOICES.map((d) => {
                    const selected = form.customDays.includes(d.dayIndex);
                    return (
                      <button
                        key={d.dayIndex}
                        type="button"
                        onClick={() => handleToggleCustomDay(d.dayIndex)}
                        aria-pressed={selected}
                        aria-label={`Toggle ${d.full}`}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold border transition-colors ${
                          selected
                            ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900 border-slate-900 dark:border-white'
                            : 'bg-white dark:bg-slate-900 text-slate-600 dark:text-slate-400 border-slate-200 dark:border-slate-700 hover:border-slate-400'
                        }`}
                      >
                        {d.short}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pt-2 border-t border-slate-200/80 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300">
                  Accent
                </span>
                <div className="flex items-center gap-2">
                  {COLOR_OPTIONS.map((col) => (
                    <button
                      key={col.id}
                      type="button"
                      onClick={() => setForm((prev) => ({ ...prev, color: col.id }))}
                      aria-label={`Accent color ${col.label}`}
                      aria-pressed={form.color === col.id}
                      className={`w-6 h-6 rounded-full ${col.swatchClass} transition-transform ${
                        form.color === col.id
                          ? 'ring-2 ring-offset-2 ring-slate-900 dark:ring-white dark:ring-offset-slate-950 scale-105'
                          : 'opacity-70 hover:opacity-100'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setFormOpen(false);
                    setEditingHabitId(null);
                    setFormError(null);
                  }}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-4 py-2 rounded-lg bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white text-xs font-semibold transition-colors whitespace-nowrap"
                >
                  {editingHabitId ? 'Save Changes' : 'Save Habit'}
                </button>
              </div>
            </div>

            {formError && (
              <p className="text-xs font-medium text-rose-600 dark:text-rose-400" role="alert">
                {formError}
              </p>
            )}
          </form>
        )}

        {/* Filter Bar */}
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
          {(
            [
              ['all', `All (${habits.length})`],
              ['due_today', `Due Today (${summary.dueTodayCount})`],
              ...HABIT_CATEGORIES.map((c) => [c, c] as [HabitFilter, string]),
            ] as Array<[HabitFilter, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setFilter(id)}
              aria-pressed={filter === id}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                filter === id
                  ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-900'
                  : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {/* Habit Rows */}
        {filteredHabits.length === 0 ? (
          <div className="py-10 text-center space-y-3 border-t border-slate-100 dark:border-slate-800">
            <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
              {habits.length === 0
                ? 'No recurring habits defined yet.'
                : 'No habits match this filter.'}
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
              {habits.length === 0
                ? 'Create your first daily or custom-day habit to start tracking streaks and consistency over time.'
                : 'Switch back to All habits or add a new recurring habit in this category.'}
            </p>
            <div className="pt-1 flex items-center justify-center gap-2">
              {habits.length > 0 && filter !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFilter('all')}
                  className="px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  Show All Habits
                </button>
              )}
              <button
                type="button"
                onClick={openCreateForm}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white text-xs font-semibold"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Create First Habit</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800 border-t border-slate-100 dark:border-slate-800">
            {filteredHabits.map((habit) => {
              const stats = habitStatsMap.get(habit.id)!;
              const colorMeta = getColorMeta(habit.color);
              const isConfirmingDelete = confirmDeleteId === habit.id;

              return (
                <div
                  key={habit.id}
                  data-testid={`habit-row-${habit.id}`}
                  className="py-4 flex flex-col xl:flex-row xl:items-center justify-between gap-4"
                >
                  {/* Left: Today Check-Off + Title + Unboxed Metadata */}
                  <div className="flex items-start gap-3.5 min-w-0 flex-1">
                    <button
                      type="button"
                      onClick={() => toggleHabitDate(habit.id, todayKey)}
                      aria-pressed={stats.completedToday}
                      aria-label={`Toggle "${habit.name}" for today`}
                      className={`mt-0.5 w-8 h-8 rounded-xl border-2 flex items-center justify-center shrink-0 transition-colors ${
                        stats.completedToday
                          ? colorMeta.checkActiveClass
                          : 'border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-950 text-transparent hover:border-slate-500 dark:hover:border-slate-400'
                      }`}
                    >
                      <Check className="w-4 h-4 stroke-[2.75]" />
                    </button>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                        <h4
                          className={`text-sm font-semibold truncate ${
                            stats.completedToday
                              ? 'text-slate-900 dark:text-white'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {habit.name}
                        </h4>
                        <span className="text-xs font-mono tabular-nums text-emerald-700 dark:text-emerald-400 font-semibold">
                          {stats.currentStreak}d streak
                        </span>
                      </div>

                      {habit.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-400 mt-0.5 line-clamp-1">
                          {habit.description}
                        </p>
                      )}

                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 flex flex-wrap items-center gap-x-1.5 gap-y-0.5 tabular-nums">
                        <span className="inline-flex items-center gap-1">
                          <Repeat className="w-3 h-3" />
                          {formatRecurrenceLabel(habit)}
                        </span>
                        {habit.targetTime && (
                          <>
                            <span>·</span>
                            <span className="inline-flex items-center gap-1 font-mono">
                              <Clock className="w-3 h-3" />
                              {habit.targetTime}
                            </span>
                          </>
                        )}
                        <span>·</span>
                        <span>{habit.category}</span>
                        <span>·</span>
                        <span className="font-mono">Best {stats.longestStreak}d</span>
                        <span>·</span>
                        <span className="font-mono">{stats.completionRate30d}% (30d)</span>
                      </p>
                    </div>
                  </div>

                  {/* Right: Interactive 7-Day Check-In Strip + Edit/Delete */}
                  <div className="flex flex-wrap sm:flex-nowrap items-center justify-between sm:justify-end gap-2.5 sm:gap-4 shrink-0 xl:pl-0">
                    <div
                      className="grid grid-cols-7 gap-1 sm:gap-1.5 flex-1 sm:flex-none min-w-0"
                      role="group"
                      aria-label={`Last 7 days for ${habit.name}`}
                    >
                      {recent7Keys.map((dayKey) => {
                        const isDone = habit.completedDates.includes(dayKey);
                        const scheduled = isHabitScheduledOnDate(habit, dayKey);
                        const isToday = dayKey === todayKey;
                        const weekday = formatWeekdayShort(dayKey).slice(0, 2);
                        const dayNum = dayKey.slice(-2);

                        return (
                          <button
                            key={dayKey}
                            type="button"
                            onClick={() => toggleHabitDate(habit.id, dayKey)}
                            aria-pressed={isDone}
                            aria-label={`${habit.name} on ${formatShortDateLabel(dayKey)} (${isDone ? 'completed' : scheduled ? 'not completed' : 'rest day'})`}
                            title={`${formatShortDateLabel(dayKey)} (${formatWeekdayShort(dayKey)}) — ${isDone ? 'Completed' : scheduled ? 'Scheduled' : 'Rest day'}`}
                            className={`sm:w-9 py-1.5 px-1 rounded-lg border text-center transition-colors ${
                              isDone
                                ? 'bg-emerald-600 dark:bg-emerald-500 border-emerald-700 dark:border-emerald-400 text-white'
                                : scheduled
                                  ? isToday
                                    ? 'bg-blue-50/70 dark:bg-blue-950/30 border-blue-400 dark:border-blue-600 text-slate-800 dark:text-slate-100 hover:bg-blue-100/70 dark:hover:bg-blue-900/40'
                                    : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 hover:border-slate-400'
                                  : 'bg-transparent border-dashed border-slate-200 dark:border-slate-800 text-slate-400 dark:text-slate-600 hover:border-slate-400'
                            }`}
                          >
                            <span className="block text-[10px] leading-none font-medium opacity-80">
                              {weekday}
                            </span>
                            <span className="block text-[11px] font-mono tabular-nums font-semibold mt-1 leading-none">
                              {isDone ? '✓' : dayNum}
                            </span>
                          </button>
                        );
                      })}
                    </div>

                    <div className="flex items-center gap-1 shrink-0 ml-auto sm:ml-0">
                      {isConfirmingDelete ? (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              deleteHabit(habit.id);
                              setConfirmDeleteId(null);
                            }}
                            aria-label={`Confirm delete ${habit.name}`}
                            className="px-2.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                          >
                            Delete
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(null)}
                            className="px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs text-slate-600 dark:text-slate-300"
                          >
                            Cancel
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => openEditForm(habit)}
                            aria-label={`Edit ${habit.name}`}
                            className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Pencil className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(habit.id)}
                            aria-label={`Delete ${habit.name}`}
                            className="p-2 rounded-lg text-slate-500 hover:text-rose-600 dark:text-slate-400 dark:hover:text-rose-400 hover:bg-slate-100 dark:hover:bg-slate-800"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Streak & Consistency Analytics Over Time */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        {/* Left: Interactive Multi-Month Completion Heatmap */}
        <section className="xl:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex flex-col gap-3">
              <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
                <div>
                  <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                    Completion Consistency Over Time
                  </h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                    {selectedScopeLabel} · trailing {heatmapWindow} days
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <select
                    aria-label="Filter streak visualization by habit"
                    value={resolvedScopeId || 'all'}
                    onChange={(e) => setHeatmapScope(e.target.value)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 max-w-[200px]"
                  >
                    <option value="all">All Habits Combined</option>
                    {habits.map((h) => (
                      <option key={h.id} value={h.id}>
                        {h.name}
                      </option>
                    ))}
                  </select>

                  <div className="flex items-center p-0.5 bg-slate-100 dark:bg-slate-800 rounded-lg">
                    {([30, 60, 90] as HeatmapWindow[]).map((win) => (
                      <button
                        key={win}
                        type="button"
                        onClick={() => setHeatmapWindow(win)}
                        aria-pressed={heatmapWindow === win}
                        className={`px-2.5 py-1 rounded-md text-xs font-mono tabular-nums font-medium transition-colors ${
                          heatmapWindow === win
                            ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                            : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                        }`}
                      >
                        {win}d
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Compact Unboxed Window Telemetry */}
              <div className="grid grid-cols-3 gap-3 py-2.5 px-3.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-100 dark:border-slate-800 text-xs">
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                    {heatmapWindow}-Day Rate
                  </span>
                  <span className="font-mono font-bold tabular-nums text-sm text-emerald-700 dark:text-emerald-400">
                    {heatmapSummary.ratePct}%
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                    Perfect Days
                  </span>
                  <span className="font-mono font-bold tabular-nums text-sm text-slate-900 dark:text-white">
                    {heatmapSummary.perfectDays}d
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                    Logged / Due
                  </span>
                  <span className="font-mono font-bold tabular-nums text-sm text-slate-900 dark:text-white">
                    {heatmapSummary.completedScheduled}/{heatmapSummary.scheduledDays}
                  </span>
                </div>
              </div>
            </div>

            {/* Heatmap Calendar Matrix */}
            <div className="overflow-x-auto pb-1">
              <div className="inline-flex items-start gap-2.5">
                {/* Weekday Axis */}
                <div
                  className={`grid grid-rows-7 gap-1.5 pt-0.5 text-[10px] font-mono text-slate-400 dark:text-slate-500 select-none shrink-0`}
                >
                  {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                    <span
                      key={d}
                      className={heatmapWindow === 90 ? 'h-4 leading-4' : 'h-5 leading-5'}
                    >
                      {d}
                    </span>
                  ))}
                </div>

                {/* Weekly Columns */}
                <div className="flex items-start gap-1.5">
                  {heatmapWeeks.map((week, wIdx) => (
                    <div key={wIdx} className="grid grid-rows-7 gap-1.5">
                      {week.map((point, dIdx) => {
                        const cellSize = heatmapWindow === 90 ? 'w-4 h-4' : 'w-5 h-5';
                        if (!point) {
                          return <div key={`empty-${wIdx}-${dIdx}`} className={cellSize} />;
                        }
                        const isSelected = inspectedPoint?.dateKey === point.dateKey;
                        return (
                          <button
                            key={point.dateKey}
                            type="button"
                            onMouseEnter={() => setInspectedDateKey(point.dateKey)}
                            onFocus={() => setInspectedDateKey(point.dateKey)}
                            onClick={() => {
                              setInspectedDateKey(point.dateKey);
                              if (resolvedScopeId) {
                                toggleHabitDate(resolvedScopeId, point.dateKey);
                              }
                            }}
                            aria-label={`${point.shortDate} (${point.weekday}): ${point.completedCount} of ${point.scheduledCount} habits completed (${point.completionPct}%)`}
                            className={`${cellSize} rounded-[4px] border transition-transform ${getHeatmapCellClass(point)} ${
                              isSelected
                                ? 'ring-2 ring-slate-900 dark:ring-white ring-offset-1 dark:ring-offset-slate-900 scale-110'
                                : 'hover:scale-110'
                            }`}
                          />
                        );
                      })}
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>

          {/* Non-Color-Only Inspected Day Telemetry + Intensity Legend */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs">
            {inspectedPoint ? (
              <p className="text-slate-700 dark:text-slate-300 tabular-nums">
                <strong className="font-semibold text-slate-900 dark:text-white">
                  {inspectedPoint.shortDate} ({inspectedPoint.weekday})
                </strong>{' '}
                ·{' '}
                {inspectedPoint.scheduledCount > 0 ? (
                  <>
                    <span className="font-mono font-semibold text-emerald-700 dark:text-emerald-400">
                      {inspectedPoint.completedCount}/{inspectedPoint.scheduledCount}
                    </span>{' '}
                    completed ({inspectedPoint.completionPct}%)
                  </>
                ) : (
                  'Rest day (none scheduled)'
                )}
                {resolvedScopeId && (
                  <span className="text-slate-400 dark:text-slate-500"> · click square to toggle</span>
                )}
              </p>
            ) : (
              <span className="text-slate-400">Select a day to inspect completion details</span>
            )}

            <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 shrink-0">
              <span>0%</span>
              <span className="w-3.5 h-3.5 rounded-[3px] border bg-slate-100 dark:bg-slate-800 border-slate-200 dark:border-slate-700" />
              <span className="w-3.5 h-3.5 rounded-[3px] border bg-emerald-200 dark:bg-emerald-900/90 border-emerald-300 dark:border-emerald-700" />
              <span className="w-3.5 h-3.5 rounded-[3px] border bg-emerald-400 dark:bg-emerald-600 border-emerald-500" />
              <span className="w-3.5 h-3.5 rounded-[3px] border bg-emerald-600 dark:bg-emerald-500 border-emerald-700 dark:border-emerald-400" />
              <span>100%</span>
            </div>
          </div>
        </section>

        {/* Right: 14-Day Trend Area Chart + Per-Habit Streak Comparison */}
        <section className="xl:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
          <div>
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  14-Day Completion Trend
                </h3>
              </div>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Daily %
              </span>
            </div>

            <div className="h-[172px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={trend14Series} margin={{ top: 6, right: 6, left: -24, bottom: 0 }}>
                  <defs>
                    <linearGradient id="habitTrendFill" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#10b981" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#10b981" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid
                    strokeDasharray="3 3"
                    vertical={false}
                    stroke="currentColor"
                    className="text-slate-200 dark:text-slate-800"
                  />
                  <XAxis
                    dataKey="shortDate"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={false}
                    interval="preserveStartEnd"
                    minTickGap={22}
                  />
                  <YAxis
                    domain={[0, 100]}
                    ticks={[0, 50, 100]}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={false}
                    tickFormatter={(v) => `${v}%`}
                  />
                  <Tooltip
                    content={({ active, payload }) => {
                      if (!active || !payload || !payload.length) return null;
                      const pt = payload[0].payload as DailyHabitTrendPoint;
                      return (
                        <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-2 shadow-md text-xs">
                          <p className="font-semibold text-slate-900 dark:text-white">
                            {pt.shortDate} ({pt.weekday})
                          </p>
                          <p className="font-mono tabular-nums text-emerald-700 dark:text-emerald-400 mt-0.5">
                            {pt.completionPct}% · {pt.completedCount}/{pt.scheduledCount} done
                          </p>
                        </div>
                      );
                    }}
                  />
                  <Area
                    type="monotone"
                    dataKey="completionPct"
                    stroke="#059669"
                    strokeWidth={2}
                    fill="url(#habitTrendFill)"
                    activeDot={{ r: 4, fill: '#059669' }}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Per-Habit Current vs Best Streak Bars */}
          <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
            <div className="flex items-center justify-between text-xs">
              <h4 className="font-semibold text-slate-800 dark:text-slate-200">
                Streak Progression by Habit
              </h4>
              <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Current / Best
              </span>
            </div>

            {habits.length === 0 ? (
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Add habits to compare active and record streaks.
              </p>
            ) : (
              <div className="space-y-3">
                {habits.map((h) => {
                  const st = habitStatsMap.get(h.id)!;
                  const colorMeta = getColorMeta(h.color);
                  const bestWidth = Math.max(
                    st.longestStreak > 0 ? 8 : 0,
                    Math.round((st.longestStreak / maxStreakAcrossHabits) * 100)
                  );
                  const currentWidth = Math.max(
                    st.currentStreak > 0 ? 6 : 0,
                    Math.round((st.currentStreak / maxStreakAcrossHabits) * 100)
                  );

                  return (
                    <div key={h.id} className="space-y-1">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-medium text-slate-800 dark:text-slate-200 truncate">
                          {h.name}
                        </span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                          <strong className="text-slate-900 dark:text-white">
                            {st.currentStreak}d
                          </strong>{' '}
                          / {st.longestStreak}d
                        </span>
                      </div>
                      <div className="relative h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        {/* Best streak subtle ghost track */}
                        <div
                          className="absolute inset-y-0 left-0 rounded-full bg-slate-300/70 dark:bg-slate-700"
                          style={{ width: `${bestWidth}%` }}
                        />
                        {/* Active current streak bar */}
                        <div
                          className={`absolute inset-y-0 left-0 rounded-full ${colorMeta.barClass} transition-all duration-300`}
                          style={{ width: `${currentWidth}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
