import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Eye,
  EyeOff,
  ShieldCheck,
} from 'lucide-react';
import { useSonal } from '../context/SonalContext';
import { evaluatePasswordStrength } from '../utils/passwordStrength';
import { TcmdStarIcon } from './BrandMark';

type AuthMode = 'login' | 'register' | 'recover';

interface AuthGateProps {
  initialMode?: AuthMode;
  onBackToHome?: () => void;
}

const GoogleLogo: React.FC = () => (
  <svg className="w-[18px] h-[18px] shrink-0" viewBox="0 0 24 24" aria-hidden="true">
    <path
      fill="#4285F4"
      d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
    />
    <path
      fill="#34A853"
      d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
    />
    <path
      fill="#FBBC05"
      d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
    />
    <path
      fill="#EA4335"
      d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
    />
  </svg>
);

export const AuthGate: React.FC<AuthGateProps> = ({ initialMode = 'login', onBackToHome }) => {
  const {
    loginWithEmail,
    verifyMfaChallenge,
    registerWithEmail,
    loginWithGoogleAccount,
    requestPasswordReset,
    completePasswordReset,
  } = useSonal();

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [agreedTerms, setAgreedTerms] = useState(true);
  const [showTermsNote, setShowTermsNote] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  // MFA login challenge state
  const [mfaChallengeToken, setMfaChallengeToken] = useState<string | null>(null);
  const [mfaCodeInput, setMfaCodeInput] = useState('');

  // Password recovery state
  const [recoveryCodeInput, setRecoveryCodeInput] = useState('');
  const [issuedRecoveryCode, setIssuedRecoveryCode] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [confirmNewPassword, setConfirmNewPassword] = useState('');
  const [recoveryStep, setRecoveryStep] = useState<'request' | 'reset'>('request');

  const [submitting, setSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  const registerStrength = useMemo(() => evaluatePasswordStrength(password, 4), [password]);
  const resetStrength = useMemo(() => evaluatePasswordStrength(newPassword, 5), [newPassword]);

  const switchMode = (next: AuthMode) => {
    setMode(next);
    setErrorMsg(null);
    setInfoMsg(null);
    setMfaChallengeToken(null);
    setMfaCodeInput('');
    setShowTermsNote(false);
    if (next === 'recover') {
      setRecoveryStep('request');
      setIssuedRecoveryCode(null);
      setNewPassword('');
      setConfirmNewPassword('');
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const res = await loginWithEmail(email, password, rememberMe);
      if (res.mfaRequired && res.challengeToken) {
        setMfaChallengeToken(res.challengeToken);
        setMfaCodeInput('');
        setInfoMsg(
          res.message || 'Enter your 6-digit authenticator code or a single-use recovery code.'
        );
        return;
      }
      if (!res.ok) {
        setErrorMsg(res.error || 'Incorrect email or password.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleVerifyMfa = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!mfaChallengeToken) return;
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const res = await verifyMfaChallenge(mfaChallengeToken, mfaCodeInput.trim());
      if (!res.ok) {
        setErrorMsg(res.error || 'Invalid verification code. Please try again.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (password !== confirmPassword) {
      setErrorMsg('Passwords do not match. Please re-enter your password.');
      return;
    }
    if (!agreedTerms) {
      setErrorMsg('Please agree to the Terms of Service and Privacy Policy to continue.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await registerWithEmail({
        email,
        password,
        displayName,
        studentGoal: 'AI/ML Engineer',
      });
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not create account.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleRequestReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const res = await requestPasswordReset(email);
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not start password recovery.');
      } else {
        setInfoMsg(res.message || 'Recovery code generated.');
        if (res.recoveryCode) {
          setIssuedRecoveryCode(res.recoveryCode);
          setRecoveryCodeInput(res.recoveryCode);
        }
        setRecoveryStep('reset');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleCompleteReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);

    if (newPassword !== confirmNewPassword) {
      setErrorMsg('New passwords do not match. Please re-enter your new password.');
      return;
    }

    setSubmitting(true);
    try {
      const res = await completePasswordReset(email, recoveryCodeInput, newPassword);
      if (!res.ok) {
        setErrorMsg(res.error || 'Could not reset password.');
      } else {
        setMode('login');
        setPassword('');
        setNewPassword('');
        setConfirmNewPassword('');
        setRecoveryCodeInput('');
        setIssuedRecoveryCode(null);
        setInfoMsg(res.message || 'Password updated. Sign in with your new password.');
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleGoogleSignIn = async () => {
    setErrorMsg(null);
    setInfoMsg(null);
    setSubmitting(true);
    try {
      const res = await loginWithGoogleAccount(mode === 'register' ? 'signup' : 'login');
      if (res.mfaRequired && res.challengeToken) {
        setMfaChallengeToken(res.challengeToken);
        setMfaCodeInput('');
        setInfoMsg(
          res.message || 'Enter your 6-digit authenticator code or a single-use recovery code.'
        );
        return;
      }
      if (!res.ok && res.error) {
        setErrorMsg(res.error);
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden flex flex-col items-center justify-center px-5 py-6 sm:px-8 bg-gradient-to-br from-[#E6F7FE] via-[#EEF3FF] to-[#EDE9FE] dark:from-[#070B1E] dark:via-[#0E1538] dark:to-[#13123A]">
      {/* Subtle geometric linework matching the attached Create Account & Auth mockups */}
      <svg
        aria-hidden="true"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.28] dark:opacity-[0.12]"
      >
        <g stroke="#94A3B8" strokeWidth="0.9" fill="none">
          <path d="M-40 160 L340 40 L520 260 L210 520 Z" />
          <path d="M1080 -20 L1480 180 L1260 540 L940 310 Z" />
          <path d="M120 740 L480 620 L740 920" />
          <path d="M980 780 L1240 540 L1490 710" />
          <line x1="210" y1="520" x2="940" y2="310" strokeOpacity="0.45" />
        </g>
      </svg>

      {/* Top Back to Home Link */}
      {onBackToHome && (
        <div className="relative z-10 w-full max-w-[460px] mb-3 flex items-center justify-between">
          <button
            type="button"
            onClick={onBackToHome}
            className="inline-flex items-center gap-1.5 text-xs sm:text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-[#0B1736] dark:hover:text-white transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Home</span>
          </button>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Powered by Sonal AI
          </span>
        </div>
      )}

      {/* Centered Crisp White Elevated Auth Card */}
      <main className="relative z-10 w-full max-w-[460px]">
        <div
          className={`rounded-[28px] bg-white dark:bg-[#11183D] border border-white/80 dark:border-indigo-900/60 shadow-[0_20px_60px_rgba(11,23,54,0.10)] dark:shadow-[0_24px_64px_rgba(2,6,23,0.55)] ${
            mode === 'register'
              ? 'px-7 py-6 sm:px-9 sm:py-7 space-y-4'
              : 'px-7 py-8 sm:px-10 sm:py-9 space-y-5'
          }`}
        >
          {/* Centered Tcmd.A Star + Wordmark Header */}
          <div className="flex items-center justify-center gap-2.5 select-none">
            <TcmdStarIcon variant="adaptive" round className={mode === 'register' ? 'w-9 h-9' : 'w-10 h-10'} />
            <span
              className={`font-display font-extrabold tracking-[-0.03em] leading-none text-[#0B1736] dark:text-white ${
                mode === 'register' ? 'text-[1.55rem]' : 'text-[1.75rem]'
              }`}
            >
              Tcmd
              <span className="text-sky-500">.</span>
              <span className={mode === 'login' ? 'text-sky-500' : 'text-[#0B1736] dark:text-white'}>
                A
              </span>
            </span>
          </div>

          {/* Card Heading & Subtitle */}
          <div className="text-center space-y-1">
            <h1 className="font-display text-2xl sm:text-[1.6rem] font-bold tracking-tight text-[#0B1736] dark:text-white">
              {mfaChallengeToken
                ? 'Two-Factor Verification'
                : mode === 'login'
                  ? 'Welcome Back'
                  : mode === 'register'
                    ? 'Create Your Tcmd.A Account'
                    : recoveryStep === 'request'
                      ? 'Forgot Your Password?'
                      : 'Set New Password'}
            </h1>
            <p className="text-sm text-slate-500 dark:text-slate-400 leading-relaxed max-w-xs mx-auto">
              {mfaChallengeToken
                ? 'Enter the 6-digit code from your authenticator app or a recovery code.'
                : mode === 'login'
                  ? 'Your personal AI assistant is ready to help you.'
                  : mode === 'register'
                    ? 'Start building a smarter, more organised life with your personal AI assistant.'
                    : recoveryStep === 'request'
                      ? "Don't worry. We'll help you get back into your Tcmd.A account."
                      : 'Choose a strong 12+ character password to protect your Tcmd.A workspace.'}
            </p>
          </div>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 px-3.5 py-2.5 text-xs text-rose-700 dark:text-rose-300 flex items-start gap-2"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {infoMsg && (
            <div
              role="status"
              className="rounded-xl bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-900 px-3.5 py-2.5 text-xs text-emerald-800 dark:text-emerald-300 flex items-start gap-2"
            >
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{infoMsg}</span>
            </div>
          )}

          {/* ============================================================ */}
          {/* MFA CHALLENGE FORM                                           */}
          {/* ============================================================ */}
          {mfaChallengeToken && (
            <form onSubmit={handleVerifyMfa} className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="mfa-code"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Authenticator Code or Recovery Code
                </label>
                <div className="relative">
                  <ShieldCheck className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    id="mfa-code"
                    type="text"
                    required
                    autoComplete="one-time-code"
                    value={mfaCodeInput}
                    onChange={(e) => setMfaCodeInput(e.target.value)}
                    placeholder="123456 or XXXX-XXXX"
                    className="w-full rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50/80 dark:bg-slate-950/70 pl-10 pr-4 py-3 text-sm font-mono tracking-wider text-[#0B1736] dark:text-white focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !mfaCodeInput.trim()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-full bg-[#0B1736] hover:bg-[#132554] dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-60 text-white py-3 px-5 text-sm font-semibold transition-colors shadow-sm cursor-pointer"
              >
                <span>{submitting ? 'Verifying...' : 'Verify & Login'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setMfaChallengeToken(null);
                  setMfaCodeInput('');
                  setErrorMsg(null);
                  setInfoMsg(null);
                }}
                className="w-full text-center text-xs font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
              >
                Back to Login
              </button>
            </form>
          )}

          {/* ============================================================ */}
          {/* LOGIN FORM ("Welcome Back" — Mockup 4)                       */}
          {/* ============================================================ */}
          {!mfaChallengeToken && mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label htmlFor="login-email" className="sr-only">
                  Email address
                </label>
                <input
                  id="login-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="Email address"
                  className="w-full rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 px-5 py-3 text-sm text-[#0B1736] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-colors"
                />
              </div>

              <div className="relative">
                <label htmlFor="login-password" className="sr-only">
                  Password
                </label>
                <input
                  id="login-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Password"
                  className="w-full rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 pl-5 pr-12 py-3 text-sm text-[#0B1736] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-colors"
                />
                <button
                  type="button"
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  onClick={() => setShowPassword((v) => !v)}
                  className="absolute right-4 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                >
                  {showPassword ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                </button>
              </div>

              <div className="flex items-center justify-between gap-4 pt-0.5 text-xs">
                <label className="inline-flex items-center gap-2 text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={rememberMe}
                    onChange={(e) => setRememberMe(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#0B1736] focus:ring-sky-500"
                  />
                  <span>Remember me</span>
                </label>
                <button
                  type="button"
                  onClick={() => switchMode('recover')}
                  className="font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Forgot Password?
                </button>
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center rounded-full bg-[#0B1736] hover:bg-[#132554] dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-60 text-white py-3.5 px-5 text-sm font-semibold transition-colors shadow-sm cursor-pointer"
              >
                {submitting ? 'Logging in...' : 'Login'}
              </button>
            </form>
          )}

          {/* ============================================================ */}
          {/* CREATE ACCOUNT FORM ("Create Your Tcmd.A Account" — Mockup 3)*/}
          {/* ============================================================ */}
          {!mfaChallengeToken && mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-2.5">
              <div className="space-y-1">
                <label
                  htmlFor="reg-name"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Full name
                </label>
                <input
                  id="reg-name"
                  type="text"
                  required
                  autoComplete="name"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  placeholder="e.g. Aditya Raj"
                  className="w-full rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 px-4 py-2.5 text-sm text-[#0B1736] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-colors"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="reg-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Email address
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="e.g. aditya@tcmd.a"
                  className="w-full rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 px-4 py-2.5 text-sm text-[#0B1736] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-colors"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="reg-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Password
                </label>
                <div className="relative">
                  <input
                    id="reg-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={12}
                    maxLength={128}
                    autoComplete="new-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="12+ character passphrase"
                    className="w-full rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 pl-4 pr-11 py-2.5 text-sm text-[#0B1736] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-colors"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                  >
                    {showPassword ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                </div>

                {/* 4-Segment Live Password Strength Bar matching Create Account mockup */}
                <div className="flex items-center gap-2 pt-1">
                  <div className="flex-1 grid grid-cols-4 gap-1.5" aria-hidden="true">
                    {[0, 1, 2, 3].map((idx) => (
                      <span
                        key={idx}
                        className={`h-1.5 rounded-full transition-colors ${
                          idx < registerStrength.score
                            ? registerStrength.barColorClass
                            : 'bg-slate-200 dark:bg-slate-700'
                        }`}
                      />
                    ))}
                  </div>
                  <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 whitespace-nowrap">
                    {registerStrength.label === 'Empty'
                      ? 'Min 12 chars'
                      : `Strength: ${registerStrength.label}`}
                  </span>
                </div>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="reg-confirm-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Confirm password
                </label>
                <input
                  id="reg-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="Re-enter your password"
                  className="w-full rounded-full border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 px-4 py-2.5 text-sm text-[#0B1736] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-colors"
                />
              </div>

              <div className="pt-0.5 space-y-2">
                <label className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={agreedTerms}
                    onChange={(e) => setAgreedTerms(e.target.checked)}
                    className="w-4 h-4 rounded border-slate-300 text-[#0B1736] focus:ring-sky-500"
                  />
                  <span>
                    I agree to the{' '}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        setShowTermsNote((v) => !v);
                      }}
                      className="font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      Terms of Service
                    </button>{' '}
                    and{' '}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.preventDefault();
                        setShowTermsNote((v) => !v);
                      }}
                      className="font-semibold text-sky-700 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      Privacy Policy
                    </button>
                  </span>
                </label>

                {showTermsNote && (
                  <p className="rounded-xl bg-slate-50 dark:bg-slate-950/60 border border-slate-200 dark:border-slate-800 px-3 py-2 text-[11px] text-slate-600 dark:text-slate-400 leading-relaxed">
                    Your Tcmd.A workspace data is strictly isolated to your private account with encrypted sessions, breach-checked passphrases, and full export or deletion control at any time.
                  </p>
                )}
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center rounded-full bg-[#0B1736] hover:bg-[#132554] dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-60 text-white py-3 px-5 text-sm font-semibold transition-colors shadow-sm cursor-pointer"
              >
                {submitting ? 'Creating Account...' : 'Create Account'}
              </button>
            </form>
          )}

          {/* ============================================================ */}
          {/* FORGOT PASSWORD STEP 1 (Mockup 2 Left)                       */}
          {/* ============================================================ */}
          {!mfaChallengeToken && mode === 'recover' && recoveryStep === 'request' && (
            <form onSubmit={handleRequestReset} className="space-y-5">
              <div className="space-y-1.5">
                <label
                  htmlFor="recover-email"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Registered email address
                </label>
                <input
                  id="recover-email"
                  type="email"
                  required
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="example@domain.com"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 px-4 py-3 text-sm text-[#0B1736] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500 focus:border-sky-500 transition-colors"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center rounded-xl bg-[#0B1736] hover:bg-[#132554] dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-60 text-white py-3.5 px-5 text-sm font-semibold transition-colors shadow-sm cursor-pointer"
              >
                {submitting ? 'Sending Reset Link...' : 'Send Reset Link'}
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-sm font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Back to Login
                </button>
              </div>
            </form>
          )}

          {/* ============================================================ */}
          {/* SET NEW PASSWORD STEP 2 (Mockup 2 Right)                     */}
          {/* ============================================================ */}
          {!mfaChallengeToken && mode === 'recover' && recoveryStep === 'reset' && (
            <form onSubmit={handleCompleteReset} className="space-y-4">
              {issuedRecoveryCode && (
                <div className="rounded-xl bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 p-3 text-xs text-sky-950 dark:text-sky-200 space-y-1">
                  <p className="font-semibold">Single-Use Recovery Code (valid 30 min):</p>
                  <p className="font-mono break-all select-all bg-white/90 dark:bg-slate-900 px-2.5 py-1.5 rounded-lg border border-sky-200 dark:border-sky-800">
                    {issuedRecoveryCode}
                  </p>
                </div>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="recover-code"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Recovery Code
                </label>
                <input
                  id="recover-code"
                  type="text"
                  required
                  value={recoveryCodeInput}
                  onChange={(e) => setRecoveryCodeInput(e.target.value)}
                  placeholder="Enter your recovery code"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 px-4 py-2.5 text-sm font-mono text-[#0B1736] dark:text-white placeholder:font-sans placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="recover-new-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  New Password
                </label>
                <div className="relative">
                  <input
                    id="recover-new-password"
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={12}
                    maxLength={128}
                    autoComplete="new-password"
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    placeholder="Enter new 12+ character password"
                    className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 pl-4 pr-11 py-3 text-sm text-[#0B1736] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    onClick={() => setShowPassword((v) => !v)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 cursor-pointer"
                  >
                    {showPassword ? <Eye className="w-4 h-4" /> : <EyeOff className="w-4 h-4" />}
                  </button>
                </div>

                {/* 5-Segment Strength Bar matching Set New Password mockup */}
                <div className="grid grid-cols-5 gap-1.5 pt-1" aria-hidden="true">
                  {[0, 1, 2, 3, 4].map((idx) => (
                    <span
                      key={idx}
                      className={`h-1.5 rounded-full transition-colors ${
                        idx < resetStrength.score
                          ? resetStrength.barColorClass
                          : 'bg-slate-200 dark:bg-slate-700'
                      }`}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="recover-confirm-password"
                  className="block text-xs font-medium text-slate-700 dark:text-slate-300"
                >
                  Confirm New Password
                </label>
                <input
                  id="recover-confirm-password"
                  type={showPassword ? 'text' : 'password'}
                  required
                  minLength={12}
                  maxLength={128}
                  autoComplete="new-password"
                  value={confirmNewPassword}
                  onChange={(e) => setConfirmNewPassword(e.target.value)}
                  placeholder="Re-enter new password"
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/70 px-4 py-3 text-sm text-[#0B1736] dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500"
                />
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full inline-flex items-center justify-center rounded-xl bg-[#0B1736] hover:bg-[#132554] dark:bg-sky-600 dark:hover:bg-sky-500 disabled:opacity-60 text-white py-3.5 px-5 text-sm font-semibold transition-colors shadow-sm cursor-pointer"
              >
                {submitting ? 'Saving Password...' : 'Save New Password'}
              </button>

              <div className="text-center pt-1">
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="text-sm font-medium text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                >
                  Back to Login
                </button>
              </div>
            </form>
          )}

          {/* ============================================================ */}
          {/* GOOGLE SIGN-IN & MODE SWITCH FOOTER                          */}
          {/* ============================================================ */}
          {!mfaChallengeToken && mode !== 'recover' && (
            <>
              <div className="relative py-0.5">
                <div className="absolute inset-0 flex items-center">
                  <div className="w-full border-t border-slate-200 dark:border-slate-700/80" />
                </div>
                <div className="relative flex justify-center text-[11px] font-medium tracking-wider">
                  <span className="bg-white dark:bg-[#11183D] px-3 text-slate-400 dark:text-slate-500">
                    {mode === 'register' ? 'OR SIGN UP WITH' : 'OR CONTINUE WITH'}
                  </span>
                </div>
              </div>

              <button
                type="button"
                disabled={submitting}
                onClick={() => void handleGoogleSignIn()}
                className="w-full inline-flex items-center justify-center gap-2.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950/60 hover:bg-slate-50 dark:hover:bg-slate-800/80 py-3 px-4 text-sm font-semibold text-[#0B1736] dark:text-slate-100 transition-colors cursor-pointer"
              >
                <GoogleLogo />
                <span>Continue with Google</span>
              </button>

              <p className="text-center text-xs text-slate-500 dark:text-slate-400 pt-1">
                {mode === 'login' ? (
                  <>
                    Don&apos;t have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('register')}
                      className="font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      Create Account / Sign Up
                    </button>
                  </>
                ) : (
                  <>
                    Already have an account?{' '}
                    <button
                      type="button"
                      onClick={() => switchMode('login')}
                      className="font-semibold text-[#0B1736] dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      Login
                    </button>
                  </>
                )}
              </p>
            </>
          )}
        </div>
      </main>
    </div>
  );
};
