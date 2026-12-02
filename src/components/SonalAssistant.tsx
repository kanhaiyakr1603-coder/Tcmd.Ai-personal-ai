import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Check,
  Mic,
  MicOff,
  Plus,
  Radio,
  Send,
  Square,
  ThumbsDown,
  ThumbsUp,
  Trash2,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useSonal } from '../context/SonalContext';
import { apiFetch } from '../lib/apiClient';
import { AiProviderId } from '../types/sonal';
import { parseTimeToMinutes } from '../utils/adaptiveScheduler';
import { speakText, stopSpeaking } from '../utils/soundAlerts';
import { parseVoiceCommand, PendingTaskDraft } from '../utils/voiceCommandParser';
import { TcmdStarIcon } from './BrandMark';
import { SonalLiveVoice } from './SonalLiveVoice';

interface SonalAssistantProps {
  mode: 'page' | 'drawer';
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<{ 0: { transcript: string } }>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  start: () => void;
  stop: () => void;
  onresult: ((e: SpeechRecognitionEventLike) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
}

const QUICK_COMMANDS = [
  'What should I do now?',
  'Create a new task',
  'Optimize my entire day',
  'What should I study now?',
  'How much productive time is remaining today?',
  'Explain today’s missed tasks',
  'Remind me to drink water',
];

export const SonalAssistant: React.FC<SonalAssistantProps> = ({ mode }) => {
  const {
    state,
    activeSection,
    setActiveSection,
    providers,
    isSonalDrawerOpen,
    closeSonalDrawer,
    queuedSonalPrompt,
    clearQueuedSonalPrompt,
    createTask,
    updateTask,
    deleteTask,
    startTaskTimer,
    runQuickOptimize,
    approveOptimizedSchedule,
    logWaterGlass,
    appendChatMessage,
    clearChatHistory,
    appendVoiceLog,
    addAiMemory,
    deleteAiMemory,
    updateSettings,
    currentActiveTask,
    nextScheduledTask,
    buildAiContextSummary,
    recordFeedback,
    showToast,
  } = useSonal();

  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [listening, setListening] = useState(false);
  const [pendingDraft, setPendingDraft] = useState<PendingTaskDraft | null>(null);
  const [pendingDelete, setPendingDelete] = useState<{ taskId: string; taskName: string } | null>(null);
  const [sideTab, setSideTab] = useState<'chat' | 'live' | 'memory' | 'history'>('chat');
  const [drawerLiveMode, setDrawerLiveMode] = useState(false);
  const [newMemoryFact, setNewMemoryFact] = useState('');
  const [newMemoryCat, setNewMemoryCat] = useState<'habit' | 'preference' | 'goal' | 'schedule'>('habit');

  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const chatEndRef = useRef<HTMLDivElement | null>(null);

  const speakIfEnabled = useCallback(
    (text: string) => {
      if (state.settings.voiceEnabled) {
        speakText(text, state.settings.language, state.settings.voiceRate);
      }
    },
    [state.settings.language, state.settings.voiceEnabled, state.settings.voiceRate]
  );

  const handleSendText = useCallback(
    async (rawText: string, fromVoice = false) => {
      const text = rawText.trim();
      if (!text || sending) return;

      setInput('');
      setErrorMsg(null);
      appendChatMessage({ role: 'user', text, sectionContext: activeSection });

      const action = parseVoiceCommand(text, pendingDraft);

      // 1. Multi-turn incomplete task creation slot-filling
      if (action.type === 'ask_followup') {
        setPendingDraft(action.draft);
        appendChatMessage({ role: 'assistant', text: action.message, provider: 'sonal-voice', sectionContext: activeSection });
        if (fromVoice) appendVoiceLog(text, action.message);
        speakIfEnabled(action.message);
        return;
      }

      // 2. Complete task creation
      if (action.type === 'create_task') {
        setPendingDraft(null);
        const now = new Date();
        const nextHour = `${String(Math.min(22, now.getHours() + 1)).padStart(2, '0')}:00`;
        createTask(
          {
            name: action.name,
            description: 'Created via Sonal Assistant',
            category: 'Study',
            priority: action.priority,
            estimatedMinutes: action.estimatedMinutes,
            preferredStartTime: nextHour,
            recurrence: 'none',
            notes: '',
            timerEnabled: true,
            status: 'pending',
            subtasks: [],
          },
          fromVoice ? 'voice_command' : 'ai_suggestion'
        );
        appendChatMessage({
          role: 'assistant',
          text: action.message,
          provider: 'sonal-action',
          sectionContext: activeSection,
          actionSummary: `Created "${action.name}" · ${action.priority} · ${action.estimatedMinutes}m`,
        });
        if (fromVoice) appendVoiceLog(text, action.message);
        speakIfEnabled(action.message);
        showToast(`Created "${action.name}" (${action.priority})`);
        return;
      }

      setPendingDraft(null);

      // 3. Optimize day
      if (action.type === 'optimize_day') {
        const result = runQuickOptimize();
        approveOptimizedSchedule(result, 'Sonal AI Assistant command');
        const reply = `${result.summary} ${result.explanations.slice(0, 2).join(' ')}`.trim();
        appendChatMessage({
          role: 'assistant',
          text: reply,
          provider: 'sonal-action',
          sectionContext: activeSection,
          actionSummary: 'Optimized & approved today’s adaptive schedule',
        });
        if (fromVoice) appendVoiceLog(text, reply);
        speakIfEnabled(reply);
        return;
      }

      // 4. Update task duration
      if (action.type === 'update_duration') {
        const match = state.tasks.find((t) => t.name.toLowerCase().includes(action.taskQuery.toLowerCase()));
        const reply = match
          ? `Updated "${match.name}" duration from ${match.estimatedMinutes} minutes to ${action.minutes} minutes.`
          : `I couldn’t find a task matching "${action.taskQuery}". Please check the task name in Tasks.`;
        if (match) updateTask(match.id, { estimatedMinutes: action.minutes }, fromVoice ? 'voice_command' : 'ai_suggestion');
        appendChatMessage({ role: 'assistant', text: reply, provider: 'sonal-action', sectionContext: activeSection });
        if (fromVoice) appendVoiceLog(text, reply);
        speakIfEnabled(reply);
        return;
      }

      // 5. Update priority
      if (action.type === 'update_priority') {
        const match =
          action.taskQuery === 'latest'
            ? state.tasks[0]
            : state.tasks.find((t) => t.name.toLowerCase().includes(action.taskQuery.toLowerCase())) || state.tasks[0];
        const reply = match
          ? `Assigned ${action.priority} priority to "${match.name}".`
          : 'There are no tasks to update right now.';
        if (match) updateTask(match.id, { priority: action.priority }, fromVoice ? 'voice_command' : 'ai_suggestion');
        appendChatMessage({ role: 'assistant', text: reply, provider: 'sonal-action', sectionContext: activeSection });
        if (fromVoice) appendVoiceLog(text, reply);
        speakIfEnabled(reply);
        return;
      }

      // 6. Destructive delete confirmation
      if (action.type === 'delete_task_confirm') {
        const match = state.tasks.find((t) => t.name.toLowerCase().includes(action.taskQuery.toLowerCase()));
        if (!match) {
          const reply = `I didn’t find an active task matching "${action.taskQuery}".`;
          appendChatMessage({ role: 'assistant', text: reply, provider: 'sonal-action', sectionContext: activeSection });
          speakIfEnabled(reply);
          return;
        }
        setPendingDelete({ taskId: match.id, taskName: match.name });
        const reply = `Are you sure you want me to delete "${match.name}" (${match.priority})? Please confirm below.`;
        appendChatMessage({ role: 'assistant', text: reply, provider: 'sonal-action', sectionContext: activeSection });
        speakIfEnabled(reply);
        return;
      }

      // 7. Start next task
      if (action.type === 'start_next_task') {
        const target = currentActiveTask || nextScheduledTask;
        if (target) {
          startTaskTimer(target.id);
          const reply = `Started "${target.name}" (${target.priority}) with a ${target.estimatedMinutes}-minute countdown timer.`;
          appendChatMessage({ role: 'assistant', text: reply, provider: 'sonal-action', sectionContext: activeSection });
          if (fromVoice) appendVoiceLog(text, reply);
          speakIfEnabled(reply);
        } else {
          appendChatMessage({ role: 'assistant', text: 'All scheduled tasks are already completed!', provider: 'sonal-action' });
        }
        return;
      }

      // 8. Start Focus Mode
      if (action.type === 'start_focus') {
        setActiveSection('focus');
        const reply = 'Opened Focus Mode. Select your task and press Start Focus Session to block distractions.';
        appendChatMessage({ role: 'assistant', text: reply, provider: 'sonal-action', sectionContext: 'focus' });
        speakIfEnabled(reply);
        return;
      }

      // 9. What should I study now?
      if (action.type === 'what_to_study_now') {
        const target = currentActiveTask || nextScheduledTask;
        const reply = target
          ? `Based on your priority hierarchy and active timetable, work on "${target.name}" (${target.priority}, ${target.estimatedMinutes} min, scheduled at ${target.preferredStartTime}) right now.${
              nextScheduledTask && nextScheduledTask.id !== target.id
                ? ` After that, transition to "${nextScheduledTask.name}".`
                : ''
            }`
          : 'You have finished all planned tasks today! I recommend a 20-minute revision pass in the AI Learning Centre.';
        appendChatMessage({ role: 'assistant', text: reply, provider: 'sonal-action', sectionContext: activeSection });
        if (fromVoice) appendVoiceLog(text, reply);
        speakIfEnabled(reply);
        return;
      }

      // 10. Remaining productive time
      if (action.type === 'remaining_time') {
        const now = new Date();
        const nowMin = now.getHours() * 60 + now.getMinutes();
        const sleepMin = parseTimeToMinutes(state.settings.sleepTime);
        const rem = Math.max(0, sleepMin - nowMin - 30);
        const pendingMin = state.tasks
          .filter((t) => t.status !== 'completed' && t.status !== 'skipped')
          .reduce((acc, t) => acc + t.estimatedMinutes, 0);
        const reply = `You have ${Math.floor(rem / 60)}h ${rem % 60}m of productive time remaining before your ${state.settings.sleepTime} sleep wind-down, and ${Math.floor(pendingMin / 60)}h ${pendingMin % 60}m of pending tasks.${
          pendingMin > rem ? ' Say "Optimize my day" and I will protect your MOST_IMP tasks.' : ' Everything fits comfortably.'
        }`;
        appendChatMessage({ role: 'assistant', text: reply, provider: 'sonal-action', sectionContext: activeSection });
        if (fromVoice) appendVoiceLog(text, reply);
        speakIfEnabled(reply);
        return;
      }

      // 11. Explain missed tasks
      if (action.type === 'explain_missed') {
        const missed = state.tasks.filter((t) => t.status === 'missed' || t.status === 'skipped' || t.status === 'postponed');
        const reply =
          missed.length === 0
            ? 'Good news — you have zero missed or skipped tasks today.'
            : `You have ${missed.length} deferred/missed item(s): ${missed
                .map((m) => `${m.name} (${m.priority}, ${m.status})`)
                .join('; ')}. None were deleted; they remain ready for your next adaptive schedule.`;
        appendChatMessage({ role: 'assistant', text: reply, provider: 'sonal-action', sectionContext: activeSection });
        if (fromVoice) appendVoiceLog(text, reply);
        speakIfEnabled(reply);
        return;
      }

      // 12. Water reminder
      if (action.type === 'water_reminder') {
        logWaterGlass(1);
        const nextCount = state.health.waterGlassesToday + 1;
        const reply = `Logged water glass ${nextCount}/${state.health.waterTargetGlasses}. Your hourly hydration reminder stays active and respects deep focus blocks.`;
        appendChatMessage({ role: 'assistant', text: reply, provider: 'sonal-action', sectionContext: activeSection });
        if (fromVoice) appendVoiceLog(text, reply);
        speakIfEnabled(reply);
        return;
      }

      // 13. Roadmap or Teach next chapter
      if (action.type === 'generate_roadmap' || action.type === 'teach_next_chapter') {
        setActiveSection('learning');
        appendChatMessage({ role: 'assistant', text: action.message, provider: 'sonal-action', sectionContext: 'learning' });
        speakIfEnabled(action.message);
        return;
      }

      // 14. Delegate conversational / deep reasoning to server-side Gemini / Claude / Grok
      setSending(true);
      try {
        const res = await apiFetch('/api/ai/chat', {
          method: 'POST',
          body: JSON.stringify({
            message: text,
            provider: state.settings.aiProvider,
            sectionContext: activeSection,
            contextSummary: buildAiContextSummary(text),
            style: state.settings.aiResponseStyle,
            language: state.settings.language,
          }),
        });
        const data = (await res.json()) as { text?: string; providerUsed?: string; error?: string };
        if (!res.ok) {
          throw new Error(data.error || `AI request failed (${res.status})`);
        }
        const reply = data.text || 'I have reviewed your request.';
        appendChatMessage({
          role: 'assistant',
          text: reply,
          provider: data.providerUsed || state.settings.aiProvider,
          sectionContext: activeSection,
        });
        if (fromVoice) appendVoiceLog(text, reply);
        speakIfEnabled(reply);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to reach AI service.';
        setErrorMsg(msg);
      } finally {
        setSending(false);
      }
    },
    [
      activeSection,
      appendChatMessage,
      appendVoiceLog,
      approveOptimizedSchedule,
      buildAiContextSummary,
      createTask,
      currentActiveTask,
      logWaterGlass,
      nextScheduledTask,
      pendingDraft,
      runQuickOptimize,
      sending,
      setActiveSection,
      showToast,
      speakIfEnabled,
      startTaskTimer,
      state.health.waterGlassesToday,
      state.health.waterTargetGlasses,
      state.settings.aiProvider,
      state.settings.aiResponseStyle,
      state.settings.language,
      state.settings.sleepTime,
      state.tasks,
      updateTask,
    ]
  );

  // Auto-run queued prompt when opened from another screen
  useEffect(() => {
    if (mode === 'drawer' && isSonalDrawerOpen && queuedSonalPrompt) {
      const prompt = queuedSonalPrompt;
      clearQueuedSonalPrompt();
      void handleSendText(prompt, false);
    }
  }, [clearQueuedSonalPrompt, handleSendText, isSonalDrawerOpen, mode, queuedSonalPrompt]);

  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [state.chatHistory.length, sending]);

