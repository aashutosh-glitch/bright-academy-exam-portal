// RFC 4648 Base32 + RFC 6238 TOTP implementation
import crypto from 'node:crypto';
import { timingSafeEqual } from './security.js';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
const BASE32_ALPHABET_MAP = Object.fromEntries(
  BASE32_ALPHABET.split('').map((ch, i) => [ch, i])
);

/**
 * Decode a Base32 string (RFC 4648) to a Buffer.
 * Accepts unpadded or padded input; ignores whitespace.
 * Throws on invalid characters.
 */
export function base32Decode(base32) {
  if (typeof base32 !== 'string') throw new Error('Base32 input must be a string');
  const cleaned = base32.trim().toUpperCase().replace(/=+$/, '').replace(/\s+/g, '');
  if (cleaned.length === 0) return Buffer.alloc(0);
  const bits = cleaned.length * 5;
  const bytes = Math.floor(bits / 8);
  const output = Buffer.alloc(bytes);
  let buffer = 0;
  let bitsInBuffer = 0;
  let outputIndex = 0;
  for (let i = 0; i < cleaned.length; i++) {
    const val = BASE32_ALPHABET_MAP[cleaned[i]];
    if (val === undefined) throw new Error(`Invalid Base32 character: ${cleaned[i]}`);
    buffer = (buffer << 5) | val;
    bitsInBuffer += 5;
    if (bitsInBuffer >= 8) {
      bitsInBuffer -= 8;
      output[outputIndex++] = (buffer >> bitsInBuffer) & 0xff;
    }
  }
  return output;
}

/**
 * Encode a Buffer to RFC 4648 Base32 string (no padding).
 */
export function base32Encode(buf) {
  if (!Buffer.isBuffer(buf)) throw new Error('Input must be a Buffer');
  let output = '';
  let buffer = 0;
  let bitsInBuffer = 0;
  for (let i = 0; i < buf.length; i++) {
    buffer = (buffer << 8) | buf[i];
    bitsInBuffer += 8;
    while (bitsInBuffer >= 5) {
      bitsInBuffer -= 5;
      output += BASE32_ALPHABET[(buffer >> bitsInBuffer) & 0x1f];
    }
  }
  if (bitsInBuffer > 0) {
    output += BASE32_ALPHABET[(buffer << (5 - bitsInBuffer)) & 0x1f];
  }
  return output;
}

/**
 * Generate a random TOTP secret (Base32 encoded, 20 bytes = 160 bits).
 */
export function generateTotpSecret() {
  return base32Encode(crypto.randomBytes(20));
}

/**
 * Generate an otpauth:// URI for QR code display.
 */
export function buildTotpUri(label, secret, issuer = 'BrightAcademy') {
  const encodedLabel = encodeURIComponent(`${issuer}:${label}`);
  return `otpauth://totp/${encodedLabel}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=30`;
}

/**
 * Verify a TOTP code against a secret with a ±1 step window (RFC 6238).
 * Uses constant-time comparison.
 */
export function verifyTotp(secret, code, window = 1) {
  if (!secret || typeof code !== 'string' || !/^\d{6}$/.test(code)) return false;
  let key;
  try {
    key = base32Decode(secret);
  } catch {
    return false;
  }
  if (!key.length) return false;
  const epoch = Math.floor(Date.now() / 30000);
  for (let i = -window; i <= window; i++) {
    const counter = Buffer.alloc(8);
    const step = epoch + i;
    counter.writeBigUInt64BE(BigInt(step), 0);
    const hmac = crypto.createHmac('sha1', key).update(counter).digest();
    const offset = hmac[hmac.length - 1] & 0x0f;
    const token = ((hmac[offset] & 0x7f) << 24 |
      (hmac[offset + 1] & 0xff) << 16 |
      (hmac[offset + 2] & 0xff) << 8 |
      (hmac[offset + 3] & 0xff)) % 1000000;
    const tokenStr = String(token).padStart(6, '0');
    if (timingSafeEqual(tokenStr, code)) return true;
  }
  return false;
}
