import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { getSessionUser } from '../services/sessionService.js';

function parseCookie(header='') {
  return Object.fromEntries(header.split(';').map(part => {
    const [key, ...rest] = part.trim().split('=');
    return [key, rest.join('=')];
  }).filter(([key]) => key));
}

export async function registerProctorSocket(app) {
  app.get('/ws/proctor', { websocket: true }, (connection, request) => {
    connection.socket.on('message', async raw => {
      try {
        const cookies = parseCookie(request.headers.cookie);
        const auth = await getSessionUser(cookies[env.sessionCookieName]);
        if (!auth) {
          connection.socket.send(JSON.stringify({ event: 'error', message: 'Authentication required' }));
          return connection.socket.close();
        }

        const message = JSON.parse(raw.toString());
        if (message.event === 'heartbeat' && auth.user.role === 'STUDENT') {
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
