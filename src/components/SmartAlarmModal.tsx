import React, { useEffect, useState } from 'react';
import { BellRing, Check, Clock, Play, RefreshCw, SkipForward, Volume2, X } from 'lucide-react';
import { useSonal } from '../context/SonalContext';
import { playAlarmTone, stopSpeaking } from '../utils/soundAlerts';

export const SmartAlarmModal: React.FC = () => {
  const {
    smartAlarm,
    dismissSmartAlarm,
    startTaskTimer,
    postponeTask,
    completeTask,
    updateTask,
    runQuickOptimize,
    approveOptimizedSchedule,
    openSonalDrawer,
    setActiveSection,
    state,
    showToast,
  } = useSonal();

  const [noResponseSec, setNoResponseSec] = useState(0);
  const [skipReason, setSkipReason] = useState('');
  const [showSkipInput, setShowSkipInput] = useState(false);

  useEffect(() => {
    if (!smartAlarm) {
      setNoResponseSec(0);
      setShowSkipInput(false);
      setSkipReason('');
      return;
    }
    const timer = window.setInterval(() => {
      setNoResponseSec((s) => {
        const next = s + 1;
        if (next > 0 && next % 15 === 0) {
          playAlarmTone(state.settings.alarmRingtoneType);
        }
        return next;
      });
    }, 1000);
    return () => window.clearInterval(timer);
  }, [smartAlarm, state.settings.alarmRingtoneType]);

  if (!smartAlarm) return null;

  const handleStart = () => {
    stopSpeaking();
    startTaskTimer(smartAlarm.taskId);
    dismissSmartAlarm();
    setActiveSection('focus');
  };

  const handleTenMin = () => {
    stopSpeaking();
    postponeTask(smartAlarm.taskId, 10);
    showToast(`Postponed "${smartAlarm.taskName}" by 10 minutes.`);
    dismissSmartAlarm();
  };

  const handleAlreadyDone = () => {
    stopSpeaking();
    completeTask(smartAlarm.taskId);
    showToast(`Marked "${smartAlarm.taskName}" as completed.`);
    dismissSmartAlarm();
  };

  const handleConfirmSkip = () => {
    stopSpeaking();
    updateTask(smartAlarm.taskId, {
      status: 'skipped',
      notes: skipReason ? `Skipped: ${skipReason}` : 'Skipped via Smart Alarm',
    });
    const opt = runQuickOptimize();
    approveOptimizedSchedule(opt, `Skipped "${smartAlarm.taskName}" via Smart Alarm`);
    dismissSmartAlarm();
  };

  const handleDontUnderstand = () => {
    stopSpeaking();
    const name = smartAlarm.taskName;
    dismissSmartAlarm();
    openSonalDrawer(`I don't understand how to approach my task "${name}". Break it down into 3 simple first steps.`);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="smart-alarm-heading"
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 backdrop-blur-sm p-4"
    >
      <div className="w-full max-w-lg rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 shadow-2xl">
        <div className="flex items-start justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-11 h-11 rounded-xl bg-blue-600/10 dark:bg-blue-500/20 text-blue-700 dark:text-blue-400 flex items-center justify-center shrink-0">
              <BellRing className="w-5 h-5" />
            </div>
            <div>
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                Smart Task Announcement · {smartAlarm.scheduledTime} · {smartAlarm.priority}
              </p>
              <h2 id="smart-alarm-heading" className="text-xl font-bold text-slate-900 dark:text-white mt-0.5">
                {smartAlarm.taskName}
              </h2>
            </div>
          </div>
          <button
            type="button"
            aria-label="Dismiss announcement"
            onClick={() => {
              stopSpeaking();
              dismissSmartAlarm();
            }}
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="mt-4 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700/70 p-4">
          <div className="flex items-center gap-2 text-xs font-medium text-blue-700 dark:text-blue-400 mb-1.5">
            <Volume2 className="w-3.5 h-3.5" />
            <span>{state.settings.assistantName} says</span>
          </div>
          <p className="text-sm text-slate-800 dark:text-slate-200 leading-relaxed">
            “It’s time for <strong>{smartAlarm.taskName}</strong>. Your scheduled duration is{' '}
            <span className="font-mono tabular-nums font-medium">{smartAlarm.durationMinutes} minutes</span>. Shall we start?”
          </p>
          {noResponseSec >= 15 && (
            <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
              No response for <span className="font-mono tabular-nums">{noResponseSec}s</span> — repeating {state.settings.alarmRingtoneType} ringtone alert.
            </p>
          )}
        </div>

        {showSkipInput ? (
          <div className="mt-4 space-y-3">
            <label htmlFor="skip-reason" className="block text-sm font-medium text-slate-700 dark:text-slate-300">
              Optional reason for skipping (helps Sonal optimize future schedules)
            </label>
            <input
              id="skip-reason"
              type="text"
              value={skipReason}
              onChange={(e) => setSkipReason(e.target.value)}
              placeholder="e.g., Feeling tired, need to finish lab assignment first"
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowSkipInput(false)}
                className="px-3.5 py-2 rounded-lg text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Back
              </button>
              <button
                type="button"
                onClick={handleConfirmSkip}
                className="px-4 py-2 rounded-lg bg-amber-600 text-white text-sm font-medium hover:bg-amber-700"
              >
                Skip & Re-optimize Day
              </button>
            </div>
          </div>
        ) : (
          <div className="mt-5 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <button
              type="button"
              onClick={handleStart}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--sonal-accent)] text-white px-4 py-2.5 text-sm font-semibold hover:bg-[var(--sonal-accent-hover)] transition-colors"
            >
              <Play className="w-4 h-4" />
              <span>Yes, Start Timer</span>
            </button>
            <button
              type="button"
              onClick={handleTenMin}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Clock className="w-4 h-4" />
              <span>Give Me 10 Minutes</span>
            </button>
            <button
              type="button"
              onClick={handleAlreadyDone}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-emerald-700 dark:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
            >
              <Check className="w-4 h-4" />
              <span>Already Completed</span>
            </button>
            <button
              type="button"
              onClick={() => setShowSkipInput(true)}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <SkipForward className="w-4 h-4" />
              <span>Skip & Reschedule</span>
            </button>
            <button
              type="button"
              onClick={handleDontUnderstand}
              className="sm:col-span-2 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>I don’t understand this task — Ask {state.settings.assistantName} to break it down</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
