import React, { useMemo, useState } from 'react';
import {
  ArrowRight,
  Brain,
  Check,
  CheckCircle2,
  Cloud,
  CloudOff,
  Database,
  Download,
  Edit3,
  History,
  LogIn,
  LogOut,
  Pin,
  Plus,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Target,
  Trash2,
  TrendingUp,
  X,
} from 'lucide-react';
import { useSonal } from '../context/SonalContext';
import type {
  AuditChangeSource,
  GoalRecord,
  PersonalMemory,
  PersonalMemoryCategory,
  PredictionOutcome,
} from '../types/sonal';
import type { RecommendationPillar } from '../utils/recommendationsEngine';

type LifeMemoryTab = 'memories' | 'predictions' | 'goals' | 'audit' | 'database';

const MEMORY_CATEGORIES: Array<{ id: PersonalMemoryCategory; label: string }> = [
  { id: 'habit', label: 'Habit' },
  { id: 'productivity', label: 'Productivity' },
  { id: 'study_time', label: 'Study Time' },
  { id: 'duration', label: 'Task Duration' },
  { id: 'distraction', label: 'Distraction' },
  { id: 'procrastination', label: 'Procrastination' },
  { id: 'learning', label: 'Learning' },
  { id: 'sleep', label: 'Sleep & Wake' },
  { id: 'goal', label: 'Goal' },
  { id: 'preference', label: 'Preference' },
];

const PILLAR_LABELS: Record<RecommendationPillar, string> = {
  better_schedules: 'Better Schedules',
  better_estimates: 'Better Estimates',
  smarter_suggestions: 'Smarter Suggestions',
};

const SOURCE_LABELS: Record<AuditChangeSource, string> = {
  user_ui: 'User Edit',
  voice_command: 'Voice Command',
  ai_suggestion: 'AI Suggestion',
  adaptive_scheduler: 'Adaptive Scheduler',
  system_migration: 'System Migration',
};

