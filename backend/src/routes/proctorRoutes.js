import { publishProctorEvent } from '../websocket/proctorSocket.js';
import { z } from 'zod/v3';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { requireAuth, requireTeacherOrAdmin } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { assertAttemptEnrollment, enrollmentRevoked, autoSubmitExpiredAttempts, finalizeAttempt, finalizeAttemptInTransaction, isActiveAttempt, isTerminalAttempt } from '../exam/attemptService.js';
import { sha256 } from '../utils/security.js';
import { assertTeacherOwnsExam } from '../utils/examAccess.js';
import { loadProctorPresence, recordProctorPresence } from '../services/proctorPresence.js';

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

function proctorAttemptShape(attempt, presence) {
  const metadata = attempt.proctorEvents[0]?.metadata || {};
  const answered = attempt._count.answers;
  const total = attempt.exam._count.questions;
  const now = Date.now();
  const storedActivity = attempt.lastHeartbeatAt || attempt.updatedAt;
  const presenceIsNewer = presence && Date.parse(presence.at) >= storedActivity.getTime();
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
    lastSeen: presenceIsNewer ? presence.at : storedActivity,
    status: attempt.status,
    answered,
    total,
    progress: total ? Math.round((answered / total) * 100) : 0,
    currentQuestion: (presenceIsNewer && presence.currentQuestion) || metadata.currentQuestion || 1,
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

async function loadActiveAttempts(where={}) {
  return prisma.examAttempt.findMany({
    where: {
      ...where,
      status: { in: ['STARTED', 'IN_PROGRESS'] }
    },
    include: {
      exam: { select: { id: true, title: true, subjectName: true, timerEnabled: true, _count: { select: { questions: true } } } },
      user: { select: { id: true, name: true, email: true } },
      _count: { select: { answers: { where: { selected: { isEmpty: false } } } } },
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
      include: { exam: { select: { timerEnabled: true, createdById: true, groupId: true } } }
    });
    if (!attempt || attempt.userId !== request.auth.user.id) throw notFound('Attempt not found');
    await assertAttemptEnrollment(attempt);
    if (!isActiveAttempt(attempt.status)) throw forbidden('Attempt is not active');
    const now = new Date();
    if (attempt.exam.timerEnabled && attempt.serverEndAt <= now) {
      await finalizeAttempt(attempt.id, 'AUTO_SUBMITTED', now);
      throw forbidden('Attempt time has expired and was auto-submitted');
    }

    await recordProctorPresence(attempt.id, now, body.metadata);

    await publishProctorEvent(app, attempt.exam.createdById, {
      event: 'proctor:heartbeat',
      data: { attemptId: attempt.id, status: body.status, metadata: body.metadata, at: now }
    });

    return { ok: true, lastHeartbeatAt: now };
  });

  app.post(`${opts.prefix}/attempts/:attemptId/proctor-events`, { preHandler: requireAuth, config: { rateLimit: eventRateLimit } }, async (request) => {
    if (request.auth.user.role !== 'STUDENT') throw forbidden('Only students can emit proctor events');
    const body = validate(eventSchema, request.body);
    assertMetadataSize(body.metadata, 'Proctor event metadata');
    const attempt = await prisma.examAttempt.findUnique({
      where: { id: request.params.attemptId },
      include: { exam: { select: { timerEnabled: true, createdById: true, groupId: true } } }
    });
    if (!attempt || attempt.userId !== request.auth.user.id) throw notFound('Attempt not found');
    await assertAttemptEnrollment(attempt);
    const reviewEvent = isReviewEvent(body.type);
    const eventToken = body.metadata?.clientEventId;
    const eventId = typeof eventToken === 'string' && /^[a-f0-9-]{36}$/i.test(eventToken)
      ? sha256(`${attempt.id}:${eventToken}`) : undefined;
    async function readReplay() {
      if (!eventId) return null;
      const event = await prisma.proctorEvent.findUnique({
        where: { id: eventId }, include: { attempt: { select: { status: true } } }
      });
      if (!event || event.attemptId !== attempt.id) return null;
      const { attempt: current, ...stored } = event;
      return { event: stored, autoSubmitted: current.status === 'AUTO_SUBMITTED' };
    }
    const replay = await readReplay();
    if (replay) return replay;
    if (!isActiveAttempt(attempt.status) && !(reviewEvent && isTerminalAttempt(attempt.status))) {
      throw forbidden('Attempt is not active');
    }
    const now = new Date();
    if (!reviewEvent && attempt.exam.timerEnabled && attempt.serverEndAt <= now) {
      await finalizeAttempt(attempt.id, 'AUTO_SUBMITTED', now);
      throw forbidden('Attempt time has expired and was auto-submitted');
    }

    const violationIncrement = body.severity === 'INFO' || reviewEvent ? 0 : 1;
    const result = await prisma.$transaction(async tx => {
      const claimed = await tx.examAttempt.updateMany({
        where: {
          id: attempt.id,
          status: { in: reviewEvent ? ['STARTED', 'IN_PROGRESS', 'SUBMITTED', 'AUTO_SUBMITTED', 'EXPIRED'] : ['STARTED', 'IN_PROGRESS'] },
          ...(!reviewEvent && attempt.exam.timerEnabled ? { serverEndAt: { gt: new Date() } } : {})
        },
        data: { violationCount: { increment: violationIncrement }, lastHeartbeatAt: now }
      });
      if (!claimed.count) {
        const current = await tx.examAttempt.findUnique({ where: { id: attempt.id }, select: { status: true } });
        if (current?.status === 'VOIDED') throw enrollmentRevoked();
        throw forbidden('Attempt is not active');
      }
      const event = await tx.proctorEvent.create({
        data: { id: eventId, attemptId: attempt.id, ...body }
      });
      if (violationIncrement) {
        const current = await tx.examAttempt.findUnique({
          where: { id: attempt.id }, select: { violationCount: true }
        });
        if (current.violationCount >= env.proctorMaxViolations) {
          const finalized = await finalizeAttemptInTransaction(tx, attempt.id, 'AUTO_SUBMITTED', now);
          return { event, autoSubmitted: finalized.status === 'AUTO_SUBMITTED', revoked: finalized.status === 'VOIDED' };
        }
      }
      return { event, autoSubmitted: false };
    }).catch(async error => {
      if (!['P2002', 'FORBIDDEN'].includes(error.code)) throw error;
      const duplicate = await readReplay();
      if (!duplicate) throw error;
      return { ...duplicate, replayed: true };
    });
    if (result.revoked) throw enrollmentRevoked();
    if (!result.replayed) {
      await publishProctorEvent(app, attempt.exam.createdById, { event: 'proctor:event', data: result.event });
    }
    return { event: result.event, autoSubmitted: result.autoSubmitted };
  });

  app.get(`${opts.prefix}/proctor-feed`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const where = ['ADMIN', 'SUPER_ADMIN'].includes(request.auth.user.role) ? {} : { exam: { is: { createdById: request.auth.user.id } } };
    await autoSubmitExpiredAttempts(where);
    const attempts = await loadActiveAttempts(where);
    const presence = await loadProctorPresence(attempts, request.log);
    return { attempts: attempts.map((attempt, index) => proctorAttemptShape(attempt, presence[index])) };
  });

  app.get(`${opts.prefix}/exams/:examId/proctor-feed`, { preHandler: requireTeacherOrAdmin() }, async (request) => {
    const exam = await prisma.exam.findUnique({ where: { id: request.params.examId } });
    assertTeacherOwnsExam(request.auth.user, exam);
    await autoSubmitExpiredAttempts({ examId: request.params.examId });
    const attempts = await loadActiveAttempts({ examId: request.params.examId });
    const presence = await loadProctorPresence(attempts, request.log);
    return { attempts: attempts.map((attempt, index) => proctorAttemptShape(attempt, presence[index])) };
  });
}
