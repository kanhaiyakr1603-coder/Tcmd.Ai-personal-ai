import crypto from 'node:crypto';

export const MIN_PASSWORD_LENGTH = 12;
export const MAX_PASSWORD_LENGTH = 128;

// Normalized lowercase list of commonly breached 12+ character passwords & passphrases
// (immediate local defense layer paired with HIBP k-anonymity range check).
const KNOWN_COMPROMISED_PASSWORDS = new Set([
  'password1234',
  'password12345',
  'password123456',
  'password12345678',
  '123456789012',
  '1234567890123',
  '12345678901234',
  'qwertyuiop12',
  'qwertyuiop123',
  'qwerty123456',
  'letmein12345',
  'welcome12345',
  'iloveyou1234',
  'admin1234567',
  'administrator',
  'football1234',
  'sunshine1234',
  'princess1234',
  'dragon123456',
  'monkey123456',
  'baseball1234',
  'superman1234',
  'trustno12345',
  'correcthorsebatterystaple',
  'correct horse battery staple',
  'myvoiceismypassport',
  'change me please',
  'sonalpassword123',
  'abcdefghijkl',
  '000000000000',
  '111111111111',
  '987654321098',
]);

export interface PasswordValidationResult {
  valid: boolean;
  reason?: string;
  compromised?: boolean;
  breachCount?: number;
  hibpChecked?: boolean;
}

function isSequentialOrRepeated(pwd: string): boolean {
  const compact = pwd.toLowerCase().replace(/\s+/g, '');
  if (!compact) return true;
  // All identical characters (e.g., "aaaaaaaaaaaa")
  if (/^(.)\1+$/.test(compact)) return true;

  // Strictly ascending/descending ASCII run (e.g., "123456789012", "abcdefghijkl")
  let asc = true;
  let desc = true;
  for (let i = 1; i < compact.length; i++) {
    const diff = compact.charCodeAt(i) - compact.charCodeAt(i - 1);
    if (diff !== 1) asc = false;
    if (diff !== -1) desc = false;
  }
  if (asc || desc) return true;

  // Repeated short pattern (e.g., "abababababab" or "123123123123")
  for (let unit = 1; unit <= 4; unit++) {
    if (compact.length % unit === 0) {
      const piece = compact.slice(0, unit);
      if (piece.repeat(compact.length / unit) === compact) return true;
    }
  }
  return false;
}

/**
 * Synchronous NIST SP 800-63B aligned passphrase check:
 * - Minimum 12 characters, up to 128 characters (supports spaces, Unicode, password managers)
 * - No arbitrary complexity rules (no forced symbol/uppercase hoops)
 * - Blocks trivial patterns, user email reuse, and known compromised passwords
 */
export function validatePasswordPolicySync(
  password: string,
  context?: { email?: string; displayName?: string }
): PasswordValidationResult {
  if (typeof password !== 'string') {
    return { valid: false, reason: 'Password is required.' };
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      reason: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long. Longer passphrases and password managers are encouraged.`,
    };
  }
  if (password.length > MAX_PASSWORD_LENGTH) {
    return {
      valid: false,
      reason: `Password must be ${MAX_PASSWORD_LENGTH} characters or fewer.`,
    };
  }
  if (password.trim().length < MIN_PASSWORD_LENGTH) {
    return {
      valid: false,
      reason: `Password must contain at least ${MIN_PASSWORD_LENGTH} characters excluding leading/trailing spaces.`,
    };
  }

  const normalized = password.trim().toLowerCase();
  if (KNOWN_COMPROMISED_PASSWORDS.has(normalized) || KNOWN_COMPROMISED_PASSWORDS.has(normalized.replace(/\s+/g, ''))) {
    return {
      valid: false,
      compromised: true,
      reason: 'This password appears in known data breaches. Please choose a unique passphrase.',
    };
  }

  if (isSequentialOrRepeated(password)) {
    return {
      valid: false,
      reason: 'Password is too predictable (repeated or sequential characters). Choose a unique passphrase.',
    };
  }

  if (context?.email) {
    const localPart = context.email.trim().toLowerCase().split('@')[0] || '';
    if (localPart.length >= 4 && normalized.includes(localPart)) {
      return {
        valid: false,
        reason: 'Password should not contain your email address. Choose a unique passphrase.',
      };
    }
  }

  return { valid: true };
}

/**
 * Server-side Have I Been Pwned (HIBP) k-Anonymity check.
 * Computes SHA-1 locally and sends ONLY the first 5 hex chars so the password never leaves the server.
 */
export async function checkHibpCompromisedPassword(
  password: string,
  fetchImpl: typeof fetch = fetch
): Promise<{ compromised: boolean; count: number; checked: boolean }> {
  const sha1 = crypto.createHash('sha1').update(password).digest('hex').toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 3000);
  try {
    const res = await fetchImpl(`https://api.pwnedpasswords.com/range/${prefix}`, {
      method: 'GET',
      headers: {
        'Add-Padding': 'true',
        'User-Agent': 'TcmdA-Security-Check/1.0',
      },
      signal: controller.signal,
    });
    if (!res.ok) {
      return { compromised: false, count: 0, checked: false };
    }
    const text = await res.text();
    for (const line of text.split(/\r?\n/)) {
      const [hashSuffix, countStr] = line.split(':');
      if (hashSuffix && hashSuffix.trim().toUpperCase() === suffix) {
        const count = Number.parseInt((countStr || '1').trim(), 10) || 1;
        if (count > 0) {
          return { compromised: true, count, checked: true };
        }
      }
    }
    return { compromised: false, count: 0, checked: true };
  } catch {
    // Network timeout or offline: fall back safely without exposing password
    return { compromised: false, count: 0, checked: false };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Full async password strength + breach verification used on registration, password reset, and password change.
 */
export async function validatePasswordStrengthAndBreach(
  password: string,
  context?: { email?: string; displayName?: string; skipNetworkHibp?: boolean }
): Promise<PasswordValidationResult> {
  const syncResult = validatePasswordPolicySync(password, context);
  if (!syncResult.valid) {
    return syncResult;
  }

  if (context?.skipNetworkHibp || process.env.DISABLE_HIBP_CHECK === 'true') {
    return { valid: true, hibpChecked: false };
  }

  const hibp = await checkHibpCompromisedPassword(password);
  if (hibp.compromised) {
    return {
      valid: false,
      compromised: true,
      breachCount: hibp.count,
      hibpChecked: true,
      reason: 'This password has appeared in known public data breaches. Please choose a different passphrase.',
    };
  }

  return { valid: true, hibpChecked: hibp.checked };
}
