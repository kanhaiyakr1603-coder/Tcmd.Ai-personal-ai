import React, { useCallback, useEffect, useState } from 'react';
import {
  ArrowRight,
  Bot,
  CalendarClock,
  CheckSquare,
  ChevronLeft,
  ChevronRight,
  Clock,
  Filter,
  GraduationCap,
  History,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  Target,
  X,
} from 'lucide-react';
import { apiFetch } from '../lib/apiClient';
import { useSonal } from '../context/SonalContext';
import type { ActivityHistoryResponse, UnifiedHistoryActivityType } from '../types/sonal';

const ACTIVITY_TYPES: Array<{ id: 'all' | UnifiedHistoryActivityType; label: string }> = [
  { id: 'all', label: 'All Activity' },
  { id: 'task', label: 'Tasks' },
  { id: 'routine', label: 'Routines' },
  { id: 'study', label: 'Study & Focus' },
  { id: 'ai', label: 'AI & Voice' },
  { id: 'prediction', label: 'Predictions' },
  { id: 'goal', label: 'Goals' },
  { id: 'settings', label: 'Settings & Changes' },
];

type DatePreset = 'all' | 'today' | '7d' | '30d';

function getPresetDates(preset: DatePreset): { from: string; to: string } {
  if (preset === 'all') return { from: '', to: '' };
  const now = new Date();
  const to = now.toISOString().slice(0, 10);
  if (preset === 'today') return { from: to, to };
  const days = preset === '7d' ? 7 : 30;
  const start = new Date(now.getTime() - days * 86400000).toISOString().slice(0, 10);
  return { from: start, to };
}

function getTypeVisual(type: UnifiedHistoryActivityType) {
  switch (type) {
    case 'task':
      return {
        icon: CheckSquare,
        badge: 'bg-blue-50 text-blue-700 border-blue-200 dark:bg-blue-950/40 dark:text-blue-300 dark:border-blue-900',
        label: 'Task',
      };
    case 'routine':
      return {
        icon: CalendarClock,
        badge: 'bg-indigo-50 text-indigo-700 border-indigo-200 dark:bg-indigo-950/40 dark:text-indigo-300 dark:border-indigo-900',
        label: 'Routine',
      };
    case 'study':
      return {
        icon: GraduationCap,
        badge: 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-900',
        label: 'Study',
      };
    case 'ai':
      return {
        icon: Bot,
        badge: 'bg-violet-50 text-violet-700 border-violet-200 dark:bg-violet-950/40 dark:text-violet-300 dark:border-violet-900',
        label: 'AI / Voice',
      };
    case 'prediction':
      return {
        icon: Sparkles,
        badge: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-950/40 dark:text-amber-300 dark:border-amber-900',
        label: 'Prediction',
      };
    case 'goal':
      return {
        icon: Target,
        badge: 'bg-teal-50 text-teal-700 border-teal-200 dark:bg-teal-950/40 dark:text-teal-300 dark:border-teal-900',
        label: 'Goal',
      };
    default:
      return {
        icon: Settings,
        badge: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:border-slate-700',
        label: 'Change Log',
      };
  }
}

