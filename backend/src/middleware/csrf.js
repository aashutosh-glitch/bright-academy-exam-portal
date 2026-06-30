import { env } from '../config/env.js';
import { forbidden } from '../utils/errors.js';
import { hmacSha256, timingSafeEqual } from '../utils/security.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CSRF_EXEMPT_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register'
]);

export function csrfTokenForSession(rawToken) {
  return hmacSha256(env.sessionSecret, `csrf:${rawToken}`);
}

export async function validateCsrf(request) {
  if (SAFE_METHODS.has(request.method)) return;
  if (CSRF_EXEMPT_PATHS.has(request.url.split('?')[0])) return;

  const rawSession = request.cookies?.[env.sessionCookieName];
  if (!rawSession || !request.auth?.user) return;

  const expected = csrfTokenForSession(rawSession);
  const supplied = String(request.headers['x-csrf-token'] || '');
  if (!supplied || !timingSafeEqual(expected, supplied)) {
    throw forbidden('Invalid CSRF token');
  }
}
