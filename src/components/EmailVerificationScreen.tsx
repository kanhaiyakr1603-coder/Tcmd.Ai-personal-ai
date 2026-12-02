import React, { useEffect, useState } from 'react';
import { AlertCircle, ArrowLeft, ArrowRight, CheckCircle2, RefreshCw } from 'lucide-react';
import { useSonal } from '../context/SonalContext';
import { TcmdStarIcon } from './BrandMark';

export const EmailVerificationScreen: React.FC = () => {
  const {
    accountUser,
    pendingVerificationCode,
    verifyEmailCode,
    resendVerificationCode,
    dismissVerificationGate,
    logoutCurrentDevice,
  } = useSonal();

  const [code, setCode] = useState(pendingVerificationCode || '');
  const [submitting, setSubmitting] = useState(false);
  const [resending, setResending] = useState(false);
  const [resendCooldownSec, setResendCooldownSec] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    if (pendingVerificationCode && !code) {
      setCode(pendingVerificationCode);
    }
  }, [pendingVerificationCode, code]);

  useEffect(() => {
    if (resendCooldownSec <= 0) return;
    const timer = window.setInterval(() => {
      setResendCooldownSec((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [resendCooldownSec]);

  const handleVerify = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const res = await verifyEmailCode(code);
      if (!res.ok) {
        setErrorMsg(res.error || 'Verification failed. Check your 6-digit code and try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleResend = async () => {
    if (resendCooldownSec > 0) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setResending(true);
    try {
      const res = await resendVerificationCode();
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not resend verification code.');
      } else {
        setInfoMsg('A fresh 6-digit verification code has been issued (valid for 24 hours).');
        setResendCooldownSec(60);
        if (res.verificationCode) {
          setCode(res.verificationCode);
        }
      }
    } finally {
      setResending(false);
    }
  };

  return (
    <div className="min-h-screen w-full flex items-center justify-center p-5 sm:p-8 bg-gradient-to-br from-[#E6F7FE] via-[#EEF3FF] to-[#EDE9FE] dark:from-[#070B1E] dark:via-[#0E1538] dark:to-[#13123A]">
      <div className="w-full max-w-[440px] rounded-[28px] bg-white dark:bg-[#11183D] border border-white/80 dark:border-indigo-900/60 shadow-[0_20px_60px_rgba(11,23,54,0.10)] dark:shadow-[0_24px_64px_rgba(2,6,23,0.55)] px-7 py-9 sm:px-10 sm:py-11 text-center space-y-6">
        {/* Stacked Tcmd.A Brand Header matching Verify Your Email mockup */}
        <div className="flex flex-col items-center space-y-2.5">
          <TcmdStarIcon variant="adaptive" round className="w-16 h-16" glow />
          <div className="space-y-0.5">
            <p className="font-display font-extrabold text-[1.85rem] tracking-[-0.03em] leading-none text-[#0B1736] dark:text-white">
              Tcmd<span className="text-sky-500">.</span>A
            </p>
            <p className="text-[11px] font-medium tracking-[0.12em] text-slate-500 dark:text-slate-400">
              Personal AI Assistant
            </p>
          </div>
        </div>

        {/* Luminous Cyan Envelope with Checkmark Badge */}
        <div className="flex justify-center pt-1" aria-hidden="true">
          <svg viewBox="0 0 96 76" className="w-20 h-16" fill="none">
            <defs>
              <linearGradient id="tcmd-env-body" x1="8" y1="10" x2="72" y2="62" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#7DD3FC" />
                <stop offset="55%" stopColor="#38BDF8" />
                <stop offset="100%" stopColor="#0EA5E9" />
              </linearGradient>
              <linearGradient id="tcmd-env-flap" x1="12" y1="8" x2="66" y2="42" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#E0F2FE" />
                <stop offset="100%" stopColor="#93C5FD" />
              </linearGradient>
              <linearGradient id="tcmd-env-badge" x1="56" y1="36" x2="88" y2="68" gradientUnits="userSpaceOnUse">
                <stop offset="0%" stopColor="#38BDF8" />
                <stop offset="100%" stopColor="#0284C7" />
              </linearGradient>
            </defs>
            <rect x="8" y="10" width="66" height="48" rx="8" fill="url(#tcmd-env-body)" />
            <path d="M12 13L41 37L70 13" stroke="#0369A1" strokeOpacity="0.35" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" />
            <path d="M10 12C11.5 10.7 13.5 10 16 10H66C68.5 10 70.5 10.7 72 12L41 36L10 12Z" fill="url(#tcmd-env-flap)" />
            <circle cx="71" cy="52" r="17" fill="#FFFFFF" className="dark:fill-[#11183D]" />
            <circle cx="71" cy="52" r="14" fill="url(#tcmd-env-badge)" />
            <path d="M64.8 52.4L69.1 56.6L77.5 47.8" stroke="#FFFFFF" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </div>

        {/* Title & Instructions */}
        <div className="space-y-2">
          <h1 className="font-display text-2xl sm:text-[1.7rem] font-bold tracking-tight text-[#0B1736] dark:text-white">
            Verify Your Email
          </h1>
          <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed max-w-xs mx-auto">
            We&apos;ve sent a verification code to{' '}
            <strong className="font-semibold text-[#0B1736] dark:text-white">
              {accountUser?.email || 'your email address'}
            </strong>
            . Enter your 6-digit code below to activate full account security.
          </p>
        </div>

        {pendingVerificationCode && (
          <div className="rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 px-4 py-3 text-xs text-sky-950 dark:text-sky-200 space-y-1 text-left">
            <p className="font-semibold">Verification code (local preview):</p>
            <p className="font-mono text-base font-bold tracking-[0.22em] select-all">
              {pendingVerificationCode}
            </p>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2 text-left"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {infoMsg && (
          <div
            role="status"
            className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2 text-left"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{infoMsg}</span>
          </div>
        )}

        {/* Verification Form */}
        <form onSubmit={handleVerify} className="space-y-3.5 text-left">
          <div className="space-y-1.5">
            <label
              htmlFor="verify-email-code"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300"
            >
              6-Digit Verification Code
            </label>
            <input
              id="verify-email-code"
              type="text"
              inputMode="numeric"
              required
              maxLength={12}
              value={code}
              onChange={(e) => setCode(e.target.value)}
              placeholder="Enter 6-digit code"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950/70 px-4 py-3 text-center text-base font-mono tracking-[0.24em] text-[#0B1736] dark:text-white placeholder:tracking-normal placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-colors"
            />
          </div>

          <button
            type="submit"
            disabled={submitting || !code.trim()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl bg-[#0B1736] hover:bg-[#132554] dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-60 text-white py-3 px-5 text-sm font-semibold transition-colors shadow-sm cursor-pointer"
          >
            <span>{submitting ? 'Verifying...' : 'Verify Email'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>

          <button
            type="button"
            disabled={resending || resendCooldownSec > 0}
            onClick={() => void handleResend()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900/60 hover:bg-slate-50 dark:hover:bg-slate-800 disabled:opacity-60 py-2.5 px-4 text-sm font-semibold text-[#0B1736] dark:text-slate-200 transition-colors cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${resending ? 'animate-spin' : ''}`} />
            <span>{resending ? 'Sending...' : 'Resend Verification Email'}</span>
          </button>
        </form>

        <p className="text-xs italic text-slate-500 dark:text-slate-400 tabular-nums">
          {resendCooldownSec > 0
            ? `Didn't receive it? Resend in ${resendCooldownSec}s`
            : "Didn't receive it? You can resend a fresh code anytime."}
        </p>

        {/* Footer navigation matching mockup + limited mode escape hatch */}
        <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
          <button
            type="button"
            onClick={() => void logoutCurrentDevice()}
            className="inline-flex items-center gap-1.5 font-medium text-slate-500 dark:text-slate-400 hover:text-[#0B1736] dark:hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Login</span>
          </button>

          <button
            type="button"
            onClick={dismissVerificationGate}
            className="font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
          >
            Continue in Limited Mode
          </button>
        </div>
      </div>
    </div>
  );
};
