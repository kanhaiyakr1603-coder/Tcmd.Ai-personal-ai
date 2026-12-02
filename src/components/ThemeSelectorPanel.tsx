import React from 'react';
import { Check, Eye, Palette, RotateCcw, Sparkles, X } from 'lucide-react';
import { useSonal } from '../context/SonalContext';
import {
  CLEAN_THEMES,
  DEFAULT_THEME_ID,
  MIXED_THEMES,
  type ThemeDefinition,
  getThemeById,
} from '../themes/themeCatalog';
import { BrandMark } from './BrandMark';

interface ThemeCardProps {
  theme: ThemeDefinition;
  isSaved: boolean;
  isPreviewing: boolean;
  onPreview: () => void;
  onCancelPreview: () => void;
  onApply: () => void;
}

const ThemePreviewCard: React.FC<ThemeCardProps> = ({
  theme,
  isSaved,
  isPreviewing,
  onPreview,
  onCancelPreview,
  onApply,
}) => {
  const isHighlighted = isPreviewing || isSaved;

  return (
    <article
      data-testid={`theme-card-${theme.id}`}
      className={`group rounded-2xl border p-3.5 flex flex-col justify-between gap-3.5 transition-all duration-200 bg-[var(--theme-surface)] ${
        isPreviewing
          ? 'border-[var(--theme-accent)] ring-2 ring-[var(--theme-focus-ring)]/35 shadow-md'
          : isSaved
            ? 'border-[var(--theme-accent)] ring-1 ring-[var(--theme-focus-ring)]/25'
            : 'border-[var(--theme-border)] hover:border-[var(--theme-border-strong)]'
      }`}
    >
      {/* Mini Live Theme Canvas Preview */}
      <div
        className="rounded-xl p-3 border overflow-hidden space-y-2.5"
        style={{
          backgroundColor: theme.bgHex,
          backgroundImage: theme.bgImage,
          borderColor: theme.border,
        }}
      >
        {/* Top Row: Adaptive Round Logo Preview + Color Swatches */}
        <div className="flex items-center justify-between gap-2">
          <BrandMark variant="primary" size="xs" themeId={theme.id} />
          <div className="flex items-center gap-1" aria-hidden="true">
            {theme.swatches.map((hex, idx) => (
              <span
                key={`${theme.id}-swatch-${idx}`}
                className="w-3 h-3 rounded-full border border-black/15"
                style={{ backgroundColor: hex }}
              />
            ))}
          </div>
        </div>

        {/* Mini Sample Card + Text + Button rendered in this theme's exact palette */}
        <div
          className="rounded-lg p-2.5 border space-y-2"
          style={{
            backgroundColor: theme.surfaceCss,
            borderColor: theme.border,
          }}
        >
          <div className="space-y-0.5">
            <p
              className="font-display text-xs font-bold leading-tight truncate"
              style={{ color: theme.textPrimary }}
            >
              Daily Focus Plan
            </p>
            <p
              className="text-[11px] leading-snug truncate"
              style={{ color: theme.textSecondary }}
            >
              Sonal keeps priorities clear.
            </p>
          </div>
          <div className="flex items-center justify-between gap-2">
            <span
              className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-semibold"
              style={{
                backgroundColor: theme.buttonPrimary,
                color: theme.buttonText,
              }}
            >
              Start Focus
            </span>
            <span
              className="text-[10px] font-mono tabular-nums font-semibold"
              style={{ color: theme.accentText }}
            >
              92%
            </span>
          </div>
        </div>
      </div>

      {/* Theme Metadata */}
      <div className="space-y-1 px-0.5">
        <div className="flex items-center justify-between gap-2">
          <h4 className="font-display text-sm font-bold text-[var(--theme-text-primary)] truncate">
            {theme.name}
          </h4>
          {isSaved && !isPreviewing && (
            <span
              aria-label={`${theme.name} is active`}
              className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--theme-accent-text)] shrink-0"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Active</span>
            </span>
          )}
          {isPreviewing && (
            <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--theme-accent-text)] shrink-0">
              <Eye className="w-3.5 h-3.5" />
              <span>Previewing</span>
            </span>
          )}
        </div>
        <p className="text-xs text-[var(--theme-text-secondary)] leading-relaxed line-clamp-2">
          {theme.description}
        </p>
      </div>

      {/* Interactive Controls: Live Preview & Instant Apply */}
      <div className="grid grid-cols-2 gap-2 pt-1">
        {isPreviewing ? (
          <button
            type="button"
            onClick={onCancelPreview}
            aria-label={`Cancel preview of ${theme.name}`}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface-secondary)] hover:bg-[var(--theme-surface-hover)] text-[var(--theme-text-primary)] px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>Cancel</span>
          </button>
        ) : (
          <button
            type="button"
            disabled={isSaved && !isHighlighted ? false : isSaved}
            onClick={onPreview}
            aria-label={`Preview ${theme.name} theme`}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-surface-secondary)] hover:bg-[var(--theme-surface-hover)] disabled:opacity-45 text-[var(--theme-text-primary)] px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-default"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview</span>
          </button>
        )}

        <button
          type="button"
          onClick={onApply}
          disabled={isSaved && !isPreviewing}
          aria-label={`Apply ${theme.name} theme`}
          className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-[var(--theme-button-primary)] hover:bg-[var(--theme-button-primary-hover)] disabled:opacity-55 text-[var(--theme-button-text)] px-2.5 py-2 text-xs font-semibold transition-colors cursor-pointer disabled:cursor-default"
        >
          <Check className="w-3.5 h-3.5" />
          <span>{isSaved && !isPreviewing ? 'Applied' : 'Apply'}</span>
        </button>
      </div>
    </article>
  );
};

