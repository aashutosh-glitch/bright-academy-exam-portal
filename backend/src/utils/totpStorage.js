import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { env } from '../config/env.js';
import { hmacSha256 } from './security.js';

const prefix = 'v1:';
const derivedKey = Buffer.from(hmacSha256(env.sessionSecret, 'bright-academy:totp-storage:v1'), 'hex');
const configuredKey = env.totpEncryptionKey ? Buffer.from(env.totpEncryptionKey, 'hex') : null;

export function encryptTotpSecret(secret) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', configuredKey || derivedKey, iv);
  const encrypted = Buffer.concat([cipher.update(secret, 'utf8'), cipher.final()]);
  return `${prefix}${configuredKey ? 'explicit' : 'derived'}:${Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64url')}`;
}

export function decryptTotpSecret(value) {
  if (!value?.startsWith(prefix)) return value;
  const [, keyName, payload] = value.split(':');
  const key = keyName === 'derived' ? derivedKey : keyName === 'explicit' ? configuredKey : null;
  if (!key) throw new Error('TOTP encryption key unavailable');
  const data = Buffer.from(payload, 'base64url');
  const decipher = createDecipheriv('aes-256-gcm', key, data.subarray(0, 12));
  decipher.setAuthTag(data.subarray(12, 28));
  return Buffer.concat([decipher.update(data.subarray(28)), decipher.final()]).toString('utf8');
}
