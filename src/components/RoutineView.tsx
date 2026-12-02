import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Calendar,
  Check,
  Clock,
  History,
  Play,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { useSonal } from '../context/SonalContext';
import { ScheduleOptimizationResult } from '../types/sonal';
import { optimizeAdaptiveSchedule } from '../utils/adaptiveScheduler';
import { computeHabitDashboardSummary, toDateKey } from '../utils/habitTracker';
import { HabitTrackerModule } from './HabitTrackerModule';

type RoutineTab = 'adaptive' | 'habits' | 'daily' | 'weekly' | 'monthly' | 'history';

const WEEKDAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export const RoutineView: React.FC = () => {
  const {
    state,
    updateSettings,
    approveOptimizedSchedule,
    startTaskTimer,
    openSonalDrawer,
  } = useSonal();

  const [tab, setTab] = useState<RoutineTab>('adaptive');
  const [simulatedWakeTime, setSimulatedWakeTime] = useState('11:00');
  const [proposal, setProposal] = useState<ScheduleOptimizationResult | null>(() =>
    optimizeAdaptiveSchedule({
      tasks: state.tasks,
      currentTime: '11:00',
      plannedWakeTime: state.settings.wakeUpTime,
      sleepTime: state.settings.sleepTime,
      breakMinutes: state.settings.breakMinutes,
    })
  );

  const handleRunOptimizer = (customStart?: string) => {
    const start = customStart || simulatedWakeTime;
    const result = optimizeAdaptiveSchedule({
      tasks: state.tasks,
      currentTime: start,
      plannedWakeTime: state.settings.wakeUpTime,
      sleepTime: state.settings.sleepTime,
      breakMinutes: state.settings.breakMinutes,
    });
    setProposal(result);
    setTab('adaptive');
  };

  const handleUseCurrentTime = () => {
    const d = new Date();
    const hhmm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
    setSimulatedWakeTime(hhmm);
    handleRunOptimizer(hhmm);
  };

  const missedOrSkippedTasks = useMemo(
    () => state.tasks.filter((t) => t.status === 'missed' || t.status === 'skipped' || t.status === 'postponed'),
    [state.tasks]
  );

  const habitSummary = useMemo(
    () => computeHabitDashboardSummary(state.habits || [], toDateKey(new Date())),
    [state.habits]
  );

  // Build current month calendar grid
  const monthDays = useMemo(() => {
    const today = new Date();
    const year = today.getFullYear();
    const month = today.getMonth();
    const total = new Date(year, month + 1, 0).getDate();
    return Array.from({ length: total }, (_, idx) => ({
      day: idx + 1,
      isToday: idx + 1 === today.getDate(),
      plannedTasks: state.tasks.filter((t) => t.recurrence === 'daily' || (t.recurrence === 'weekdays' && ((idx + 1) % 7 !== 0 && (idx + 1) % 7 !== 6))).length,
    }));
  }, [state.tasks]);

  return (
    <div className="space-y-6">
      {/* Top Routine Action Bar & Preferences */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-5">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Intelligent Adaptive Routine
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-400 mt-1">
              Protects <strong className="text-slate-900 dark:text-slate-200">MOST_IMP</strong> &{' '}
              <strong className="text-slate-900 dark:text-slate-200">IMP</strong> commitments, compresses{' '}
              <strong className="text-slate-900 dark:text-slate-200">LESS</strong> below 50%, and defers{' '}
              <strong className="text-slate-900 dark:text-slate-200">LEAST</strong> without deleting tasks.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => handleRunOptimizer()}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap"
            >
              <SlidersHorizontal className="w-4 h-4" />
              <span>Optimize My Day</span>
            </button>
            <button
              type="button"
              onClick={() => openSonalDrawer('Analyze my current routine and suggest the best way to fit GATE preparation and DSA today.')}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
            >
              <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <span>AI Schedule Suggestions</span>
            </button>
          </div>
        </div>

        {/* Inline Routine Preferences Strip */}
        <div className="mt-5 pt-5 border-t border-slate-100 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Planned Wake-up Time</span>
            <input
              type="time"
              value={state.settings.wakeUpTime}
              onChange={(e) => updateSettings({ wakeUpTime: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Sleep Schedule Target</span>
            <input
              type="time"
              value={state.settings.sleepTime}
              onChange={(e) => updateSettings({ sleepTime: e.target.value })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400">Break Duration (min)</span>
            <input
              type="number"
              min={5}
              max={30}
              value={state.settings.breakMinutes}
              onChange={(e) => updateSettings({ breakMinutes: Math.max(5, Number(e.target.value) || 10) })}
              className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
            />
          </label>
          <div className="space-y-1">
            <span className="text-xs font-medium text-slate-500 dark:text-slate-400 block">
              Actual Start / Late Wake-up
            </span>
            <div className="flex items-center gap-2">
              <input
                type="time"
                aria-label="Actual start or late wake-up time"
                value={simulatedWakeTime}
                onChange={(e) => setSimulatedWakeTime(e.target.value)}
                className="flex-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
              />
              <button
                type="button"
                onClick={handleUseCurrentTime}
                className="px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap"
              >
                Now
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Segmented Navigation Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-xl w-fit max-w-full overflow-x-auto">
        {(
          [
            ['adaptive', 'Adaptive Optimizer'],
            [
              'habits',
              habitSummary.dueTodayCount > 0
                ? `Daily Habits (${habitSummary.completedTodayCount}/${habitSummary.dueTodayCount})`
                : 'Daily Habits',
            ],
            ['daily', 'Daily Timetable'],
            ['weekly', 'Weekly View'],
            ['monthly', 'Monthly Calendar'],
            ['history', 'Change History'],
          ] as Array<[RoutineTab, string]>
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            onClick={() => setTab(id)}
            className={`px-3.5 py-2 rounded-lg text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 tabular-nums ${
              tab === id
                ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {/* TAB: DAILY HABIT TRACKING & STREAKS */}
      {tab === 'habits' && <HabitTrackerModule />}

      {/* TAB 1: ADAPTIVE ROUTINE OPTIMIZER */}
      {tab === 'adaptive' && proposal && (
        <div className="space-y-6">
          {/* Summary & Approve Bar */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
              <div className="space-y-1">
                <p className="text-xs font-medium text-blue-700 dark:text-blue-400 tabular-nums">
                  Simulated start {proposal.effectiveStartTime} · Remaining workable window:{' '}
                  {Math.floor(proposal.remainingAvailableMinutes / 60)}h {proposal.remainingAvailableMinutes % 60}m
                </p>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  {proposal.summary}
                </h3>
              </div>
              <div className="flex items-center gap-2.5 shrink-0">
                <button
                  type="button"
                  onClick={() => handleRunOptimizer('11:00')}
                  className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                >
                  Simulate 11:00 AM Wake-up
                </button>
                <button
                  type="button"
                  onClick={() =>
                    approveOptimizedSchedule(proposal, `Adaptive optimization from ${proposal.effectiveStartTime}`)
                  }
                  className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap"
                >
                  <Check className="w-4 h-4" />
                  <span>Approve Updated Schedule</span>
                </button>
              </div>
            </div>

            {proposal.warnings.length > 0 && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800/60 p-4 space-y-1.5">
                {proposal.warnings.map((w, i) => (
                  <p key={i} className="text-sm text-amber-900 dark:text-amber-200 flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-amber-600" />
                    <span>{w}</span>
                  </p>
                ))}
              </div>
            )}

            {proposal.explanations.length > 0 && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                  What Sonal changed and why
                </p>
                <ul className="space-y-1.5 text-sm text-slate-700 dark:text-slate-300">
                  {proposal.explanations.map((exp, idx) => (
                    <li key={idx} className="flex items-start gap-2">
                      <span className="text-blue-600 dark:text-blue-400 font-bold">·</span>
                      <span>{exp}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </section>

          {/* Original vs Updated Schedule Side-by-Side */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mb-4">
                Original Schedule ({state.settings.wakeUpTime} start)
              </h3>
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {proposal.originalSlots.map((slot) => (
                  <div key={slot.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-200 truncate">
                        {slot.title}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {slot.priority ? `${slot.priority} · ` : ''}
                        {slot.category}
                      </p>
                    </div>
                    <div className="text-right shrink-0 font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400">
                      <p>
                        {slot.startTime}–{slot.endTime}
                      </p>
                      <p>{slot.durationMinutes}m</p>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
              <div>
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white mb-4">
                  Updated Adaptive Schedule ({proposal.effectiveStartTime} start)
                </h3>
                <div className="divide-y divide-slate-100 dark:divide-slate-800">
                  {proposal.updatedSlots.map((slot) => (
                    <div key={slot.id} className="py-3 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 dark:text-white truncate">
                          {slot.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {slot.priority ? `${slot.priority} · ` : ''}
                          {slot.type === 'break' || slot.type === 'meal' || slot.type === 'sleep'
                            ? slot.category
                            : slot.status === 'reduced'
                              ? `Compressed from ${slot.originalDurationMinutes}m`
                              : slot.status === 'completed'
                                ? 'Completed'
                                : 'Protected'}
                        </p>
                        {slot.adjustmentNote && (
                          <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">{slot.adjustmentNote}</p>
                        )}
                      </div>
                      <div className="text-right shrink-0 font-mono text-xs tabular-nums">
                        <p className="text-slate-900 dark:text-slate-100 font-medium">
                          {slot.startTime}–{slot.endTime}
                        </p>
                        <p className="text-slate-500 dark:text-slate-400">{slot.durationMinutes}m</p>
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {proposal.skippedTasks.length > 0 && (
                <div className="pt-4 border-t border-slate-200 dark:border-slate-800">
                  <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2.5">
                    Deferred / Skipped Tasks (Preserved — Never Deleted)
                  </h4>
                  <div className="space-y-2">
                    {proposal.skippedTasks.map((sk) => (
                      <div
                        key={sk.taskId}
                        className="rounded-xl bg-slate-50 dark:bg-slate-800/50 border border-slate-200 dark:border-slate-800 p-3"
                      >
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
                          {sk.name} · <span className="text-xs text-slate-500">{sk.priority} ({sk.originalMinutes}m)</span>
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{sk.reason}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}

      {/* TAB 2: APPROVED DAILY TIMETABLE */}
      {tab === 'daily' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Active Approved Timetable
            </h3>
            <span className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
              {state.approvedSchedule.length} scheduled blocks
            </span>
          </div>
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {state.approvedSchedule.map((slot) => (
              <div key={slot.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start sm:items-center gap-4 min-w-0">
                  <span className="font-mono text-xs tabular-nums font-medium text-slate-600 dark:text-slate-400 w-24 shrink-0">
                    {slot.startTime}–{slot.endTime}
                  </span>
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">{slot.title}</p>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {slot.priority ? `${slot.priority} · ` : ''}
                      {slot.category} · {slot.durationMinutes} min · {slot.status}
                    </p>
                  </div>
                </div>
                {slot.taskId && slot.status !== 'completed' && (
                  <button
                    type="button"
                    onClick={() => startTaskTimer(slot.taskId!)}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap self-start sm:self-center"
                  >
                    <Play className="w-3.5 h-3.5" />
                    <span>Start</span>
                  </button>
                )}
              </div>
            ))}
          </div>

          {missedOrSkippedTasks.length > 0 && (
            <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
              <h4 className="text-sm font-semibold text-slate-900 dark:text-white mb-2">
                Missed / Skipped / Postponed Today ({missedOrSkippedTasks.length})
              </h4>
              <div className="space-y-2">
                {missedOrSkippedTasks.map((t) => (
                  <div key={t.id} className="text-xs text-slate-600 dark:text-slate-400 flex items-center justify-between">
                    <span>
                      {t.name} · {t.priority} · {t.status}
                    </span>
                    <span className="font-mono tabular-nums">{t.estimatedMinutes}m</span>
                  </div>
                ))}
              </div>
            </div>
          )}
        </section>
      )}

      {/* TAB 3: WEEKLY TIMETABLE */}
      {tab === 'weekly' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 overflow-x-auto">
          <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white mb-4">
            Weekly Recurring Blueprint
          </h3>
          <div className="grid grid-cols-7 gap-3 min-w-[720px]">
            {WEEKDAYS.map((day, idx) => {
              const isWeekend = idx >= 5;
              const dayTasks = state.tasks.filter(
                (t) => t.recurrence === 'daily' || (t.recurrence === 'weekdays' && !isWeekend) || (t.recurrence === 'weekly' && idx === 6)
              );
              return (
                <div
                  key={day}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-3 space-y-2"
                >
                  <p className="font-display font-bold text-sm text-slate-900 dark:text-white">{day}</p>
                  <div className="space-y-1.5">
                    {dayTasks.map((t) => (
                      <div
                        key={t.id}
                        className="rounded-lg bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-2"
                      >
                        <p className="text-xs font-medium text-slate-900 dark:text-slate-100 line-clamp-2">
                          {t.name}
                        </p>
                        <p className="text-[11px] font-mono tabular-nums text-slate-500 dark:text-slate-400 mt-0.5">
                          {t.preferredStartTime} · {t.estimatedMinutes}m
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* TAB 4: MONTHLY CALENDAR */}
      {tab === 'monthly' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
          <div className="flex items-center gap-2 mb-4">
            <Calendar className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              {new Date().toLocaleDateString([], { month: 'long', year: 'numeric' })}
            </h3>
          </div>
          <div className="grid grid-cols-7 gap-2">
            {monthDays.map((d) => (
              <div
                key={d.day}
                className={`rounded-xl border p-2.5 min-h-[68px] flex flex-col justify-between ${
                  d.isToday
                    ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                    : 'border-slate-200 dark:border-slate-800 bg-slate-50/40 dark:bg-slate-950/40'
                }`}
              >
                <span className="font-mono text-xs font-semibold tabular-nums text-slate-900 dark:text-white">
                  {d.day}
                </span>
                <span className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {d.plannedTasks} tasks
                </span>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* TAB 5: SCHEDULE CHANGE HISTORY */}
      {tab === 'history' && (
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
          <div className="flex items-center gap-2 mb-4">
            <History className="w-4 h-4 text-slate-600 dark:text-slate-400" />
            <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
              Schedule Change History
            </h3>
          </div>
          {state.scheduleHistory.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">No schedule adjustments logged yet.</p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {state.scheduleHistory.map((item) => (
                <div key={item.id} className="py-3.5 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-slate-700 dark:text-slate-300">{item.trigger}</span>
                    <span className="font-mono tabular-nums">
                      <Clock className="w-3 h-3 inline mr-1" />
                      {new Date(item.timestamp).toLocaleString()}
                    </span>
                  </div>
                  <p className="text-sm text-slate-800 dark:text-slate-200">{item.summary}</p>
                </div>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
};
