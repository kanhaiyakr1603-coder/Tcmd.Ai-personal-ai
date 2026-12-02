import React, { useMemo, useState } from 'react';
import { Loader2, Sparkles, TrendingUp } from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useSonal } from '../context/SonalContext';
import { apiFetch } from '../lib/apiClient';
import { TaskPriority } from '../types/sonal';

const PRIORITIES: TaskPriority[] = ['MOST_IMP', 'IMP', 'MID', 'LESS', 'LEAST'];

export const AnalyticsView: React.FC = () => {
  const { state, activeTheme, overallLearningProgress, todayProductivityScore } = useSonal();
  const chartColors = activeTheme.charts;
  const [range, setRange] = useState<'daily' | 'weekly' | 'monthly'>('weekly');
  const [aiCoaching, setAiCoaching] = useState<string | null>(null);
  const [loadingReport, setLoadingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);

  const priorityStats = useMemo(() => {
    return PRIORITIES.map((p) => {
      const items = state.tasks.filter((t) => t.priority === p);
      const done = items.filter((t) => t.status === 'completed').length;
      const postponed = items.reduce((sum, t) => sum + t.postponeCount, 0);
      const plannedMin = items.reduce((sum, t) => sum + t.estimatedMinutes, 0);
      const rate = items.length > 0 ? Math.round((done / items.length) * 100) : 0;
      return { priority: p, total: items.length, done, postponed, plannedMin, rate };
    });
  }, [state.tasks]);

  const weeklyAvgScore = useMemo(() => {
    const arr = state.analyticsHistory;
    if (arr.length === 0) return todayProductivityScore;
    return Math.round(arr.reduce((sum, a) => sum + a.productivityScore, 0) / arr.length);
  }, [state.analyticsHistory, todayProductivityScore]);

  const totalWeeklyStudyHours = useMemo(
    () => Number(state.analyticsHistory.reduce((sum, a) => sum + a.studyHours, 0).toFixed(1)),
    [state.analyticsHistory]
  );

  const avgMostImpRate = useMemo(() => {
    const arr = state.analyticsHistory;
    if (arr.length === 0) return 0;
    return Math.round(arr.reduce((sum, a) => sum + a.mostImpRate, 0) / arr.length);
  }, [state.analyticsHistory]);

  const deterministicInsights = useMemo(() => {
    const list: string[] = [];
    list.push(`You averaged ${avgMostImpRate}% completion on MOST_IMP tasks across the last 7 days.`);
    const frequentlyPostponed = state.tasks.find((t) => t.postponeCount > 0);
    if (frequentlyPostponed) {
      list.push(
        `"${frequentlyPostponed.name}" has been postponed ${frequentlyPostponed.postponeCount} time(s). Consider starting it during your peak morning window (${state.settings.preferredStudyStart}).`
      );
    }
    const weekendDrop = state.analyticsHistory.find((d) => d.date === 'Sat' && d.wakeUpHour >= 8);
    if (weekendDrop) {
      list.push(
        'Later wake-ups on weekends correlated with higher distracting screen time — keep Auto-Optimize enabled for late mornings.'
      );
    }
    list.push(
      `Total logged study time this week is ${totalWeeklyStudyHours} hours with ${overallLearningProgress}% checklist mastery on your active learning path.`
    );
    return list;
  }, [avgMostImpRate, overallLearningProgress, state.analyticsHistory, state.settings.preferredStudyStart, state.tasks, totalWeeklyStudyHours]);

  const handleGenerateAiReport = async () => {
    setLoadingReport(true);
    setReportError(null);
    try {
      const summaryText = [
        `Weekly avg productivity score: ${weeklyAvgScore}%`,
        `MOST_IMP average completion: ${avgMostImpRate}%`,
        `Total study hours: ${totalWeeklyStudyHours}h`,
        `Learning progress: ${overallLearningProgress}%`,
        `Tasks: ${state.tasks.map((t) => `${t.name} (${t.priority}, ${t.status}, postponed ${t.postponeCount}x)`).join('; ')}`,
      ].join('\n');

      const res = await apiFetch('/api/ai/routine-analysis', {
        method: 'POST',
        body: JSON.stringify({ summary: summaryText, provider: state.settings.aiProvider }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not generate AI routine report.');
      setAiCoaching(data.text || '');
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'AI analysis failed.');
    } finally {
      setLoadingReport(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header & Range Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Analytics & AI Routine Analysis
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Track priority completion, study consistency, screen time, and constructive AI coaching.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-xl w-fit">
          {(['daily', 'weekly', 'monthly'] as const).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-medium capitalize ${
                range === r
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400'
              }`}
            >
              {r}
            </button>
          ))}
        </div>
      </div>

      {/* KPI Row */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Avg Productivity ({range})</p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {range === 'daily' ? todayProductivityScore : weeklyAvgScore}%
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">MOST_IMP Completion</p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {avgMostImpRate}%
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Logged Study Hours</p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {range === 'monthly' ? (totalWeeklyStudyHours * 4).toFixed(1) : totalWeeklyStudyHours}h
          </p>
        </div>
        <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Routine Consistency</p>
          <p className="mt-1.5 font-display text-2xl font-bold tabular-nums text-slate-900 dark:text-white">
            {state.streakDays} days
          </p>
        </div>
      </section>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
              Productivity Score & Study Hours
            </h3>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={state.analyticsHistory} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} opacity={0.65} />
                <XAxis dataKey="date" tick={{ fontSize: 12, fill: chartColors.axis }} stroke={chartColors.axis} />
                <YAxis tick={{ fontSize: 12, fill: chartColors.axis }} stroke={chartColors.axis} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: chartColors.tooltipBg,
                    borderColor: chartColors.tooltipBorder,
                    color: chartColors.tooltipText,
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Area
                  type="monotone"
                  dataKey="productivityScore"
                  name="Productivity %"
                  stroke={chartColors.series1}
                  fill={chartColors.series1Fill}
                  fillOpacity={0.2}
                  strokeWidth={2.2}
                  isAnimationActive={false}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
            Screen Time vs Distracting Minutes
          </h3>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={state.analyticsHistory} margin={{ top: 8, right: 8, left: -16, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke={chartColors.grid} opacity={0.65} />
                <XAxis dataKey="date" tick={{ fontSize: 12, fill: chartColors.axis }} stroke={chartColors.axis} />
                <YAxis tick={{ fontSize: 12, fill: chartColors.axis }} stroke={chartColors.axis} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: chartColors.tooltipBg,
                    borderColor: chartColors.tooltipBorder,
                    color: chartColors.tooltipText,
                    borderRadius: '12px',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="screenTimeMinutes" name="Total Screen (m)" fill={chartColors.series2} radius={[5, 5, 0, 0]} isAnimationActive={false} />
                <Bar dataKey="distractingMinutes" name="Distracting (m)" fill={chartColors.series3} radius={[5, 5, 0, 0]} isAnimationActive={false} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Priority-wise Performance Table */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4 overflow-x-auto">
        <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
          Priority-Wise Performance Breakdown
        </h3>
        <table className="w-full text-sm border-collapse min-w-[520px]">
          <thead>
            <tr className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
              <th className="text-left py-2.5 font-medium">Priority Tier</th>
              <th className="text-right py-2.5 font-medium">Completed / Total</th>
              <th className="text-right py-2.5 font-medium">Planned Time</th>
              <th className="text-right py-2.5 font-medium">Postponements</th>
              <th className="text-right py-2.5 font-medium">Completion Rate</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
            {priorityStats.map((row) => (
              <tr key={row.priority}>
                <td className="py-3 font-semibold text-slate-900 dark:text-white">{row.priority}</td>
                <td className="py-3 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                  {row.done} / {row.total}
                </td>
                <td className="py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  {row.plannedMin}m
                </td>
                <td className="py-3 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                  {row.postponed}
                </td>
                <td className="py-3 text-right font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-400">
                  {row.rate}%
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      {/* AI Routine Analysis & Recommendations */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
              Sonal AI Coaching & Weekly Recommendations
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Constructive schedule insights derived from your real completion and timing patterns.
            </p>
          </div>
          <button
            type="button"
            disabled={loadingReport}
            onClick={() => void handleGenerateAiReport()}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] disabled:opacity-60 text-white px-4 py-2 text-xs font-semibold whitespace-nowrap"
          >
            {loadingReport ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            <span>{loadingReport ? 'Analyzing...' : 'Generate Fresh AI Report'}</span>
          </button>
        </div>

        <ul className="space-y-2 text-sm text-slate-700 dark:text-slate-300">
          {deterministicInsights.map((insight, i) => (
            <li key={i} className="flex items-start gap-2">
              <span className="text-blue-600 dark:text-blue-400 font-bold">·</span>
              <span>{insight}</span>
            </li>
          ))}
        </ul>

        {reportError && (
          <p role="alert" className="text-xs text-red-600 dark:text-red-400">
            {reportError}
          </p>
        )}

        {aiCoaching && (
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 text-sm text-slate-800 dark:text-slate-200 leading-relaxed whitespace-pre-wrap">
            {aiCoaching}
          </div>
        )}
      </section>
    </div>
  );
};
