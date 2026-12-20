import { invalidateStudentPaper } from '../exam/studentPaper.js';
import { z } from 'zod/v3';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { requireTeacherOrAdmin } from '../middleware/auth.js';
import { isRasterImageDataUrl, validate, verifyRasterImage } from '../utils/validation.js';
import { badRequest, notFound } from '../utils/errors.js';
import { studentQuestionShape } from '../exam/studentQuestionShape.js';
import { audit } from '../utils/audit.js';
import { assertTeacherOwnsExam } from '../utils/examAccess.js';
import { driveVideoPreview } from '../utils/driveVideo.js';

const questionSchema = z.object({
  type: z.enum(['SINGLE', 'MULTI', 'WRITTEN', 'TRUE_FALSE', 'NUMERIC', 'MATRIX', 'SCENARIO', 'TABLE']).default('SINGLE'),
  text: z.string().max(4000).default(''),
  imageData: imageDataSchema().optional().nullable(),
  options: z.record(z.any()).default({}),
  correctKeys: z.array(z.string().min(1).max(160)).default([]),
  remark: z.string().max(4000).optional().nullable(),
  remarkImageData: imageDataSchema().optional().nullable(),
  remarkVideoUrl: z.string().trim().transform((value, ctx) => {
    if (!value) return '';
    const preview = driveVideoPreview(value);
    if (preview) return preview;
    ctx.addIssue({ code: z.ZodIssueCode.custom, message: 'Enter a valid HTTPS Google Drive video file link.' });
    return z.NEVER;
  }).nullable().optional(),
  points: z.number().min(0.01).max(100).default(1),
  sortOrder: z.number().int().min(0).default(0)
});

function imageDataSchema() {
  return z.string()
    .max(env.maxImageDataBytes, 'Image is too large after encoding. Choose a smaller image.')
    .refine(value => !value || isRasterImageDataUrl(value), 'Image must be PNG, JPG, JPEG, or WEBP');
}

async function verifyQuestionImages(question, existing = {}) {
  for (const [value, previous] of [
    [question.imageData, existing.imageData],
    [question.remarkImageData, existing.remarkImageData],
    [question.options?.__caseImage, existing.options?.__caseImage]
  ]) {
    if (value !== previous) await verifyRasterImage(value);
  }
}

