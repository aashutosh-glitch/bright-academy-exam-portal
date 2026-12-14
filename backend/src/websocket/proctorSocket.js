import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { redis } from '../db/redis.js';
import { getSessionUser } from '../services/sessionService.js';
import { recordProctorPresence } from '../services/proctorPresence.js';
import { requireAuth } from '../middleware/auth.js';
import { assertAttemptEnrollment } from '../exam/attemptService.js';
import { forbidden } from '../utils/errors.js';

const observerSessions = new WeakMap();
const studentSockets = new WeakMap();

export function publishEnrollmentRevocation(app, userId, groupId) {
  const payload = JSON.stringify({ event: 'enrollment:revoked', groupId });
  for (const socket of app.websocketServer?.clients || []) {
    if (socket.readyState !== 1 || studentSockets.get(socket) !== userId) continue;
    if (socket.bufferedAmount > 256 * 1024) socket.close(1013, 'Student connection is too slow');
    else socket.send(payload, () => {});
  }
}

export async function publishProctorEvent(app, teacherId, event) {
  const observers = Array.from(app.websocketServer?.clients || []).filter(socket => socket.readyState === 1 && observerSessions.has(socket));
  if (!observers.length) return;
  try {
    const sessions = await prisma.session.findMany({
      where: { id: { in: observers.map(socket => observerSessions.get(socket)) }, revokedAt: null, expiresAt: { gt: new Date() },
        user: { status: 'ACTIVE', OR: [{ role: { in: ['ADMIN', 'SUPER_ADMIN'] } }, { role: 'TEACHER', id: teacherId }] } },
      select: { id: true }
    });
    const allowed = new Set(sessions.map(session => session.id));
    const payload = JSON.stringify(event);
    for (const socket of observers) {
      if (socket.readyState !== 1 || !allowed.has(observerSessions.get(socket))) continue;
      if (socket.bufferedAmount > 256 * 1024) socket.close(1013, 'Observer connection is too slow');
      else socket.send(payload);
    }
  } catch {
    app.log.warn('Proctor notification delivery failed');
  }
}

export async function registerProctorSocket(app) {
  app.get('/ws/proctor', {
    websocket: true,
    config: { loadSessionProfile: false },
    preHandler: async request => {
      if (!env.frontendOrigins.includes(request.headers.origin)) throw forbidden('Unauthorized origin');
      await requireAuth(request);
    }
  }, (socket, request) => {
    if (request.auth.user.role === 'STUDENT') studentSockets.set(socket, request.auth.user.id);
    if (['TEACHER', 'ADMIN', 'SUPER_ADMIN'].includes(request.auth.user.role)) {
      observerSessions.set(socket, request.auth.session.id);
      socket.once('close', () => observerSessions.delete(socket));
    }
    let processing = false;
    socket.on('message', async (raw, isBinary) => {
      if (processing || socket.readyState !== 1) return;
      let message;
      try {
        if (!isBinary) message = JSON.parse(raw.toString());
      } catch {
        // The protocol below accepts only a text heartbeat.
      }
      if (message?.event !== 'heartbeat' || typeof message.attemptId !== 'string' ||
          message.attemptId.length === 0 || message.attemptId.length > 128) {
        return socket.close(1008, 'Invalid socket message');
      }
      if (request.auth.user.role !== 'STUDENT') return socket.close(1008, 'Heartbeat requires a student session');
      processing = true;
      try {
        if (await redis.incrWithExpiry(`proctor:ws-rate:${request.auth.user.id}`, 60) > env.proctorHeartbeatRateLimitPerMinute) {
          return socket.close(1008, 'Heartbeat limit exceeded');
        }
        const auth = await getSessionUser(request.cookies[env.sessionCookieName], false);
        if (!auth) {
          socket.send(JSON.stringify({ event: 'error', message: 'Authentication required' }));
          return socket.close(4402, 'Authentication required');
        }

        if (auth.user.role === 'STUDENT') {
          // Validate that the attempt belongs to this user and is active
          const attempt = await prisma.examAttempt.findUnique({
            where: { id: message.attemptId },
            select: { id: true, userId: true, status: true, serverEndAt: true, exam: { select: { timerEnabled: true, groupId: true } } }
          });
          if (!attempt || attempt.userId !== auth.user.id) {
            socket.send(JSON.stringify({ event: 'error', message: 'Invalid attempt' }));
            return;
          }
          await assertAttemptEnrollment(attempt);
          const now = new Date();
          if (!['STARTED', 'IN_PROGRESS'].includes(attempt.status) || (attempt.exam.timerEnabled && attempt.serverEndAt <= now)) {
            socket.send(JSON.stringify({ event: 'error', message: 'Attempt not active' }));
            return;
          }
          await recordProctorPresence(attempt.id, now);
          if (socket.readyState === 1) socket.send(JSON.stringify({ event: 'heartbeat:ack', at: now.toISOString() }));
        }
      } catch (error) {
        if (error.code === 'ENROLLMENT_REVOKED') return socket.close(4403, 'ENROLLMENT_REVOKED');
        request.log.warn('Proctor heartbeat failed');
        if (socket.readyState === 1) socket.close(1011, 'Heartbeat unavailable');
      } finally {
        processing = false;
      }
    });
  });
}
