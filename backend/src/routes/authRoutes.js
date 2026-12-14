import { publicUser } from '../utils/publicUser.js';
import { z } from 'zod/v3';
import { randomBytes } from 'node:crypto';
import { env } from '../config/env.js';
import { redis } from '../db/redis.js';
import { prisma } from '../db/prisma.js';
import { validate } from '../utils/validation.js';
import { AppError, badRequest, forbidden } from '../utils/errors.js';
import { assertGmailEmail, normalizeEmail } from '../utils/emailPolicy.js';
import { assertStrongPassword, hashPassword, verifyPassword, hmacSha256, timingSafeEqual } from '../utils/security.js';
import { audit } from '../utils/audit.js';
import { csrfTokenForSession } from '../middleware/csrf.js';
import { createSession, setSessionCookie, clearSessionCookie, revokeAllUserSessions, revokeSession } from '../services/sessionService.js';
import { generateTotpSecret, buildTotpUri, verifyTotp } from '../utils/totp.js';
import { decryptTotpSecret, encryptTotpSecret } from '../utils/totpStorage.js';
import { sendStudentVerificationCode } from '../services/emailService.js';

const registerSchema = z.object({
  name: z.string().min(2).max(120),
  email: z.string().email().max(255),
  password: z.string().min(10).max(160),
  role: z.enum(['STUDENT', 'TEACHER']).default('STUDENT'),
  profile: z.object({
    studentSectionId: z.string().max(120).optional().nullable(),
    rollNumber: z.string().trim().max(20).regex(/^0*[1-9]\d*$/, 'Enter a positive roll number').optional(),
    className: z.string().max(80).optional(),
    section: z.string().max(20).optional(),
    phone: z.string().max(40).optional(),
    guardian: z.string().max(120).optional(),
    address: z.string().max(240).optional(),
    department: z.string().max(120).optional()
  }).optional()
});

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  mfaCode: z.string().length(6).optional()
});

const emailSchema = z.object({ email: z.string().email().max(255) }).strict();
const pendingStudentSchema = emailSchema.extend({ verificationId: z.string().regex(/^[a-f0-9]{64}$/) }).strict();
const emailVerificationSchema = pendingStudentSchema.extend({ code: z.string().regex(/^\d{6}$/) }).strict();
const mfaCodeSchema = z.string().regex(/^\d{6}$/);
const mfaSetupSchema = z.object({ password: z.string().min(1).max(160), mfaCode: mfaCodeSchema.optional() }).strict();

function pendingMfaKey({ user, session }) {
  const proof = hmacSha256(env.sessionSecret, JSON.stringify([user.passwordHash, user.mfaEnabled, user.mfaSecret]));
  return `mfa:pending:${user.id}:${session.id}:${proof}`;
}

function currentMfaAccount({ user, session }) {
  return {
    id: user.id,
    status: 'ACTIVE',
    passwordHash: user.passwordHash,
    mfaEnabled: user.mfaEnabled,
    mfaSecret: user.mfaSecret,
    sessions: { some: { id: session.id, revokedAt: null, expiresAt: { gt: new Date() } } }
  };
}

function studentVerificationKey(email, verificationId) {
  return `student-registration:${hmacSha256(env.sessionSecret, JSON.stringify([email, verificationId]))}`;
}

function studentVerificationCode(email, verificationId) {
  const hex = hmacSha256(env.sessionSecret, JSON.stringify(['student-code', email, verificationId]));
  return String(100000 + Number.parseInt(hex.slice(0, 8), 16) % 900000);
}

function isLegacyPendingStudent(user) {
  return user?.role === 'STUDENT' && user.status === 'PENDING';
}

async function reserveLoginAttempt(email) {
  const key = `login:account:${email}`;
  let timeout;
  let count;
  try {
    count = await Promise.race([
      redis.incrWithExpiry(key, 15 * 60),
      new Promise((_, reject) => { timeout = setTimeout(() => reject(new Error('Login limiter timed out')), 1500); })
    ]);
  } catch {
    throw new AppError(503, 'SERVICE_UNAVAILABLE', 'Login is temporarily unavailable. Try again shortly.');
  } finally {
    clearTimeout(timeout);
  }
  if (count > env.maxLoginAttemptsPer15Min) throw new AppError(429, 'RATE_LIMITED', 'Too many login attempts. Try again later.');
  return key;
}

