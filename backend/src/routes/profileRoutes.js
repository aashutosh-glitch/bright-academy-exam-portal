import { publicUser } from '../utils/publicUser.js';
import { z } from 'zod/v3';
import { randomBytes, createHash } from 'node:crypto';
import { sendStudentVerificationCode } from '../services/emailService.js';
import { env } from '../config/env.js';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { isRasterImageDataUrl, validate, verifyRasterImage } from '../utils/validation.js';
import { audit } from '../utils/audit.js';
import { assertGmailEmail } from '../utils/emailPolicy.js';
import { assertStrongPassword, hashPassword } from '../utils/security.js';
import { createSession, revokeAllUserSessions, setSessionCookie } from '../services/sessionService.js';

function emailChangeHash(sessionId, email, code) {
  return createHash('sha256').update(JSON.stringify([sessionId, email, code])).digest('hex');
}

const profileImageSchema = z.string()
  .max(env.maxProfileImageDataBytes)
  .refine(value => !value || isRasterImageDataUrl(value), 'Profile picture must be PNG, JPG, or WEBP');

const profileSchema = z.object({
  emailCode: z.string().regex(/^[a-f0-9]{32}$/).optional(),
  name: z.string().min(2).max(120),
  email: z.string().email().max(255),
  profileImageData: profileImageSchema.optional().default(''),
  studentSectionId: z.string().max(120).optional().nullable(),
  className: z.string().max(80).optional().nullable(),
  section: z.string().max(20).optional().nullable(),
  phone: z.string().max(40).optional().nullable(),
  guardian: z.string().max(120).optional().nullable(),
  address: z.string().max(240).optional().nullable(),
  rollNumber: z.string().max(60).optional().nullable(),
  department: z.string().max(120).optional().nullable()
});

const changePasswordSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(10).max(160)
});

export async function registerProfileRoutes(app, opts={}) {
  const profileWriteRateLimit = { max: 20, timeWindow: '1 minute' };

  app.get(opts.prefix, { preHandler: requireAuth }, async (request) => {
    const user = await prisma.user.findUnique({
      where: { id: request.auth.user.id },
      include: { studentProfile: { include: { studentSection: true } }, teacherProfile: true }
    });
    return { user: publicUser(user) };
  });

  app.patch(opts.prefix, { preHandler: requireAuth, config: { rateLimit: profileWriteRateLimit } }, async (request) => {
    const body = validate(profileSchema, request.body);
    if (body.profileImageData !== request.auth.user.profileImageData) await verifyRasterImage(body.profileImageData);
    const userId = request.auth.user.id;
    const email = assertGmailEmail(body.email);

    const changingEmail = email !== request.auth.user.email;
    if (changingEmail && !body.emailCode) {
      const code = randomBytes(16).toString('hex');
      await prisma.user.update({ where: { id: userId }, data: {
        emailChangeHash: emailChangeHash(request.auth.session.id, email, code),
        emailChangeExpiresAt: new Date(Date.now() + 600000)
      } });
      await sendStudentVerificationCode(email, code);
      return { verificationRequired: true };
    }

    const updated = await prisma.user.update({
      where: { id: userId, email: request.auth.user.email, ...(changingEmail ? {
        emailChangeHash: emailChangeHash(request.auth.session.id, email, body.emailCode),
        emailChangeExpiresAt: { gt: new Date() }
      } : {}) },
      data: {
        ...(changingEmail ? { emailChangeHash: null, emailChangeExpiresAt: null } : {}),
        name: body.name,
        email,
        profileImageData: body.profileImageData || null,
        studentProfile: request.auth.user.role === 'STUDENT' ? {
          upsert: {
            create: {
              studentSectionId: body.studentSectionId || null,
              className: body.className,
              section: body.section,
              phone: body.phone,
              guardian: body.guardian,
              address: body.address,
              rollNumber: body.rollNumber
            },
            update: {
              studentSectionId: body.studentSectionId || null,
              className: body.className,
              section: body.section,
              phone: body.phone,
              guardian: body.guardian,
              address: body.address,
              rollNumber: body.rollNumber
            }
          }
        } : undefined,
        teacherProfile: request.auth.user.role !== 'STUDENT' ? {
          upsert: {
            create: {
              department: body.department,
              phone: body.phone
            },
            update: {
              department: body.department,
              phone: body.phone
            }
          }
        } : undefined
      },
      include: { studentProfile: { include: { studentSection: true } }, teacherProfile: true }
    }).catch(error => {
      if (error.code === 'P2025') throw badRequest('Profile changed or verification code expired. Save again to request a new code.');
      if (error.code === 'P2002') throw badRequest('That email address is unavailable.');
      throw error;
    });

    await audit({ actorId: userId, action: 'PROFILE_UPDATED', entityType: 'User', entityId: userId, request });
    return { user: publicUser(updated) };
  });

  app.post(`${opts.prefix}/change-password`, { preHandler: requireAuth, config: { rateLimit: profileWriteRateLimit } }, async (request, reply) => {
    const body = validate(changePasswordSchema, request.body);
    const user = await prisma.user.findUnique({ where: { id: request.auth.user.id } });
    if (!user) throw notFound('User not found');

    if (!await verifyPassword(user.passwordHash, body.currentPassword)) {
      throw forbidden('Current password is incorrect');
    }

    try { assertStrongPassword(body.newPassword); } catch (error) { throw badRequest(error.message); }

    const passwordHash = await hashPassword(body.newPassword);
    const session = await prisma.$transaction(async tx => {
      const updated = await tx.user.updateMany({
        where: { id: user.id, status: 'ACTIVE', passwordHash: user.passwordHash },
        data: { passwordHash }
      });
      if (!updated.count) throw forbidden('Account credentials changed. Sign in again.');
      await revokeAllUserSessions(user.id, tx);
      return createSession({ userId: user.id, request }, tx);
    });
    setSessionCookie(reply, session.rawToken, session.expiresAt);
    await audit({ actorId: request.auth.user.id, action: 'PASSWORD_CHANGED', entityType: 'User', entityId: request.auth.user.id, request });
    return { ok: true };
  });
}

// Import needed functions
import { badRequest, forbidden, notFound } from '../utils/errors.js';
import { verifyPassword } from '../utils/security.js';
