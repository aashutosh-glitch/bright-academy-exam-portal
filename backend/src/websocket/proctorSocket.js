import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { getSessionUser } from '../services/sessionService.js';

function parseCookie(header = '') {
  return Object.fromEntries(
    header.split(';').map(part => {
      const [key, ...rest] = part.trim().split('=');
      return [key, rest.join('=')];
    }).filter(([key]) => key)
  );
}

function isOriginAllowed(origin) {
  if (!origin) return false;
  try {
    const url = new URL(origin);
    const normalizedOrigin = `${url.protocol}//${url.host}`;
    return env.frontendOrigins.includes(normalizedOrigin);
  } catch {
    return false;
  }
}

const observerSessions = new WeakMap();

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
      if (socket.readyState === 1 && allowed.has(observerSessions.get(socket))) socket.send(payload);
    }
  } catch (err) {
    app.log.warn({ err }, 'Proctor notification delivery failed');
  }
}

export async function registerProctorSocket(app) {
  app.get('/ws/proctor', { websocket: true }, (socket, request) => {
    // Validate Origin during handshake
    const origin = request.headers.origin;
    if (!isOriginAllowed(origin)) {
      request.log.warn({ origin }, 'WebSocket connection rejected: unauthorized origin');
      socket.close(4401, 'Unauthorized origin');
      return;
    }

    if (!request.auth) return socket.close(4402, 'Authentication required');
    if (['TEACHER', 'ADMIN', 'SUPER_ADMIN'].includes(request.auth.user.role)) {
      observerSessions.set(socket, request.auth.session.id);
    }
    socket.on('message', async raw => {
      try {
        const cookies = parseCookie(request.headers.cookie);
        const auth = await getSessionUser(cookies[env.sessionCookieName]);
        if (!auth) {
          socket.send(JSON.stringify({ event: 'error', message: 'Authentication required' }));
          return socket.close(4402, 'Authentication required');
        }

        const message = JSON.parse(raw.toString());
        if (message.event === 'heartbeat' && auth.user.role === 'STUDENT') {
          // Validate that the attempt belongs to this user and is active
          const attempt = await prisma.examAttempt.findUnique({
            where: { id: message.attemptId },
            select: { id: true, userId: true, status: true }
          });
          if (!attempt || attempt.userId !== auth.user.id) {
            socket.send(JSON.stringify({ event: 'error', message: 'Invalid attempt' }));
            return;
          }
          if (!['STARTED', 'IN_PROGRESS'].includes(attempt.status)) {
            socket.send(JSON.stringify({ event: 'error', message: 'Attempt not active' }));
            return;
          }
          await prisma.examAttempt.updateMany({
            where: { id: message.attemptId, userId: auth.user.id, status: { in: ['STARTED', 'IN_PROGRESS'] } },
            data: { lastHeartbeatAt: new Date() }
          });
          socket.send(JSON.stringify({ event: 'heartbeat:ack', at: new Date().toISOString() }));
        }
      } catch (error) {
        request.log.error({ error }, 'proctor socket error');
        socket.send(JSON.stringify({ event: 'error', message: 'Invalid socket message' }));
      }
    });
  });
}
