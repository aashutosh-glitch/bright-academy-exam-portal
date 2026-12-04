import crypto from 'node:crypto';

let argon2Promise;

function loadArgon2() {
  argon2Promise ||= import('argon2').then(module => module.default);
  return argon2Promise;
}

// OWASP argon2id baseline. The library default (64 MiB, t=3) tripled login latency under a
// 25-way burst on an 8 GB host; these parameters halve verify time per hash.
const ARGON2_OPTIONS = { memoryCost: 19456, timeCost: 2, parallelism: 1 };

export async function hashPassword(password) {
  const argon2 = await loadArgon2();
  return argon2.hash(password, { type: argon2.argon2id, ...ARGON2_OPTIONS });
}

export async function verifyPassword(hash, password) {
  const argon2 = await loadArgon2();
  return argon2.verify(hash, password);
}

export function assertStrongPassword(password) {
  if (typeof password !== 'string' || password.length < 10) {
    throw new Error('Password must be at least 10 characters');
  }
  if (!/[A-Z]/.test(password) || !/[a-z]/.test(password) || !/[0-9]/.test(password)) {
    throw new Error('Password must include uppercase, lowercase, and number characters');
  }
}

export function randomToken(bytes=32) {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256(value) {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function hmacSha256(secret, value) {
  return crypto.createHmac('sha256', secret).update(value).digest('hex');
}

export function timingSafeEqual(a, b) {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && crypto.timingSafeEqual(left, right);
}
