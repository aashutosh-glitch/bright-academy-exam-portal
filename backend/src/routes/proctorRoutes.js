import { z } from 'zod/v3';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { requireAuth, requireTeacherOrAdmin } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { autoSubmitExpiredAttempts, finalizeAttempt, isActiveAttempt, isTerminalAttempt } from '../services/attemptService.js';
import { assertTeacherOwnsExam } from '../utils/examAccess.js';

const eventSchema = z.object({
  type: z.string().min(2).max(80),
  reason: z.string().min(2).max(500),
  severity: z.enum(['INFO', 'WARNING', 'HIGH', 'CRITICAL']).default('WARNING'),
  metadata: z.record(z.any()).optional()
});

const heartbeatSchema = z.object({
  status: z.string().min(2).max(80).optional(),
  metadata: z.record(z.any()).optional()
});

function proctorAttemptShape(attempt) {
  const metadata = attempt.proctorEvents[0]?.metadata || {};
  const answered = attempt.answers.filter(answer => answer.selected.length > 0).length;
  const total = attempt.exam._count.questions;
  const now = Date.now();
  return {
    key: `${attempt.examId}:${attempt.userId}`,
    attemptId: attempt.id,
    examId: attempt.examId,
    examTitle: attempt.exam.title,
    subject: attempt.exam.subjectName,
    userId: attempt.userId,
    studentName: attempt.user.name,
    studentEmail: attempt.user.email,
    startedAt: attempt.startedAt,
    lastSeen: attempt.lastHeartbeatAt || attempt.updatedAt,
    status: attempt.status,
    answered,
    total,
    progress: total ? Math.round((answered / total) * 100) : 0,
    currentQuestion: metadata.currentQuestion || 1,
    timeLeftMs: attempt.exam.timerEnabled ? Math.max(0, attempt.serverEndAt.getTime() - now) : null,
    violations: attempt.violationCount,
    events: attempt.proctorEvents.map(event => ({
      id: event.id,
      type: event.type,
      reason: event.reason,
      severity: event.severity,
      at: event.createdAt,
      metadata: event.metadata
    }))
  };
}

function isReviewEvent(type='') {
  return String(type || '').toUpperCase().startsWith('REVIEW_');
}

function assertMetadataSize(metadata, label='metadata') {
  if (!metadata) return;
  const size = Buffer.byteLength(JSON.stringify(metadata), 'utf8');
  if (size > env.maxProctorMetadataBytes) {
    throw badRequest(`${label} is too large`);
  }
}

function clampViolationLimit(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 3;
  return Math.min(20, Math.max(1, Math.trunc(parsed)));
}

async function loadMaxViolationLimit() {
  const row = await prisma.brandSetting.findUnique({ where: { id: 'default' } });
  return clampViolationLimit(row?.settings?.proctor?.maxViolations);
}

async function loadActiveAttempts(where={}) {
  return prisma.examAttempt.findMany({
    where: {
      ...where,
      status: { in: ['STARTED', 'IN_PROGRESS'] }
    },
    include: {
      exam: { select: { id: true, title: true, subjectName: true, timerEnabled: true, _count: { select: { questions: true } } } },
      user: { select: { id: true, name: true, email: true } },
      answers: { select: { selected: true } },
      proctorEvents: {
        select: { id: true, type: true, reason: true, severity: true, createdAt: true, metadata: true },
        orderBy: { createdAt: 'desc' },
        take: 5
      }
    },
    orderBy: { lastHeartbeatAt: 'desc' }
  });
}

