import React, { useState } from 'react';
import {
  BarChart3,
  Brain,
  CalendarClock,
  Check,
  CheckCircle2,
  CheckSquare,
  CloudOff,
  Eye,
  Film,
  GraduationCap,
  HeartPulse,
  History,
  Home,
  LogOut,
  Menu,
  Mic,
  Moon,
  Palette,
  PanelLeftClose,
  PanelLeftOpen,
  Pause,
  Play,
  RefreshCw,
  Settings,
  Sun,
  Timer,
  X,
} from 'lucide-react';
import { useSonal } from '../context/SonalContext';
import { NavSection } from '../types/sonal';
import { OfflineIndicator, PWAInstallButton } from './PWAControls';
import { BrandMark, TcmdStarIcon } from './BrandMark';
import { getThemeById } from '../themes/themeCatalog';

const SonalStarNavIcon: React.FC<{ className?: string }> = ({ className }) => (
  <TcmdStarIcon variant="adaptive" round className={className || 'w-4 h-4'} />
);

interface NavItem {
  id: NavSection;
  label: string;
  shortLabel: string;
  sheetLabel?: string;
  icon: React.FC<{ className?: string }>;
}

export const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Tcmd.A Dashboard', shortLabel: 'Home', icon: Home },
  { id: 'routine', label: 'My Routine', shortLabel: 'Routine', icon: CalendarClock },
  { id: 'tasks', label: 'Tasks', shortLabel: 'Tasks', icon: CheckSquare },
  { id: 'learning', label: 'AI Learning', shortLabel: 'Learning', icon: GraduationCap },
  { id: 'sonal', label: 'Sonal AI', shortLabel: 'Sonal AI', icon: SonalStarNavIcon },
  { id: 'memory', label: 'Life Memory', shortLabel: 'Memory', sheetLabel: 'Life Memory', icon: Brain },
  { id: 'history', label: 'Activity History', shortLabel: 'History', sheetLabel: 'History', icon: History },
  { id: 'health', label: 'Health & Food', shortLabel: 'Health', icon: HeartPulse },
  { id: 'focus', label: 'Focus & Screen Time', shortLabel: 'Focus', sheetLabel: 'Focus & Time', icon: Timer },
  { id: 'motivation', label: 'Motivation', shortLabel: 'Reels', icon: Film },
  { id: 'analytics', label: 'Analytics', shortLabel: 'Analytics', icon: BarChart3 },
  { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
];

const MOBILE_PRIMARY_TABS: NavSection[] = ['dashboard', 'routine', 'tasks', 'learning'];