export async function registerAuthRoutes(app, opts={}) {
  const authRateLimit = { hook: 'onRequest', keyGenerator: request => request.ip, max: env.authRateLimitPerMinute, timeWindow: '1 minute' };

  app.get(`${opts.prefix}/student-sections`, async () => {
    const sections = await prisma.studentSection.findMany({
      select: { id: true, name: true, description: true },
      orderBy: { name: 'asc' }
    });
    return { sections };
  });

  app.post(`${opts.prefix}/register`, { config: { rateLimit: authRateLimit } }, async (request) => {
    const body = validate(registerSchema, request.body);
    try { assertStrongPassword(body.password); } catch (error) { throw badRequest(error.message); }
    const email = assertGmailEmail(body.email);
    const existing = await prisma.user.findUnique({ where: { email } });
    const legacyPending = existing?.role === 'TEACHER' && existing.status === 'PENDING' && !existing.emailVerifiedAt;
    if (existing && !(body.role === 'STUDENT' && isLegacyPendingStudent(existing)) && !(body.role === 'TEACHER' && legacyPending)) {
      throw badRequest('Email is already registered');
    }
    const profile = body.profile || {};
    const student = body.role === 'STUDENT';
    if (student) {
      if (!profile.rollNumber) throw badRequest('Enter your roll number before creating an account.');
      if (!profile.studentSectionId) throw badRequest('Select your student section before creating an account.');
      const section = await prisma.studentSection.findUnique({ where: { id: profile.studentSectionId } });
      if (!section) throw badRequest('Selected student section is no longer available.');
    }
    if (await redis.incrWithExpiry(`student-registration-mail:${email}`, 3600) > 6) {
      throw forbidden('Too many code requests. Try again later.');
    }
    const verificationId = randomBytes(32).toString('hex');
    const pending = {
      name: body.name, role: body.role, passwordHash: await hashPassword(body.password),
      profile: student ? {
        studentSectionId: profile.studentSectionId, rollNumber: profile.rollNumber,
        className: profile.className ?? null, section: profile.section ?? null,
        phone: profile.phone ?? null, guardian: profile.guardian ?? null, address: profile.address ?? null
      } : { department: profile.department ?? null, phone: profile.phone ?? null }
    };
    const key = studentVerificationKey(email, verificationId);
    const serialized = JSON.stringify(pending);
    await redis.set(key, serialized, 600);
    try {
      await sendStudentVerificationCode(email, studentVerificationCode(email, verificationId));
    } catch (error) {
      await redis.deleteIfValue(key, serialized);
      throw error;
    }
    return {
      pending: true, emailVerificationRequired: true, verificationId,
      message: 'A verification code was sent to your Gmail address. It expires in 10 minutes.'
    };
  });

  app.post(`${opts.prefix}/verify-email`, { config: { rateLimit: authRateLimit } }, async (request, reply) => {
    const { email: submittedEmail, verificationId, code } = validate(emailVerificationSchema, request.body);
    const email = assertGmailEmail(submittedEmail);
    const key = studentVerificationKey(email, verificationId);
    const pending = await redis.get(key);
    const invalid = () => forbidden('Invalid or expired verification code');
    if (!pending) throw invalid();
    if (await redis.incrWithExpiry(`student-registration-attempts:${verificationId}`, 600) > 5) {
      throw forbidden('Too many verification attempts. Restart registration.');
    }
    if (!timingSafeEqual(studentVerificationCode(email, verificationId), code) || !await redis.deleteIfValue(key, pending)) {
      throw invalid();
    }

    const { name, passwordHash, role = 'STUDENT', profile, studentProfile } = JSON.parse(pending);
    const teacher = role === 'TEACHER';
    const profileKey = teacher ? 'teacherProfile' : 'studentProfile';
    const details = profile ?? studentProfile;
    const include = teacher ? { teacherProfile: true } : { studentProfile: { include: { studentSection: true } } };
    const verifiedUser = await prisma.$transaction(async tx => {
      const existing = await tx.user.findUnique({ where: { email } });
      const account = { name, passwordHash, status: teacher ? 'PENDING' : 'ACTIVE', emailVerifiedAt: new Date() };
      if (existing && (teacher
        ? existing.role !== 'TEACHER' || existing.status !== 'PENDING' || existing.emailVerifiedAt
        : !isLegacyPendingStudent(existing))) throw invalid();
      const user = existing
        ? await tx.user.update({
          where: { id: existing.id, role, status: 'PENDING', ...(teacher ? { emailVerifiedAt: null } : {}) },
          data: { ...account, [profileKey]: { upsert: { create: details, update: details } } }, include
        })
        : await tx.user.create({ data: { ...account, role, email, [profileKey]: { create: details } }, include });
      if (teacher || !existing) {
        await audit({ actorId: user.id, action: teacher ? 'TEACHER_REQUESTED' : 'USER_REGISTERED', entityType: 'User', entityId: user.id, request }, tx);
      }
      await audit({ actorId: user.id, action: 'EMAIL_VERIFIED', entityType: 'User', entityId: user.id, request }, tx);
      return user;
    }).catch(error => {
      if (['P2002', 'P2025'].includes(error.code)) throw invalid();
      throw error;
    });
    if (teacher) return { pending: true, message: 'Email verified. Your teacher request is awaiting administrator approval.' };
    const session = await createSession({ userId: verifiedUser.id, request });
    setSessionCookie(reply, session.rawToken, session.expiresAt);
    return { user: publicUser(verifiedUser) };
  });

  app.post(`${opts.prefix}/resend-verification`, { config: { rateLimit: authRateLimit } }, async (request) => {
    const { email: submittedEmail, verificationId } = validate(pendingStudentSchema, request.body);
    const email = assertGmailEmail(submittedEmail);
    if (!await redis.get(studentVerificationKey(email, verificationId))) {
      throw forbidden('Verification expired. Restart registration.');
    }
    if (await redis.incrWithExpiry(`student-registration-mail:${email}`, 3600) > 6) {
      throw forbidden('Too many code requests. Try again later.');
    }
    await sendStudentVerificationCode(email, studentVerificationCode(email, verificationId));
    return { ok: true, message: 'The verification code was resent.' };
  });

  app.post(`${opts.prefix}/login`, { config: { rateLimit: { ...authRateLimit, max: env.loginIpRateLimitPerMinute } } }, async (request, reply) => {
    const body = validate(loginSchema, request.body);
    const email = assertGmailEmail(body.email);
    // Reserve a slot before verifying so parallel attempts cannot bypass the account limit.
    const attemptKey = await reserveLoginAttempt(email);

    const user = await prisma.user.findUnique({
      where: { email },
      include: { studentProfile: { include: { studentSection: true } }, teacherProfile: true }
    });
    if (!user || user.status !== 'ACTIVE') throw forbidden('Invalid email or password');
    if (!await verifyPassword(user.passwordHash, body.password)) throw forbidden('Invalid email or password');

    const secret = user.mfaEnabled ? decryptTotpSecret(user.mfaSecret) : null;
    if (user.mfaEnabled) {
      if (!body.mfaCode) {
        await redis.releaseCounter(attemptKey);
        throw forbidden('MFA code required');
      }
      if (!verifyTotp(secret, body.mfaCode)) throw forbidden('Invalid MFA code');
      const proof = hmacSha256(secret, body.mfaCode);
      // A code is eligible for at most three 30-second steps, including clock skew.
      if (await redis.incrWithExpiry(`mfa:login:${user.id}:${proof}`, 90) !== 1) {
        throw forbidden('Invalid MFA code');
      }
    }
    await redis.releaseCounter(attemptKey);

    const session = await prisma.$transaction(async tx => {
      const updated = await tx.user.updateMany({
        where: { id: user.id, email, status: 'ACTIVE', passwordHash: user.passwordHash,
          mfaEnabled: user.mfaEnabled, mfaSecret: user.mfaSecret },
        data: { lastLoginAt: new Date(), ...(secret && secret === user.mfaSecret ? { mfaSecret: encryptTotpSecret(secret) } : {}) }
      });
      if (!updated.count) throw forbidden('Account credentials changed. Sign in again.');
      await audit({ actorId: user.id, action: 'USER_LOGIN', entityType: 'User', entityId: user.id, request }, tx);
      return createSession({ userId: user.id, request }, tx);
    });
    setSessionCookie(reply, session.rawToken, session.expiresAt);
    return { user: publicUser(user) };
  });

  app.get(`${opts.prefix}/me`, async (request) => {
    if (!request.auth?.user) return { user: null };
    return { user: publicUser(request.auth.user) };
  });

  app.get(`${opts.prefix}/csrf`, async (request, reply) => {
    if (!request.auth?.user) throw forbidden('Authentication required');
    const token = csrfTokenForSession(request.cookies?.[env.sessionCookieName]);
    return { csrfToken: token };
  });

  app.post(`${opts.prefix}/logout`, { preHandler: requireAuth }, async (request, reply) => {
    await revokeSession(request.cookies?.[env.sessionCookieName]);
    clearSessionCookie(reply);
    return { ok: true };
  });

  // MFA endpoints
  app.post(`${opts.prefix}/mfa/setup`, { preHandler: requireAuth, config: { rateLimit: authRateLimit } }, async (request) => {
    const body = validate(mfaSetupSchema, request.body);
    const { user } = request.auth;
    if (!await verifyPassword(user.passwordHash, body.password)) throw forbidden('Invalid password');
    if (user.mfaEnabled && !verifyTotp(decryptTotpSecret(user.mfaSecret), body.mfaCode)) {
      throw forbidden('Enter your current MFA code');
    }
    const secret = generateTotpSecret();
    await redis.set(pendingMfaKey(request.auth), encryptTotpSecret(secret), 5 * 60);
    return { secret, uri: buildTotpUri(user.email, secret) };
  });

  app.post(`${opts.prefix}/mfa/verify`, { preHandler: requireAuth, config: { rateLimit: authRateLimit } }, async (request, reply) => {
    const body = validate(z.object({ code: mfaCodeSchema }).strict(), request.body);
    const key = pendingMfaKey(request.auth);
    const secret = await redis.get(key);
    if (!secret) throw forbidden('MFA setup expired. Start setup again.');
    const valid = verifyTotp(decryptTotpSecret(secret), body.code);
    if (!valid) throw forbidden('Invalid MFA code');
    if (!await redis.deleteIfValue(key, secret)) throw forbidden('MFA setup expired. Start setup again.');
    const session = await prisma.$transaction(async tx => {
      const updated = await tx.user.updateMany({ where: currentMfaAccount(request.auth), data: { mfaSecret: secret.startsWith('v1:') ? secret : encryptTotpSecret(secret), mfaEnabled: true } });
      if (!updated.count) throw forbidden('Account changed. Try again.');
      const userId = request.auth.user.id;
      await revokeAllUserSessions(userId, tx);
      await audit({ actorId: userId, action: 'MFA_ENABLED', entityType: 'User', entityId: userId, request }, tx);
      return createSession({ userId, request }, tx);
    });
    setSessionCookie(reply, session.rawToken, session.expiresAt);
    return { ok: true };
  });

  app.post(`${opts.prefix}/mfa/disable`, { preHandler: requireAuth, config: { rateLimit: authRateLimit } }, async (request, reply) => {
    const body = validate(mfaSetupSchema.required(), request.body);
    const { user } = request.auth;
    if (!await verifyPassword(user.passwordHash, body.password)) throw forbidden('Invalid password');
    if (!verifyTotp(decryptTotpSecret(user.mfaSecret), body.mfaCode)) throw forbidden('Invalid MFA code');
    const session = await prisma.$transaction(async tx => {
      const updated = await tx.user.updateMany({ where: currentMfaAccount(request.auth), data: { mfaSecret: null, mfaEnabled: false } });
      if (!updated.count) throw forbidden('Account changed. Try again.');
      const userId = request.auth.user.id;
      await revokeAllUserSessions(userId, tx);
      await audit({ actorId: userId, action: 'MFA_DISABLED', entityType: 'User', entityId: userId, request }, tx);
      return createSession({ userId, request }, tx);
    });
    setSessionCookie(reply, session.rawToken, session.expiresAt);
    return { ok: true };
  });
}

import { requireAuth } from '../middleware/auth.js';