function validateCorrectKeys(body) {
  const weightedMatrix = body.type === 'MATRIX' && Array.isArray(body.options?.rows) &&
    body.options.rows.some(row => row && Object.hasOwn(row, 'points'));
  if (body.type !== 'TABLE' && !weightedMatrix) {
    if (body.options?.__caseId && Number(body.points.toFixed(2)) !== body.points) throw badRequest('Case task marks support up to two decimal places');
    if (!body.options?.__caseId && !Number.isInteger(body.points)) throw badRequest('Question marks must be a whole number from 1 to 100');
  }
  const contentTables = Array.isArray(body.options?.__contentTables) ? body.options.__contentTables : [];
  for (const [index, table] of contentTables.entries()) {
    if (table?.reference === true && table.answerCells?.length) {
      throw badRequest(`Reference table ${index + 1} cannot contain answer cells`);
    }
    const text = table?.followUpText;
    if (text !== undefined && (typeof text !== 'string' || text.length > 4000)) {
      throw badRequest(`Text below table ${index + 1} must be at most 4000 characters`);
    }
  }
  const imageFollowUpText = body.options?.__imageFollowUpText;
  if (imageFollowUpText !== undefined && (typeof imageFollowUpText !== 'string' || imageFollowUpText.length > 4000)) {
    throw badRequest('Text below the image must be at most 4000 characters');
  }
  const tablesFollowUpText = body.options?.__tablesFollowUpText;
  if (tablesFollowUpText !== undefined && (typeof tablesFollowUpText !== 'string' || tablesFollowUpText.length > 4000)) {
    throw badRequest('Text below the table must be at most 4000 characters');
  }
  const sectionStart = body.options?.__sectionStart;
  if (sectionStart !== undefined && sectionStart !== 'A' && sectionStart !== 'B') {
    throw badRequest('Exam section must be A or B');
  }
  const { __caseId, __caseTitle, __caseBackground, __caseImage, __caseImageFollowUp } = body.options || {};
  if (__caseId !== undefined && (typeof __caseId !== 'string' || !/^[a-f0-9]{32}$/i.test(__caseId))) {
    throw badRequest('Invalid case identifier');
  }
  if (__caseTitle !== undefined && (!__caseId || typeof __caseTitle !== 'string' || !__caseTitle.trim() || __caseTitle.length > 120)) {
    throw badRequest('Enter a case title of up to 120 characters');
  }
  if (__caseBackground !== undefined && (!__caseTitle || typeof __caseBackground !== 'string' || __caseBackground.length > 8000)) {
    throw badRequest('Case background must be at most 8,000 characters');
  }
  if (__caseImage && (!__caseTitle || !imageDataSchema().safeParse(__caseImage).success)) {
    throw badRequest('Background photo must be PNG, JPG, JPEG, or WEBP within the image size limit');
  }
  if (__caseImageFollowUp && (!__caseTitle || typeof __caseImageFollowUp !== 'string' || __caseImageFollowUp.length > 4000)) {
    throw badRequest('Text below the background photo must be at most 4,000 characters');
  }
  const withContentTables = (options) => ({
    ...(__caseImage ? { __caseImage } : {}),
    ...(__caseImageFollowUp ? { __caseImageFollowUp } : {}),
    ...(__caseId ? { __caseId } : {}),
    ...(__caseTitle ? { __caseTitle, __caseBackground: __caseBackground || '' } : {}),
    ...(sectionStart ? { __sectionStart: sectionStart } : {}),
    ...options,
    ...(contentTables.length ? { __contentTables: contentTables } : {}),
    ...(imageFollowUpText ? { __imageFollowUpText: imageFollowUpText } : {}),
    ...(tablesFollowUpText ? { __tablesFollowUpText: tablesFollowUpText } : {})
  });

  if (body.type === 'WRITTEN') {
    body.options = withContentTables({});
    body.correctKeys = [];
    return;
  }

  if (body.type === 'NUMERIC') {
    const answer = String(body.options?.answer || body.correctKeys?.[0] || '').trim();
    const tolerance = Number(body.options?.tolerance || 0);
    if (!answer || Number.isNaN(Number(answer))) throw badRequest('Numeric questions need a valid numeric answer');
    if (!Number.isFinite(tolerance) || tolerance < 0) throw badRequest('Numeric tolerance must be zero or greater');
    body.options = withContentTables({ answer, tolerance });
    body.correctKeys = [answer];
    return;
  }

  if (body.type === 'MATRIX') {
    const rows = Array.isArray(body.options?.rows) ? body.options.rows : [];
    const columns = Array.isArray(body.options?.columns) ? body.options.columns : [];
    if (!rows.length || !columns.length) throw badRequest('Matrix questions need at least one row and one column');
    rows.forEach((row, index) => {
      if (!row?.id || !String(row.text || '').trim()) throw badRequest(`Matrix row ${index + 1} is incomplete`);
    });
    if (weightedMatrix) {
      if (rows.some(({ points }) => !Number.isFinite(points) || points < 0 || points > 100 || Number(points.toFixed(2)) !== points)) {
        throw badRequest('Every matrix row needs valid marks with up to two decimal places');
      }
      body.points = Number(rows.reduce((sum, row) => sum + row.points, 0).toFixed(2));
      if (body.points < 0.01 || body.points > 100) throw badRequest('Matrix total marks must be from 0.01 to 100');
    }
    columns.forEach((column, index) => {
      if (!column?.id || !String(column.label || '').trim()) throw badRequest(`Matrix column ${index + 1} is incomplete`);
    });
    const validAnswers = new Map();
    rows.forEach(row => columns.forEach(column => validAnswers.set(`${row.id}:${column.id}`, row.id)));
    if (body.correctKeys.length !== rows.length) throw badRequest('Matrix questions need one correct answer per row');
    const invalid = body.correctKeys.filter(key => !validAnswers.has(key));
    if (invalid.length) throw badRequest(`Matrix correct answer is invalid: ${invalid.join(', ')}`);
    if (new Set(body.correctKeys.map(key => validAnswers.get(key))).size !== rows.length) throw badRequest('Matrix questions need one correct answer per row');
    return;
  }

  if (body.type === 'SCENARIO') {
    const parts = Array.isArray(body.options?.parts) ? body.options.parts : [];
    if (!parts.length) throw badRequest('Scenario questions need at least one answer part');
    const partIds = new Set();
    parts.forEach((part, index) => {
      if (!part || !/^[\w-]+$/.test(part.id || '') || partIds.has(part.id)) throw badRequest('Scenario part IDs must be unique');
      partIds.add(part.id);
      const type = String(part.responseType || 'numeric').toUpperCase();
      if (!['SINGLE', 'MULTI'].includes(type) && !String(part.prompt || '').trim()) throw badRequest(`Scenario part ${index + 1} is incomplete`);
      if (!['NUMERIC', 'WRITTEN', 'SINGLE', 'MULTI'].includes(type)) throw badRequest(`Scenario part ${index + 1} has an unsupported response type`);
      if (type === 'NUMERIC' && (!String(part.answer ?? '').trim() || Number.isNaN(Number(part.answer)))) {
        throw badRequest(`Scenario part ${index + 1} needs a numeric answer`);
      }
      if (['SINGLE', 'MULTI'].includes(type)) {
        const choices = part.choices;
        const keys = part.correctChoices;
        if (!Array.isArray(choices) || choices.length < 2 || choices.length > 26 || choices.some(choice => typeof choice !== 'string' || !choice.trim())) throw badRequest(`Group ${index + 1} needs 2 to 26 complete choices`);
        if (!Array.isArray(keys) || new Set(keys).size !== keys.length || keys.some(key => typeof key !== 'string' || !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= choices.length)
          || (type === 'SINGLE' ? keys.length !== 1 : keys.length < 2)) throw badRequest(`Group ${index + 1} has an invalid answer key`);
      }
      part.responseType = type;
      part.points = Number(part.points ?? 1);
      if (!Number.isFinite(part.points) || part.points < 0.01 || part.points > 100 || Number(part.points.toFixed(2)) !== part.points) throw badRequest(`Group ${index + 1} marks must be from 0.01 to 100 with at most two decimal places`);
      part.tolerance = Math.max(0, Number(part.tolerance || 0));
    });
    const total = Number(parts.reduce((sum, part) => sum + part.points, 0).toFixed(2));
    if (total > 100) throw badRequest('Group marks cannot exceed 100 in total');
    body.points = total;
    body.correctKeys = parts
      .filter(part => part.responseType === 'NUMERIC')
      .map(part => `${part.id}:${String(part.answer).trim()}`);
    return;
  }

  if (body.type === 'TABLE') {
    if (contentTables.some(table => !table || typeof table !== 'object')) throw badRequest('Table question data is invalid');
    const entries = contentTables.flatMap(table => (Array.isArray(table.answerCells) ? table.answerCells : []).map(cell => ({ cell, table })));
    const cells = entries.map(entry => entry.cell);
    contentTables.forEach((table, index) => {
      if (!/^[A-Za-z0-9_-]+$/.test(String(table.id || ''))) throw badRequest(`Table ${index + 1} needs a valid table ID`);
      if (!Array.isArray(table.columns) || !table.columns.length || !Array.isArray(table.rows) || !table.rows.length) throw badRequest(`Table ${index + 1} needs at least one row and column`);
      if (table.rowStyles !== undefined && (!Array.isArray(table.rowStyles) || table.rowStyles.some(style => !['normal', 'total', 'section', 'indent', 'rule'].includes(style)))) throw badRequest(`Table ${index + 1} has an unsupported row style`);
      if (table.cellStyles !== undefined && (!Array.isArray(table.cellStyles) || table.cellStyles.some(style => !style || typeof style !== 'object' || !Number.isInteger(style.row) || !Number.isInteger(style.column) || !Array.isArray(table.rows[style.row]) || style.column < 0 || style.column >= table.columns.length || (style.bold !== undefined && typeof style.bold !== 'boolean') || (style.indent !== undefined && typeof style.indent !== 'boolean')))) throw badRequest(`Table ${index + 1} has invalid cell formatting`);
    });
    cells.forEach((cell, index) => {
      if (!cell || typeof cell !== 'object' || !Number.isInteger(cell.row) || cell.row < 0 || !Number.isInteger(cell.column) || cell.column < 0 || !['select', 'number'].includes(cell.type)) throw badRequest(`Table answer ${index + 1} is invalid`);
      if (!Number.isFinite(Number(cell.weight)) || cell.weight == null || Number(cell.weight) < 0) throw badRequest(`Table answer ${index + 1} needs a non-negative mark weight`);
      if (Number(Number(cell.weight).toFixed(2)) !== Number(cell.weight)) throw badRequest(`Table answer ${index + 1} marks can have up to two decimal places`);
      const table = entries[index]?.table;
      if (!table || !Array.isArray(table.rows?.[cell.row]) || cell.column >= table.columns?.length) throw badRequest(`Table answer ${index + 1} does not match a table cell`);
      if (Number(cell.weight) === 0 && cell.type === 'number' && !String(cell.answer ?? '').trim()) return;
      if (!String(cell.answer ?? '').trim()) throw badRequest(`Table answer ${index + 1} needs a correct answer`);
      if (cell.type === 'select' && (!Array.isArray(cell.choices) || !cell.choices.length || !cell.choices.includes(cell.answer))) throw badRequest(`Table answer ${index + 1} needs valid dropdown choices`);
      if (cell.type === 'number' && (!Number.isFinite(Number(cell.answer)) || !Number.isFinite(Number(cell.tolerance || 0)) || Number(cell.tolerance || 0) < 0)) throw badRequest(`Table answer ${index + 1} needs a valid number and tolerance`);
    });
    const tablePoints = Number(cells.reduce((sum, cell) => sum + Number(cell.weight), 0).toFixed(2));
    if (!cells.length || tablePoints <= 0 || tablePoints > 100) throw badRequest('Table answer marks must total from 0.01 to 100');
    body.points = tablePoints;
    body.options = withContentTables({});
    body.correctKeys = [];
    return;
  }

  if (body.type === 'TRUE_FALSE') {
    body.options = withContentTables({ TRUE: 'True', FALSE: 'False' });
    const validKeys = new Set(['TRUE', 'FALSE']);
    if (body.correctKeys.length !== 1 || !validKeys.has(body.correctKeys[0])) {
      throw badRequest('True/False questions need exactly one correct answer: True or False');
    }
    return;
  }

  const optionKeys = Object.keys(body.options).filter(key => !key.startsWith('__'));
  const emptyOptions = optionKeys.filter(key => !String(body.options[key] || '').trim());
  if (emptyOptions.length) throw badRequest(`Option text is required for: ${emptyOptions.join(', ')}`);
  const missing = body.correctKeys.filter(key => !optionKeys.includes(key));
  if (missing.length) throw badRequest(`Correct key not found in options: ${missing.join(', ')}`);
  if (body.type === 'SINGLE' && body.correctKeys.length !== 1) throw badRequest('Single-answer questions need exactly one correct key');
  if (body.type === 'MULTI' && body.correctKeys.length < 2) throw badRequest('Multi-answer questions need at least two correct keys');
}

