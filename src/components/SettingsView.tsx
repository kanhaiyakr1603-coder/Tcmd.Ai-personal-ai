import React, { useEffect, useState } from 'react';
import {
  BellRing,
  Brain,
  Check,
  CheckCircle2,
  Copy,
  Download,
  History,
  KeyRound,
  Laptop,
  Lock,
  LogOut,
  MailCheck,
  MapPin,
  Plus,
  RefreshCw,
  RotateCcw,
  Shield,
  ShieldCheck,
  Trash2,
  Volume2,
} from 'lucide-react';
import { useSonal } from '../context/SonalContext';
import { AiProviderId, MfaSetupPayload } from '../types/sonal';
import { playAlarmTone } from '../utils/soundAlerts';
import { PWAInstallButton } from './PWAControls';
import { ThemeSelectorPanel } from './ThemeSelectorPanel';

export const SettingsView: React.FC = () => {
  const {
    state,
    providers,
    setActiveSection,
    accountUser,
    syncStatus,
    syncNowToCloud,
    activeSessions,
    securityAuditLogs,
    pendingVerificationCode,
    openVerificationGate,
    verifyEmailCode,
    resendVerificationCode,
    startMfaSetup,
    enableMfa,
    disableMfa,
    regenerateMfaRecoveryCodes,
    changePassword,
    refreshSessions,
    refreshSecurityAuditLogs,
    revokeSession,
    revokeOtherSessions,
    logoutCurrentDevice,
    exportAccountData,
    deleteAccountPermanently,
    updatePrivacyConsents,
    updateSettings,
    addLocationRule,
    updateLocationRule,
    deleteLocationRule,
    resetAllData,
    showToast,
  } = useSonal();

  const [newLocName, setNewLocName] = useState('');
  const [newLocAddress, setNewLocAddress] = useState('');
  const [newLocApp, setNewLocApp] = useState('Instagram');
  const [newLocCap, setNewLocCap] = useState('45');
  const [newLocStart, setNewLocStart] = useState('08:00');
  const [newLocEnd, setNewLocEnd] = useState('21:00');
  const [confirmReset, setConfirmReset] = useState(false);

  // Email verification & Account deletion states
  const [verifyCodeInput, setVerifyCodeInput] = useState(pendingVerificationCode || '');
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [showDeleteAccount, setShowDeleteAccount] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [deleteMfaCode, setDeleteMfaCode] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deletingAccount, setDeletingAccount] = useState(false);

  // MFA management states
  const [mfaSetupData, setMfaSetupData] = useState<MfaSetupPayload | null>(null);
  const [mfaVerifyCode, setMfaVerifyCode] = useState('');
  const [mfaRecoveryCodes, setMfaRecoveryCodes] = useState<string[] | null>(null);
  const [mfaBusy, setMfaBusy] = useState(false);
  const [mfaError, setMfaError] = useState<string | null>(null);
  const [mfaActionMode, setMfaActionMode] = useState<'none' | 'regenerate' | 'disable'>('none');
  const [mfaStepUpPassword, setMfaStepUpPassword] = useState('');
  const [mfaStepUpCode, setMfaStepUpCode] = useState('');

  // Change password states
  const [currentPassInput, setCurrentPassInput] = useState('');
  const [newPassInput, setNewPassInput] = useState('');
  const [changePassMfa, setChangePassMfa] = useState('');
  const [changePassBusy, setChangePassBusy] = useState(false);
  const [changePassError, setChangePassError] = useState<string | null>(null);
  const [changePassSuccess, setChangePassSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (pendingVerificationCode && !verifyCodeInput) {
      setVerifyCodeInput(pendingVerificationCode);
    }
  }, [pendingVerificationCode, verifyCodeInput]);

  useEffect(() => {
    void refreshSessions();
    void refreshSecurityAuditLogs();
  }, [refreshSessions, refreshSecurityAuditLogs]);

  const handleAddLocation = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newLocName.trim()) {
      showToast('Please enter a location name.');
      return;
    }
    const cap = Math.max(5, Number.parseInt(newLocCap, 10) || 45);
    addLocationRule({
      name: newLocName.trim(),
      addressLabel: newLocAddress.trim() || 'Custom Study Zone',
      latitude: 28.546,
      longitude: 77.191,
      radiusMeters: 150,
      enabled: true,
      allowedHoursStart: newLocStart,
      allowedHoursEnd: newLocEnd,
      appLimits: [{ appName: newLocApp, limitMinutes: cap }],
      productivityNotifications: true,
    });
    setNewLocName('');
    setNewLocAddress('');
    showToast(`Added study location "${newLocName.trim()}".`);
  };

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `tcmd-a-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    showToast('Exported your Tcmd.A data backup as JSON.');
  };

  return (
    <div className="space-y-6">
      <div>
        <h2 className="font-display text-xl font-bold text-slate-900 dark:text-white">
          Settings & Personalization
        </h2>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Every preference persists automatically to your Tcmd.A database and local offline cache.
        </p>
      </div>

      {/* 1. Appearance & Themes (10 Curated Themes + Live Preview) */}
      <ThemeSelectorPanel />

      {/* 2. Profile & Personal Preferences */}
      <section className="rounded-2xl bg-[var(--theme-surface)] border border-[var(--theme-border)] p-6 space-y-4">
        <h3 className="font-display font-bold text-base text-[var(--theme-text-primary)]">
          Profile &amp; Personal Preferences
        </h3>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Student Name</span>
            <input
              type="text"
              value={state.settings.userName}
              onChange={(e) => updateSettings({ userName: e.target.value })}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Primary Academic / Career Goal</span>
            <input
              type="text"
              value={state.settings.studentGoal}
              onChange={(e) => updateSettings({ studentGoal: e.target.value })}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white"
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-slate-600 dark:text-slate-400">AI Assistant Name</span>
            <input
              type="text"
              value={state.settings.assistantName}
              onChange={(e) => updateSettings({ assistantName: e.target.value || 'Sonal' })}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3.5 py-2 text-sm text-slate-900 dark:text-white"
            />
          </label>
        </div>
      </section>

      {/* 2. AI Providers, Voice & Smart Alarms */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
            Connected AI Providers & Voice
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            All AI provider credentials are managed securely on the server via environment secrets — never stored in the browser.
          </p>

          <div className="space-y-2.5">
            {providers.map((p) => {
              const selected = state.settings.aiProvider === p.id;
              return (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => updateSettings({ aiProvider: p.id as AiProviderId })}
                  className={`w-full text-left rounded-xl border p-3.5 transition-colors flex items-start justify-between gap-3 ${
                    selected
                      ? 'border-blue-600 bg-blue-50/70 dark:bg-blue-950/30'
                      : 'border-slate-200 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800/50'
                  }`}
                >
                  <div className="space-y-0.5">
                    <p className="text-sm font-semibold text-slate-900 dark:text-white">
                      {p.name} · <span className="font-mono text-xs font-normal text-slate-500">{p.model}</span>
                    </p>
                    <p className="text-xs text-slate-600 dark:text-slate-400">{p.role}</p>
                    <p
                      className={`text-xs font-medium ${
                        p.configured ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'
                      }`}
                    >
                      {p.configured
                        ? 'Connected on server'
                        : 'Not configured on server'}
                    </p>
                  </div>
                  {selected && <Check className="w-4 h-4 text-blue-600 shrink-0 mt-1" />}
                </button>
              );
            })}
          </div>

          <div className="grid grid-cols-2 gap-3 pt-2">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">Response Style</span>
              <select
                value={state.settings.aiResponseStyle}
                onChange={(e) => updateSettings({ aiResponseStyle: e.target.value as typeof state.settings.aiResponseStyle })}
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
              >
                <option value="mentor">Balanced Mentor</option>
                <option value="concise">Crisp & Concise</option>
                <option value="storyteller">Storyteller</option>
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-slate-600 dark:text-slate-400">
                Voice Speed ({state.settings.voiceRate.toFixed(1)}x)
              </span>
              <input
                type="range"
                min="0.8"
                max="1.4"
                step="0.1"
                value={state.settings.voiceRate}
                onChange={(e) => updateSettings({ voiceRate: Number(e.target.value) })}
                className="w-full mt-2"
              />
            </label>
          </div>
        </section>

        <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
          <div className="flex items-center gap-2">
            <BellRing className="w-4 h-4 text-blue-600 dark:text-blue-400" />
            <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
              Smart Alarms & AI Data Permissions
            </h3>
          </div>

          <div className="space-y-3 text-sm">
            <label className="flex items-center justify-between gap-3 cursor-pointer">
              <span className="text-slate-700 dark:text-slate-300">Speak scheduled task name aloud</span>
              <input
                type="checkbox"
                checked={state.settings.alarmVoiceAnnouncement}
                onChange={(e) => updateSettings({ alarmVoiceAnnouncement: e.target.checked })}
              />
            </label>

            <div className="flex items-center justify-between gap-3">
              <span className="text-slate-700 dark:text-slate-300">No-Response Special Ringtone</span>
              <div className="flex items-center gap-2">
                <select
                  aria-label="Special ringtone"
                  value={state.settings.alarmRingtoneType}
                  onChange={(e) =>
                    updateSettings({ alarmRingtoneType: e.target.value as 'chime' | 'pulse' | 'bell' })
                  }
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2.5 py-1 text-xs text-slate-900 dark:text-white"
                >
                  <option value="chime">Harmonic Chime</option>
                  <option value="bell">Clear Bell</option>
                  <option value="pulse">Alert Pulse</option>
                </select>
                <button
                  type="button"
                  onClick={() => playAlarmTone(state.settings.alarmRingtoneType)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
                >
                  <Volume2 className="w-3.5 h-3.5" />
                  <span>Preview</span>
                </button>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                AI Context Access Permissions
              </p>
              {(
                [
                  ['tasks', 'Tasks & Priorities'],
                  ['routine', 'Daily Timetable & Sleep Schedule'],
                  ['learning', 'Learning Paths & Chapter Progress'],
                  ['health', 'Health & Nutrition Reminders'],
                  ['screenTime', 'Screen-Time Limits & Study Locations'],
                ] as const
              ).map(([key, label]) => (
                <label key={key} className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
                  <span>{label}</span>
                  <input
                    type="checkbox"
                    checked={state.settings.aiPermissions[key]}
                    onChange={(e) =>
                      updateSettings({
                        aiPermissions: { ...state.settings.aiPermissions, [key]: e.target.checked },
                      })
                    }
                  />
                </label>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* 3. Flow D: Location-Based Application Restrictions */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2">
              <MapPin className="w-5 h-5 text-blue-600 dark:text-blue-400" />
              <h3 className="font-display text-lg font-bold text-slate-900 dark:text-white">
                Location-Based App Restrictions
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Evaluated locally on-device (precise coordinates are never uploaded to external AI APIs). Restrictions activate when entering a study location and relax automatically when leaving.
            </p>
          </div>

          <label className="inline-flex items-center gap-2 text-xs font-semibold text-slate-800 dark:text-slate-200 cursor-pointer shrink-0">
            <input
              type="checkbox"
              checked={state.settings.locationPermissionEnabled}
              onChange={(e) => updateSettings({ locationPermissionEnabled: e.target.checked })}
            />
            <span>Location Permission Enabled</span>
          </label>
        </div>

        {/* Active Geofence Simulator for testing Flow D */}
        <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="text-xs text-slate-700 dark:text-slate-300">
            <strong>Current Geofence State:</strong>{' '}
            {state.settings.locationPermissionEnabled && state.settings.simulatedLocationId
              ? `Inside "${
                  state.locations.find((l) => l.id === state.settings.simulatedLocationId)?.name || 'Study Zone'
                }" — Stricter limits active`
              : 'Outside study zones — Location restrictions deactivated'}
          </div>
          <select
            aria-label="Simulate current study location"
            value={state.settings.simulatedLocationId || 'outside'}
            onChange={(e) =>
              updateSettings({
                simulatedLocationId: e.target.value === 'outside' ? null : e.target.value,
              })
            }
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
          >
            <option value="outside">Outside All Study Locations</option>
            {state.locations.map((loc) => (
              <option key={loc.id} value={loc.id}>
                Enter: {loc.name}
              </option>
            ))}
          </select>
        </div>

        {/* Existing Locations */}
        <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
          {state.locations.map((loc) => (
            <div key={loc.id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-sm font-semibold text-slate-900 dark:text-white">
                  {loc.name} · <span className="font-normal text-slate-500 text-xs">{loc.addressLabel}</span>
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                  Hours: {loc.allowedHoursStart}–{loc.allowedHoursEnd} · Limits:{' '}
                  {loc.appLimits.map((a) => `${a.appName} ${a.limitMinutes}m`).join(', ')}
                </p>
              </div>
              <div className="flex items-center gap-3 shrink-0">
                <label className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={loc.enabled}
                    onChange={(e) => updateLocationRule(loc.id, { enabled: e.target.checked })}
                  />
                  <span>Active</span>
                </label>
                <button
                  type="button"
                  aria-label={`Delete location '${loc.name}'`}
                  onClick={() => deleteLocationRule(loc.id)}
                  className="p-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/30"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Add Study Location Form */}
        <form onSubmit={handleAddLocation} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-12 gap-3 items-end">
          <div className="lg:col-span-3 space-y-1">
            <label htmlFor="new-loc-name" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Study Location
            </label>
            <input
              id="new-loc-name"
              type="text"
              aria-label="New study location name"
              value={newLocName}
              onChange={(e) => setNewLocName(e.target.value)}
              placeholder="e.g., Reading Room"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </div>
          <div className="lg:col-span-2 space-y-1">
            <label htmlFor="new-loc-app" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Restricted App
            </label>
            <input
              id="new-loc-app"
              type="text"
              aria-label="Restricted app name"
              value={newLocApp}
              onChange={(e) => setNewLocApp(e.target.value)}
              placeholder="Instagram"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white"
            />
          </div>
          <div className="lg:col-span-2 space-y-1">
            <label htmlFor="new-loc-cap" className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Daily Cap (min)
            </label>
            <input
              id="new-loc-cap"
              type="number"
              aria-label="Location app limit minutes"
              min={5}
              max={240}
              value={newLocCap}
              onChange={(e) => setNewLocCap(e.target.value)}
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
            />
          </div>
          <div className="lg:col-span-3 space-y-1">
            <span className="block text-[11px] font-medium text-slate-500 dark:text-slate-400">
              Active Hours
            </span>
            <div className="grid grid-cols-2 gap-1.5">
              <input
                type="time"
                aria-label="Allowed hours start"
                value={newLocStart}
                onChange={(e) => setNewLocStart(e.target.value)}
                className="w-full min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
              />
              <input
                type="time"
                aria-label="Allowed hours end"
                value={newLocEnd}
                onChange={(e) => setNewLocEnd(e.target.value)}
                className="w-full min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-2 text-xs font-mono tabular-nums text-slate-900 dark:text-white"
              />
            </div>
          </div>
          <div className="lg:col-span-2">
            <button
              type="submit"
              className="w-full inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white px-3.5 py-2 text-xs font-semibold whitespace-nowrap"
            >
              <Plus className="w-3.5 h-3.5 shrink-0" />
              <span>Add Location</span>
            </button>
          </div>
        </form>
      </section>

      {/* 4. Account Security, Verification, Active Sessions & Privacy Consents */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-blue-600 dark:text-blue-400" />
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                Account Security, Sync & Active Sessions
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {accountUser
                ? `Signed in as ${accountUser.displayName} (${accountUser.email}) · Sync status: ${syncStatus}`
                : 'Sign in to manage account security and sessions.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => void syncNowToCloud()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white px-3 py-1.5 text-xs font-semibold"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Sync Now</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('history')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <History className="w-3.5 h-3.5" />
              <span>Activity History</span>
            </button>
            <button
              type="button"
              onClick={() => setActiveSection('memory')}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Brain className="w-3.5 h-3.5" />
              <span>Life Memory</span>
            </button>
            <button
              type="button"
              onClick={() => void logoutCurrentDevice()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-semibold text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Log Out This Device</span>
            </button>
          </div>
        </div>

        {/* Email Verification Status */}
        {accountUser && (
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                {accountUser.emailVerified ? (
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                ) : (
                  <MailCheck className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
                )}
                <div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Email Verification:{' '}
                    <span className={accountUser.emailVerified ? 'text-emerald-700 dark:text-emerald-400' : 'text-amber-700 dark:text-amber-400'}>
                      {accountUser.emailVerified ? 'Verified' : 'Pending Verification'}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {accountUser.emailVerified
                      ? 'Your account email is verified for recovery and multi-device security.'
                      : 'Enter your 6-digit verification code to verify your email address.'}
                  </p>
                </div>
              </div>
              {!accountUser.emailVerified && (
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => openVerificationGate()}
                    className="rounded-lg bg-amber-600 hover:bg-amber-700 text-white px-3 py-1.5 text-xs font-semibold"
                  >
                    Open Verification Screen
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      setVerifyError(null);
                      const res = await resendVerificationCode();
                      if (res.ok && res.verificationCode) {
                        setVerifyCodeInput(res.verificationCode);
                        showToast('Generated a fresh 6-digit verification code.');
                      } else if (res.error) {
                        setVerifyError(res.error);
                      }
                    }}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    Generate New Code
                  </button>
                </div>
              )}
            </div>

            {!accountUser.emailVerified && (
              <div className="space-y-2">
                {pendingVerificationCode && (
                  <p className="text-[11px] text-amber-800 dark:text-amber-300 font-mono bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-lg px-2.5 py-1.5">
                    Active verification code: <strong>{pendingVerificationCode}</strong>
                  </p>
                )}
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setVerifyBusy(true);
                    setVerifyError(null);
                    try {
                      const res = await verifyEmailCode(verifyCodeInput);
                      if (!res.ok) setVerifyError(res.error || 'Verification failed.');
                    } finally {
                      setVerifyBusy(false);
                    }
                  }}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                >
                  <input
                    type="text"
                    aria-label="Email verification code"
                    value={verifyCodeInput}
                    onChange={(e) => setVerifyCodeInput(e.target.value)}
                    placeholder="Enter 6-digit code"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={verifyBusy || !verifyCodeInput.trim()}
                    className="rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white px-3.5 py-1.5 text-xs font-semibold"
                  >
                    {verifyBusy ? 'Verifying...' : 'Verify Email'}
                  </button>
                </form>
                {verifyError && (
                  <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                    {verifyError}
                  </p>
                )}
              </div>
            )}
          </div>
        )}

        {/* Two-Factor Authentication (TOTP MFA) */}
        {accountUser && (
          <div className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <ShieldCheck
                  className={`w-4 h-4 shrink-0 ${
                    accountUser.mfaEnabled
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-slate-400'
                  }`}
                />
                <div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                    Two-Factor Authentication (TOTP MFA):{' '}
                    <span
                      className={
                        accountUser.mfaEnabled
                          ? 'text-emerald-700 dark:text-emerald-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }
                    >
                      {accountUser.mfaEnabled ? 'Enabled' : 'Not Enabled'}
                    </span>
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    {accountUser.mfaEnabled
                      ? 'Authenticator app codes and single-use recovery codes protect sign-ins and sensitive changes.'
                      : 'Add an authenticator app (Google Authenticator, 1Password, Authy) plus 8 single-use recovery codes.'}
                  </p>
                </div>
              </div>

              {!accountUser.mfaEnabled && !mfaSetupData && (
                <button
                  type="button"
                  disabled={mfaBusy || !accountUser.emailVerified}
                  onClick={async () => {
                    setMfaBusy(true);
                    setMfaError(null);
                    setMfaRecoveryCodes(null);
                    try {
                      const res = await startMfaSetup();
                      if (res.ok && res.data) {
                        setMfaSetupData(res.data);
                      } else {
                        setMfaError(res.error || 'Could not start MFA enrollment.');
                      }
                    } finally {
                      setMfaBusy(false);
                    }
                  }}
                  className="self-start sm:self-auto rounded-lg bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] disabled:opacity-50 text-white px-3 py-1.5 text-xs font-semibold"
                >
                  {mfaBusy
                    ? 'Starting...'
                    : accountUser.emailVerified
                      ? 'Set Up Authenticator App'
                      : 'Verify Email First'}
                </button>
              )}

              {accountUser.mfaEnabled && mfaActionMode === 'none' && (
                <div className="flex flex-wrap items-center gap-2 self-start sm:self-auto">
                  <button
                    type="button"
                    onClick={() => {
                      setMfaActionMode('regenerate');
                      setMfaError(null);
                      setMfaStepUpPassword('');
                      setMfaStepUpCode('');
                    }}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200"
                  >
                    Regenerate Recovery Codes
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMfaActionMode('disable');
                      setMfaError(null);
                      setMfaStepUpPassword('');
                      setMfaStepUpCode('');
                    }}
                    className="rounded-lg border border-red-200 dark:border-red-900 px-3 py-1.5 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    Disable MFA
                  </button>
                </div>
              )}
            </div>

            {mfaError && (
              <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                {mfaError}
              </p>
            )}

            {/* Enrollment Step */}
            {!accountUser.mfaEnabled && mfaSetupData && (
              <div className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3">
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Step 1: Add this secret key to your authenticator app ({mfaSetupData.issuer})
                </p>
                <div className="flex flex-wrap items-center gap-2">
                  <code className="text-xs font-mono bg-slate-100 dark:bg-slate-950 px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-800 select-all">
                    {mfaSetupData.secret}
                  </code>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(mfaSetupData.secret);
                      showToast('Copied TOTP secret key.');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1.5 text-xs text-slate-600 dark:text-slate-300"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    <span>Copy Secret</span>
                  </button>
                </div>
                <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400 break-all">
                  URI: {mfaSetupData.otpauthUri}
                </p>
                <form
                  onSubmit={async (e) => {
                    e.preventDefault();
                    setMfaBusy(true);
                    setMfaError(null);
                    try {
                      const res = await enableMfa(mfaVerifyCode.trim());
                      if (res.ok) {
                        setMfaSetupData(null);
                        setMfaVerifyCode('');
                        setMfaRecoveryCodes(res.recoveryCodes || []);
                        void refreshSecurityAuditLogs();
                      } else {
                        setMfaError(res.error || 'Could not verify TOTP code.');
                      }
                    } finally {
                      setMfaBusy(false);
                    }
                  }}
                  className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2"
                >
                  <input
                    type="text"
                    aria-label="6-digit authenticator code"
                    inputMode="numeric"
                    value={mfaVerifyCode}
                    onChange={(e) => setMfaVerifyCode(e.target.value)}
                    placeholder="Enter 6-digit code"
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
                  />
                  <button
                    type="submit"
                    disabled={mfaBusy || !mfaVerifyCode.trim()}
                    className="rounded-lg bg-emerald-700 hover:bg-emerald-800 disabled:opacity-50 text-white px-3.5 py-1.5 text-xs font-semibold"
                  >
                    {mfaBusy ? 'Enabling...' : 'Verify & Enable MFA'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMfaSetupData(null);
                      setMfaVerifyCode('');
                      setMfaError(null);
                    }}
                    className="rounded-lg px-2.5 py-1.5 text-xs text-slate-500"
                  >
                    Cancel
                  </button>
                </form>
              </div>
            )}

            {/* One-Time Recovery Codes Display */}
            {mfaRecoveryCodes && mfaRecoveryCodes.length > 0 && (
              <div className="rounded-xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200 dark:border-amber-800 p-4 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">
                    Save Your Single-Use Recovery Codes (shown once)
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard?.writeText(mfaRecoveryCodes.join('\n'));
                      showToast('Copied recovery codes to clipboard.');
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/80 dark:bg-slate-900 border border-amber-300 dark:border-amber-800 px-2.5 py-1 text-[11px] font-medium text-amber-900 dark:text-amber-200"
                  >
                    <Copy className="w-3 h-3" />
                    <span>Copy All</span>
                  </button>
                </div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {mfaRecoveryCodes.map((code) => (
                    <code
                      key={code}
                      className="text-xs font-mono text-center bg-white dark:bg-slate-900 border border-amber-200 dark:border-amber-800 rounded-lg py-1.5 text-slate-900 dark:text-white select-all"
                    >
                      {code}
                    </code>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setMfaRecoveryCodes(null)}
                  className="text-[11px] font-semibold text-amber-900 dark:text-amber-200 underline"
                >
                  I have saved these codes securely
                </button>
              </div>
            )}

            {/* Step-Up Form for Regenerate Recovery Codes / Disable MFA */}
            {accountUser.mfaEnabled && mfaActionMode !== 'none' && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  setMfaBusy(true);
                  setMfaError(null);
                  try {
                    const payload = {
                      currentPassword: mfaStepUpPassword || undefined,
                      code: mfaStepUpCode.trim(),
                    };
                    if (mfaActionMode === 'regenerate') {
                      const res = await regenerateMfaRecoveryCodes(payload);
                      if (res.ok) {
                        setMfaRecoveryCodes(res.recoveryCodes || []);
                        setMfaActionMode('none');
                        void refreshSecurityAuditLogs();
                      } else {
                        setMfaError(res.error || 'Could not regenerate recovery codes.');
                      }
                    } else {
                      const res = await disableMfa(payload);
                      if (res.ok) {
                        setMfaActionMode('none');
                        setMfaRecoveryCodes(null);
                        void refreshSecurityAuditLogs();
                      } else {
                        setMfaError(res.error || 'Could not disable MFA.');
                      }
                    }
                  } finally {
                    setMfaBusy(false);
                  }
                }}
                className="rounded-xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
              >
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  {mfaActionMode === 'regenerate'
                    ? 'Step-Up Verification: Generate 8 Fresh Recovery Codes'
                    : 'Step-Up Verification: Disable Two-Factor Authentication'}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {accountUser.authProvider !== 'google' && (
                    <input
                      type="password"
                      required
                      aria-label="Current password for step-up verification"
                      value={mfaStepUpPassword}
                      onChange={(e) => setMfaStepUpPassword(e.target.value)}
                      placeholder="Current password"
                      className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                    />
                  )}
                  <input
                    type="text"
                    required
                    aria-label="Authenticator or recovery code"
                    value={mfaStepUpCode}
                    onChange={(e) => setMfaStepUpCode(e.target.value)}
                    placeholder={mfaActionMode === 'disable' ? '6-digit code or recovery code' : 'Current 6-digit code'}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
                  />
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="submit"
                    disabled={mfaBusy}
                    className={`rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white disabled:opacity-50 ${
                      mfaActionMode === 'disable' ? 'bg-red-600 hover:bg-red-700' : 'bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)]'
                    }`}
                  >
                    {mfaBusy
                      ? 'Confirming...'
                      : mfaActionMode === 'disable'
                        ? 'Confirm Disable MFA'
                        : 'Generate New Codes'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setMfaActionMode('none');
                      setMfaError(null);
                    }}
                    className="rounded-lg px-2.5 py-1.5 text-xs text-slate-500"
                  >
                    Cancel
                  </button>
                </div>
              </form>
            )}
          </div>
        )}

        {/* Change Password (Step-Up Protected, 12+ Char Passphrase + Breach Check) */}
        {accountUser && (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              setChangePassBusy(true);
              setChangePassError(null);
              setChangePassSuccess(null);
              try {
                const res = await changePassword({
                  currentPassword: currentPassInput || undefined,
                  newPassword: newPassInput,
                  mfaCode: changePassMfa || undefined,
                });
                if (res.ok) {
                  setCurrentPassInput('');
                  setNewPassInput('');
                  setChangePassMfa('');
                  setChangePassSuccess(res.message || 'Password updated and other sessions revoked.');
                  void refreshSessions();
                  void refreshSecurityAuditLogs();
                } else {
                  setChangePassError(res.error || 'Could not update password.');
                }
              } finally {
                setChangePassBusy(false);
              }
            }}
            className="rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 p-4 space-y-3"
          >
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-slate-500" />
              <div>
                <p className="text-xs font-semibold text-slate-800 dark:text-slate-200">
                  Change Password
                </p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  Requires a verified email and a unique 12+ character passphrase. Revokes all other device sessions.
                </p>
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              {accountUser.authProvider !== 'google' && (
                <input
                  type="password"
                  required
                  autoComplete="current-password"
                  aria-label="Current password"
                  value={currentPassInput}
                  onChange={(e) => setCurrentPassInput(e.target.value)}
                  placeholder="Current password"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                />
              )}
              <input
                type="password"
                required
                minLength={12}
                maxLength={128}
                autoComplete="new-password"
                aria-label="New passphrase"
                value={newPassInput}
                onChange={(e) => setNewPassInput(e.target.value)}
                placeholder="New 12+ character passphrase"
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
              />
              {accountUser.mfaEnabled && (
                <input
                  type="text"
                  required
                  aria-label="Authenticator code for password change"
                  value={changePassMfa}
                  onChange={(e) => setChangePassMfa(e.target.value)}
                  placeholder="6-digit MFA code"
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
                />
              )}
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="submit"
                disabled={changePassBusy || !accountUser.emailVerified}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] disabled:opacity-50 text-white px-3.5 py-1.5 text-xs font-semibold"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>{changePassBusy ? 'Updating...' : 'Update Password'}</span>
              </button>
              {changePassError && (
                <p role="alert" className="text-xs text-red-600 dark:text-red-400">
                  {changePassError}
                </p>
              )}
              {changePassSuccess && (
                <p role="status" className="text-xs text-emerald-700 dark:text-emerald-400">
                  {changePassSuccess}
                </p>
              )}
            </div>
          </form>
        )}

        {/* Active Sessions Across Devices */}
        {accountUser && (
          <div className="space-y-3 pt-1">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Laptop className="w-4 h-4 text-slate-500" />
                <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                  Active Device Sessions ({activeSessions.length})
                </h4>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void refreshSessions()}
                  className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
                >
                  Refresh List
                </button>
                {activeSessions.filter((s) => !s.isCurrent).length > 0 && (
                  <button
                    type="button"
                    onClick={() => void revokeOtherSessions()}
                    className="rounded-lg border border-red-200 dark:border-red-900 px-2.5 py-1 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                  >
                    Revoke All Other Sessions
                  </button>
                )}
              </div>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl">
              {activeSessions.length === 0 ? (
                <p className="p-3.5 text-xs text-slate-500 dark:text-slate-400">
                  Loading active device sessions...
                </p>
              ) : (
                activeSessions.map((sess) => (
                  <div
                    key={sess.id}
                    className="p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                  >
                    <div className="space-y-0.5 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-xs font-semibold text-slate-900 dark:text-white">
                          {sess.deviceLabel}
                        </p>
                        {sess.isCurrent && (
                          <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900 text-[10px] font-semibold">
                            Current Device
                          </span>
                        )}
                      </div>
                      <p className="text-[11px] text-slate-500 dark:text-slate-400 font-mono">
                        Last active: {new Date(sess.lastActiveAt).toLocaleString()}
                      </p>
                    </div>
                    {!sess.isCurrent && (
                      <button
                        type="button"
                        onClick={() => void revokeSession(sess.id)}
                        className="self-start sm:self-auto rounded-lg border border-slate-200 dark:border-slate-700 px-2.5 py-1 text-xs font-medium text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                      >
                        Revoke Session
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Recent Security Activity Feed */}
        {accountUser && (
          <div className="space-y-2.5 pt-2 border-t border-slate-100 dark:border-slate-800">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-xs font-bold uppercase tracking-wider text-slate-600 dark:text-slate-400">
                Recent Security Activity ({securityAuditLogs.length})
              </h4>
              <button
                type="button"
                onClick={() => void refreshSecurityAuditLogs()}
                className="text-xs font-medium text-blue-700 dark:text-blue-400 hover:underline"
              >
                Refresh Log
              </button>
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-xl max-h-56 overflow-y-auto">
              {securityAuditLogs.length === 0 ? (
                <p className="p-3 text-xs text-slate-500 dark:text-slate-400">
                  No security events recorded yet.
                </p>
              ) : (
                securityAuditLogs.slice(0, 12).map((evt) => (
                  <div
                    key={evt.id}
                    className="px-3.5 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-1 text-xs"
                  >
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-mono font-semibold text-slate-800 dark:text-slate-200">
                        {evt.eventType}
                      </span>
                      <span
                        className={`px-1.5 py-0.5 rounded text-[10px] font-semibold uppercase ${
                          evt.outcome === 'success'
                            ? 'bg-emerald-50 dark:bg-emerald-950/40 text-emerald-700 dark:text-emerald-300'
                            : evt.outcome === 'blocked'
                              ? 'bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300'
                              : 'bg-amber-50 dark:bg-amber-950/40 text-amber-700 dark:text-amber-300'
                        }`}
                      >
                        {evt.outcome}
                      </span>
                    </div>
                    <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      {new Date(evt.createdAt).toLocaleString()}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Privacy Consents */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800">
          {(
            [
              ['consentMemory', 'Personal Memory Extraction'],
              ['consentAnalytics', 'Behavioral Analytics & Predictions'],
              ['consentLocation', 'Location-Based Study Context'],
              ['consentVoiceHistory', 'Voice Command History'],
            ] as const
          ).map(([key, label]) => (
            <label key={key} className="flex items-center justify-between gap-3 text-xs text-slate-700 dark:text-slate-300 cursor-pointer">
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

      {/* 5. Privacy, Data Export, Reset & Permanent Account Deletion */}
      <section className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <Shield className="w-4 h-4 text-emerald-600 dark:text-emerald-400" />
              <h3 className="font-display font-bold text-base text-slate-900 dark:text-white">
                Data Ownership, Export & Account Controls
              </h3>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Logging out never deletes your records. You can export your full account archive or permanently delete your account at any time.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <PWAInstallButton compact />
            <button
              type="button"
              onClick={() => void exportAccountData()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Account Data</span>
            </button>

            <button
              type="button"
              onClick={handleExportJson}
              className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Quick JSON Backup</span>
            </button>

            {confirmReset ? (
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    void resetAllData();
                    setConfirmReset(false);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-semibold"
                >
                  Confirm Reset
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="px-2.5 py-1.5 rounded-lg text-xs text-slate-500"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-200 dark:border-amber-900 px-3 py-1.5 text-xs font-medium text-amber-800 dark:text-amber-400 hover:bg-amber-50 dark:hover:bg-amber-950/30"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Workspace</span>
              </button>
            )}
          </div>
        </div>

        {/* Permanent Account Deletion */}
        <div className="pt-4 border-t border-slate-100 dark:border-slate-800">
          {!showDeleteAccount ? (
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Need to permanently remove your Tcmd.A account and all stored history?
              </p>
              <button
                type="button"
                onClick={() => {
                  setShowDeleteAccount(true);
                  setDeleteError(null);
                  setDeleteConfirmText('');
                  setDeletePassword('');
                  setDeleteMfaCode('');
                }}
                className="self-start sm:self-auto inline-flex items-center gap-1.5 rounded-lg border border-red-200 dark:border-red-900 px-3 py-1.5 text-xs font-semibold text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Account Permanently</span>
              </button>
            </div>
          ) : (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setDeletingAccount(true);
                setDeleteError(null);
                try {
                  const res = await deleteAccountPermanently(deleteConfirmText, {
                    currentPassword: deletePassword || undefined,
                    mfaCode: deleteMfaCode || undefined,
                  });
                  if (!res.ok) setDeleteError(res.error || 'Account deletion failed.');
                } finally {
                  setDeletingAccount(false);
                }
              }}
              className="rounded-xl bg-red-50/70 dark:bg-red-950/30 border border-red-200 dark:border-red-900 p-4 space-y-3"
            >
              <p className="text-xs font-semibold text-red-800 dark:text-red-300">
                This permanently deletes your account, active sessions, tasks, routines, memories, and history. Step-up verification is required. Type DELETE to confirm.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <input
                  type="text"
                  aria-label="Type DELETE to confirm account deletion"
                  value={deleteConfirmText}
                  onChange={(e) => setDeleteConfirmText(e.target.value)}
                  placeholder="Type DELETE"
                  className="rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
                />
                {accountUser?.authProvider !== 'google' && (
                  <input
                    type="password"
                    required
                    aria-label="Current password to confirm deletion"
                    value={deletePassword}
                    onChange={(e) => setDeletePassword(e.target.value)}
                    placeholder="Current password"
                    className="rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs text-slate-900 dark:text-white"
                  />
                )}
                {accountUser?.mfaEnabled && (
                  <input
                    type="text"
                    required
                    aria-label="MFA code to confirm deletion"
                    value={deleteMfaCode}
                    onChange={(e) => setDeleteMfaCode(e.target.value)}
                    placeholder="6-digit MFA or recovery code"
                    className="rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-slate-900 px-3 py-1.5 text-xs font-mono text-slate-900 dark:text-white"
                  />
                )}
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="submit"
                  disabled={deletingAccount || deleteConfirmText !== 'DELETE'}
                  className="rounded-lg bg-red-600 hover:bg-red-700 disabled:opacity-50 text-white px-3.5 py-1.5 text-xs font-semibold"
                >
                  {deletingAccount ? 'Deleting...' : 'Confirm Permanent Deletion'}
                </button>
                <button
                  type="button"
                  onClick={() => setShowDeleteAccount(false)}
                  className="rounded-lg px-3 py-1.5 text-xs text-slate-600 dark:text-slate-300"
                >
                  Cancel
                </button>
              </div>
              {deleteError && (
                <p role="alert" className="text-xs text-red-700 dark:text-red-300">
                  {deleteError}
                </p>
              )}
            </form>
          )}
        </div>
      </section>
    </div>
  );
};
