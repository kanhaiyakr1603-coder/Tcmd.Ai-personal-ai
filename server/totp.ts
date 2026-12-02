import crypto from 'node:crypto';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const TOTP_STEP_SECONDS = 30;
const TOTP_DIGITS = 6;

// Ephemeral fallback key only if no MFA_ENCRYPTION_KEY or SQL_PASSWORD exists (e.g., isolated unit tests)
let ephemeralFallbackKey: Buffer | null = null;

function getEncryptionKey(): Buffer {
  const envKey = process.env.MFA_ENCRYPTION_KEY?.trim();
  if (envKey && envKey.length >= 16) {
    return crypto.createHash('sha256').update(`sonal:mfa:v1:${envKey}`).digest();
  }
  const dbSeed = process.env.SQL_PASSWORD || process.env.SQL_ADMIN_PASSWORD || '';
  if (dbSeed) {
    return crypto.createHash('sha256').update(`sonal:mfa:derived:v1:${dbSeed}`).digest();
  }
  if (!ephemeralFallbackKey) {
    ephemeralFallbackKey = crypto.randomBytes(32);
  }
  return ephemeralFallbackKey;
}

export function base32Encode(buffer: Buffer): string {
  let bits = 0;
  let value = 0;
  let output = '';
  for (const byte of buffer) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

export function base32Decode(input: string): Buffer {
  const cleaned = input.toUpperCase().replace(/=+$/g, '').replace(/[\s-]/g, '');
  let bits = 0;
  let value = 0;
  const bytes: number[] = [];

  for (const ch of cleaned) {
    const idx = BASE32_ALPHABET.indexOf(ch);
    if (idx === -1) {
      throw new Error('Invalid Base32 character in TOTP secret.');
    }
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      bytes.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(bytes);
}

/**
 * Generates a 160-bit cryptographically random Base32 TOTP secret (RFC 6238).
 */
export function generateTotpSecret(): string {
  return base32Encode(crypto.randomBytes(20));
}

/**
 * Computes a 6-digit RFC 6238 TOTP code for a given secret and timestamp.
 */
export function generateTotpCode(base32Secret: string, timestampMs = Date.now()): string {
  const key = base32Decode(base32Secret);
  const counter = Math.floor(timestampMs / 1000 / TOTP_STEP_SECONDS);
  const counterBuf = Buffer.alloc(8);
  counterBuf.writeBigUInt64BE(BigInt(counter));

  const hmac = crypto.createHmac('sha1', key).update(counterBuf).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const binary =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  const otp = binary % 10 ** TOTP_DIGITS;
  return String(otp).padStart(TOTP_DIGITS, '0');
}

/**
 * Verifies a 6-digit TOTP code using constant-time comparison with ±1 time-step (30s) clock drift tolerance.
 */
export function verifyTotpCode(
  base32Secret: string,
  candidateCode: string,
  timestampMs = Date.now(),
  windowSteps = 1
): boolean {
  const normalized = candidateCode.replace(/[\s-]/g, '');
  if (!/^\d{6}$/.test(normalized)) return false;

  const candidateBuf = Buffer.from(normalized, 'utf8');
  for (let offset = -windowSteps; offset <= windowSteps; offset++) {
    const expected = generateTotpCode(base32Secret, timestampMs + offset * TOTP_STEP_SECONDS * 1000);
    const expectedBuf = Buffer.from(expected, 'utf8');
    if (expectedBuf.length === candidateBuf.length && crypto.timingSafeEqual(expectedBuf, candidateBuf)) {
      return true;
    }
  }
  return false;
}

export function buildOtpAuthUri(email: string, base32Secret: string, issuer = 'Tcmd.A'): string {
  const label = encodeURIComponent(`${issuer}:${email}`);
  const params = new URLSearchParams({
    secret: base32Secret,
    issuer,
    algorithm: 'SHA1',
    digits: String(TOTP_DIGITS),
    period: String(TOTP_STEP_SECONDS),
  });
  return `otpauth://totp/${label}?${params.toString()}`;
}

/**
 * Encrypts TOTP secrets at rest using authenticated AES-256-GCM.
 */
export function encryptMfaSecret(plaintextSecret: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintextSecret, 'utf8'), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return `v1:${iv.toString('hex')}:${authTag.toString('hex')}:${encrypted.toString('hex')}`;
}

export function decryptMfaSecret(ciphertext: string | null | undefined): string | null {
  if (!ciphertext || !ciphertext.startsWith('v1:')) return null;
  const parts = ciphertext.split(':');
  if (parts.length !== 4) return null;
  try {
    const [, ivHex, tagHex, dataHex] = parts;
    const key = getEncryptionKey();
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(ivHex, 'hex'));
    decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, 'hex')),
      decipher.final(),
    ]);
    return decrypted.toString('utf8');
  } catch {
    return null;
  }
}

// ---------- Single-Use MFA Recovery Codes ----------

export function generateRecoveryCodes(count = 8): string[] {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // excludes confusing 0/O/1/I
  const codes: string[] = [];
  for (let i = 0; i < count; i++) {
    const bytes = crypto.randomBytes(8);
    let raw = '';
    for (let j = 0; j < 8; j++) {
      raw += alphabet[bytes[j] % alphabet.length];
    }
    codes.push(`${raw.slice(0, 4)}-${raw.slice(4)}`);
  }
  return codes;
}

export function hashRecoveryCode(userId: string, rawCode: string): string {
  const normalized = rawCode.trim().toUpperCase().replace(/[^A-Z0-9]/g, '');
  return crypto.createHash('sha256').update(`sonal:recovery:${userId}:${normalized}`).digest('hex');
}

export function consumeRecoveryCode(
  userId: string,
  candidateCode: string,
  storedHashes: string[]
): { matched: boolean; remainingHashes: string[] } {
  const candidateHash = hashRecoveryCode(userId, candidateCode);
  const candidateBuf = Buffer.from(candidateHash, 'hex');

  let matchedIndex = -1;
  for (let i = 0; i < storedHashes.length; i++) {
    const storedBuf = Buffer.from(storedHashes[i], 'hex');
    if (storedBuf.length === candidateBuf.length && crypto.timingSafeEqual(storedBuf, candidateBuf)) {
      matchedIndex = i;
      break;
    }
  }

  if (matchedIndex === -1) {
    return { matched: false, remainingHashes: storedHashes };
  }

  const remainingHashes = storedHashes.filter((_, idx) => idx !== matchedIndex);
  return { matched: true, remainingHashes };
}
