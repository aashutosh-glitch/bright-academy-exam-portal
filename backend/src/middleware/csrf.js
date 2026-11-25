import { env } from '../config/env.js';
import { forbidden } from '../utils/errors.js';
import { hmacSha256, timingSafeEqual } from '../utils/security.js';

const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CSRF_EXEMPT_PATHS = new Set([
  '/api/auth/login',
  '/api/auth/register',
  '/api/auth/verify-email',
  '/api/auth/resend-verification',
  '/api/auth/csrf',
  '/api/auth/logout',
  '/api/auth/bootstrap-status',
  '/api/auth/student-sections',
  '/api/branding',
  '/api/health'
]);

export function csrfTokenForSession(rawToken) {
  return hmacSha256(env.sessionSecret, `csrf:${rawToken}`);
}

export async function validateCsrf(request) {
  if (SAFE_METHODS.has(request.method)) return;
  const path = request.url.split('?')[0];
  if (CSRF_EXEMPT_PATHS.has(path)) return;

  const rawSession = request.cookies?.[env.sessionCookieName];
  if (!rawSession) return;

  const expected = csrfTokenForSession(rawSession);
  const supplied = String(request.headers['x-csrf-token'] || '');
  if (!supplied || !timingSafeEqual(expected, supplied)) {
    throw forbidden('Invalid CSRF token');
  }
}

export function setCsrfCookie(reply, rawToken) {
  reply.setCookie('csrf_token', csrfTokenForSession(rawToken), {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSecure ? 'strict' : 'lax',
    path: '/',
    domain: env.cookieDomain,
    maxAge: 3600
  });
}