function formatTimestamp(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export const ActivityHistoryView: React.FC = () => {
  const { syncVersion } = useSonal();

  const [activityType, setActivityType] = useState<'all' | UnifiedHistoryActivityType>('all');
  const [category, setCategory] = useState<string>('all');
  const [datePreset, setDatePreset] = useState<DatePreset>('all');
  const [dateFrom, setDateFrom] = useState<string>('');
  const [dateTo, setDateTo] = useState<string>('');
  const [search, setSearch] = useState<string>('');
  const [page, setPage] = useState<number>(1);

  const [data, setData] = useState<ActivityHistoryResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const params = new URLSearchParams();
      if (activityType !== 'all') params.set('activityType', activityType);
      if (category !== 'all') params.set('category', category);
      if (dateFrom) params.set('dateFrom', dateFrom);
      if (dateTo) params.set('dateTo', dateTo);
      if (search.trim()) params.set('search', search.trim());
      params.set('page', String(page));
      params.set('pageSize', '25');

      const res = await apiFetch(`/api/history?${params.toString()}`);
      if (!res.ok) {
        const body = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(body.error || 'Could not load activity history.');
      }
      const payload = (await res.json()) as ActivityHistoryResponse;
      setData(payload);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to load activity history.');
    } finally {
      setLoading(false);
    }
  }, [activityType, category, dateFrom, dateTo, search, page]);

  useEffect(() => {
    if (!search.trim()) {
      void loadHistory();
      return;
    }
    const timer = window.setTimeout(() => {
      void loadHistory();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [loadHistory, syncVersion, search]);

  const applyPreset = (preset: DatePreset) => {
    setDatePreset(preset);
    const { from, to } = getPresetDates(preset);
    setDateFrom(from);
    setDateTo(to);
    setPage(1);
  };

  const resetFilters = () => {
    setActivityType('all');
    setCategory('all');
    setDatePreset('all');
    setDateFrom('');
    setDateTo('');
    setSearch('');
    setPage(1);
  };

  const summary = data?.summary;
  const hasActiveFilters =
    activityType !== 'all' || category !== 'all' || Boolean(dateFrom) || Boolean(dateTo) || Boolean(search.trim());

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <History className="w-5 h-5 text-blue-600 dark:text-blue-400" />
            <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
              Complete Activity History
            </h2>
          </div>
          <p className="text-sm text-slate-600 dark:text-slate-400 mt-0.5">
            Every task, routine adjustment, study session, AI interaction, prediction, and preference change preserved with timestamps.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void loadHistory()}
          className="inline-flex items-center gap-2 self-start sm:self-auto rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          <span>Refresh History</span>
        </button>
      </div>

      {/* Summary KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        {[
          { label: 'Recorded Events', value: summary ? String(summary.totalEvents) : '—' },
          { label: 'Tasks Completed', value: summary ? String(summary.tasksCompleted) : '—' },
          { label: 'Skipped / Deferred', value: summary ? String(summary.tasksSkippedOrPostponed) : '—' },
          { label: 'Routine Updates', value: summary ? String(summary.routineChanges) : '—' },
          { label: 'Study Time', value: summary ? `${summary.studyMinutes}m` : '—' },
          { label: 'AI & Voice Logs', value: summary ? String(summary.aiInteractionsCount) : '—' },
        ].map((card) => (
          <div
            key={card.label}
            className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-3.5"
          >
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400">{card.label}</p>
            <p className="font-display text-xl font-bold tabular-nums text-slate-900 dark:text-white mt-0.5">
              {card.value}
            </p>
          </div>
        ))}
      </div>

      {/* Filter Controls */}
      <section
        aria-label="Activity history filters"
        className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 sm:p-5 space-y-4"
      >
        {/* Type Tabs */}
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter by activity type">
          {ACTIVITY_TYPES.map((t) => {
            const active = activityType === t.id;
            return (
              <button
                key={t.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActivityType(t.id);
                  setPage(1);
                }}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[var(--theme-button-primary)] text-[var(--theme-button-text)]'
                    : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200/80 dark:hover:bg-slate-700'
                }`}
              >
                {t.label}
              </button>
            );
          })}
        </div>

        {/* Search, Category & Date Range */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-4 space-y-1">
            <label htmlFor="history-search" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Search History
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="history-search"
                type="search"
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search tasks, routines, settings, AI replies..."
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 pl-9 pr-3 py-2 text-xs text-slate-900 dark:text-white"
              />
            </div>
          </div>

          <div className="lg:col-span-2 space-y-1">
            <label htmlFor="history-category" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Category
            </label>
            <select
              id="history-category"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value);
                setPage(1);
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
            >
              <option value="all">All Categories</option>
              {(data?.categories || []).map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div className="lg:col-span-2 space-y-1">
            <label htmlFor="history-from" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
              From Date
            </label>
            <input
              id="history-from"
              type="date"
              value={dateFrom}
              onChange={(e) => {
                setDateFrom(e.target.value);
                setDatePreset('all');
                setPage(1);
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>

          <div className="lg:col-span-2 space-y-1">
            <label htmlFor="history-to" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
              To Date
            </label>
            <input
              id="history-to"
              type="date"
              value={dateTo}
              onChange={(e) => {
                setDateTo(e.target.value);
                setDatePreset('all');
                setPage(1);
              }}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-2 text-xs font-mono text-slate-900 dark:text-white"
            />
          </div>

          <div className="lg:col-span-2 flex items-center gap-1.5 flex-wrap">
            {(
              [
                ['all', 'All'],
                ['today', 'Today'],
                ['7d', '7d'],
                ['30d', '30d'],
              ] as const
            ).map(([presetId, label]) => (
              <button
                key={presetId}
                type="button"
                onClick={() => applyPreset(presetId)}
                className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border transition-colors ${
                  datePreset === presetId
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {hasActiveFilters && (
          <div className="flex items-center justify-between pt-1 border-t border-slate-100 dark:border-slate-800 text-xs">
            <span className="text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5" />
              <span>Showing {data?.totalFiltered ?? 0} matching events</span>
            </span>
            <button
              type="button"
              onClick={resetFilters}
              className="inline-flex items-center gap-1 text-blue-700 dark:text-blue-400 font-semibold hover:underline"
            >
              <X className="w-3.5 h-3.5" />
              <span>Clear Filters</span>
            </button>
          </div>
        )}
      </section>

      {/* Error State */}
      {errorMsg && (
        <div
          role="alert"
          className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-4 py-3 text-sm text-red-700 dark:text-red-300"
        >
          {errorMsg}
        </div>
      )}

      {/* Timeline List */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 overflow-hidden">
        {loading && !data ? (
          <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
            Loading your personal activity history...
          </div>
        ) : !data || data.items.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <p className="font-display font-semibold text-slate-800 dark:text-slate-200">
              No activity entries match your current filter
            </p>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Try clearing your search or selecting a wider date range.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-slate-100 dark:divide-slate-800">
            {data.items.map((item) => {
              const visual = getTypeVisual(item.activityType);
              const Icon = visual.icon;
              return (
                <article
                  key={item.id}
                  className="p-4 sm:p-5 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors flex flex-col sm:flex-row sm:items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <span
                      className={`mt-0.5 inline-flex items-center justify-center w-8 h-8 rounded-xl border shrink-0 ${visual.badge}`}
                    >
                      <Icon className="w-4 h-4" />
                    </span>
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[11px] font-semibold ${visual.badge}`}
                        >
                          {visual.label}
                        </span>
                        <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                          {item.category}
                        </span>
                      </div>
                      <h3 className="text-sm font-semibold text-slate-900 dark:text-white break-words">
                        {item.title}
                      </h3>
                      <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed break-words">
                        {item.summary}
                      </p>

                      {item.previousValue !== undefined && item.newValue !== undefined && (
                        <div className="inline-flex flex-wrap items-center gap-1.5 pt-1 text-[11px] font-mono">
                          <span className="px-2 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                            {item.previousValue}
                          </span>
                          <ArrowRight className="w-3 h-3 text-slate-400 shrink-0" />
                          <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950/50 text-blue-700 dark:text-blue-300 font-semibold">
                            {item.newValue}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-slate-400 font-mono tabular-nums shrink-0 sm:pt-0.5">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <time dateTime={item.timestamp}>{formatTimestamp(item.timestamp)}</time>
                  </div>
                </article>
              );
            })}
          </div>
        )}

        {/* Pagination */}
        {data && data.totalPages > 1 && (
          <div className="px-5 py-3.5 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs">
            <span className="text-slate-500 dark:text-slate-400">
              Page {data.page} of {data.totalPages} ({data.totalFiltered} events)
            </span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={data.page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span>Previous</span>
              </button>
              <button
                type="button"
                disabled={data.page >= data.totalPages}
                onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))}
                className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 font-medium text-slate-700 dark:text-slate-200 disabled:opacity-40"
              >
                <span>Next</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
