import { randomBytes } from 'node:crypto';
import { z } from 'zod/v3';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { requireAdmin } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { audit } from '../utils/audit.js';

const folderSchema = z.object({ name: z.string().trim().min(1).max(120) });
const folderCounts = {
  _count: { select: { exams: true } },
  accessGroup: { select: { _count: { select: { enrollments: { where: { status: 'PENDING' } } } } } }
};

export async function registerExamFolderRoutes(app, opts = {}) {
  const write = { preHandler: requireAdmin(), config: { rateLimit: { max: env.adminWriteRateLimitPerMinute, timeWindow: '1 minute' } } };
  const ownerWhere = user => ['ADMIN', 'SUPER_ADMIN'].includes(user.role) ? {} : { createdById: user.id };
  const assertOwner = (user, folder) => {
    if (!folder) throw notFound('Exam folder not found');
    if (folder.createdById !== user.id && !['ADMIN', 'SUPER_ADMIN'].includes(user.role)) throw forbidden('Insufficient permissions');
  };
  const shape = ({ accessGroup, ...folder }) => ({
    ...folder, examCount: folder._count.exams, pendingRequestCount: accessGroup?._count.enrollments ?? 0
  });

  app.get(opts.prefix, { preHandler: requireAdmin() }, async request => {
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

  app.post(`${opts.prefix}/:id/copy`, write, async request => {
    const body = validate(folderSchema, request.body);
    const source = await prisma.examFolder.findUnique({ where: { id: request.params.id }, include: { accessGroup: true, exams: { include: { questions: true }, orderBy: { createdAt: 'asc' } } } });
    assertOwner(request.auth.user, source);
    if (await prisma.examFolder.findUnique({ where: { createdById_name: { createdById: source.createdById, name: body.name } } })) throw badRequest('A folder with this name already exists');
    const copied = await prisma.$transaction(async tx => {
      const group = source.accessGroup ? await tx.examGroup.create({ data: {
        name: body.name, description: source.accessGroup.description, accessMode: source.accessGroup.accessMode,
        accessCode: `${body.name.replace(/[^a-z0-9]/gi, '').slice(0, 12).toUpperCase() || 'FOLDER'}-${randomBytes(3).toString('hex').toUpperCase()}`,
        createdById: source.createdById
      } }) : null;
      const folder = await tx.examFolder.create({ data: { name: body.name, createdById: source.createdById, accessGroupId: group?.id || null } });
      for (const sourceExam of source.exams) {
        const exam = await tx.exam.create({ data: {
          title: sourceExam.title, subjectName: sourceExam.subjectName,
          durationMinutes: sourceExam.durationMinutes, totalMarks: sourceExam.totalMarks, passMarks: sourceExam.passMarks,
          timerEnabled: sourceExam.timerEnabled, status: 'DRAFT', reviewEnabled: sourceExam.reviewEnabled,
          startAt: sourceExam.startAt, endAt: sourceExam.endAt,
          createdById: source.createdById, folderId: folder.id, groupId: group?.id || null
        } });
        if (sourceExam.questions.length) await tx.question.createMany({ data: sourceExam.questions.map(question => ({
          examId: exam.id, type: question.type, text: question.text, imageData: question.imageData,
          options: question.options, correctKeys: question.correctKeys, remark: question.remark,
          remarkImageData: question.remarkImageData, remarkVideoUrl: question.remarkVideoUrl,
          points: question.points, sortOrder: question.sortOrder
        })) });
      }
      return tx.examFolder.findUnique({ where: { id: folder.id }, include: folderCounts });
    });
    await audit({ actorId: request.auth.user.id, action: 'EXAM_FOLDER_COPIED', entityType: 'ExamFolder', entityId: copied.id, request, after: copied });
    return { folder: shape(copied) };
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
