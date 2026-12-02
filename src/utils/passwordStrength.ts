export interface PasswordStrengthResult {
  score: number; // 0..maxSegments
  maxSegments: number;
  label: 'Empty' | 'Weak' | 'Fair' | 'Good' | 'Strong';
  barColorClass: string;
}

/**
 * Pure deterministic password strength evaluator for Tcmd.A auth forms.
 * Aligns with the server's 12+ character passphrase policy while giving
 * immediate visual feedback across 4-segment or 5-segment progress meters.
 */
export function evaluatePasswordStrength(
  password: string,
  maxSegments: 4 | 5 = 4
): PasswordStrengthResult {
  if (!password) {
    return {
      score: 0,
      maxSegments,
      label: 'Empty',
      barColorClass: 'bg-slate-200 dark:bg-slate-700',
    };
  }

  let points = 0;
  if (password.length >= 8) points += 1;
  if (password.length >= 12) points += 1;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) points += 1;
  if (/\d/.test(password)) points += 1;
  if (/[^a-zA-Z0-9\s]/.test(password) || password.length >= 16) points += 1;

  const normalizedScore =
    maxSegments === 4
      ? Math.min(4, Math.max(1, Math.round((points / 5) * 4)))
      : Math.min(5, Math.max(1, points));

  const ratio = normalizedScore / maxSegments;
  if (ratio <= 0.25) {
    return {
      score: normalizedScore,
      maxSegments,
      label: 'Weak',
      barColorClass: 'bg-rose-500',
    };
  }
  if (ratio <= 0.5) {
    return {
      score: normalizedScore,
      maxSegments,
      label: 'Fair',
      barColorClass: 'bg-amber-500',
    };
  }
  if (ratio <= 0.75) {
    return {
      score: normalizedScore,
      maxSegments,
      label: 'Good',
      barColorClass: 'bg-emerald-500',
    };
  }
  return {
    score: normalizedScore,
    maxSegments,
    label: 'Strong',
    barColorClass: 'bg-emerald-600',
  };
}
