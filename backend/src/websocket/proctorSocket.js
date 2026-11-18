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

export async function registerProctorSocket(app) {
  app.get('/ws/proctor', { websocket: true }, (connection, request) => {
    // Validate Origin during handshake
    const origin = request.headers.origin;
    if (!isOriginAllowed(origin)) {
      request.log.warn({ origin }, 'WebSocket connection rejected: unauthorized origin');
      connection.socket.close(4401, 'Unauthorized origin');
      return;
    }

    connection.socket.on('message', async raw => {
      try {
        const cookies = parseCookie(request.headers.cookie);
        const auth = await getSessionUser(cookies[env.sessionCookieName]);
        if (!auth) {
          connection.socket.send(JSON.stringify({ event: 'error', message: 'Authentication required' }));
          return connection.socket.close(4402, 'Authentication required');
        }

        const message = JSON.parse(raw.toString());
        if (message.event === 'heartbeat' && auth.user.role === 'STUDENT') {
          // Validate that the attempt belongs to this user and is active
          const attempt = await prisma.examAttempt.findUnique({
            where: { id: message.attemptId },
            select: { id: true, userId: true, status: true }
          });
          if (!attempt || attempt.userId !== auth.user.id) {
            connection.socket.send(JSON.stringify({ event: 'error', message: 'Invalid attempt' }));
            return;
          }
          if (!['STARTED', 'IN_PROGRESS'].includes(attempt.status)) {
            connection.socket.send(JSON.stringify({ event: 'error', message: 'Attempt not active' }));
            return;
          }
          await prisma.examAttempt.updateMany({
            where: { id: message.attemptId, userId: auth.user.id, status: { in: ['STARTED', 'IN_PROGRESS'] } },
            data: { lastHeartbeatAt: new Date() }
          });
          connection.socket.send(JSON.stringify({ event: 'heartbeat:ack', at: new Date().toISOString() }));
        }
      } catch (error) {
        request.log.error({ error }, 'proctor socket error');
        connection.socket.send(JSON.stringify({ event: 'error', message: 'Invalid socket message' }));
      }
    });
  });
}
