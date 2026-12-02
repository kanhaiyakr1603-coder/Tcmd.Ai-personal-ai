import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Info,
  MapPin,
  Pause,
  Play,
  Plus,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Smartphone,
  Timer,
} from 'lucide-react';
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import { useSonal } from '../context/SonalContext';
import { computeEffectiveAppPolicies } from '../utils/locationRules';
import { playAlarmTone } from '../utils/soundAlerts';

function formatMMSS(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const FocusScreenTimeView: React.FC = () => {
  const {
    state,
    activeLocationRule,
    addFocusRecord,
    updateAppLimit,
    addAppLimit,
    completeTask,
    setActiveSection,
    showToast,
  } = useSonal();

  const availableTasks = useMemo(
    () => state.tasks.filter((t) => t.status !== 'completed'),
    [state.tasks]
  );

  const [selectedTaskId, setSelectedTaskId] = useState<string>(availableTasks[0]?.id || 'custom');
  const [sessionMode, setSessionMode] = useState<'focus' | 'break'>('focus');
  const [plannedMinutes, setPlannedMinutes] = useState<number>(25);
  const [secondsLeft, setSecondsLeft] = useState<number>(25 * 60);
  const [isRunning, setIsRunning] = useState(false);
  const [sessionStartedAt, setSessionStartedAt] = useState<string | null>(null);
  const [showOverrideConfirm, setShowOverrideConfirm] = useState(false);

  // Add App Limit form
  const [newAppName, setNewAppName] = useState('');
  const [newAppLimitMin, setNewAppLimitMin] = useState('45');

  const selectedTask = state.tasks.find((t) => t.id === selectedTaskId);

  const handleSelectTask = (val: string) => {
    setSelectedTaskId(val);
    if (val !== 'custom') {
      const t = state.tasks.find((item) => item.id === val);
      if (t) {
        setPlannedMinutes(t.estimatedMinutes);
        setSecondsLeft(t.estimatedMinutes * 60);
        setIsRunning(false);
      }
    }
  };

  useEffect(() => {
    if (!isRunning) return;
    const timer = window.setInterval(() => {
      setSecondsLeft((prev) => {
        if (prev <= 1) {
          setIsRunning(false);
          playAlarmTone(state.settings.alarmRingtoneType);
          if (sessionMode === 'focus') {
            addFocusRecord({
              taskId: selectedTask?.id,
              taskName: selectedTask?.name || 'Deep Focus Block',
              plannedMinutes,
              completedMinutes: plannedMinutes,
              startedAt: sessionStartedAt || new Date().toISOString(),
              endedAt: new Date().toISOString(),
              completed: true,
              overrideUsed: false,
            });
            showToast('Focus session complete! Restored restricted apps.');
          } else {
            showToast('Break finished — ready for your next focus block.');
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [addFocusRecord, isRunning, plannedMinutes, selectedTask?.id, selectedTask?.name, sessionMode, sessionStartedAt, showToast, state.settings.alarmRingtoneType]);

  const startSession = () => {
    if (secondsLeft === 0) setSecondsLeft(plannedMinutes * 60);
    if (!sessionStartedAt) setSessionStartedAt(new Date().toISOString());
    setIsRunning(true);
    showToast(sessionMode === 'focus' ? 'Focus Mode activated. Distracting apps restricted.' : 'Break timer started.');
  };

  const handleEmergencyOverride = () => {
    setIsRunning(false);
    setShowOverrideConfirm(false);
    const elapsedMin = Math.max(1, Math.round((plannedMinutes * 60 - secondsLeft) / 60));
    addFocusRecord({
      taskId: selectedTask?.id,
      taskName: selectedTask?.name || 'Deep Focus Block',
      plannedMinutes,
      completedMinutes: elapsedMin,
      startedAt: sessionStartedAt || new Date().toISOString(),
      endedAt: new Date().toISOString(),
      completed: false,
      overrideUsed: true,
    });
    setSecondsLeft(plannedMinutes * 60);
    setSessionStartedAt(null);
    showToast('Emergency override applied — apps restored.');
  };

  const policies = useMemo(
    () => computeEffectiveAppPolicies(state.appLimits, activeLocationRule),
    [activeLocationRule, state.appLimits]
  );

  const weeklyChartData = useMemo(() => {
    const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Today'];
    return days.map((day, idx) => {
      const distracting = state.appLimits
        .filter((a) => a.category !== 'Study')
        .reduce((acc, a) => acc + (a.weeklyMinutes[idx] ?? a.usedTodayMinutes), 0);
      const study = state.appLimits
        .filter((a) => a.category === 'Study')
        .reduce((acc, a) => acc + (a.weeklyMinutes[idx] ?? a.usedTodayMinutes), 0);
      return { day, distracting, study };
    });
  }, [state.appLimits]);

  const totalSec = Math.max(1, plannedMinutes * 60);
  const progressPct = Math.round(((totalSec - secondsLeft) / totalSec) * 100);
  const ringRadius = 74;
  const ringCirc = 2 * Math.PI * ringRadius;
  const ringOffset = ringCirc - (progressPct / 100) * ringCirc;

  const restrictedInFocusApps = state.appLimits.filter((a) => a.restrictedInFocus);

  return (
    <div className="space-y-6">
      {/* Top Grid: Focus Timer + Active Restrictions */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <section className="lg:col-span-7 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Timer className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Focus Mode & Distraction Shield
              </h2>
            </div>

            <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
              <button
                type="button"
                onClick={() => {
                  setSessionMode('focus');
                  setIsRunning(false);
                  const mins = selectedTask?.estimatedMinutes || 25;
                  setPlannedMinutes(mins);
                  setSecondsLeft(mins * 60);
                }}
                className={`px-3 py-1 rounded-md text-xs font-medium ${
                  sessionMode === 'focus'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Focus Session
              </button>
              <button
                type="button"
                onClick={() => {
                  setSessionMode('break');
                  setIsRunning(false);
                  setPlannedMinutes(state.settings.breakMinutes);
                  setSecondsLeft(state.settings.breakMinutes * 60);
                }}
                className={`px-3 py-1 rounded-md text-xs font-medium ${
                  sessionMode === 'break'
                    ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400'
                }`}
              >
                Break Timer
              </button>
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center gap-6">
            {/* Circular Countdown */}
            <div className="relative w-44 h-44 flex items-center justify-center shrink-0">
              <svg width="176" height="176" viewBox="0 0 176 176" className="-rotate-90" aria-hidden="true">
                <circle
                  cx="88"
                  cy="88"
                  r={ringRadius}
                  strokeWidth="8"
                  fill="none"
                  className="stroke-slate-100 dark:stroke-slate-800"
                />
                <circle
                  cx="88"
                  cy="88"
                  r={ringRadius}
                  strokeWidth="8"
                  fill="none"
                  strokeLinecap="round"
                  strokeDasharray={ringCirc}
                  strokeDashoffset={ringOffset}
                  className={
                    sessionMode === 'focus'
                      ? 'stroke-blue-600 dark:stroke-blue-500 transition-all duration-300'
                      : 'stroke-emerald-600 transition-all duration-300'
                  }
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="font-mono text-3xl font-bold tabular-nums text-slate-900 dark:text-white">
                  {formatMMSS(secondsLeft)}
                </span>
                <span className="text-xs text-slate-500 dark:text-slate-400 mt-1">
                  {isRunning ? (sessionMode === 'focus' ? 'Shield Active' : 'Resting') : 'Ready'}
                </span>
              </div>
            </div>

            {/* Session Picker & Controls */}
            <div className="flex-1 w-full space-y-4">
              {sessionMode === 'focus' && (
                <div className="space-y-1">
                  <label htmlFor="focus-task-select" className="block text-xs font-medium text-slate-500 dark:text-slate-400">
                    Focus Task
                  </label>
                  <select
                    id="focus-task-select"
                    value={selectedTaskId}
                    onChange={(e) => handleSelectTask(e.target.value)}
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    {availableTasks.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.name} ({t.priority} · {t.estimatedMinutes}m)
                      </option>
                    ))}
                    <option value="custom">Custom Deep Work Sprint</option>
                  </select>
                </div>
              )}

              <div className="flex items-center gap-2">
                {[25, 45, 60, 90].map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => {
                      setIsRunning(false);
                      setPlannedMinutes(m);
                      setSecondsLeft(m * 60);
                    }}
                    className={`px-3 py-1.5 rounded-lg border text-xs font-mono tabular-nums transition-colors ${
                      plannedMinutes === m
                        ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300 font-semibold'
                        : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300'
                    }`}
                  >
                    {m}m
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                {isRunning ? (
                  <button
                    type="button"
                    onClick={() => setIsRunning(false)}
                    className="inline-flex items-center gap-2 rounded-xl bg-amber-600 hover:bg-amber-700 text-white px-5 py-2.5 text-sm font-semibold"
                  >
                    <Pause className="w-4 h-4" />
                    <span>Pause</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={startSession}
                    className="inline-flex items-center gap-2 rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white px-5 py-2.5 text-sm font-semibold"
                  >
                    <Play className="w-4 h-4" />
                    <span>Start {sessionMode === 'focus' ? 'Focus Session' : 'Break'}</span>
                  </button>
                )}

                <button
                  type="button"
                  aria-label="Reset focus timer"
                  onClick={() => {
                    setIsRunning(false);
                    setSecondsLeft(plannedMinutes * 60);
                    setSessionStartedAt(null);
                  }}
                  className="p-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>

                {selectedTask && (
                  <button
                    type="button"
                    onClick={() => {
                      completeTask(selectedTask.id);
                      setIsRunning(false);
                      showToast(`Completed "${selectedTask.name}" and restored permitted apps.`);
                    }}
                    className="px-3.5 py-2 rounded-xl border border-emerald-200 dark:border-emerald-800 text-xs font-semibold text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
                  >
                    Complete Task
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Emergency Override Bar */}
          {isRunning && state.settings.focusEmergencyOverrideEnabled && (
            <div className="pt-4 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
              <p className="text-xs text-slate-600 dark:text-slate-400 flex items-center gap-1.5">
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
                <span>
                  Focus shield restricting: {restrictedInFocusApps.map((a) => a.appName).join(', ') || 'None'}
                </span>
              </p>

              {showOverrideConfirm ? (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleEmergencyOverride}
                    className="px-3 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
                  >
                    Confirm Override
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowOverrideConfirm(false)}
                    className="px-3 py-1.5 rounded-lg text-xs text-slate-500"
                  >
                    Keep Focusing
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setShowOverrideConfirm(true)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 dark:text-red-400 hover:underline"
                >
                  <ShieldAlert className="w-3.5 h-3.5" />
                  <span>Emergency Override</span>
                </button>
              )}
            </div>
          )}
        </section>

        {/* Right 5 Cols: Focus History & Active Location Banner */}
        <section className="lg:col-span-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
                Location-Aware Rule Status
              </h3>
              <button
                type="button"
                onClick={() => setActiveSection('settings')}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
              >
                Edit Locations
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-1.5">
              <p className="text-sm font-semibold text-slate-900 dark:text-white flex items-center gap-2">
                <MapPin className="w-4 h-4 text-blue-600 dark:text-blue-400" />
                <span>
                  {activeLocationRule
                    ? `Active Zone: ${activeLocationRule.name}`
                    : 'Outside Restricted Study Zones'}
                </span>
              </p>
              <p className="text-xs text-slate-600 dark:text-slate-400">
                {activeLocationRule
                  ? `Stricter app caps enforced (${activeLocationRule.allowedHoursStart}–${activeLocationRule.allowedHoursEnd}): ${activeLocationRule.appLimits
                      .map((l) => `${l.appName} ${l.limitMinutes}m`)
                      .join(', ')}.`
                  : 'Standard daily limits apply. Enable or enter a study zone in Settings > Location Rules to tighten distracting app limits automatically.'}
              </p>
            </div>

            <div className="space-y-2">
              <h4 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Recent Focus Sessions ({state.focusHistory.length})
              </h4>
              <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-48 overflow-y-auto">
                {state.focusHistory.slice(0, 5).map((f) => (
                  <div key={f.id} className="py-2.5 flex items-center justify-between gap-3 text-xs">
                    <div className="min-w-0">
                      <p className="font-medium text-slate-900 dark:text-slate-100 truncate">{f.taskName}</p>
                      <p className="text-slate-500 dark:text-slate-400">
                        {f.overrideUsed ? 'Ended early (override)' : 'Completed cleanly'}
                      </p>
                    </div>
                    <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300 shrink-0">
                      {f.completedMinutes}/{f.plannedMinutes}m
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      </div>

      {/* Screen-Time Dashboard & App Limits */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <Smartphone className="w-5 h-5 text-slate-700 dark:text-slate-300" />
              <h2 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Screen-Time Dashboard & App Usage Limits
              </h2>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400">
              Monitor distracting vs study screen time, customize daily caps, and configure focus restrictions.
            </p>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newAppName.trim()) return;
              const limit = Math.max(5, Number.parseInt(newAppLimitMin, 10) || 45);
              addAppLimit({
                appName: newAppName.trim(),
                category: 'Social',
                dailyLimitMinutes: limit,
                usedTodayMinutes: 0,
                weeklyMinutes: [0, 0, 0, 0, 0, 0, 0],
                restrictedInFocus: true,
                warned: false,
              });
              setNewAppName('');
              showToast(`Added app limit for ${newAppName.trim()} (${limit}m/day).`);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              aria-label="New app name"
              value={newAppName}
              onChange={(e) => setNewAppName(e.target.value)}
              placeholder="Add app (e.g., Reddit)"
              className="w-40 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
            />
            <input
              type="number"
              aria-label="Daily limit in minutes"
              min={5}
              max={360}
              value={newAppLimitMin}
              onChange={(e) => setNewAppLimitMin(e.target.value)}
              className="w-16 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1.5 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-xl bg-slate-900 dark:bg-white text-white dark:text-slate-900 px-3 py-1.5 text-xs font-semibold whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </form>
        </div>

        {/* Weekly Usage Chart */}
        <div className="h-56 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={weeklyChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" opacity={0.4} />
              <XAxis dataKey="day" tick={{ fontSize: 12 }} stroke="#64748b" />
              <YAxis tick={{ fontSize: 12 }} stroke="#64748b" unit="m" />
              <Tooltip />
              <Bar dataKey="study" name="Study Apps (min)" fill="#1D4ED8" radius={[6, 6, 0, 0]} isAnimationActive={false} />
              <Bar dataKey="distracting" name="Distracting Apps (min)" fill="#D97706" radius={[6, 6, 0, 0]} isAnimationActive={false} />
            </BarChart>
          </ResponsiveContainer>
        </div>

        {/* App-wise Table */}
        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
          {state.appLimits.map((app, idx) => {
            const policy = policies[idx];
            const effectiveLimit = policy?.effectiveLimitMinutes ?? app.dailyLimitMinutes;
            const pct = Math.min(100, Math.round((app.usedTodayMinutes / Math.max(1, effectiveLimit)) * 100));

            return (
              <div
                key={app.id}
                className="p-4 flex flex-col md:flex-row md:items-center justify-between gap-4"
              >
                <div className="space-y-1 min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2 text-sm">
                    <span className="font-semibold text-slate-900 dark:text-white">{app.appName}</span>
                    <span className="text-xs text-slate-500 dark:text-slate-400">· {app.category}</span>
                    {policy?.activeLocationName && (
                      <span className="text-xs text-blue-700 dark:text-blue-400 font-medium">
                        · {policy.activeLocationName} cap ({effectiveLimit}m)
                      </span>
                    )}
                    {policy?.status === 'exceeded' && (
                      <span className="text-xs font-semibold text-red-600 dark:text-red-400 inline-flex items-center gap-1">
                        <AlertTriangle className="w-3.5 h-3.5" /> Limit Exceeded
                      </span>
                    )}
                    {policy?.status === 'warning' && (
                      <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
                        · Approaching Limit
                      </span>
                    )}
                  </div>
                  <div className="h-2 max-w-md rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className={`h-full transition-all ${
                        policy?.status === 'exceeded'
                          ? 'bg-red-600'
                          : policy?.status === 'warning'
                            ? 'bg-amber-500'
                            : 'bg-blue-600'
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs shrink-0">
                  <span className="font-mono tabular-nums text-slate-700 dark:text-slate-300">
                    {app.usedTodayMinutes} / {effectiveLimit}m
                  </span>
                  <button
                    type="button"
                    onClick={() => updateAppLimit(app.id, { usedTodayMinutes: app.usedTodayMinutes + 10 })}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 font-medium text-slate-700 dark:text-slate-200"
                  >
                    +10m Log
                  </button>
                  <label className="inline-flex items-center gap-1.5">
                    <span className="text-slate-500">Cap:</span>
                    <input
                      type="number"
                      min={10}
                      max={480}
                      value={app.dailyLimitMinutes}
                      onChange={(e) =>
                        updateAppLimit(app.id, {
                          dailyLimitMinutes: Math.max(10, Number(e.target.value) || 60),
                        })
                      }
                      className="w-16 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1 font-mono tabular-nums text-slate-900 dark:text-white"
                    />
                  </label>
                  <label className="inline-flex items-center gap-1.5 cursor-pointer text-slate-600 dark:text-slate-300">
                    <input
                      type="checkbox"
                      checked={app.restrictedInFocus}
                      onChange={(e) => updateAppLimit(app.id, { restrictedInFocus: e.target.checked })}
                    />
                    <span>Restrict in Focus</span>
                  </label>
                </div>
              </div>
            );
          })}
        </div>

        {/* Honest Platform Capability Disclosure */}
        <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 text-xs text-slate-600 dark:text-slate-400 flex items-start gap-2.5 leading-relaxed">
          <Info className="w-4 h-4 shrink-0 mt-0.5 text-blue-600 dark:text-blue-400" />
          <div>
            <strong className="text-slate-900 dark:text-slate-200">Platform Capability Notice:</strong> Standard web browsers and iOS Safari cannot directly pause or force-close third-party mobile apps. In the web &amp; PWA build, Tcmd.A tracks sessions, enforces distraction-free Focus Mode, triggers usage warnings, and applies location policies. On Android companion builds, OS-level app blocking requires explicit user consent for{' '}
            <code className="font-mono">UsageStatsManager</code> and <code className="font-mono">AccessibilityService</code> permissions.
          </div>
        </div>
      </section>
    </div>
  );
};
