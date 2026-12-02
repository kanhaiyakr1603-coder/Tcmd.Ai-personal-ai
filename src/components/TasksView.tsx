import React, { useMemo, useState } from 'react';
import {
  Check,
  Clock,
  Copy,
  Edit3,
  Mic,
  Pause,
  Play,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { useSonal } from '../context/SonalContext';
import { Task, TaskPriority } from '../types/sonal';
import { PRIORITY_WEIGHT } from '../utils/adaptiveScheduler';

type StatusFilter = 'all' | 'today' | 'upcoming' | 'completed' | 'missed';
const PRIORITIES: TaskPriority[] = ['MOST_IMP', 'IMP', 'MID', 'LESS', 'LEAST'];

const PRIORITY_TEXT_COLOR: Record<TaskPriority, string> = {
  MOST_IMP: 'text-red-700 dark:text-red-400 font-semibold',
  IMP: 'text-amber-700 dark:text-amber-400 font-semibold',
  MID: 'text-blue-700 dark:text-blue-400 font-medium',
  LESS: 'text-slate-600 dark:text-slate-400',
  LEAST: 'text-slate-500 dark:text-slate-500',
};

function formatMMSS(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

interface TaskFormState {
  name: string;
  description: string;
  category: string;
  priority: TaskPriority;
  estimatedMinutes: string;
  preferredStartTime: string;
  deadline: string;
  recurrence: 'none' | 'daily' | 'weekdays' | 'weekly';
  notes: string;
  timerEnabled: boolean;
  subtasksText: string;
}

const EMPTY_FORM: TaskFormState = {
  name: '',
  description: '',
  category: 'Study',
  priority: 'IMP',
  estimatedMinutes: '45',
  preferredStartTime: '15:00',
  deadline: '',
  recurrence: 'daily',
  notes: '',
  timerEnabled: true,
  subtasksText: '',
};

export const TasksView: React.FC = () => {
  const {
    state,
    activeTimer,
    startTaskTimer,
    pauseTaskTimer,
    resumeTaskTimer,
    createTask,
    updateTask,
    deleteTask,
    duplicateTask,
    completeTask,
    postponeTask,
    toggleSubtask,
    openSonalDrawer,
    showToast,
  } = useSonal();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [priorityFilter, setPriorityFilter] = useState<TaskPriority | 'ALL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [editingTaskId, setEditingTaskId] = useState<string | null>(null);
  const [form, setForm] = useState<TaskFormState>(EMPTY_FORM);
  const [formError, setFormError] = useState<string | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const filteredTasks = useMemo(() => {
    return state.tasks
      .filter((t) => {
        if (statusFilter === 'completed') return t.status === 'completed';
        if (statusFilter === 'missed') return t.status === 'missed' || t.status === 'skipped' || t.status === 'postponed';
        if (statusFilter === 'today') return t.status !== 'completed';
        if (statusFilter === 'upcoming') return t.status === 'pending' || t.status === 'postponed';
        return true;
      })
      .filter((t) => (priorityFilter === 'ALL' ? true : t.priority === priorityFilter))
      .filter((t) => {
        if (!searchQuery.trim()) return true;
        const q = searchQuery.toLowerCase();
        return (
          t.name.toLowerCase().includes(q) ||
          t.category.toLowerCase().includes(q) ||
          t.description.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        if (a.status === 'completed' && b.status !== 'completed') return 1;
        if (a.status !== 'completed' && b.status === 'completed') return -1;
        return PRIORITY_WEIGHT[b.priority] - PRIORITY_WEIGHT[a.priority];
      });
  }, [priorityFilter, searchQuery, state.tasks, statusFilter]);

  const openCreateModal = () => {
    setEditingTaskId(null);
    setForm(EMPTY_FORM);
    setFormError(null);
    setModalOpen(true);
  };

  const openEditModal = (task: Task) => {
    setEditingTaskId(task.id);
    setForm({
      name: task.name,
      description: task.description,
      category: task.category,
      priority: task.priority,
      estimatedMinutes: String(task.estimatedMinutes),
      preferredStartTime: task.preferredStartTime,
      deadline: task.deadline || '',
      recurrence: task.recurrence,
      notes: task.notes,
      timerEnabled: task.timerEnabled,
      subtasksText: task.subtasks.map((s) => s.title).join('\n'),
    });
    setFormError(null);
    setModalOpen(true);
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = form.name.trim();
    const mins = Number.parseInt(form.estimatedMinutes, 10);

    if (!trimmedName) {
      setFormError('Task name is required.');
      return;
    }
    if (!Number.isFinite(mins) || mins < 5 || mins > 480) {
      setFormError('Estimated duration must be between 5 and 480 minutes.');
      return;
    }

    const subtasks = form.subtasksText
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((title, idx) => ({ id: `st-${Date.now()}-${idx}`, title, done: false }));

    if (editingTaskId) {
      updateTask(editingTaskId, {
        name: trimmedName,
        description: form.description.trim(),
        category: form.category.trim() || 'Study',
        priority: form.priority,
        estimatedMinutes: mins,
        preferredStartTime: form.preferredStartTime,
        deadline: form.deadline || undefined,
        recurrence: form.recurrence,
        notes: form.notes.trim(),
        timerEnabled: form.timerEnabled,
        subtasks,
      });
      showToast(`Updated "${trimmedName}".`);
    } else {
      createTask({
        name: trimmedName,
        description: form.description.trim(),
        category: form.category.trim() || 'Study',
        priority: form.priority,
        estimatedMinutes: mins,
        preferredStartTime: form.preferredStartTime,
        deadline: form.deadline || undefined,
        recurrence: form.recurrence,
        notes: form.notes.trim(),
        timerEnabled: form.timerEnabled,
        status: 'pending',
        subtasks,
      });
      showToast(`Created "${trimmedName}" (${form.priority}, ${mins}m).`);
    }
    setModalOpen(false);
  };

  const handleConfirmDelete = (taskId: string, name: string) => {
    deleteTask(taskId);
    setConfirmDeleteId(null);
    showToast(`Deleted "${name}".`);
  };

  return (
    <div className="space-y-6">
      {/* Header Actions */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
            Task Management & Priority Queue
          </h2>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Hierarchy: MOST_IMP &gt; IMP &gt; MID &gt; LESS &gt; LEAST · Timers activate automatically on start.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => openSonalDrawer('Create a new task')}
            className="inline-flex items-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-50 dark:hover:bg-slate-800 px-3.5 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 whitespace-nowrap"
          >
            <Mic className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <span>Voice Add</span>
          </button>
          <button
            type="button"
            onClick={openCreateModal}
            className="inline-flex items-center gap-2 rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            <span>Create Task</span>
          </button>
        </div>
      </div>

      {/* Filters & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1 p-1 bg-slate-200/70 dark:bg-slate-900 rounded-xl w-fit max-w-full overflow-x-auto">
          {(
            [
              ['all', 'All'],
              ['today', 'Today'],
              ['upcoming', 'Upcoming'],
              ['completed', 'Completed'],
              ['missed', 'Missed / Skipped'],
            ] as Array<[StatusFilter, string]>
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setStatusFilter(id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 sm:w-56">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="search"
              aria-label="Search tasks"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search tasks..."
              className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 pl-9 pr-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <select
            aria-label="Filter by priority"
            value={priorityFilter}
            onChange={(e) => setPriorityFilter(e.target.value as TaskPriority | 'ALL')}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-3 py-2 text-sm text-slate-800 dark:text-slate-200"
          >
            <option value="ALL">All Priorities</option>
            {PRIORITIES.map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Task List */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 divide-y divide-slate-100 dark:divide-slate-800">
        {filteredTasks.length === 0 ? (
          <div className="p-10 text-center space-y-3">
            <p className="text-base font-semibold text-slate-800 dark:text-slate-200">
              No tasks match this filter
            </p>
            <p className="text-sm text-slate-500 dark:text-slate-400">
              Create a new task or switch your filter view to see your full priority queue.
            </p>
            <button
              type="button"
              onClick={openCreateModal}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--sonal-accent)] text-white px-4 py-2 text-sm font-medium"
            >
              <Plus className="w-4 h-4" />
              <span>Create First Task</span>
            </button>
          </div>
        ) : (
          filteredTasks.map((task) => {
            const isTimerRunning = activeTimer?.taskId === task.id && activeTimer.running;
            const isTimerPaused = activeTimer?.taskId === task.id && !activeTimer.running;
            return (
              <article key={task.id} className="p-5 space-y-3">
                <div className="flex flex-col md:flex-row md:items-start justify-between gap-4">
                  <div className="flex items-start gap-3.5 min-w-0">
                    <button
                      type="button"
                      aria-label={
                        task.status === 'completed'
                          ? `Mark '${task.name}' pending`
                          : `Complete '${task.name}'`
                      }
                      onClick={() =>
                        task.status === 'completed'
                          ? updateTask(task.id, { status: 'pending' })
                          : completeTask(task.id)
                      }
                      className={`mt-0.5 w-6 h-6 rounded-lg border flex items-center justify-center shrink-0 transition-colors ${
                        task.status === 'completed'
                          ? 'bg-emerald-600 border-emerald-600 text-white'
                          : 'border-slate-300 dark:border-slate-600 hover:border-blue-600'
                      }`}
                    >
                      {task.status === 'completed' && <Check className="w-3.5 h-3.5" />}
                    </button>

                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs">
                        <span className={PRIORITY_TEXT_COLOR[task.priority]}>{task.priority}</span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="text-slate-500 dark:text-slate-400">{task.category}</span>
                        <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                        <span className="font-mono tabular-nums text-slate-600 dark:text-slate-400">
                          {task.preferredStartTime} ({task.estimatedMinutes}m)
                        </span>
                        {task.recurrence !== 'none' && (
                          <>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                            <span className="text-slate-500 dark:text-slate-400 capitalize">{task.recurrence}</span>
                          </>
                        )}
                        {task.status !== 'pending' && task.status !== 'completed' && (
                          <>
                            <span aria-hidden="true" className="text-slate-300 dark:text-slate-700">·</span>
                            <span className="text-blue-700 dark:text-blue-400 capitalize font-medium">
                              {task.status}
                            </span>
                          </>
                        )}
                      </div>

                      <h3
                        className={`text-base font-semibold ${
                          task.status === 'completed'
                            ? 'line-through text-slate-400 dark:text-slate-500'
                            : 'text-slate-900 dark:text-white'
                        }`}
                      >
                        {task.name}
                      </h3>

                      {task.description && (
                        <p className="text-sm text-slate-600 dark:text-slate-300">{task.description}</p>
                      )}

                      {task.subtasks.length > 0 && (
                        <div className="pt-2 space-y-1.5">
                          {task.subtasks.map((st) => (
                            <label key={st.id} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                              <input
                                type="checkbox"
                                checked={st.done}
                                onChange={() => toggleSubtask(task.id, st.id)}
                                className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                              />
                              <span className={st.done ? 'line-through text-slate-400' : ''}>{st.title}</span>
                            </label>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Right Actions */}
                  <div className="flex flex-wrap items-center gap-2 shrink-0 pl-9 md:pl-0">
                    {task.status !== 'completed' && (
                      <>
                        {isTimerRunning ? (
                          <button
                            type="button"
                            onClick={pauseTaskTimer}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-amber-600 text-white px-3 py-1.5 text-xs font-semibold font-mono tabular-nums"
                          >
                            <Pause className="w-3.5 h-3.5" />
                            <span>{formatMMSS(activeTimer.remainingSeconds)}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => (isTimerPaused ? resumeTaskTimer() : startTaskTimer(task.id))}
                            className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--theme-button-primary)] hover:bg-[var(--theme-button-primary-hover)] text-[var(--theme-button-text)] px-3 py-1.5 text-xs font-semibold"
                          >
                            <Play className="w-3.5 h-3.5" />
                            <span>{isTimerPaused ? formatMMSS(activeTimer.remainingSeconds) : 'Start Timer'}</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            postponeTask(task.id, 30);
                            showToast(`Postponed "${task.name}" by 30 minutes.`);
                          }}
                          className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>+30m</span>
                        </button>
                      </>
                    )}

                    <button
                      type="button"
                      aria-label={`Edit '${task.name}'`}
                      onClick={() => openEditModal(task)}
                      className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Duplicate '${task.name}'`}
                      onClick={() => {
                        duplicateTask(task.id);
                        showToast(`Duplicated "${task.name}".`);
                      }}
                      className="p-2 rounded-lg text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      <Copy className="w-4 h-4" />
                    </button>

                    {confirmDeleteId === task.id ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleConfirmDelete(task.id, task.name)}
                          className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold"
                        >
                          Confirm
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteId(null)}
                          className="px-2 py-1 rounded-lg text-xs text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                        >
                          Cancel
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        aria-label={`Delete '${task.name}'`}
                        onClick={() => setConfirmDeleteId(task.id)}
                        className="p-2 rounded-lg text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>
                </div>
              </article>
            );
          })
        )}
      </section>

      {/* Create / Edit Task Modal */}
      {modalOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="task-modal-title"
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 backdrop-blur-sm p-4"
        >
          <div className="w-full max-w-xl max-h-[90vh] overflow-y-auto rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl">
            <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
              <h3 id="task-modal-title" className="font-display text-lg font-bold text-slate-900 dark:text-white">
                {editingTaskId ? 'Edit Task' : 'Create New Task'}
              </h3>
              <button
                type="button"
                aria-label="Close task modal"
                onClick={() => setModalOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmitForm} noValidate className="mt-4 space-y-4">
              {formError && (
                <div role="alert" className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-800 px-3.5 py-2.5 text-sm text-red-700 dark:text-red-300">
                  {formError}
                </div>
              )}

              <div className="space-y-1">
                <label htmlFor="task-name" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Task Name *
                </label>
                <input
                  id="task-name"
                  type="text"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  placeholder="e.g., DSA – Dynamic Programming Drill"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="space-y-1">
                  <label htmlFor="task-priority" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Priority Level
                  </label>
                  <select
                    id="task-priority"
                    value={form.priority}
                    onChange={(e) => setForm({ ...form, priority: e.target.value as TaskPriority })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    {PRIORITIES.map((p) => (
                      <option key={p} value={p}>
                        {p}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1">
                  <label htmlFor="task-category" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Category
                  </label>
                  <input
                    id="task-category"
                    type="text"
                    value={form.category}
                    onChange={(e) => setForm({ ...form, category: e.target.value })}
                    placeholder="Coding, Exam Prep, Health..."
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="space-y-1">
                  <label htmlFor="task-duration" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Duration (min) *
                  </label>
                  <input
                    id="task-duration"
                    type="number"
                    min={5}
                    max={480}
                    value={form.estimatedMinutes}
                    onChange={(e) => setForm({ ...form, estimatedMinutes: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="task-start" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Preferred Start
                  </label>
                  <input
                    id="task-start"
                    type="time"
                    value={form.preferredStartTime}
                    onChange={(e) => setForm({ ...form, preferredStartTime: e.target.value })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm font-mono tabular-nums text-slate-900 dark:text-white"
                  />
                </div>

                <div className="space-y-1">
                  <label htmlFor="task-recurrence" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                    Recurrence
                  </label>
                  <select
                    id="task-recurrence"
                    value={form.recurrence}
                    onChange={(e) => setForm({ ...form, recurrence: e.target.value as Task['recurrence'] })}
                    className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                  >
                    <option value="none">One-time</option>
                    <option value="daily">Daily</option>
                    <option value="weekdays">Weekdays</option>
                    <option value="weekly">Weekly</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1">
                <label htmlFor="task-desc" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Description
                </label>
                <textarea
                  id="task-desc"
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  placeholder="Target outcome or study details..."
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <div className="space-y-1">
                <label htmlFor="task-subtasks" className="block text-xs font-medium text-slate-700 dark:text-slate-300">
                  Subtasks (one per line)
                </label>
                <textarea
                  id="task-subtasks"
                  rows={2}
                  value={form.subtasksText}
                  onChange={(e) => setForm({ ...form, subtasksText: e.target.value })}
                  placeholder="Solve Problem 1&#10;Review edge cases"
                  className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white"
                />
              </div>

              <label className="flex items-center gap-2.5 text-sm text-slate-700 dark:text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.timerEnabled}
                  onChange={(e) => setForm({ ...form, timerEnabled: e.target.checked })}
                  className="rounded border-slate-300 dark:border-slate-600 text-blue-600"
                />
                <span>Auto-activate countdown timer when starting this task</span>
              </label>

              <div className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-end gap-2.5">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white text-sm font-semibold transition-colors"
                >
                  {editingTaskId ? 'Save Changes' : 'Create Task'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
