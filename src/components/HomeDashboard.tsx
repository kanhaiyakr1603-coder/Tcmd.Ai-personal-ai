import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  BellRing,
  CheckCircle2,
  Clock,
  Droplets,
  GraduationCap,
  Mic,
  Pause,
  Play,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
} from 'lucide-react';
import { useSonal } from '../context/SonalContext';
import { TcmdStarIcon } from './BrandMark';

function formatClock(date: Date): string {
  return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function formatDateLabel(date: Date): string {
  return date.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
}

function formatTimerMMSS(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const HomeDashboard: React.FC = () => {
  const {
    state,
    todayProductivityScore,
    completedTasksCount,
    pendingTasksCount,
    currentActiveTask,
    nextScheduledTask,
    overallLearningProgress,
    activeTimer,
    startTaskTimer,
    pauseTaskTimer,
    resumeTaskTimer,
    completeTask,
    logWaterGlass,
    triggerSmartAlarm,
    setActiveSection,
    openSonalDrawer,
    activeLocationRule,
  } = useSonal();

  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const t = window.setInterval(() => setNow(new Date()), 15000);
    return () => window.clearInterval(t);
  }, []);

  const hour = now.getHours();
  const greeting = hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';

  const totalScreenMin = state.appLimits.reduce((sum, a) => sum + a.usedTodayMinutes, 0);
  const distractingMin = state.appLimits
    .filter((a) => a.category !== 'Study')
    .reduce((sum, a) => sum + a.usedTodayMinutes, 0);

  const isTimerForCurrent = activeTimer && currentActiveTask && activeTimer.taskId === currentActiveTask.id;

  const motivationalLine =
    todayProductivityScore >= 80
      ? 'Strong momentum today. Protect your final priority block and wind down on schedule.'
      : pendingTasksCount === 0
        ? 'Every planned task is complete. Take a calm revision pass or rest early.'
        : `Focus on "${currentActiveTask?.name || 'your top priority'}" first — finishing MOST_IMP blocks early keeps the entire day resilient.`;

  const radius = 34;
  const circumference = 2 * Math.PI * radius;
  const scoreDashOffset = circumference - (todayProductivityScore / 100) * circumference;

  return (
    <div className="space-y-6">
      {/* Hero Greeting & Primary Actions */}
      <section
        className="rounded-2xl border p-6 lg:p-7"
        style={{
          background: 'var(--theme-hero-bg)',
          borderColor: 'var(--theme-hero-border)',
          color: 'var(--theme-text-primary)',
        }}
      >
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2 max-w-2xl">
            <p className="text-xs sm:text-sm text-[var(--theme-text-muted)] font-medium tabular-nums">
              {formatDateLabel(now)} · <span className="font-mono">{formatClock(now)}</span>
              {activeLocationRule ? ` · Study Zone: ${activeLocationRule.name}` : ''}
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[var(--theme-text-primary)]">
              {greeting}, {state.settings.userName}
            </h2>
            <p className="text-sm sm:text-base text-[var(--theme-text-secondary)] leading-relaxed flex items-start gap-2.5">
              <TcmdStarIcon variant="adaptive" round className="w-6 h-6 mt-0.5 shrink-0" />
              <span>
                <strong className="font-semibold text-[var(--theme-accent-text)]">
                  {state.settings.assistantName}:
                </strong>{' '}
                “{motivationalLine}”
              </span>
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => setActiveSection('routine')}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--theme-surface-solid)] border border-[var(--theme-border-strong)] text-[var(--theme-text-primary)] hover:bg-[var(--theme-surface-hover)] px-5 py-3 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
            >
              <SlidersHorizontal className="w-4 h-4 shrink-0 text-[var(--theme-accent-text)]" />
              <span>Optimize My Day</span>
            </button>
            <button
              type="button"
              onClick={() => openSonalDrawer()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--theme-button-primary)] hover:bg-[var(--theme-button-primary-hover)] text-[var(--theme-button-text)] px-5 py-3 text-sm font-semibold transition-colors whitespace-nowrap shadow-sm cursor-pointer"
            >
              <Mic className="w-4 h-4 shrink-0" />
              <span>Activate {state.settings.assistantName}</span>
            </button>
          </div>
        </div>
      </section>

      {/* 4-Column KPI Strip */}
      <section aria-label="Daily overview metrics" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex items-center justify-between gap-3">
          <div>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Productivity Score</p>
            <p className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
              {todayProductivityScore}%
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">Weighted by priority</p>
          </div>
          <svg width="76" height="76" viewBox="0 0 80 80" className="shrink-0 -rotate-90" aria-hidden="true">
            <circle
              cx="40"
              cy="40"
              r={radius}
              strokeWidth="7"
              fill="none"
              className="stroke-slate-100 dark:stroke-slate-800"
            />
            <circle
              cx="40"
              cy="40"
              r={radius}
              strokeWidth="7"
              fill="none"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={scoreDashOffset}
              className="stroke-blue-600 dark:stroke-blue-500 transition-all duration-300"
            />
          </svg>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Tasks Completed</p>
          <p className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
            {completedTasksCount}
            <span className="text-base font-medium text-slate-400 dark:text-slate-500">
              /{state.tasks.length}
            </span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            {pendingTasksCount} remaining today
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Learning Progress</p>
          <p className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
            {overallLearningProgress}%
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 truncate">
            {state.learningPaths[0]?.goal || 'No active path'}
          </p>
        </div>

        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
          <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Consistency Streak</p>
          <p className="mt-1.5 font-display text-2xl sm:text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
            {state.streakDays} <span className="text-sm font-medium text-slate-500">days</span>
          </p>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400 tabular-nums">
            Wake target {state.settings.wakeUpTime}
          </p>
        </div>
      </section>

      {/* Main 2-Column Workspace Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Left 7 Cols: Active Task + Today's Timetable Preview */}
        <div className="lg:col-span-7 space-y-6">
          {/* Active Task Spotlight */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between gap-4">
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Current Active Task
              </h3>
              <button
                type="button"
                onClick={() => setActiveSection('tasks')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Manage Tasks</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {currentActiveTask ? (
              <div className="mt-4 space-y-4">
                <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-4">
                  <div className="space-y-1">
                    <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                      {currentActiveTask.priority} · {currentActiveTask.category} · Scheduled{' '}
                      <span className="font-mono tabular-nums">{currentActiveTask.preferredStartTime}</span>
                    </p>
                    <h4 className="text-xl font-bold text-slate-900 dark:text-white">
                      {currentActiveTask.name}
                    </h4>
                    <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
                      {currentActiveTask.description || 'Stay focused on this priority block.'}
                    </p>
                  </div>

                  <div className="sm:text-right shrink-0">
                    <p className="text-xs text-slate-500 dark:text-slate-400">Countdown</p>
                    <p className="font-mono text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                      {isTimerForCurrent
                        ? formatTimerMMSS(activeTimer.remainingSeconds)
                        : `${currentActiveTask.estimatedMinutes}:00`}
                    </p>
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
                  {isTimerForCurrent && activeTimer.running ? (
                    <button
                      type="button"
                      onClick={pauseTaskTimer}
                      className="inline-flex items-center gap-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-4 py-2 text-sm font-semibold transition-colors"
                    >
                      <Pause className="w-4 h-4" />
                      <span>Pause Timer</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() =>
                        isTimerForCurrent ? resumeTaskTimer() : startTaskTimer(currentActiveTask.id)
                      }
                      className="inline-flex items-center gap-2 rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white px-4 py-2 text-sm font-semibold transition-colors"
                    >
                      <Play className="w-4 h-4" />
                      <span>{isTimerForCurrent ? 'Resume Timer' : 'Start Task Timer'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => completeTask(currentActiveTask.id)}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-emerald-50 dark:hover:bg-emerald-950/30 text-emerald-700 dark:text-emerald-400 px-4 py-2 text-sm font-medium transition-colors"
                  >
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Mark Completed</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setActiveSection('focus')}
                    className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-700 dark:text-slate-200 px-4 py-2 text-sm font-medium transition-colors"
                  >
                    <Clock className="w-4 h-4" />
                    <span>Open Focus Mode</span>
                  </button>
                </div>

                {nextScheduledTask && (
                  <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-slate-600 dark:text-slate-400">
                    <div>
                      <span className="font-semibold text-slate-800 dark:text-slate-200">Next up:</span>{' '}
                      {nextScheduledTask.name} · {nextScheduledTask.priority} ·{' '}
                      <span className="font-mono tabular-nums">{nextScheduledTask.preferredStartTime}</span> (
                      {nextScheduledTask.estimatedMinutes}m)
                    </div>
                    <button
                      type="button"
                      onClick={() => triggerSmartAlarm(nextScheduledTask)}
                      className="inline-flex items-center gap-1.5 text-blue-700 dark:text-blue-400 hover:underline font-medium whitespace-nowrap"
                    >
                      <BellRing className="w-3.5 h-3.5" />
                      <span>Test Smart Alarm</span>
                    </button>
                  </div>
                )}
              </div>
            ) : (
              <div className="mt-4 py-6 text-center space-y-3">
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  All tasks for today are completed. Add a new goal or explore your next study chapter.
                </p>
                <button
                  type="button"
                  onClick={() => setActiveSection('tasks')}
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--sonal-accent)] text-white px-4 py-2 text-sm font-medium"
                >
                  Create New Task
                </button>
              </div>
            )}
          </section>

          {/* Today's Timetable Preview */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6">
            <div className="flex items-center justify-between gap-4 mb-4">
              <div>
                <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                  Today’s Timetable
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Adaptive priority-ordered schedule
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActiveSection('routine')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>Full Routine</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>

            {state.approvedSchedule.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400 py-4">
                No timetable generated yet. Click Optimize My Day to build one.
              </p>
            ) : (
              <div className="divide-y divide-slate-100 dark:divide-slate-800">
                {state.approvedSchedule.slice(0, 7).map((slot) => (
                  <div key={slot.id} className="py-3 flex items-center justify-between gap-4">
                    <div className="flex items-center gap-4 min-w-0">
                      <span className="font-mono text-xs tabular-nums text-slate-500 dark:text-slate-400 w-24 shrink-0">
                        {slot.startTime}–{slot.endTime}
                      </span>
                      <div className="min-w-0">
                        <p
                          className={`text-sm font-medium truncate ${
                            slot.status === 'completed'
                              ? 'line-through text-slate-400 dark:text-slate-500'
                              : 'text-slate-900 dark:text-slate-100'
                          }`}
                        >
                          {slot.title}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {slot.priority ? `${slot.priority} · ` : ''}
                          {slot.category}
                          {slot.adjustmentNote ? ` · ${slot.adjustmentNote}` : ''}
                        </p>
                      </div>
                    </div>
                    <span className="font-mono text-xs tabular-nums text-slate-600 dark:text-slate-400 shrink-0">
                      {slot.durationMinutes}m
                    </span>
                  </div>
                ))}
              </div>
            )}
          </section>
        </div>

        {/* Right 5 Cols: Health Reminders, Screen-Time Summary, Learning Progress, Quick AI */}
        <div className="lg:col-span-5 space-y-6">
          {/* Health & Hydration Summary */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Droplets className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Health Reminders
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveSection('health')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                Open Health & Food
              </button>
            </div>

            <div className="flex items-center justify-between gap-4">
              <div>
                <p className="text-sm font-medium text-slate-900 dark:text-white tabular-nums">
                  Hydration: {state.health.waterGlassesToday} / {state.health.waterTargetGlasses} glasses
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                  Next active cues:{' '}
                  {state.health.reminders
                    .filter((r) => r.enabled)
                    .slice(0, 3)
                    .map((r) => {
                      const map: Record<string, string> = {
                        water: 'Water',
                        eye: 'Eye Rest',
                        posture: 'Posture',
                        stretch: 'Stretch',
                        exercise: 'Exercise',
                        sleep: 'Sleep',
                      };
                      return map[r.type] || r.label;
                    })
                    .join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => logWaterGlass(1)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-blue-700 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 transition-colors whitespace-nowrap"
              >
                +1 Glass
              </button>
            </div>

            <div className="w-full h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full bg-blue-600 dark:bg-blue-500 transition-all duration-300"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((state.health.waterGlassesToday / Math.max(1, state.health.waterTargetGlasses)) * 100)
                  )}%`,
                }}
              />
            </div>
          </section>

          {/* Screen-Time Summary */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-slate-700 dark:text-slate-300" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Screen-Time Summary
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveSection('focus')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                Limits & Focus
              </button>
            </div>

            <div className="flex items-baseline justify-between">
              <p className="font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
                {Math.floor(totalScreenMin / 60)}h {totalScreenMin % 60}m
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                {distractingMin}m distracting apps
              </p>
            </div>

            <div className="space-y-2 pt-1">
              {state.appLimits
                .filter((a) => a.category !== 'Study')
                .slice(0, 3)
                .map((app) => {
                  const pct = Math.min(100, Math.round((app.usedTodayMinutes / Math.max(1, app.dailyLimitMinutes)) * 100));
                  return (
                    <div key={app.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-slate-700 dark:text-slate-300">{app.appName}</span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {app.usedTodayMinutes} / {app.dailyLimitMinutes}m
                        </span>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div
                          className={`h-full transition-all ${
                            pct >= 100 ? 'bg-red-600' : pct >= 80 ? 'bg-amber-500' : 'bg-slate-700 dark:bg-slate-400'
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
            </div>
          </section>

          {/* Learning Progress Preview */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3">
            <div className="flex items-center justify-between gap-4">
              <div className="flex items-center gap-2">
                <GraduationCap className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                  Learning Progress
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setActiveSection('learning')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline whitespace-nowrap"
              >
                AI Learning Centre
              </button>
            </div>

            {state.learningPaths[0] ? (
              <div className="space-y-2.5">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {state.learningPaths[0].goal} Roadmap
                </p>
                {state.learningPaths[0].subjects.slice(0, 3).map((sub) => {
                  const totalCk = sub.chapters.reduce((a, c) => a + c.checklist.length, 0);
                  const doneCk = sub.chapters.reduce((a, c) => a + c.checklist.filter((i) => i.done).length, 0);
                  const pct = totalCk > 0 ? Math.round((doneCk / totalCk) * 100) : 0;
                  return (
                    <div key={sub.id} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-700 dark:text-slate-300 truncate">
                          {sub.name} · {sub.level}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">{pct}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                        <div className="h-full bg-blue-600 dark:bg-blue-500" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Create your first career roadmap in AI Learning Centre.
              </p>
            )}
          </section>

          {/* Sonal AI Quick Assistant Prompts */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-3">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Quick Commands for {state.settings.assistantName}
              </h3>
            </div>
            <div className="grid grid-cols-1 gap-2">
              {[
                'What should I study now?',
                'Create a new task',
                'How much productive time is remaining today?',
              ].map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => openSonalDrawer(prompt)}
                  className="w-full text-left rounded-xl border border-slate-200 dark:border-slate-800 px-3.5 py-2.5 text-sm text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800/70 transition-colors flex items-center justify-between gap-2"
                >
                  <span className="truncate">{prompt}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400 shrink-0" />
                </button>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
