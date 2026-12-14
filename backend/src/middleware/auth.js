import { env } from '../config/env.js';
import { forbidden } from '../utils/errors.js';
import { getSessionUser } from '../services/sessionService.js';

export async function attachUser(request) {
  const token = request.cookies?.[env.sessionCookieName];
  const result = await getSessionUser(token, request.routeOptions?.config?.loadSessionProfile !== false);
  request.auth = result;
}

export async function requireAuth(request) {
  if (!request.auth?.user) throw forbidden('Authentication required');
}

export function requireRole(...roles) {
  return async function roleGuard(request) {
    await requireAuth(request);
    if (!roles.includes(request.auth.user.role)) throw forbidden('Insufficient role');
  };
}

export function requireTeacherOrAdmin() {
  return requireRole('TEACHER', 'ADMIN', 'SUPER_ADMIN');
}

export function requireAdmin() {
  return requireRole('ADMIN', 'SUPER_ADMIN');
}

export function requireSuperAdmin() {
  return requireRole('SUPER_ADMIN');
}

export function requireSelfOrAdmin(request) {
  return async function selfOrAdminGuard(request, userId) {
    await requireAuth(request);
    if (request.auth.user.id !== userId && !['ADMIN', 'SUPER_ADMIN'].includes(request.auth.user.role)) {
      throw forbidden('Insufficient permissions');
    }
  };
}
