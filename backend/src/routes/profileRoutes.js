import { z } from 'zod';
import { prisma } from '../db/prisma.js';
import { requireAuth } from '../middleware/auth.js';
import { validate } from '../utils/validation.js';
import { audit } from '../utils/audit.js';
import { assertGmailEmail } from '../utils/emailPolicy.js';

const profileImageSchema = z.string()
  .max(750_000)
  .refine(value => !value || /^data:image\/(png|jpe?g|webp);base64,/i.test(value), 'Profile picture must be PNG, JPG, or WEBP');

const profileSchema = z.object({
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

export async function registerProfileRoutes(app, opts={}) {
  app.get(opts.prefix, { preHandler: requireAuth }, async (request) => {
    const user = await prisma.user.findUnique({
      where: { id: request.auth.user.id },
      include: { studentProfile: { include: { studentSection: true } }, teacherProfile: true }
    });
    return { user };
  });

  app.patch(opts.prefix, { preHandler: requireAuth }, async (request) => {
    const body = validate(profileSchema, request.body);
    const userId = request.auth.user.id;
    const email = assertGmailEmail(body.email);

    const updated = await prisma.user.update({
      where: { id: userId },
      data: {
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
    });

    await audit({ actorId: userId, action: 'PROFILE_UPDATED', entityType: 'User', entityId: userId, request });
    return { user: updated };
  });
}
