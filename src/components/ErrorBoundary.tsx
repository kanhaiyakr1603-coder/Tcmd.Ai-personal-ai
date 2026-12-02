import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';
import { BrandMark } from './BrandMark';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected application error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('Tcmd.A ErrorBoundary caught error:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[var(--brand-bg)] text-[var(--brand-text-primary)] flex flex-col items-center justify-center p-6 gap-5">
          <BrandMark tone="auto" size="md" />
          <div className="max-w-md w-full rounded-2xl bg-[var(--brand-surface)] border border-[var(--brand-border)] p-6 space-y-4">
            <div className="flex items-center gap-3 text-amber-600 dark:text-amber-400">
              <AlertTriangle className="w-5 h-5 shrink-0" />
              <h1 className="font-display font-bold text-lg text-[var(--brand-text-primary)]">
                Tcmd.A encountered a runtime issue
              </h1>
            </div>
            <p className="text-sm text-slate-600 dark:text-slate-400 leading-relaxed">
              Your local data and history remain safe. Reload the workspace to continue.
            </p>
            <p className="text-xs font-mono text-slate-500 dark:text-slate-400 bg-slate-100 dark:bg-slate-950 rounded-lg p-3 break-all">
              {this.state.message.slice(0, 260)}
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="inline-flex items-center gap-2 rounded-xl bg-[var(--theme-button-primary)] hover:bg-[var(--theme-button-primary-hover)] text-[var(--theme-button-text)] px-4 py-2.5 text-sm font-semibold transition-colors cursor-pointer"
            >
              <RotateCcw className="w-4 h-4" />
              <span>Reload Tcmd.A</span>
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