  const voiceEnabled = state.settings.voiceEnabled;

  const handleToggleVoice = useCallback(() => {
    const nextEnabled = !voiceEnabled;
    if (!nextEnabled) {
      stopSpeaking();
      if (listening) {
        recognitionRef.current?.stop();
        setListening(false);
      }
    }
    updateSettings({ voiceEnabled: nextEnabled });
    showToast(
      nextEnabled
        ? `${state.settings.assistantName} voice enabled — conversational voice feedback active.`
        : `${state.settings.assistantName} voice disabled — switched to silent text mode.`
    );
  }, [listening, showToast, state.settings.assistantName, updateSettings, voiceEnabled]);

  const toggleMicrophone = () => {
    if (!voiceEnabled) {
      setErrorMsg(`Voice mode is currently off. Turn on the Voice switch above to talk with ${state.settings.assistantName}.`);
      return;
    }
    if (listening) {
      recognitionRef.current?.stop();
      setListening(false);
      return;
    }
    const SpeechRecCtor =
      (window as unknown as { SpeechRecognition?: new () => SpeechRecognitionLike; webkitSpeechRecognition?: new () => SpeechRecognitionLike })
        .SpeechRecognition ||
      (window as unknown as { webkitSpeechRecognition?: new () => SpeechRecognitionLike }).webkitSpeechRecognition;

    if (!SpeechRecCtor) {
      setErrorMsg('Voice microphone recognition is not supported in this browser. Type your command below instead.');
      return;
    }

    stopSpeaking();
    const rec = new SpeechRecCtor();
    rec.lang = state.settings.language;
    rec.interimResults = false;
    rec.maxAlternatives = 1;
    rec.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript;
      if (transcript) {
        void handleSendText(transcript, true);
      }
    };
    rec.onerror = () => {
      setListening(false);
      setErrorMsg('Could not capture microphone audio. Check browser microphone permissions or type below.');
    };
    rec.onend = () => setListening(false);
    recognitionRef.current = rec;
    setListening(true);
    rec.start();
  };

  if (mode === 'drawer' && !isSonalDrawerOpen) return null;

  const content = (
    <div className="flex flex-col h-full bg-white dark:bg-slate-900">
      {/* Assistant Header */}
      <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <TcmdStarIcon variant="adaptive" round className="w-9 h-9 shrink-0" />
          <div className="min-w-0">
            <h2 className="font-display font-bold text-base text-slate-900 dark:text-white truncate">
              {state.settings.assistantName} AI Assistant
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
              {voiceEnabled ? 'Voice feedback on' : 'Silent text mode'} · Context: {activeSection}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {/* Quick Launch Live Voice (in Drawer or when on Chat tab) */}
          {mode === 'drawer' ? (
            <button
              type="button"
              onClick={() => {
                stopSpeaking();
                setDrawerLiveMode((v) => !v);
              }}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                drawerLiveMode
                  ? 'border-[var(--theme-accent)] bg-[var(--theme-button-primary)] text-[var(--theme-button-text)]'
                  : 'border-[var(--theme-accent-border)] bg-[var(--theme-accent-soft)] text-[var(--theme-accent-text)] hover:opacity-90'
              }`}
            >
              <Radio className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>{drawerLiveMode ? 'Text Chat' : 'Live Voice'}</span>
            </button>
          ) : (
            sideTab !== 'live' && (
              <button
                type="button"
                onClick={() => {
                  stopSpeaking();
                  setSideTab('live');
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--theme-button-primary)] hover:bg-[var(--theme-button-primary-hover)] px-3 py-1.5 text-xs font-semibold text-[var(--theme-button-text)] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Radio className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Talk Live</span>
              </button>
            )
          )}

          {/* Voice Mode Toggle Switch */}
          <button
            type="button"
            role="switch"
            aria-checked={voiceEnabled}
            aria-label={`Toggle ${state.settings.assistantName} AI voice feature`}
            onClick={handleToggleVoice}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/80 hover:bg-slate-100 dark:hover:bg-slate-800 px-2.5 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500"
          >
            {voiceEnabled ? (
              <Volume2 className="w-3.5 h-3.5 text-[var(--sonal-accent)] shrink-0" aria-hidden="true" />
            ) : (
              <VolumeX className="w-3.5 h-3.5 text-slate-400 shrink-0" aria-hidden="true" />
            )}
            <span>Voice</span>
            <span
              aria-hidden="true"
              className={`relative inline-flex h-4 w-7 items-center rounded-full transition-colors ${
                voiceEnabled ? 'bg-[var(--sonal-accent)]' : 'bg-slate-300 dark:bg-slate-600'
              }`}
            >
              <span
                className={`inline-block h-3 w-3 rounded-full bg-white shadow-xs transition-transform ${
                  voiceEnabled ? 'translate-x-3.5' : 'translate-x-0.5'
                }`}
              />
            </span>
          </button>

          {voiceEnabled && (
            <>
              <select
                aria-label="Assistant language"
                value={state.settings.language}
                onChange={(e) => updateSettings({ language: e.target.value as 'en-IN' | 'en-US' | 'hi-IN' })}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-2 py-1.5 text-xs text-slate-700 dark:text-slate-200"
              >
                <option value="en-IN">EN (India)</option>
                <option value="hi-IN">Hindi</option>
                <option value="en-US">EN (US)</option>
              </select>

              <button
                type="button"
                aria-label="Interrupt speaking"
                onClick={stopSpeaking}
                title="Stop speaking"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
              >
                <Square className="w-3.5 h-3.5" />
              </button>
            </>
          )}

          {mode === 'drawer' && (
            <button
              type="button"
              aria-label="Close Sonal assistant"
              onClick={closeSonalDrawer}
              className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      </div>

      {/* Mode tabs when on full Sonal AI page */}
      {mode === 'page' && (
        <div className="px-5 pt-3 flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800 pb-3">
          <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg overflow-x-auto">
            {(
              [
                ['live', 'Live Voice'],
                ['chat', 'AI Chat'],
                ['memory', `AI Memory (${state.aiMemory.length})`],
                ['history', `Voice Log (${state.voiceHistory.length})`],
              ] as Array<['live' | 'chat' | 'memory' | 'history', string]>
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setSideTab(id)}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  sideTab === id
                    ? id === 'live'
                      ? 'bg-[var(--theme-button-primary)] text-[var(--theme-button-text)] shadow-sm'
                      : 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                {id === 'live' && <Radio className="w-3.5 h-3.5" aria-hidden="true" />}
                <span>{label}</span>
              </button>
            ))}
          </div>

          {sideTab !== 'live' && (
            <div className="flex items-center gap-2">
              <label htmlFor="sonal-provider-select" className="text-xs text-slate-500 dark:text-slate-400">
                Engine:
              </label>
              <select
                id="sonal-provider-select"
                value={state.settings.aiProvider}
                onChange={(e) => updateSettings({ aiProvider: e.target.value as AiProviderId })}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-2.5 py-1 text-xs text-slate-800 dark:text-slate-200"
              >
                {providers.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name} {p.configured ? '(Ready)' : '(Server key not set)'}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>
      )}

      {/* Body Area */}
      {(mode === 'page' && sideTab === 'live') || (mode === 'drawer' && drawerLiveMode) ? (
        <div className="flex-1 min-h-0 overflow-hidden">
          <SonalLiveVoice
            compact={mode === 'drawer'}
            onSwitchToTextChat={() => {
              if (mode === 'drawer') {
                setDrawerLiveMode(false);
              } else {
                setSideTab('chat');
              }
            }}
          />
        </div>
      ) : sideTab === 'memory' && mode === 'page' ? (
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                Long-Term Student Memory
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Sonal uses these facts to personalize study advice and scheduling. You control everything stored here.
              </p>
            </div>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
              <input
                type="checkbox"
                checked={state.settings.aiMemoryEnabled}
                onChange={(e) => updateSettings({ aiMemoryEnabled: e.target.checked })}
              />
              <span>Memory Active</span>
            </label>
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (!newMemoryFact.trim()) return;
              addAiMemory(newMemoryCat, newMemoryFact.trim());
              setNewMemoryFact('');
              showToast('Added fact to Sonal AI memory.');
            }}
            className="flex flex-col sm:flex-row gap-2"
          >
            <select
              aria-label="Memory category"
              value={newMemoryCat}
              onChange={(e) => setNewMemoryCat(e.target.value as typeof newMemoryCat)}
              className="rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-800 dark:text-slate-200"
            >
              <option value="habit">Habit</option>
              <option value="goal">Goal</option>
              <option value="preference">Preference</option>
              <option value="schedule">Schedule</option>
            </select>
            <input
              type="text"
              value={newMemoryFact}
              onChange={(e) => setNewMemoryFact(e.target.value)}
              placeholder="e.g., I solve GATE PYQs best between 9 AM and 11 AM"
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white"
            />
            <button
              type="submit"
              className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--sonal-accent)] text-white px-4 py-2 text-sm font-medium"
            >
              <Plus className="w-4 h-4" />
              <span>Save</span>
            </button>
          </form>

          <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
            {state.aiMemory.map((m) => (
              <div key={m.id} className="p-3.5 flex items-center justify-between gap-3">
                <div>
                  <p className="text-xs text-blue-700 dark:text-blue-400 font-medium capitalize">{m.category}</p>
                  <p className="text-sm text-slate-800 dark:text-slate-200 mt-0.5">{m.fact}</p>
                </div>
                <button
                  type="button"
                  aria-label={`Delete memory '${m.fact}'`}
                  onClick={() => deleteAiMemory(m.id)}
                  className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            ))}
          </div>
        </div>
      ) : sideTab === 'history' && mode === 'page' ? (
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
            Voice Command History
          </h3>
          {state.voiceHistory.length === 0 ? (
            <p className="text-sm text-slate-500 dark:text-slate-400">
              No voice commands recorded yet. Tap the microphone button or speak a command to log interactions here.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {state.voiceHistory.map((v) => (
                <div key={v.id} className="p-3.5 space-y-1">
                  <p className="text-xs text-slate-500 font-mono tabular-nums">{new Date(v.timestamp).toLocaleString()}</p>
                  <p className="text-sm font-semibold text-slate-900 dark:text-white">“{v.command}”</p>
                  <p className="text-sm text-slate-600 dark:text-slate-300">{v.response}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        <>
          {/* Quick Action Strip */}
          <div className="px-5 py-2.5 border-b border-slate-100 dark:border-slate-800 flex items-center gap-2 overflow-x-auto">
            {QUICK_COMMANDS.map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => void handleSendText(cmd)}
                className="px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0"
              >
                {cmd}
              </button>
            ))}
          </div>

          {/* Chat Messages */}
          <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
            {state.chatHistory.length === 0 ? (
              <div className="py-12 text-center space-y-3">
                <TcmdStarIcon variant="auto" className="w-11 h-11 mx-auto" />
                <p className="text-sm font-semibold text-slate-800 dark:text-slate-200">
                  Hi! I&apos;m {state.settings.assistantName}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-xs mx-auto">
                  Your personal AI assistant inside Tcmd.A. Ask what to do next, create tasks by voice, optimize your timetable, or learn any topic step by step.
                </p>
              </div>
            ) : (
              state.chatHistory.map((msg) => (
                <div
                  key={msg.id}
                  className={`flex flex-col ${msg.role === 'user' ? 'items-end' : 'items-start'}`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                      msg.role === 'user'
                        ? 'bg-[var(--theme-button-primary)] text-[var(--theme-button-text)]'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100'
                    }`}
                  >
                    {msg.text}
                    {msg.actionSummary && (
                      <p className="mt-2 pt-2 border-t border-slate-200/60 dark:border-slate-700 text-xs font-medium text-emerald-700 dark:text-emerald-400 flex items-center gap-1.5">
                        <Check className="w-3.5 h-3.5 shrink-0" />
                        <span>{msg.actionSummary}</span>
                      </p>
                    )}
                  </div>
                  <div className="mt-1 flex items-center gap-2 text-[11px] text-slate-400 font-mono tabular-nums">
                    <span>
                      {msg.role === 'user' ? 'You' : state.settings.assistantName}
                      {msg.provider ? ` · ${msg.provider}` : ''}
                    </span>
                    {msg.role === 'assistant' && (
                      <span className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Mark reply helpful`}
                          onClick={() => {
                            recordFeedback('chat', msg.id, 'accepted', msg.text.slice(0, 120));
                            showToast('Thanks — feedback logged to Life Memory.');
                          }}
                          className="p-0.5 rounded hover:text-emerald-600 dark:hover:text-emerald-400"
                        >
                          <ThumbsUp className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Flag reply as incorrect`}
                          onClick={() => {
                            recordFeedback('chat', msg.id, 'rejected', `Needs correction: ${msg.text.slice(0, 100)}`);
                            showToast('Correction logged — Sonal will calibrate future advice.');
                          }}
                          className="p-0.5 rounded hover:text-red-600 dark:hover:text-red-400"
                        >
                          <ThumbsDown className="w-3 h-3" />
                        </button>
                      </span>
                    )}
                  </div>
                </div>
              ))
            )}

            {/* Pending Destructive Delete Confirmation */}
            {pendingDelete && (
              <div className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-4 space-y-2.5">
                <p className="text-sm font-medium text-red-900 dark:text-red-200">
                  Confirm deleting task “{pendingDelete.taskName}”?
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      deleteTask(pendingDelete.taskId);
                      appendChatMessage({
                        role: 'assistant',
                        text: `Deleted "${pendingDelete.taskName}" from your task list.`,
                        provider: 'sonal-action',
                      });
                      setPendingDelete(null);
                    }}
                    className="px-3.5 py-1.5 rounded-lg bg-red-600 text-white text-xs font-semibold"
                  >
                    Yes, Delete Task
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setPendingDelete(null);
                      appendChatMessage({ role: 'assistant', text: 'Cancelled deletion. Your task is safe.' });
                    }}
                    className="px-3.5 py-1.5 rounded-lg border border-slate-300 dark:border-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    Cancel
                  </button>
                </div>
              </div>
            )}

            {sending && (
              <div className="text-xs text-slate-500 dark:text-slate-400">
                {state.settings.assistantName} is thinking…
              </div>
            )}

            {errorMsg && (
              <div role="alert" className="rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/30 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                {errorMsg}
              </div>
            )}

            <div ref={chatEndRef} />
          </div>

          {/* Input Composer */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSendText(input, false);
            }}
            className="p-4 border-t border-slate-200 dark:border-slate-800 space-y-2"
          >
            {pendingDraft && (
              <div className="flex items-center justify-between text-xs text-blue-700 dark:text-blue-400 px-1">
                <span>
                  Guided task creation: awaiting <strong>{pendingDraft.step}</strong>
                </span>
                <button
                  type="button"
                  onClick={() => setPendingDraft(null)}
                  className="underline"
                >
                  Cancel
                </button>
              </div>
            )}

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={!voiceEnabled}
                aria-label={
                  !voiceEnabled
                    ? 'Voice input disabled while in silent text mode'
                    : listening
                      ? 'Stop voice listening'
                      : 'Start voice input'
                }
                title={
                  !voiceEnabled
                    ? 'Enable the Voice switch above to use microphone input'
                    : listening
                      ? 'Stop voice listening'
                      : 'Speak a command'
                }
                onClick={toggleMicrophone}
                className={`p-2.5 rounded-xl border transition-colors shrink-0 ${
                  !voiceEnabled
                    ? 'border-slate-200 dark:border-slate-800 text-slate-300 dark:text-slate-600 cursor-not-allowed'
                    : listening
                      ? 'bg-red-600 border-red-600 text-white cursor-pointer'
                      : 'border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer'
                }`}
              >
                {listening || !voiceEnabled ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              </button>

              <input
                type="text"
                aria-label="Message Sonal AI"
                value={input}
                onChange={(e) => setInput(e.target.value)}
                placeholder={
                  pendingDraft
                    ? `Type task ${pendingDraft.step}...`
                    : voiceEnabled
                      ? `Ask ${state.settings.assistantName} or give a voice command...`
                      : `Message ${state.settings.assistantName} in silent text mode...`
                }
                className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
              />

              <button
                type="submit"
                disabled={sending || !input.trim()}
                aria-label="Send message to Sonal"
                className="p-2.5 rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] disabled:opacity-50 text-white transition-colors shrink-0 cursor-pointer"
              >
                <Send className="w-4 h-4" />
              </button>
            </div>

            {state.chatHistory.length > 1 && (
              <div className="flex justify-end">
                <button
                  type="button"
                  onClick={clearChatHistory}
                  className="text-[11px] text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"
                >
                  Clear conversation
                </button>
              </div>
            )}
          </form>
        </>
      )}
    </div>
  );

  if (mode === 'drawer') {
    return (
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Global Sonal AI Assistant"
        className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-xs"
        onClick={closeSonalDrawer}
      >
        <div
          className="w-full max-w-md h-full border-l border-slate-200 dark:border-slate-800 shadow-2xl overflow-hidden"
          onClick={(e) => e.stopPropagation()}
        >
          {content}
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 overflow-hidden min-h-[600px] lg:h-[calc(100vh-11rem)] lg:min-h-[560px]">
      {content}
    </div>
  );
};
