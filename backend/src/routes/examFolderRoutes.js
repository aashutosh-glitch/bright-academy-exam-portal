import { z } from 'zod/v3';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { requireTeacherOrAdmin } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { audit } from '../utils/audit.js';

const folderSchema = z.object({ name: z.string().trim().min(1).max(120) });
const folderCounts = {
  _count: { select: { exams: true } },
  accessGroup: { select: { _count: { select: { enrollments: { where: { status: 'PENDING' } } } } } }
};

export async function registerExamFolderRoutes(app, opts = {}) {
  const write = { preHandler: requireTeacherOrAdmin(), config: { rateLimit: { max: env.adminWriteRateLimitPerMinute, timeWindow: '1 minute' } } };
  const ownerWhere = user => ['ADMIN', 'SUPER_ADMIN'].includes(user.role) ? {} : { createdById: user.id };
  const assertOwner = (user, folder) => {
    if (!folder) throw notFound('Exam folder not found');
    if (folder.createdById !== user.id && !['ADMIN', 'SUPER_ADMIN'].includes(user.role)) throw forbidden('Insufficient permissions');
  };
  const shape = ({ accessGroup, ...folder }) => ({
    ...folder, examCount: folder._count.exams, pendingRequestCount: accessGroup?._count.enrollments ?? 0
  });

  app.get(opts.prefix, { preHandler: requireTeacherOrAdmin() }, async request => {
    const folders = await prisma.examFolder.findMany({
      where: ownerWhere(request.auth.user), orderBy: { name: 'asc' }, include: folderCounts
    });
    return { folders: folders.map(shape) };
  });

  app.post(opts.prefix, write, async request => {
    const { name } = validate(folderSchema, request.body);
    if (await prisma.examFolder.findUnique({ where: { createdById_name: { createdById: request.auth.user.id, name } } })) throw badRequest('A folder with this name already exists');
    const folder = await prisma.examFolder.create({ data: { name, createdById: request.auth.user.id }, include: folderCounts });
    await audit({ actorId: request.auth.user.id, action: 'EXAM_FOLDER_CREATED', entityType: 'ExamFolder', entityId: folder.id, request, after: folder });
    return { folder: shape(folder) };
  });

  app.patch(`${opts.prefix}/:id`, write, async request => {
    const { name } = validate(folderSchema, request.body);
    const existing = await prisma.examFolder.findUnique({ where: { id: request.params.id } });
    assertOwner(request.auth.user, existing);
    const duplicate = await prisma.examFolder.findUnique({ where: { createdById_name: { createdById: existing.createdById, name } } });
    if (duplicate && duplicate.id !== existing.id) throw badRequest('A folder with this name already exists');
    const folder = await prisma.examFolder.update({ where: { id: existing.id }, data: { name }, include: folderCounts });
    await audit({ actorId: request.auth.user.id, action: 'EXAM_FOLDER_UPDATED', entityType: 'ExamFolder', entityId: folder.id, request, before: existing, after: folder });
    return { folder: shape(folder) };
  });

  app.delete(`${opts.prefix}/:id`, write, async request => {
    const existing = await prisma.examFolder.findUnique({ where: { id: request.params.id } });
    assertOwner(request.auth.user, existing);
    if (existing.accessGroupId && await prisma.exam.count({ where: { folderId: existing.id } })) {
      throw badRequest('Move the papers before deleting this restricted folder');
    }
    await prisma.$transaction(async tx => {
      const deleted = await tx.examFolder.delete({ where: { id: existing.id } });
      if (deleted.accessGroupId) await tx.examGroup.delete({ where: { id: deleted.accessGroupId } });
    });
    await audit({ actorId: request.auth.user.id, action: 'EXAM_FOLDER_DELETED', entityType: 'ExamFolder', entityId: existing.id, request, before: existing });
    return { ok: true };
  });
}