export async function registerProctorRoutes(app, opts={}) {
  const heartbeatRateLimit = { max: env.proctorHeartbeatRateLimitPerMinute, timeWindow: '1 minute' };
  const eventRateLimit = { max: env.proctorEventRateLimitPerMinute, timeWindow: '1 minute' };

  app.post(`${opts.prefix}/attempts/:attemptId/proctor-heartbeat`, { preHandler: requireAuth, config: { rateLimit: heartbeatRateLimit } }, async (request) => {
    if (request.auth.user.role !== 'STUDENT') throw forbidden('Only students can emit proctor heartbeats');
    const body = validate(heartbeatSchema, request.body || {});
    assertMetadataSize(body.metadata, 'Heartbeat metadata');
    const attempt = await prisma.examAttempt.findUnique({
      where: { id: request.params.attemptId },
      include: { exam: { select: { timerEnabled: true } } }
    });
    if (!attempt || attempt.userId !== request.auth.user.id) throw notFound('Attempt not found');
    if (!isActiveAttempt(attempt.status)) throw forbidden('Attempt is not active');
    const now = new Date();
    if (attempt.exam.timerEnabled && attempt.serverEndAt <= now) {
      await finalizeAttempt(attempt.id, 'AUTO_SUBMITTED', now);
      throw forbidden('Attempt time has expired and was auto-submitted');
    }

    const updated = await prisma.examAttempt.update({
      where: { id: attempt.id },
      data: { lastHeartbeatAt: now }
    });

    app.websocketServer?.clients?.forEach(client => {
      if (client.readyState === 1) {
        client.send(JSON.stringify({
          event: 'proctor:heartbeat',
          data: { attemptId: attempt.id, status: body.status, metadata: body.metadata, at: updated.lastHeartbeatAt }
        }));
      }
    });

    return { ok: true, lastHeartbeatAt: updated.lastHeartbeatAt };
  });

  app.post(`${opts.prefix}/attempts/:attemptId/proctor-events`, { preHandler: requireAuth, config: { rateLimit: eventRateLimit } }, async (request) => {
    if (request.auth.user.role !== 'STUDENT') throw forbidden('Only students can emit proctor events');
    const body = validate(eventSchema, request.body);
    assertMetadataSize(body.metadata, 'Proctor event metadata');
    const attempt = await prisma.examAttempt.findUnique({
      where: { id: request.params.attemptId },
      include: { exam: { select: { timerEnabled: true } } }
    });
    if (!attempt || attempt.userId !== request.auth.user.id) throw notFound('Attempt not found');
    const reviewEvent = isReviewEvent(body.type);
    if (!isActiveAttempt(attempt.status) && !(reviewEvent && isTerminalAttempt(attempt.status))) {
      throw forbidden('Attempt is not active');
    }
    const now = new Date();
    if (!reviewEvent && attempt.exam.timerEnabled && attempt.serverEndAt <= now) {
      await finalizeAttempt(attempt.id, 'AUTO_SUBMITTED', now);
      throw forbidden('Attempt time has expired and was auto-submitted');
    }

    const event = await prisma.proctorEvent.create({
      data: {
        attemptId: attempt.id,
        type: body.type,
        reason: body.reason,
        severity: body.severity,
        metadata: body.metadata
      }
    });
    const violationIncrement = body.severity === 'INFO' || reviewEvent ? 0 : 1;
    const updatedAttempt = await prisma.examAttempt.update({
      where: { id: attempt.id },
      data: {
        violationCount: { increment: violationIncrement },
        lastHeartbeatAt: now
      }
    });
    let autoSubmitted = false;
    if (violationIncrement > 0 && isActiveAttempt(updatedAttempt.status)) {
      const maxViolations = await loadMaxViolationLimit();
      if (updatedAttempt.violationCount >= maxViolations) {
        await finalizeAttempt(attempt.id, 'AUTO_SUBMITTED', now);
        autoSubmitted = true;
      }
    }
    app.websocketServer?.clients?.forEach(client => {
      if (client.readyState === 1) client.send(JSON.stringify({ event: 'proctor:event', data: event }));
    });
    return { event, autoSubmitted };
  });

  app.get(`${opts.prefix}/proctor-feed`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const where = ['ADMIN', 'SUPER_ADMIN'].includes(request.auth.user.role) ? {} : { exam: { is: { createdById: request.auth.user.id } } };
    await autoSubmitExpiredAttempts(where);
    const attempts = await loadActiveAttempts(where);
    return { attempts: attempts.map(proctorAttemptShape) };
  });

  app.get(`${opts.prefix}/exams/:examId/proctor-feed`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const exam = await prisma.exam.findUnique({ where: { id: request.params.examId } });
    assertTeacherOwnsExam(request.auth.user, exam);
    await autoSubmitExpiredAttempts({ examId: request.params.examId });
    const attempts = await loadActiveAttempts({ examId: request.params.examId });
    return { attempts: attempts.map(proctorAttemptShape) };
  });
}
