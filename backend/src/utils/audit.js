import { prisma } from '../db/prisma.js';

const SECRET_KEYS = ['password', 'token', 'secret', 'webhooks', 'csrf', 'mfacode'];

function redact(value) {
  if (typeof value === 'string' && /^data:[^,]*;base64,/i.test(value)) {
    return `[base64-media omitted: ${value.length} chars]`;
  }
  if (!value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map(redact);
  return Object.fromEntries(Object.entries(value).map(([key, item]) => [
    key,
    SECRET_KEYS.some(secret => key.toLowerCase().includes(secret.toLowerCase())) ? '[REDACTED]' : redact(item)
  ]));
}

export function auditSnapshot(entityType, value) {
  if (entityType === 'User' && value && typeof value === 'object') {
    return Object.fromEntries(['id', 'email', 'name', 'role', 'status'].filter(key => key in value).map(key => [key, value[key]]));
  }
  return redact(value);
}

export async function audit({ actorId, action, entityType, entityId, severity='INFO', request, before, after }, db = prisma) {
  await db.auditLog.create({
    data: {
      actorId,
      action,
      entityType,
      entityId,
      severity,
      ipAddress: request?.ip,
      userAgent: request?.headers?.['user-agent'],
      before: auditSnapshot(entityType, before),
      after: auditSnapshot(entityType, after)
    }
  });
}
