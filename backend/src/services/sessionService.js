import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { randomToken, sha256 } from '../utils/security.js';

export async function createSession({ userId, request }, db = prisma) {
  const rawToken = randomToken(48);
  const tokenHash = sha256(rawToken);
  const expiresAt = new Date(Date.now() + env.sessionTtlSeconds * 1000);

  await db.session.create({
    data: {
      userId,
      tokenHash,
      expiresAt,
      ipAddress: request.ip,
      userAgent: request.headers['user-agent']
    }
  });

  return { rawToken, expiresAt };
}

export async function getSessionUser(rawToken, loadProfile = true) {
  if (!rawToken) return null;
  const tokenHash = sha256(rawToken);
  const session = await prisma.session.findUnique({
    where: { tokenHash },
    include: { user: loadProfile
      ? { include: { studentProfile: true, teacherProfile: true } }
      : { select: { id: true, role: true, status: true } } }
  });

  if (!session || session.revokedAt) return null;
  if (session.expiresAt <= new Date()) {
    await prisma.session.updateMany({
      where: { id: session.id, revokedAt: null },
      data: { revokedAt: new Date() }
    });
    return null;
  }
  if (session.user.status !== 'ACTIVE') return null;

  return { session, user: session.user };
}

export async function revokeSession(rawToken) {
  if (!rawToken) return;
  await prisma.session.updateMany({
    where: { tokenHash: sha256(rawToken), revokedAt: null },
    data: { revokedAt: new Date() }
  });
}

export async function revokeAllUserSessions(userId, db = prisma) {
  await db.session.updateMany({
    where: { userId, revokedAt: null },
    data: { revokedAt: new Date() }
  });
}

export function setSessionCookie(reply, rawToken, expiresAt) {
  reply.setCookie(env.sessionCookieName, rawToken, {
    httpOnly: true,
    secure: env.cookieSecure,
    sameSite: env.cookieSecure ? 'strict' : 'lax',
    path: '/',
    domain: env.cookieDomain,
    expires: expiresAt
  });
}

export function clearSessionCookie(reply) {
  reply.clearCookie(env.sessionCookieName, {
    path: '/',
    domain: env.cookieDomain,
    secure: env.cookieSecure,
    sameSite: env.cookieSecure ? 'strict' : 'lax'
  });
}