function formatCountdown(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const Layout: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const {
    state,
    activeSection,
    setActiveSection,
    openSonalDrawer,
    activeTheme,
    previewThemeId,
    cancelThemePreview,
    applyTheme,
    toggleQuickLightDark,
    activeTimer,
    pauseTaskTimer,
    resumeTaskTimer,
    toastMessage,
    accountUser,
    syncStatus,
    pendingSyncCount,
    syncNowToCloud,
    logoutCurrentDevice,
  } = useSonal();

  const [moreOpen, setMoreOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);

  const activeNav = NAV_ITEMS.find((n) => n.id === activeSection) || NAV_ITEMS[0];
  const activeTimerTask = activeTimer ? state.tasks.find((t) => t.id === activeTimer.taskId) : null;
  const isDark = activeTheme.isDark;
  const previewTheme = previewThemeId ? getThemeById(previewThemeId) : null;

  const handleSelectNav = (id: NavSection) => {
    setActiveSection(id);
    setMoreOpen(false);
  };

  return (
    <div className="min-h-screen bg-transparent text-[var(--theme-text-primary)] flex flex-col lg:flex-row">
      {/* Desktop Persistent Sidebar (Supports Expanded & Collapsed Modes) */}
      <aside
        aria-label="Primary sidebar navigation"
        className={`hidden lg:flex lg:flex-col lg:fixed lg:inset-y-0 lg:left-0 bg-[var(--theme-sidebar-bg)] backdrop-blur-xl border-r border-[var(--theme-border)] z-30 transition-[width] duration-200 ${
          sidebarCollapsed ? 'lg:w-[76px]' : 'lg:w-64'
        }`}
      >
        <div
          className={`h-16 flex items-center border-b border-[var(--brand-border)] ${
            sidebarCollapsed ? 'px-3 justify-center' : 'px-4 justify-between gap-2'
          }`}
        >
          <button
            type="button"
            onClick={() => handleSelectNav('dashboard')}
            aria-label="Tcmd.A Dashboard"
            title="Tcmd.A Dashboard"
            className="flex items-center text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sky-500 rounded-lg"
          >
            <BrandMark variant={sidebarCollapsed ? 'symbol' : 'compact'} tone="auto" size="md" />
          </button>

          {!sidebarCollapsed && (
            <div className="flex items-center gap-0.5 shrink-0">
              <button
                type="button"
                aria-label={isDark ? 'Switch to Pure White theme' : 'Switch to Royal Galaxy dark theme'}
                title={isDark ? 'Switch to Pure White' : 'Switch to Royal Galaxy'}
                onClick={toggleQuickLightDark}
                className="p-2 rounded-lg text-[var(--theme-text-muted)] hover:bg-[var(--theme-surface-hover)] hover:text-[var(--theme-text-primary)] transition-colors cursor-pointer"
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                aria-label="Collapse sidebar"
                title="Collapse sidebar"
                onClick={() => setSidebarCollapsed(true)}
                className="p-2 rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <PanelLeftClose className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>

        <nav className={`flex-1 overflow-y-auto py-4 space-y-1 ${sidebarCollapsed ? 'px-2.5' : 'px-3'}`}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive = activeSection === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                aria-current={isActive ? 'page' : undefined}
                title={sidebarCollapsed ? item.label : undefined}
                className={`w-full flex items-center rounded-xl text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  sidebarCollapsed ? 'justify-center p-2.5' : 'gap-3 px-3 py-2.5'
                } ${
                  isActive
                    ? 'bg-[var(--theme-active-nav-bg)] text-[var(--theme-active-nav-text)] shadow-sm'
                    : 'text-[var(--theme-text-secondary)] hover:bg-[var(--theme-surface-hover)] hover:text-[var(--theme-text-primary)]'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className={`border-t border-[var(--brand-border)] space-y-2.5 ${sidebarCollapsed ? 'p-2.5' : 'p-4'}`}>
          {sidebarCollapsed ? (
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => openSonalDrawer()}
                aria-label={`Ask ${state.settings.assistantName}`}
                title={`Ask ${state.settings.assistantName}`}
                className="w-11 h-11 inline-flex items-center justify-center rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white transition-colors cursor-pointer"
              >
                <Mic className="w-4 h-4 shrink-0" />
              </button>
              <button
                type="button"
                aria-label={isDark ? 'Switch to Pure White theme' : 'Switch to Royal Galaxy dark theme'}
                title={isDark ? 'Switch to Pure White' : 'Switch to Royal Galaxy'}
                onClick={toggleQuickLightDark}
                className="w-11 h-9 inline-flex items-center justify-center rounded-lg text-[var(--theme-text-muted)] hover:bg-[var(--theme-surface-hover)] transition-colors cursor-pointer"
              >
                {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
              </button>
              <button
                type="button"
                aria-label="Expand sidebar"
                title="Expand sidebar"
                onClick={() => setSidebarCollapsed(false)}
                className="w-11 h-9 inline-flex items-center justify-center rounded-lg text-slate-500 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-white/[0.06] transition-colors cursor-pointer"
              >
                <PanelLeftOpen className="w-4 h-4" />
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={() => openSonalDrawer()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white px-4 py-2.5 text-sm font-semibold transition-colors whitespace-nowrap cursor-pointer"
              >
                <Mic className="w-4 h-4 shrink-0" />
                <span>Ask {state.settings.assistantName}</span>
              </button>
          {accountUser && (
            <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/60 p-2.5 space-y-2">
              <button
                type="button"
                onClick={() => handleSelectNav('settings')}
                className="w-full text-left flex items-center justify-between gap-2 rounded-lg px-1.5 py-0.5 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
              >
                <div className="min-w-0">
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 truncate">
                    {accountUser.displayName}
                  </p>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                    {accountUser.email}
                  </p>
                </div>
              </button>

              <div className="flex items-center justify-between gap-2 px-1.5 pt-1 border-t border-slate-200/80 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => void syncNowToCloud()}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white"
                >
                  {syncStatus === 'syncing' ? (
                    <>
                      <RefreshCw className="w-3 h-3 animate-spin text-blue-600 dark:text-blue-400" />
                      <span>Syncing...</span>
                    </>
                  ) : syncStatus === 'offline' ? (
                    <>
                      <CloudOff className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                      <span>{pendingSyncCount > 0 ? 'Offline (Pending)' : 'Offline'}</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                      <span>Synced</span>
                    </>
                  )}
                </button>
                <button
                  type="button"
                  aria-label="Sign out of this device"
                  onClick={() => void logoutCurrentDevice()}
                  className="inline-flex items-center gap-1 text-[11px] font-semibold text-slate-600 dark:text-slate-300 hover:text-red-600 dark:hover:text-red-400"
                >
                  <LogOut className="w-3 h-3" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          )}
              <PWAInstallButton />
            </>
          )}
        </div>
      </aside>

      {/* Main Column */}
      <div
        className={`flex-1 flex flex-col min-w-0 transition-[padding] duration-200 ${
          sidebarCollapsed ? 'lg:pl-[76px]' : 'lg:pl-64'
        }`}
      >
        {/* Compact Top Header (Desktop & Mobile) */}
        <header className="sticky top-0 z-20 h-13 lg:h-16 bg-[var(--theme-header-bg)] backdrop-blur-xl border-b border-[var(--theme-border)] px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <span className="lg:hidden shrink-0">
              <BrandMark variant="symbol" tone="auto" size="sm" />
            </span>
            <span className="hidden lg:inline-flex shrink-0">
              <TcmdStarIcon variant="adaptive" round className="w-7 h-7" />
            </span>
            <h1 className="font-display font-bold text-base lg:text-lg text-[var(--theme-text-primary)] truncate">
              {activeNav.label}
            </h1>
          </div>

          {/* Live active task timer inline pill (only shown when a timer is actively running/paused) */}
          <div className="flex items-center gap-2.5 shrink-0">
            {activeTimer && activeTimerTask && (
              <div className="hidden sm:flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-xs">
                <span className="max-w-[140px] truncate font-medium text-slate-700 dark:text-slate-200">
                  {activeTimerTask.name}
                </span>
                <span className="font-mono tabular-nums font-semibold text-blue-700 dark:text-blue-400">
                  {formatCountdown(activeTimer.remainingSeconds)}
                </span>
                <button
                  type="button"
                  aria-label={activeTimer.running ? 'Pause active timer' : 'Resume active timer'}
                  onClick={activeTimer.running ? pauseTaskTimer : resumeTaskTimer}
                  className="p-1 rounded hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200"
                >
                  {activeTimer.running ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                </button>
              </div>
            )}

            <button
              type="button"
              aria-label="Open Appearance & Themes"
              title={`Theme: ${activeTheme.name}`}
              onClick={() => handleSelectNav('settings')}
              className="hidden sm:inline-flex items-center gap-1.5 rounded-lg border border-[var(--theme-border)] bg-[var(--theme-surface-secondary)] hover:bg-[var(--theme-surface-hover)] px-2.5 py-1.5 text-xs font-medium text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] transition-colors cursor-pointer"
            >
              <Palette className="w-3.5 h-3.5 text-[var(--theme-accent-text)]" />
              <span className="hidden xl:inline">{activeTheme.name}</span>
            </button>

            <button
              type="button"
              aria-label={isDark ? 'Switch to Pure White theme' : 'Switch to Royal Galaxy dark theme'}
              onClick={toggleQuickLightDark}
              className="lg:hidden p-2 rounded-lg text-[var(--theme-text-secondary)] hover:bg-[var(--theme-surface-hover)]"
            >
              {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => openSonalDrawer()}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--sonal-accent)] hover:bg-[var(--sonal-accent-hover)] text-white px-3.5 py-2 text-xs sm:text-sm font-semibold transition-colors whitespace-nowrap shrink-0"
            >
              <Mic className="w-4 h-4 shrink-0" />
              <span>Ask {state.settings.assistantName}</span>
            </button>
          </div>
        </header>

        {/* Main Workspace Content */}
        <main className="flex-1 w-full max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Navigation Bar (Height = 60px; Header 52px + Bottom 60px = 112px <= 15% of 844px) */}
      <nav
        aria-label="Mobile bottom navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-30 h-[60px] pb-safe bg-[var(--theme-header-bg)] backdrop-blur-xl border-t border-[var(--theme-border)] grid grid-cols-5 items-center"
      >
        {MOBILE_PRIMARY_TABS.map((tabId) => {
          const item = NAV_ITEMS.find((n) => n.id === tabId)!;
          const Icon = item.icon;
          const isActive = activeSection === tabId;
          return (
            <button
              key={tabId}
              type="button"
              onClick={() => handleSelectNav(tabId)}
              aria-current={isActive ? 'page' : undefined}
              className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
                isActive
                  ? 'text-blue-700 dark:text-blue-400'
                  : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              <Icon className="w-5 h-5" />
              <span className="truncate">{item.shortLabel}</span>
            </button>
          );
        })}

        <button
          type="button"
          onClick={() => setMoreOpen(true)}
          aria-expanded={moreOpen}
          className={`min-h-[44px] flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition-colors ${
            moreOpen || !MOBILE_PRIMARY_TABS.includes(activeSection)
              ? 'text-blue-700 dark:text-blue-400'
              : 'text-slate-500 dark:text-slate-400'
          }`}
        >
          <Menu className="w-5 h-5" />
          <span>More</span>
        </button>
      </nav>

      {/* Mobile More Bottom Sheet */}
      {moreOpen && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="More Tcmd.A modules"
          className="lg:hidden fixed inset-0 z-40 flex items-end bg-slate-950/60 backdrop-blur-sm"
          onClick={() => setMoreOpen(false)}
        >
          <div
            className="w-full rounded-t-3xl bg-white dark:bg-slate-900 border-t border-slate-200 dark:border-slate-800 p-5 pb-8 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="w-10 h-1.5 bg-slate-300 dark:bg-slate-700 rounded-full mx-auto mb-4" />
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-display font-bold text-base text-slate-900 dark:text-white">
                All Modules
              </h2>
              <button
                type="button"
                aria-label="Close module menu"
                onClick={() => setMoreOpen(false)}
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2.5">
              {NAV_ITEMS.filter((n) => !MOBILE_PRIMARY_TABS.includes(n.id)).map((item) => {
                const Icon = item.icon;
                const isActive = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`min-h-[48px] flex items-center gap-3 px-3.5 py-3 rounded-xl border text-left text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-[var(--theme-active-nav-bg)] text-[var(--theme-active-nav-text)] border-[var(--theme-active-nav-bg)]'
                        : 'bg-[var(--theme-surface-secondary)] border-[var(--theme-border)] text-[var(--theme-text-primary)]'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span className="truncate">{item.sheetLabel || item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="mt-4 pt-4 border-t border-slate-200 dark:border-slate-800 flex items-center justify-between gap-2">
              <PWAInstallButton compact />
              {accountUser && (
                <button
                  type="button"
                  onClick={() => {
                    setMoreOpen(false);
                    void logoutCurrentDevice();
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-700 dark:text-slate-200"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Sign Out</span>
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Global Live Preview Bar (persists while browsing other pages during theme preview) */}
      {previewTheme && activeSection !== 'settings' && (
        <div
          role="region"
          aria-label="Theme live preview controls"
          className="fixed bottom-20 lg:bottom-6 left-4 right-4 lg:left-auto lg:right-6 z-40 max-w-md rounded-2xl bg-[var(--theme-surface-solid)] border border-[var(--theme-accent)] shadow-2xl px-4 py-3 flex items-center justify-between gap-3"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Eye className="w-4 h-4 text-[var(--theme-accent-text)] shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-bold text-[var(--theme-text-primary)] truncate">
                Previewing {previewTheme.name}
              </p>
              <p className="text-[11px] text-[var(--theme-text-muted)] truncate">
                Not saved yet
              </p>
            </div>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={cancelThemePreview}
              className="rounded-lg border border-[var(--theme-border)] px-2.5 py-1.5 text-xs font-semibold text-[var(--theme-text-secondary)] hover:bg-[var(--theme-surface-hover)] cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => applyTheme(previewTheme.id)}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--theme-button-primary)] hover:bg-[var(--theme-button-primary-hover)] text-[var(--theme-button-text)] px-3 py-1.5 text-xs font-semibold cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Apply</span>
            </button>
          </div>
        </div>
      )}

      {/* Global Feedback Toast */}
      {toastMessage && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-20 lg:bottom-6 right-4 lg:right-6 z-50 max-w-sm rounded-xl bg-[var(--theme-active-nav-bg)] text-[var(--theme-active-nav-text)] px-4 py-3 text-sm font-medium shadow-xl border border-[var(--theme-border)]"
        >
          {toastMessage}
        </div>
      )}

      <OfflineIndicator />
    </div>
  );
};