function validateQuestionPrompt(body) {
  const contentTables = Array.isArray(body.options?.__contentTables) ? body.options.__contentTables : [];
  const hasTableContent = body.type === 'TABLE' && contentTables.some(table =>
    String(table?.caption || '').trim() ||
    (Array.isArray(table?.rows) && table.rows.some(row => Array.isArray(row) && row.some(value => String(value ?? '').trim()))) ||
    (Array.isArray(table?.answerCells) && table.answerCells.length)
  );
  if (String(body.text || '').trim().length < 3 && !body.imageData && !hasTableContent) {
    throw badRequest('Enter question text, add a question image, or add table content');
  }
}

async function insertQuestionOrder(tx, examId, existing, count, section, firstOptions) {
  const sectionB = existing.find(question => question.options?.__sectionStart === 'B');
  if (section === 'A' && sectionB) {
    const start = sectionB.sortOrder;
    await tx.question.updateMany({ where: { examId, sortOrder: { gte: start } }, data: { sortOrder: { increment: count } } });
    delete firstOptions.__sectionStart;
    return start;
  }
  if (section === 'B' && !sectionB) firstOptions.__sectionStart = 'B';
  else if (section === 'A' && firstOptions.__caseId && !existing.some(question => question.options?.__sectionStart === 'A')) firstOptions.__sectionStart = 'A';
  else if (section) delete firstOptions.__sectionStart;
  return (existing.at(-1)?.sortOrder ?? -1) + 1;
}