export const LifeMemoryView: React.FC = () => {
  const {
    state,
    authUser,
    cloudSyncStatus,
    lastCloudSyncAt,
    signInGoogle,
    signOutGoogle,
    syncNowToCloud,
    wipeCloudAndLocalData,
    predictionAccuracy,
    personalizedRecommendations,
    runMemoryAndPredictionRefresh,
    addPersonalMemory,
    updatePersonalMemory,
    togglePinMemory,
    promoteMemoryToLongTerm,
    deletePersonalMemory,
    evaluatePrediction,
    applyRecommendation,
    dismissRecommendation,
    addGoal,
    toggleGoalMilestone,
    updateGoalStatus,
    deleteGoal,
    updatePrivacyConsents,
    showToast,
  } = useSonal();

  const [tab, setTab] = useState<LifeMemoryTab>('memories');
  const [refreshing, setRefreshing] = useState(false);

  // Memories filter & add/edit state
  const [scopeFilter, setScopeFilter] = useState<'all' | 'long_term' | 'temporary'>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | PersonalMemoryCategory>('all');
  const [memTitle, setMemTitle] = useState('');
  const [memContent, setMemContent] = useState('');
  const [memCategory, setMemCategory] = useState<PersonalMemoryCategory>('habit');
  const [memScope, setMemScope] = useState<'long_term' | 'temporary'>('long_term');
  const [memError, setMemError] = useState<string | null>(null);
  const [editingMemId, setEditingMemId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editScope, setEditScope] = useState<'long_term' | 'temporary'>('long_term');

  // Prediction evaluation drafts
  const [evalDrafts, setEvalDrafts] = useState<Record<string, { actual: string; note: string }>>({});

  // Goal add form
  const [goalTitle, setGoalTitle] = useState('');
  const [goalCategory, setGoalCategory] = useState('Academic');
  const [goalDate, setGoalDate] = useState(() => new Date(Date.now() + 45 * 86400000).toISOString().slice(0, 10));
  const [goalMilestones, setGoalMilestones] = useState('');
  const [goalError, setGoalError] = useState<string | null>(null);

  // Audit Log filter & pagination
  const [auditSourceFilter, setAuditSourceFilter] = useState<'all' | AuditChangeSource>('all');
  const [auditPage, setAuditPage] = useState(1);
  const AUDIT_PAGE_SIZE = 10;

  // Task History pagination
  const [taskHistPage, setTaskHistPage] = useState(1);
  const TASK_HIST_PAGE_SIZE = 8;

  // Delete confirmation
  const [confirmWipe, setConfirmWipe] = useState(false);

  const filteredMemories = useMemo(() => {
    return state.personalMemories.filter((m) => {
      if (scopeFilter !== 'all' && m.memoryScope !== scopeFilter) return false;
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      return true;
    });
  }, [categoryFilter, scopeFilter, state.personalMemories]);

  const filteredAudits = useMemo(() => {
    return state.auditLogs.filter((a) => auditSourceFilter === 'all' || a.changeSource === auditSourceFilter);
  }, [auditSourceFilter, state.auditLogs]);

  const totalAuditPages = Math.max(1, Math.ceil(filteredAudits.length / AUDIT_PAGE_SIZE));
  const pagedAudits = useMemo(() => {
    const start = (Math.min(auditPage, totalAuditPages) - 1) * AUDIT_PAGE_SIZE;
    return filteredAudits.slice(start, start + AUDIT_PAGE_SIZE);
  }, [auditPage, filteredAudits, totalAuditPages]);

  const totalTaskHistPages = Math.max(1, Math.ceil(state.taskHistory.length / TASK_HIST_PAGE_SIZE));
  const pagedTaskHistory = useMemo(() => {
    const start = (Math.min(taskHistPage, totalTaskHistPages) - 1) * TASK_HIST_PAGE_SIZE;
    return state.taskHistory.slice(start, start + TASK_HIST_PAGE_SIZE);
  }, [state.taskHistory, taskHistPage, totalTaskHistPages]);

  const handleRefreshEngine = async () => {
    setRefreshing(true);
    try {
      await runMemoryAndPredictionRefresh();
    } finally {
      setRefreshing(false);
    }
  };

  const handleCreateMemory = (e: React.FormEvent) => {
    e.preventDefault();
    if (!memTitle.trim() || !memContent.trim()) {
      setMemError('Please enter both a memory title and details.');
      return;
    }
    setMemError(null);
    addPersonalMemory({
      category: memCategory,
      title: memTitle.trim(),
      content: memContent.trim(),
      memoryScope: memScope,
      pinned: memScope === 'long_term',
    });
    setMemTitle('');
    setMemContent('');
  };

  const startEditMemory = (m: PersonalMemory) => {
    setEditingMemId(m.id);
    setEditTitle(m.title);
    setEditContent(m.content);
    setEditScope(m.memoryScope);
  };

  const saveEditMemory = (id: string) => {
    if (!editTitle.trim() || !editContent.trim()) return;
    updatePersonalMemory(id, {
      title: editTitle.trim(),
      content: editContent.trim(),
      memoryScope: editScope,
    });
    setEditingMemId(null);
    showToast('Updated personal memory.');
  };

  const handleCreateGoal = (e: React.FormEvent) => {
    e.preventDefault();
    if (!goalTitle.trim()) {
      setGoalError('Please enter a goal title.');
      return;
    }
    setGoalError(null);
    const milestones = goalMilestones
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    addGoal({
      title: goalTitle.trim(),
      category: goalCategory.trim() || 'Academic',
      targetDate: goalDate,
      milestones,
    });
    setGoalTitle('');
    setGoalMilestones('');
  };

  const handleExportFullMemory = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `sonal-life-memory-v${state.schemaVersion}-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported complete Personal Life Memory database JSON.');
  };

  const collectionStats = useMemo(
    () => [
      { label: 'Active Tasks', count: state.tasks.length },
      { label: 'Task History', count: state.taskHistory.length },
      { label: 'Routine History', count: state.scheduleHistory.length },
      { label: 'Daily Activity Logs', count: state.analyticsHistory.length },
      { label: 'Focus Sessions', count: state.focusHistory.length },
      { label: 'Learning Paths', count: state.learningPaths.length },
      { label: 'Goals & Milestones', count: state.goals.length },
      { label: 'Personal Memories', count: state.personalMemories.length },
      { label: 'Predictions', count: state.predictions.length },
      { label: 'Feedback & Corrections', count: state.feedbackLog.length },
      { label: 'Audit Change Logs', count: state.auditLogs.length },
      { label: 'AI Conversations', count: state.chatHistory.length },
      { label: 'Voice Commands', count: state.voiceHistory.length },
      { label: 'Screen-Time Limits', count: state.appLimits.length },
      { label: 'Study Locations', count: state.locations.length },
      { label: 'Health Reminders', count: state.health.reminders.length },
    ],
    [state]
  );

  const longTermCount = state.personalMemories.filter((m) => m.memoryScope === 'long_term').length;
  const tempCount = state.personalMemories.filter((m) => m.memoryScope === 'temporary').length;
  const pendingPredictionsCount = state.predictions.filter((p) => p.outcome === 'pending').length;

  return (
    <div className="space-y-6">
      {/* Header & Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="space-y-1">
          <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900 dark:text-white tracking-tight">
            Personal Life Memory & Learning Engine
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Structured historical records, long-term memory extraction, evidence-based predictions, and personalized recommendations under your control.
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleRefreshEngine()}
          disabled={refreshing}
          className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--theme-button-primary)] hover:bg-[var(--theme-button-primary-hover)] text-[var(--theme-button-text)] px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 disabled:opacity-60"
        >
          <RefreshCw className={`w-4 h-4 ${refreshing ? 'animate-spin' : ''}`} />
          <span>{refreshing ? 'Analyzing History…' : 'Refresh Patterns & Predictions'}</span>
        </button>
      </div>

      {/* Section Tab Bar */}
      <div
        role="tablist"
        aria-label="Life Memory modules"
        className="flex items-center gap-1 overflow-x-auto border-b border-slate-200 dark:border-slate-800"
      >
        {(
          [
            { id: 'memories', label: `Personal Memories (${state.personalMemories.length})`, icon: Brain },
            { id: 'predictions', label: `Predictions & Insights (${state.predictions.length})`, icon: TrendingUp },
            { id: 'goals', label: `Goals (${state.goals.length})`, icon: Target },
            { id: 'audit', label: `Change History (${state.auditLogs.length})`, icon: History },
            { id: 'database', label: 'Database & Privacy', icon: Database },
          ] as Array<{ id: LifeMemoryTab; label: string; icon: React.FC<{ className?: string }> }>
        ).map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setTab(item.id)}
              className={`inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-2.5 -mb-px text-xs sm:text-sm font-medium border-b-2 whitespace-nowrap shrink-0 ${
                active
                  ? 'border-[var(--theme-accent)] text-[var(--theme-accent-text)]'
                  : 'border-transparent text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: PERSONAL MEMORIES */}
      {tab === 'memories' && (
        <div className="space-y-6">
          {/* Scope & Category Filters */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-slate-800 w-fit">
              {(
                [
                  ['all', `All (${state.personalMemories.length})`],
                  ['long_term', `Long-Term (${longTermCount})`],
                  ['temporary', `Temporary (${tempCount})`],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setScopeFilter(id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                    scopeFilter === id
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2">
              <label htmlFor="memory-cat-filter" className="text-xs text-slate-500 dark:text-slate-400">
                Category:
              </label>
              <select
                id="memory-cat-filter"
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | PersonalMemoryCategory)}
                className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200"
              >
                <option value="all">All Categories</option>
                {MEMORY_CATEGORIES.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Add Custom Personal Memory Form */}
          <form
            onSubmit={handleCreateMemory}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white">
                Add Personal Memory or Preference
              </h3>
              <span className="text-xs text-slate-500 dark:text-slate-400">
                Stored separately from temporary observations
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5">
                <label htmlFor="new-mem-title" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Title
                </label>
                <input
                  id="new-mem-title"
                  type="text"
                  value={memTitle}
                  onChange={(e) => setMemTitle(e.target.value)}
                  placeholder="e.g., Prefer revision before 9 PM"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="md:col-span-3">
                <label htmlFor="new-mem-cat" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Category
                </label>
                <select
                  id="new-mem-cat"
                  value={memCategory}
                  onChange={(e) => setMemCategory(e.target.value as PersonalMemoryCategory)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  {MEMORY_CATEGORIES.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-4">
                <label htmlFor="new-mem-scope" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Memory Scope
                </label>
                <select
                  id="new-mem-scope"
                  value={memScope}
                  onChange={(e) => setMemScope(e.target.value as 'long_term' | 'temporary')}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                >
                  <option value="long_term">Long-Term Preference / Habit</option>
                  <option value="temporary">Temporary Context / Exam Week</option>
                </select>
              </div>

              <div className="md:col-span-9">
                <label htmlFor="new-mem-content" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Details
                </label>
                <input
                  id="new-mem-content"
                  type="text"
                  value={memContent}
                  onChange={(e) => setMemContent(e.target.value)}
                  placeholder="Describe the habit, study preference, or temporary constraint Sonal should remember…"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="md:col-span-3 flex items-end">
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white px-4 py-2 text-sm font-semibold transition-colors"
                >
                  <Plus className="w-4 h-4" />
                  <span>Save Memory</span>
                </button>
              </div>
            </div>

            {memError && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400 font-medium">
                {memError}
              </p>
            )}
          </form>

          {/* Memory Cards List */}
          {filteredMemories.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center text-sm text-slate-500 dark:text-slate-400">
              No personal memories match the selected filter. Add a custom memory above or click Refresh Patterns & Predictions.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredMemories.map((mem) => {
                const isEditing = editingMemId === mem.id;
                return (
                  <article
                    key={mem.id}
                    className={`rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 border-l-4 p-4 sm:p-5 space-y-3 ${
                      mem.memoryScope === 'long_term'
                        ? 'border-l-[var(--theme-accent)]'
                        : 'border-l-amber-500'
                    }`}
                  >
                    {isEditing ? (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          <input
                            type="text"
                            aria-label="Edit memory title"
                            value={editTitle}
                            onChange={(e) => setEditTitle(e.target.value)}
                            className="sm:col-span-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-sm text-slate-900 dark:text-white"
                          />
                          <select
                            aria-label="Edit memory scope"
                            value={editScope}
                            onChange={(e) => setEditScope(e.target.value as 'long_term' | 'temporary')}
                            className="rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                          >
                            <option value="long_term">Long-Term</option>
                            <option value="temporary">Temporary</option>
                          </select>
                        </div>
                        <textarea
                          aria-label="Edit memory details"
                          rows={2}
                          value={editContent}
                          onChange={(e) => setEditContent(e.target.value)}
                          className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => saveEditMemory(mem.id)}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--theme-button-primary)] text-[var(--theme-button-text)] px-3 py-1.5 text-xs font-semibold"
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>Save Changes</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => setEditingMemId(null)}
                            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300"
                          >
                            <X className="w-3.5 h-3.5" />
                            <span>Cancel</span>
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                        <div className="space-y-1.5 min-w-0">
                          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
                            <span className="font-semibold text-slate-800 dark:text-slate-200">
                              {mem.memoryScope === 'long_term' ? 'Long-Term' : 'Temporary'}
                            </span>
                            <span>·</span>
                            <span className="capitalize">{mem.category.replace('_', ' ')}</span>
                            <span>·</span>
                            <span className="font-mono tabular-nums">
                              {Math.round(mem.confidence * 100)}% confidence
                            </span>
                            <span>·</span>
                            <span className="font-mono tabular-nums">
                              {mem.evidenceCount} evidence record{mem.evidenceCount === 1 ? '' : 's'}
                            </span>
                            <span>·</span>
                            <span className="capitalize">{mem.source.replace('_', ' ')}</span>
                          </div>
                          <h4 className="font-display font-bold text-base text-slate-900 dark:text-white">
                            {mem.title}
                          </h4>
                          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                            {mem.content}
                          </p>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {mem.memoryScope === 'temporary' && (
                            <button
                              type="button"
                              onClick={() => promoteMemoryToLongTerm(mem.id)}
                              className="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 whitespace-nowrap"
                            >
                              Promote to Long-Term
                            </button>
                          )}
                          <button
                            type="button"
                            aria-label={mem.pinned ? `Unpin memory '${mem.title}'` : `Pin memory '${mem.title}'`}
                            onClick={() => togglePinMemory(mem.id)}
                            className={`p-2 rounded-lg border transition-colors ${
                              mem.pinned
                                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-400'
                                : 'border-slate-200 dark:border-slate-700 text-slate-500 hover:bg-slate-50 dark:hover:bg-slate-800'
                            }`}
                          >
                            <Pin className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Edit memory '${mem.title}'`}
                            onClick={() => startEditMemory(mem)}
                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            aria-label={`Delete memory '${mem.title}'`}
                            onClick={() => deletePersonalMemory(mem.id)}
                            className="p-2 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-red-600 hover:border-red-200 dark:hover:border-red-900"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: PREDICTIONS, ACCURACY & PERSONALIZED RECOMMENDATIONS */}
      {tab === 'predictions' && (
        <div className="space-y-6">
          {/* Accuracy KPI Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Measurable Accuracy</p>
              <p
                data-testid="prediction-accuracy-kpi"
                className="mt-1 font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white"
              >
                {predictionAccuracy.accuracyPercent !== null ? `${predictionAccuracy.accuracyPercent}%` : '—'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {predictionAccuracy.accurateCount} accurate · {predictionAccuracy.partialCount} partial
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Evaluated Forecasts</p>
              <p className="mt-1 font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {predictionAccuracy.evaluatedCount}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Predicted vs actual verified
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Pending Review</p>
              <p className="mt-1 font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {pendingPredictionsCount}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Awaiting real outcome check
              </p>
            </div>
            <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4">
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Feedback Corrections</p>
              <p className="mt-1 font-display text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white">
                {state.feedbackLog.length}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                Calibrating future confidence
              </p>
            </div>
          </div>

          {/* Tier 4: Personalized Recommendations (Better Schedules, Better Estimates, Smarter Suggestions) */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--theme-accent-text)]" />
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                  Personalized Recommendations
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Better schedules · Better estimates · Smarter suggestions
              </p>
            </div>

            {!state.privacyConsents.consentAnalytics ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Behavioral analytics consent is currently paused. Enable it in Database & Privacy to receive personalized recommendations.
              </p>
            ) : personalizedRecommendations.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No active recommendations right now. Complete or update a few tasks and click Refresh Patterns & Predictions.
              </p>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {personalizedRecommendations.map((rec) => (
                  <div
                    key={rec.id}
                    className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-4 flex flex-col justify-between gap-3"
                  >
                    <div className="space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs">
                        <span className="font-semibold text-blue-700 dark:text-blue-400">
                          {PILLAR_LABELS[rec.pillar]}
                        </span>
                        <span className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                          {Math.round(rec.confidence * 100)}% conf
                        </span>
                      </div>
                      <h4 className="font-display font-bold text-sm text-slate-900 dark:text-white">
                        {rec.title}
                      </h4>
                      <p className="text-xs text-slate-700 dark:text-slate-300 leading-relaxed">
                        {rec.description}
                      </p>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400">
                        Evidence: {rec.evidence}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => applyRecommendation(rec)}
                        className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--theme-button-primary)] hover:bg-[var(--theme-button-primary-hover)] text-[var(--theme-button-text)] px-3 py-1.5 text-xs font-semibold transition-colors"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>{rec.actionLabel}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => dismissRecommendation(rec)}
                        className="rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Dismiss
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Evidence-Based Predictions List */}
          <div className="space-y-3.5">
            <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
              Evidence-Based Forecasts & Predicted vs Actual Log
            </h3>
            {state.predictions.map((pred) => {
              const draft = evalDrafts[pred.id] || { actual: '', note: '' };
              const isPending = pred.outcome === 'pending';
              return (
                <article
                  key={pred.id}
                  className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3"
                >
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                        <span className="capitalize font-semibold text-slate-700 dark:text-slate-300">
                          {pred.category.replace('_', ' ')}
                        </span>
                        <span>·</span>
                        <span className="font-mono tabular-nums">
                          {Math.round(pred.confidence * 100)}% confidence
                        </span>
                        <span>·</span>
                        <span
                          className={`font-semibold ${
                            pred.outcome === 'accurate'
                              ? 'text-emerald-700 dark:text-emerald-400'
                              : pred.outcome === 'partially_accurate'
                                ? 'text-amber-700 dark:text-amber-400'
                                : pred.outcome === 'inaccurate'
                                  ? 'text-red-700 dark:text-red-400'
                                  : 'text-blue-700 dark:text-blue-400'
                          }`}
                        >
                          {pred.outcome === 'pending'
                            ? 'Pending verification'
                            : pred.outcome.replace('_', ' ')}
                        </span>
                      </div>
                      <h4 className="font-display font-bold text-base text-slate-900 dark:text-white">
                        {pred.title}
                      </h4>
                    </div>
                    <div className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-300 shrink-0">
                      Predicted: <strong>{pred.predictedValue}</strong>
                      {pred.actualValue && (
                        <>
                          {' '}
                          → Actual: <strong>{pred.actualValue}</strong>
                        </>
                      )}
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                    {pred.predictionText}
                  </p>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Evidence: {pred.evidenceSummary}
                  </p>

                  {pred.userFeedback && (
                    <p className="text-xs text-slate-600 dark:text-slate-300 bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2">
                      User feedback: {pred.userFeedback}
                    </p>
                  )}

                  {isPending && (
                    <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          aria-label={`Actual observed value for ${pred.title}`}
                          value={draft.actual}
                          onChange={(e) =>
                            setEvalDrafts((prev) => ({
                              ...prev,
                              [pred.id]: { ...draft, actual: e.target.value },
                            }))
                          }
                          placeholder={`Actual outcome (e.g., ${pred.predictedValue})`}
                          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                        <input
                          type="text"
                          aria-label={`Feedback note for ${pred.title}`}
                          value={draft.note}
                          onChange={(e) =>
                            setEvalDrafts((prev) => ({
                              ...prev,
                              [pred.id]: { ...draft, note: e.target.value },
                            }))
                          }
                          placeholder="Optional correction note to improve future predictions…"
                          className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
                        />
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {(
                          [
                            ['accurate', 'Mark Accurate', 'bg-emerald-700 hover:bg-emerald-800 text-white'],
                            ['partially_accurate', 'Partially Accurate', 'bg-amber-600 hover:bg-amber-700 text-white'],
                            ['inaccurate', 'Inaccurate', 'border border-red-300 dark:border-red-800 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30'],
                          ] as Array<[Exclude<PredictionOutcome, 'pending'>, string, string]>
                        ).map(([outcome, label, cls]) => (
                          <button
                            key={outcome}
                            type="button"
                            onClick={() =>
                              evaluatePrediction(
                                pred.id,
                                outcome,
                                draft.actual || pred.predictedValue,
                                draft.note
                              )
                            }
                            className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors ${cls}`}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: GOALS & MILESTONES */}
      {tab === 'goals' && (
        <div className="space-y-6">
          <form
            onSubmit={handleCreateGoal}
            className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
          >
            <h3 className="font-display font-bold text-sm text-slate-900 dark:text-white">
              Create Long-Term Goal & Milestones
            </h3>
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5">
                <label htmlFor="goal-title" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Goal Title
                </label>
                <input
                  id="goal-title"
                  type="text"
                  value={goalTitle}
                  onChange={(e) => setGoalTitle(e.target.value)}
                  placeholder="e.g., Master System Design Basics"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div className="md:col-span-3">
                <label htmlFor="goal-cat" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Category
                </label>
                <input
                  id="goal-cat"
                  type="text"
                  value={goalCategory}
                  onChange={(e) => setGoalCategory(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div className="md:col-span-4">
                <label htmlFor="goal-date" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Target Date
                </label>
                <input
                  id="goal-date"
                  type="date"
                  value={goalDate}
                  onChange={(e) => setGoalDate(e.target.value)}
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
                />
              </div>
              <div className="md:col-span-9">
                <label htmlFor="goal-milestones" className="block text-xs font-medium text-slate-600 dark:text-slate-400 mb-1">
                  Milestones (comma-separated)
                </label>
                <input
                  id="goal-milestones"
                  type="text"
                  value={goalMilestones}
                  onChange={(e) => setGoalMilestones(e.target.value)}
                  placeholder="Read DDIA Chapter 1, Design URL Shortener, Review Caching Patterns"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>
              <div className="md:col-span-3 flex items-end">
                <button
                  type="submit"
                  className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white px-4 py-2 text-sm font-semibold"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Goal</span>
                </button>
              </div>
            </div>
            {goalError && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400 font-medium">
                {goalError}
              </p>
            )}
          </form>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {state.goals.map((goal) => (
              <article
                key={goal.id}
                className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-0.5 min-w-0">
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {goal.category} · Target {goal.targetDate}
                    </p>
                    <h4 className="font-display font-bold text-base text-slate-900 dark:text-white">
                      {goal.title}
                    </h4>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <select
                      aria-label={`Status for goal '${goal.title}'`}
                      value={goal.status}
                      onChange={(e) => updateGoalStatus(goal.id, e.target.value as GoalRecord['status'])}
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-xs text-slate-800 dark:text-slate-200"
                    >
                      <option value="active">Active</option>
                      <option value="achieved">Achieved</option>
                      <option value="paused">Paused</option>
                    </select>
                    <button
                      type="button"
                      aria-label={`Delete goal '${goal.title}'`}
                      onClick={() => deleteGoal(goal.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {/* Progress Bar */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-slate-600 dark:text-slate-400">Milestone Completion</span>
                    <span className="font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                      {goal.progressPercent}%
                    </span>
                  </div>
                  <div className="h-2 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-[var(--theme-accent)] transition-all duration-300"
                      style={{ width: `${goal.progressPercent}%` }}
                    />
                  </div>
                </div>

                {/* Milestones */}
                <div className="space-y-2">
                  {goal.milestones.map((ms) => (
                    <label
                      key={ms.id}
                      className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer"
                    >
                      <input
                        type="checkbox"
                        checked={ms.done}
                        onChange={() => toggleGoalMilestone(goal.id, ms.id)}
                        className="rounded border-slate-300 dark:border-slate-600"
                      />
                      <span className={ms.done ? 'line-through text-slate-400 dark:text-slate-500' : ''}>
                        {ms.title}
                      </span>
                    </label>
                  ))}
                </div>
              </article>
            ))}
          </div>
        </div>
      )}

      {/* TAB 4: CHANGE HISTORY (IMMUTABLE AUDIT LOG) */}
      {tab === 'audit' && (
        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                Immutable Change & Learning Audit Log
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Every wake-up edit, task duration or priority change, goal milestone, and recommendation verdict is recorded with previous and new values.
              </p>
            </div>
            <select
              aria-label="Filter audit logs by source"
              value={auditSourceFilter}
              onChange={(e) => {
                setAuditSourceFilter(e.target.value as 'all' | AuditChangeSource);
                setAuditPage(1);
              }}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="all">All Change Sources ({state.auditLogs.length})</option>
              {(Object.keys(SOURCE_LABELS) as AuditChangeSource[]).map((src) => (
                <option key={src} value={src}>
                  {SOURCE_LABELS[src]}
                </option>
              ))}
            </select>
          </div>

          <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
            {pagedAudits.length === 0 ? (
              <div className="p-8 text-center text-sm text-slate-500 dark:text-slate-400">
                No audit changes recorded for this filter yet.
              </div>
            ) : (
              pagedAudits.map((log) => (
                <div key={log.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
                      <span className="font-semibold text-slate-700 dark:text-slate-300 capitalize">
                        {log.entityType.replace('_', ' ')}
                      </span>
                      <span>·</span>
                      <span>{SOURCE_LABELS[log.changeSource] || log.changeSource}</span>
                      <span>·</span>
                      <span className="font-mono tabular-nums">
                        {new Date(log.timestamp).toLocaleString()}
                      </span>
                    </div>
                    <p className="text-sm font-medium text-slate-900 dark:text-white">{log.summary}</p>
                    <p className="text-xs font-mono text-slate-600 dark:text-slate-400 flex flex-wrap items-center gap-1.5">
                      <span className="line-through opacity-75">{log.previousValue}</span>
                      <ArrowRight className="w-3 h-3 shrink-0" />
                      <span className="font-semibold text-slate-900 dark:text-slate-200">{log.newValue}</span>
                    </p>
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Pagination */}
          {totalAuditPages > 1 && (
            <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400">
              <span className="font-mono tabular-nums">
                Page {Math.min(auditPage, totalAuditPages)} of {totalAuditPages} ({filteredAudits.length} records)
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  disabled={auditPage <= 1}
                  onClick={() => setAuditPage((p) => Math.max(1, p - 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  type="button"
                  disabled={auditPage >= totalAuditPages}
                  onClick={() => setAuditPage((p) => Math.min(totalAuditPages, p + 1))}
                  className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* TAB 5: DATABASE, ARCHITECTURE & PRIVACY */}
      {tab === 'database' && (
        <div className="space-y-6">
          {/* 4-Tier Architecture Pipeline matching User's Recommended Architecture */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                Decoupled AI & Life Memory Architecture
              </h3>
              <span className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
                Schema v{state.schemaVersion} · Provider-Agnostic ({state.settings.aiProvider})
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-4 gap-3 text-xs">
              <div className="rounded-xl border border-blue-200/80 dark:border-blue-900/60 bg-blue-50/50 dark:bg-blue-950/20 p-3.5 space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">1. Tcmd.A App</p>
                <p className="text-slate-600 dark:text-slate-400">
                  Tasks · Routine · Study · Health · Sonal Voice · Settings
                </p>
              </div>
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3.5 space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">2. Backend API & Permissions</p>
                <p className="text-slate-600 dark:text-slate-400">
                  Auth · Consent checks · Data processing · APIs
                </p>
              </div>
              <div className="rounded-xl border border-emerald-200/80 dark:border-emerald-900/60 bg-emerald-50/40 dark:bg-emerald-950/20 p-3.5 space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">3. Database + AI Learning Engine</p>
                <p className="text-slate-600 dark:text-slate-400">
                  Cloud Firestore history & memories + Pattern & prediction engine
                </p>
              </div>
              <div className="rounded-xl border border-indigo-200/80 dark:border-indigo-900/60 bg-indigo-50/50 dark:bg-indigo-950/20 p-3.5 space-y-1">
                <p className="font-semibold text-slate-900 dark:text-white">4. Personalized Recommendations</p>
                <p className="text-slate-600 dark:text-slate-400">
                  Better schedules · Better estimates · Smarter suggestions
                </p>
              </div>
            </div>
          </section>

          {/* Cloud Firestore Account & Sync + Privacy Consents */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {authUser ? (
                    <Cloud className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                  ) : (
                    <CloudOff className="w-4 h-4 text-slate-400" />
                  )}
                  <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                    Cloud Firestore Database Account
                  </h3>
                </div>
                <span className="text-xs font-mono text-slate-500 dark:text-slate-400 capitalize">
                  {cloudSyncStatus}
                </span>
              </div>

              {authUser ? (
                <div className="space-y-3">
                  <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-3.5 text-xs space-y-1">
                    <p className="font-semibold text-slate-900 dark:text-white">
                      {authUser.displayName || 'Authenticated Student'}
                    </p>
                    <p className="text-slate-600 dark:text-slate-400">{authUser.email}</p>
                    {lastCloudSyncAt && (
                      <p className="text-slate-500 font-mono tabular-nums">
                        Last synced: {new Date(lastCloudSyncAt).toLocaleTimeString()}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void syncNowToCloud()}
                      className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--theme-button-primary)] text-[var(--theme-button-text)] px-3.5 py-2 text-xs font-semibold"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Sync to Cloud Firestore</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void signOutGoogle()}
                      className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-300"
                    >
                      <LogOut className="w-3.5 h-3.5" />
                      <span>Sign Out</span>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="space-y-3">
                  <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                    Your data persists automatically in Tcmd.A’s local &amp; server store. Sign in with Google to enable private, per-user Cloud Firestore sync with strict PII isolation and ownership rules.
                  </p>
                  <button
                    type="button"
                    onClick={() => void signInGoogle()}
                    className="inline-flex items-center gap-2 rounded-xl bg-[var(--theme-button-primary)] hover:bg-[var(--theme-button-primary-hover)] text-[var(--theme-button-text)] px-4 py-2.5 text-xs font-semibold transition-colors"
                  >
                    <LogIn className="w-4 h-4" />
                    <span>Sign in with Google for Cloud Sync</span>
                  </button>
                </div>
              )}
            </section>

            <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-4">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                  Granular Privacy Consents
                </h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                PII stays isolated in private storage; API keys are never stored in user records. Pause any intelligence module at any time.
              </p>
              <div className="space-y-2.5">
                {(
                  [
                    ['consentMemory', 'Personal Memory Extraction & Selective Context Retrieval'],
                    ['consentAnalytics', 'Behavioral Analytics, Predictions & Recommendations'],
                    ['consentLocation', 'Location-Based Study Context'],
                    ['consentVoiceHistory', 'Store Voice Command History'],
                  ] as const
                ).map(([key, label]) => (
                  <label
                    key={key}
                    className="flex items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-300 cursor-pointer py-1"
                  >
                    <span>{label}</span>
                    <input
                      type="checkbox"
                      checked={state.privacyConsents[key]}
                      onChange={(e) => updatePrivacyConsents({ [key]: e.target.checked })}
                    />
                  </label>
                ))}
              </div>
            </section>
          </div>

          {/* 16-Collection Structured Storage Summary */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
              Structured Database Collections (v{state.schemaVersion})
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
              {collectionStats.map((item) => (
                <div
                  key={item.label}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 flex items-center justify-between gap-2"
                >
                  <span className="text-xs text-slate-600 dark:text-slate-400 truncate">{item.label}</span>
                  <span className="text-sm font-mono tabular-nums font-bold text-slate-900 dark:text-white">
                    {item.count}
                  </span>
                </div>
              ))}
            </div>
          </section>

          {/* Paginated Task History (Planned vs Actual) */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                  Task Execution History (Planned vs Actual)
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Append-only record of completions, postponements, skips, and cancellations — never silently overwritten.
                </p>
              </div>
              <CheckCircle2 className="w-4 h-4 text-slate-400 shrink-0" />
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                    <th className="py-2 pr-3 font-medium">Task</th>
                    <th className="py-2 px-3 font-medium">Event</th>
                    <th className="py-2 px-3 font-medium">Priority</th>
                    <th className="py-2 px-3 font-medium">Planned</th>
                    <th className="py-2 px-3 font-medium">Actual</th>
                    <th className="py-2 pl-3 font-medium">Recorded</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {pagedTaskHistory.map((h) => (
                    <tr key={h.id}>
                      <td className="py-2.5 pr-3 font-medium text-slate-900 dark:text-white">
                        {h.taskName}
                      </td>
                      <td className="py-2.5 px-3 capitalize text-slate-700 dark:text-slate-300">
                        {h.eventType}
                      </td>
                      <td className="py-2.5 px-3 font-mono text-slate-600 dark:text-slate-400">
                        {h.priority}
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {h.plannedMinutes}m
                      </td>
                      <td className="py-2.5 px-3 font-mono tabular-nums font-semibold text-slate-900 dark:text-white">
                        {h.actualMinutes > 0 ? `${h.actualMinutes}m` : '—'}
                      </td>
                      <td className="py-2.5 pl-3 font-mono tabular-nums text-slate-500 dark:text-slate-400 whitespace-nowrap">
                        {new Date(h.timestamp).toLocaleDateString()}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {totalTaskHistPages > 1 && (
              <div className="flex items-center justify-between pt-2 text-xs text-slate-500">
                <span className="font-mono tabular-nums">
                  Page {Math.min(taskHistPage, totalTaskHistPages)} of {totalTaskHistPages}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    disabled={taskHistPage <= 1}
                    onClick={() => setTaskHistPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                  >
                    Previous
                  </button>
                  <button
                    type="button"
                    disabled={taskHistPage >= totalTaskHistPages}
                    onClick={() => setTaskHistPage((p) => Math.min(totalTaskHistPages, p + 1))}
                    className="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 disabled:opacity-40"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </section>

          {/* Export & Complete Deletion */}
          <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="space-y-1">
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                Data Portability & Right to Delete
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Export your entire historical Life Memory database or permanently delete both Cloud Firestore and local records.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleExportFullMemory}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 dark:border-slate-700 px-3.5 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export Full JSON</span>
              </button>

              {confirmWipe ? (
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      void wipeCloudAndLocalData();
                      setConfirmWipe(false);
                    }}
                    className="rounded-xl bg-red-600 text-white px-3.5 py-2 text-xs font-semibold"
                  >
                    Confirm Permanent Wipe
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmWipe(false)}
                    className="rounded-xl px-2.5 py-2 text-xs text-slate-500"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmWipe(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-red-200 dark:border-red-900 px-3.5 py-2 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete Cloud & Local Data</span>
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
};
