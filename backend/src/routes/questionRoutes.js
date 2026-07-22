import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { requireTeacherOrAdmin } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';
import { badRequest, notFound } from '../utils/errors.js';
import { audit } from '../utils/audit.js';

const questionSchema = z.object({
  type: z.enum(['SINGLE', 'MULTI', 'WRITTEN', 'TRUE_FALSE']).default('SINGLE'),
  text: z.string().min(3).max(4000),
  imageData: imageDataSchema().optional().nullable(),
  options: z.record(z.string().min(1).max(12), z.string().max(1000)).default({}),
  correctKeys: z.array(z.string().min(1).max(12)).default([]),
  remark: z.string().max(4000).optional().nullable(),
  remarkImageData: imageDataSchema().optional().nullable(),
  remarkVideoUrl: videoDataSchema().optional().nullable().or(z.literal('')),
  points: z.number().int().min(1).max(100).default(1),
  sortOrder: z.number().int().min(0).default(0)
});

function imageDataSchema() {
  return z.string()
    .max(1_500_000, 'Image must be under 1.5 MB after compression')
    .refine(value => !value || /^data:image\/(png|jpe?g|webp);base64,/i.test(value), 'Image must be PNG, JPG, JPEG, or WEBP');
}

function videoDataSchema() {
  return z.string()
    .max(27_000_000, 'Video must be under 20 MB')
    .refine(value => !value || /^data:video\/(mp4|webm|ogg);base64,/i.test(value), 'Video must be MP4, WEBM, or OGG');
}

function validateCorrectKeys(body) {
  if (body.type === 'WRITTEN') {
    body.options = {};
    body.correctKeys = [];
    return;
  }

  if (body.type === 'TRUE_FALSE') {
    body.options = { TRUE: 'True', FALSE: 'False' };
    const validKeys = new Set(['TRUE', 'FALSE']);
    if (body.correctKeys.length !== 1 || !validKeys.has(body.correctKeys[0])) {
      throw badRequest('True/False questions need exactly one correct answer: True or False');
    }
    return;
  }

  const optionKeys = Object.keys(body.options);
  const emptyOptions = optionKeys.filter(key => !String(body.options[key] || '').trim());
  if (emptyOptions.length) throw badRequest(`Option text is required for: ${emptyOptions.join(', ')}`);
  const missing = body.correctKeys.filter(key => !optionKeys.includes(key));
  if (missing.length) throw badRequest(`Correct key not found in options: ${missing.join(', ')}`);
  if (body.type === 'SINGLE' && body.correctKeys.length !== 1) throw badRequest('Single-answer questions need exactly one correct key');
  if (body.type === 'MULTI' && body.correctKeys.length < 2) throw badRequest('Multi-answer questions need at least two correct keys');
}

export async function registerQuestionRoutes(app, opts={}) {
  app.get(`${opts.prefix}/exams/:examId/questions`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const questions = await prisma.question.findMany({
      where: { examId: request.params.examId },
      orderBy: { sortOrder: 'asc' }
    });
    return { questions };
  });

  app.post(`${opts.prefix}/exams/:examId/questions`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const body = validate(questionSchema, request.body);
    validateCorrectKeys(body);
    const exam = await prisma.exam.findUnique({ where: { id: request.params.examId } });
    if (!exam) throw notFound('Exam not found');

    const recentDuplicate = await prisma.question.findFirst({
      where: {
        examId: exam.id,
        type: body.type,
        text: body.text,
        options: { equals: body.options },
        correctKeys: { equals: body.correctKeys },
        createdAt: { gte: new Date(Date.now() - 30_000) }
      },
      orderBy: { createdAt: 'desc' }
    });
    if (recentDuplicate) return { question: recentDuplicate, duplicateSuppressed: true };

    const question = await prisma.question.create({
      data: { ...body, examId: exam.id }
    });
    await audit({ actorId: request.auth.user.id, action: 'QUESTION_CREATED', entityType: 'Question', entityId: question.id, request, after: question });
    return { question };
  });

  app.patch(`${opts.prefix}/questions/:id`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const body = validate(questionSchema.partial(), request.body);
    const existing = await prisma.question.findUnique({ where: { id: request.params.id } });
    if (!existing) throw notFound('Question not found');
    const merged = { ...existing, ...body };
    validateCorrectKeys(merged);
    const question = await prisma.question.update({ where: { id: request.params.id }, data: body });
    await audit({ actorId: request.auth.user.id, action: 'QUESTION_UPDATED', entityType: 'Question', entityId: question.id, request, before: existing, after: question });
    return { question };
  });

  app.delete(`${opts.prefix}/questions/:id`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const existing = await prisma.question.findUnique({ where: { id: request.params.id } });
    if (!existing) throw notFound('Question not found');
    await prisma.question.delete({ where: { id: request.params.id } });
    await audit({ actorId: request.auth.user.id, action: 'QUESTION_DELETED', entityType: 'Question', entityId: existing.id, severity: 'WARNING', request, before: existing });
    return { ok: true };
  });
}