export async function registerQuestionRoutes(app, opts={}) {
  const adminWriteRateLimit = { max: env.adminWriteRateLimitPerMinute, timeWindow: '1 minute' };
  app.get(`${opts.prefix}/exams/:examId/questions`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const exam = await prisma.exam.findUnique({ where: { id: request.params.examId } });
    assertTeacherOwnsExam(request.auth.user, exam);
    const questions = await prisma.question.findMany({
      where: { examId: request.params.examId },
      orderBy: { sortOrder: 'asc' }
    });
    if (request.query?.view === 'student-preview') {
      return { studentPreview: true, questions: questions.map(studentQuestionShape) };
    }
    return { questions };
  });

  app.post(`${opts.prefix}/exams/:examId/case-questions`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const { questions, savedTasks: revisions, section } = validate(z.object({
      questions: z.array(questionSchema).min(1).max(30),
      savedTasks: z.array(z.object({ id: z.string().min(1), updatedAt: z.string().datetime() }).nullable()).max(30).optional(),
      section: z.enum(['A', 'B']).default('B')
    }), request.body);
    const taskIds = revisions?.map(task => task?.id || null);
    if (taskIds && taskIds.length !== questions.length) throw badRequest('Task identifiers must match the case tasks');
    const examId = request.params.examId;
    const caseId = questions[0].options.__caseId;
    if (!caseId || !questions[0].options.__caseTitle || questions.some((question, index) =>
      question.options.__caseId !== caseId || (index > 0 && (question.options.__caseTitle || question.options.__sectionStart))
    )) throw badRequest('A case needs one background followed by its tasks');
    for (const question of questions) {
      validateQuestionPrompt(question);
      validateCorrectKeys(question);
      await verifyQuestionImages(question);
    }

    const saved = await prisma.$transaction(async tx => {
      const exam = await tx.exam.findUnique({ where: { id: examId } });
      assertTeacherOwnsExam(request.auth.user, exam);
      if (exam.status === 'PUBLISHED') throw badRequest('Return the exam to Draft before changing questions');
      const existing = await tx.question.findMany({ where: { examId }, orderBy: { sortOrder: 'asc' } });
      const matching = existing.filter(question => question.options?.__caseId === caseId);
      if (!taskIds && matching.length) return matching;
      let start;
      if (taskIds) {
        const ids = taskIds.filter(Boolean);
        if (!matching.length || ids.length !== matching.length || new Set(ids).size !== ids.length ||
          !matching.every(question => revisions.some(task => task?.id === question.id && task.updatedAt === question.updatedAt.toISOString()))) {
          throw badRequest('This case changed while open. Reopen it before saving.');
        }
        start = matching[0].sortOrder;
        delete questions[0].options.__sectionStart;
        if (matching[0].options.__sectionStart) questions[0].options.__sectionStart = matching[0].options.__sectionStart;
        const added = questions.length - matching.length;
        if (added) {
          await tx.question.updateMany({
            where: { examId, sortOrder: { gt: matching.at(-1).sortOrder } },
            data: { sortOrder: { increment: added } }
          });
        }
      } else {
        start = await insertQuestionOrder(tx, examId, existing, questions.length, section, questions[0].options);
      }
      const savedTasks = [];
      for (const [index, question] of questions.entries()) {
        const data = { ...question, examId, sortOrder: start + index };
        const id = taskIds?.[index];
        savedTasks.push(id ? await tx.question.update({ where: { id }, data }) : await tx.question.create({ data }));
      }
      return savedTasks;
    }, { isolationLevel: 'Serializable' });

    invalidateStudentPaper(examId);
    await audit({ actorId: request.auth.user.id, action: taskIds ? 'QUESTION_CASE_UPDATED' : 'QUESTION_CASE_CREATED', entityType: 'Exam', entityId: examId, request, after: { caseId, taskCount: saved.length } });
    return { questions: saved };
  });

  app.patch(`${opts.prefix}/exams/:examId/question-sections`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const { questionId } = validate(z.object({ questionId: z.string().min(1).nullable() }), request.body);
    const examId = request.params.examId;
    await prisma.$transaction(async (tx) => {
      const exam = await tx.exam.findUnique({ where: { id: examId } });
      assertTeacherOwnsExam(request.auth.user, exam);
      if (exam.status === 'PUBLISHED') throw badRequest('Return the exam to Draft before changing questions');
      const questions = await tx.question.findMany({ where: { examId }, select: { id: true, options: true, sortOrder: true } });
      if (questionId && !questions.some(question => question.id === questionId)) {
        throw badRequest('Choose a question from this exam');
      }
      const boundary = questions.find(question => question.id === questionId);
      if (boundary?.options?.__caseId && !boundary.options.__caseTitle) {
        throw badRequest('Start the section at the first task of the case');
      }
      for (const question of questions) {
        const { __sectionStart, ...options } = question.options || {};
        const startsSectionB = question.id === questionId;
        if (startsSectionB ? __sectionStart === 'B' : __sectionStart === undefined) continue;
        await tx.question.update({
          where: { id: question.id },
          data: { options: startsSectionB ? { ...options, __sectionStart: 'B' } : options }
        });
      }
    }, { isolationLevel: 'Serializable' });
    invalidateStudentPaper(examId);
    await audit({ actorId: request.auth.user.id, action: 'QUESTION_SECTIONS_UPDATED', entityType: 'Exam', entityId: examId, request, after: { questionId } });
    return { ok: true };
  });

  app.post(`${opts.prefix}/exams/:examId/questions`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const { authorSection, ...body } = validate(questionSchema.extend({ authorSection: z.enum(['A', 'B']).optional() }), request.body);
    validateQuestionPrompt(body);
    validateCorrectKeys(body);
    await verifyQuestionImages(body);
    const exam = await prisma.exam.findUnique({ where: { id: request.params.examId } });
    assertTeacherOwnsExam(request.auth.user, exam);

    const create = async tx => {
      const existing = authorSection ? await tx.question.findMany({
        where: { examId: exam.id }, orderBy: { sortOrder: 'asc' }, select: { sortOrder: true, options: true }
      }) : [];
      const sectionB = existing.find(question => question.options?.__sectionStart === 'B');
      const { __sectionStart, ...plainOptions } = body.options;
      const recentDuplicate = authorSection === 'B' && !sectionB ? null : await tx.question.findFirst({
        where: {
          examId: exam.id,
          type: body.type,
          text: body.text,
          OR: authorSection ? [{ options: { equals: plainOptions } }, { options: { equals: { ...plainOptions, __sectionStart: authorSection } } }] : [{ options: { equals: body.options } }],
          ...(sectionB ? { sortOrder: authorSection === 'A' ? { lt: sectionB.sortOrder } : { gte: sectionB.sortOrder } } : {}),
          correctKeys: { equals: body.correctKeys },
          createdAt: { gte: new Date(Date.now() - 30_000) }
        },
        orderBy: { createdAt: 'desc' }
      });
      if (recentDuplicate) return { question: recentDuplicate, duplicateSuppressed: true };
      const sortOrder = authorSection
        ? await insertQuestionOrder(tx, exam.id, existing, 1, authorSection, body.options)
        : body.sortOrder;
      const question = await tx.question.create({ data: { ...body, examId: exam.id, sortOrder } });
      return { question };
    };
    const result = authorSection ? await prisma.$transaction(create, { isolationLevel: 'Serializable' }) : await create(prisma);
    if (result.duplicateSuppressed) return result;
    const { question } = result;
    invalidateStudentPaper(exam.id);
    await audit({ actorId: request.auth.user.id, action: 'QUESTION_CREATED', entityType: 'Question', entityId: question.id, request, after: question });
    return { question };
  });

  app.patch(`${opts.prefix}/questions/:id`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const body = validate(questionSchema.partial(), request.body);
    const existing = await prisma.question.findUnique({
      where: { id: request.params.id },
      include: { exam: { select: { createdById: true, status: true } } }
    });
    if (!existing) throw notFound('Question not found');
    assertTeacherOwnsExam(request.auth.user, existing.exam);
    if (existing.exam.status === 'PUBLISHED') throw badRequest('Return the exam to Draft before changing questions');
    const merged = { ...existing, ...body };
    validateQuestionPrompt(merged);
    validateCorrectKeys(merged);
    await verifyQuestionImages(merged, existing);
    if (merged.type === 'MATRIX') body.points = merged.points;
    if (merged.type === 'SCENARIO') body.points = merged.points;
    if (merged.type === 'TABLE') {
      body.points = merged.points;
      body.options = merged.options;
      body.correctKeys = merged.correctKeys;
    }
    const question = await prisma.question.update({ where: { id: request.params.id }, data: body });
    invalidateStudentPaper(existing.examId);
    await audit({ actorId: request.auth.user.id, action: 'QUESTION_UPDATED', entityType: 'Question', entityId: question.id, request, before: existing, after: question });
    return { question };
  });

  app.delete(`${opts.prefix}/questions/:id`, { preHandler: requireTeacherOrAdmin(), config: { rateLimit: adminWriteRateLimit } }, async (request) => {
    const existing = await prisma.question.findUnique({
      where: { id: request.params.id },
      include: { exam: { select: { createdById: true, status: true } } }
    });
    if (!existing) throw notFound('Question not found');
    assertTeacherOwnsExam(request.auth.user, existing.exam);
    if (existing.exam.status === 'PUBLISHED') throw badRequest('Return the exam to Draft before changing questions');
    if (existing.options?.__caseTitle && await prisma.question.count({
      where: { examId: existing.examId, id: { not: existing.id }, options: { path: ['__caseId'], equals: existing.options.__caseId } }
    })) throw badRequest('Remove the other tasks before deleting the case background');
    await prisma.question.delete({ where: { id: request.params.id } });
    invalidateStudentPaper(existing.examId);
    await audit({ actorId: request.auth.user.id, action: 'QUESTION_DELETED', entityType: 'Question', entityId: existing.id, severity: 'WARNING', request, before: existing });
    return { ok: true };
  });
}
