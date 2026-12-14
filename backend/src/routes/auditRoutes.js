import { auditSnapshot } from '../utils/audit.js';
import { z } from 'zod/v3';
import { prisma } from '../db/prisma.js';
import { requireTeacherOrAdmin } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';

const auditQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(500).default(100),
  action: z.string().max(120).optional(),
  entityType: z.string().max(120).optional(),
  actorId: z.string().max(120).optional(),
  from: z.string().datetime().optional(),
  before: z.string().datetime().optional(),
  cursor: z.string().min(1).max(120).optional()
}).refine(query => !query.from || !query.before || Date.parse(query.from) < Date.parse(query.before), {
  path: ['before'],
  message: 'The end of the range must be after its start.'
});

function auditShape(log) {
  return {
    id: log.id,
    action: log.action,
    entityType: log.entityType,
    entityId: log.entityId,
    severity: log.severity,
    ipAddress: log.ipAddress,
    userAgent: log.userAgent,
    before: auditSnapshot(log.entityType, log.before),
    after: auditSnapshot(log.entityType, log.after),
    createdAt: log.createdAt,
    actor: log.actor ? {
      id: log.actor.id,
      name: log.actor.name,
      email: log.actor.email,
      role: log.actor.role
    } : null
  };
}

export async function registerAuditRoutes(app, opts={}) {
  app.get(opts.prefix, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const query = validate(auditQuerySchema, request.query || {});
    const logs = await prisma.auditLog.findMany({
      where: {
        ...(query.action ? { action: query.action } : {}),
        ...(query.entityType ? { entityType: query.entityType } : {}),
        ...(query.from || query.before ? { createdAt: {
          ...(query.from ? { gte: new Date(query.from) } : {}),
          ...(query.before ? { lt: new Date(query.before) } : {})
        } } : {}),
        ...(request.auth.user.role === 'TEACHER' ? { actorId: request.auth.user.id } : query.actorId ? { actorId: query.actorId } : {})
      },
      include: {
        actor: { select: { id: true, name: true, email: true, role: true } }
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
      take: query.limit + 1
    });

    const page = logs.slice(0, query.limit);
    return {
      logs: page.map(auditShape),
      nextCursor: logs.length > query.limit ? page.at(-1).id : null
    };
  });
}