export const ThemeSelectorPanel: React.FC = () => {
  const {
    state,
    savedThemeId,
    activeTheme,
    previewThemeId,
    startThemePreview,
    cancelThemePreview,
    applyTheme,
    resetThemeToDefault,
    updateSettings,
  } = useSonal();

  const savedTheme = getThemeById(savedThemeId);
  const previewTheme = previewThemeId ? getThemeById(previewThemeId) : null;

  return (
    <section
      aria-labelledby="appearance-themes-heading"
      className="rounded-2xl bg-[var(--theme-surface)] border border-[var(--theme-border)] p-6 space-y-6"
    >
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-[var(--theme-border)]">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-xl bg-[var(--theme-accent-soft)] border border-[var(--theme-accent-border)] flex items-center justify-center shrink-0">
            <Palette className="w-5 h-5 text-[var(--theme-accent-text)]" />
          </div>
          <div>
            <h3
              id="appearance-themes-heading"
              className="font-display font-bold text-lg text-[var(--theme-text-primary)]"
            >
              Appearance &amp; Themes
            </h3>
            <p className="text-xs sm:text-sm text-[var(--theme-text-secondary)] mt-0.5">
              Choose from 10 curated themes. The round Tcmd.A logo, surfaces, text, buttons, and charts adapt automatically.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="px-3 py-1.5 rounded-xl bg-[var(--theme-surface-secondary)] border border-[var(--theme-border)] text-xs text-[var(--theme-text-secondary)]">
            Active:{' '}
            <strong className="font-semibold text-[var(--theme-text-primary)]">
              {activeTheme.name}
            </strong>
          </div>
          <button
            type="button"
            onClick={resetThemeToDefault}
            disabled={savedThemeId === DEFAULT_THEME_ID && !previewThemeId}
            className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--theme-border)] bg-[var(--theme-surface-secondary)] hover:bg-[var(--theme-surface-hover)] disabled:opacity-45 text-[var(--theme-text-primary)] px-3.5 py-2 text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer disabled:cursor-default"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset to Default</span>
          </button>
        </div>
      </div>

      {/* Inline Live Preview Banner */}
      {previewTheme && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-[var(--theme-accent)] bg-[var(--theme-accent-soft)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <div className="flex items-center gap-3 min-w-0">
            <BrandMark variant="symbol" size="sm" themeId={previewTheme.id} />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--theme-text-primary)]">
                Live Preview: {previewTheme.name}
              </p>
              <p className="text-xs text-[var(--theme-text-secondary)]">
                Exploring before saving — your saved theme is still {savedTheme.name}.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={cancelThemePreview}
              className="inline-flex items-center gap-1.5 rounded-xl border border-[var(--theme-border-strong)] bg-[var(--theme-surface)] hover:bg-[var(--theme-surface-hover)] text-[var(--theme-text-primary)] px-3.5 py-2 text-xs font-semibold transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              <span>Cancel Preview</span>
            </button>
            <button
              type="button"
              onClick={() => applyTheme(previewTheme.id)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[var(--theme-button-primary)] hover:bg-[var(--theme-button-primary-hover)] text-[var(--theme-button-text)] px-4 py-2 text-xs font-semibold transition-colors cursor-pointer"
            >
              <Check className="w-3.5 h-3.5" />
              <span>Apply {previewTheme.name}</span>
            </button>
          </div>
        </div>
      )}

      {/* Group 1: 5 Clean Color Themes */}
      <div className="space-y-3">
        <div className="flex items-baseline justify-between gap-2">
          <div>
            <h4 className="font-display text-sm font-bold text-[var(--theme-text-primary)]">
              Clean Color Themes
            </h4>
            <p className="text-xs text-[var(--theme-text-muted)]">
              Refined single-tone palettes anchored by Pure White (#FFFFFF) as the default.
            </p>
          </div>
          <span className="font-mono text-xs tabular-nums text-[var(--theme-text-muted)]">
            {CLEAN_THEMES.length} themes
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {CLEAN_THEMES.map((theme) => (
            <ThemePreviewCard
              key={theme.id}
              theme={theme}
              isSaved={savedThemeId === theme.id}
              isPreviewing={previewThemeId === theme.id}
              onPreview={() => startThemePreview(theme.id)}
              onCancelPreview={cancelThemePreview}
              onApply={() => applyTheme(theme.id)}
            />
          ))}
        </div>
      </div>

      {/* Group 2: 5 Mixed-Color Themes */}
      <div className="space-y-3 pt-2">
        <div className="flex items-baseline justify-between gap-2">
          <div className="flex items-center gap-2">
            <div>
              <h4 className="font-display text-sm font-bold text-[var(--theme-text-primary)] flex items-center gap-1.5">
                <Sparkles className="w-4 h-4 text-[var(--theme-accent-text)]" />
                <span>Mixed-Color Themes</span>
              </h4>
              <p className="text-xs text-[var(--theme-text-muted)]">
                Balanced multi-color atmospheres with automatic WCAG AA contrast and adaptive round logo styling.
              </p>
            </div>
          </div>
          <span className="font-mono text-xs tabular-nums text-[var(--theme-text-muted)]">
            {MIXED_THEMES.length} themes
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 gap-4">
          {MIXED_THEMES.map((theme) => (
            <ThemePreviewCard
              key={theme.id}
              theme={theme}
              isSaved={savedThemeId === theme.id}
              isPreviewing={previewThemeId === theme.id}
              onPreview={() => startThemePreview(theme.id)}
              onCancelPreview={cancelThemePreview}
              onApply={() => applyTheme(theme.id)}
            />
          ))}
        </div>
      </div>

      {/* Typography Size Control */}
      <div className="pt-5 border-t border-[var(--theme-border)] flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <p className="text-sm font-semibold text-[var(--theme-text-primary)]">Typography Size</p>
          <p className="text-xs text-[var(--theme-text-muted)]">
            Adjust interface text scale across dashboards, notes, and timetables.
          </p>
        </div>
        <div className="flex items-center gap-1 p-1 bg-[var(--theme-surface-subtle)] border border-[var(--theme-border)] rounded-xl w-fit">
          {(['small', 'medium', 'large'] as const).map((sz) => (
            <button
              key={sz}
              type="button"
              onClick={() => updateSettings({ fontSize: sz })}
              className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold capitalize transition-colors cursor-pointer ${
                state.settings.fontSize === sz
                  ? 'bg-[var(--theme-surface-solid)] text-[var(--theme-text-primary)] shadow-sm'
                  : 'text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)]'
              }`}
            >
              {sz}
            </button>
          ))}
        </div>
      </div>
    </section>
  );
};
