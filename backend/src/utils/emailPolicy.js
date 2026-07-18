import { badRequest } from './errors.js';

export function normalizeEmail(email) {
  return String(email || '').trim().toLowerCase();
}

export function assertGmailEmail(email) {
  const normalized = normalizeEmail(email);
  if (!normalized.endsWith('@gmail.com')) {
    throw badRequest('Use a Gmail address.');
  }
  return normalized;
}
