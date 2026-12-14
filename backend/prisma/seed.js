import { hashPassword } from '../src/utils/security.js';
import { PrismaClient, UserRole } from '@prisma/client';

const prisma = new PrismaClient();

function requiredSeedEnv(name) {
  const value = process.env[name];
  if (!value) {
    throw new Error(`${name} is required for seeding. Set it in backend/.env or your deployment environment.`);
  }
  return value;
}

async function main() {
  const adminEmail = process.env.SEED_ADMIN_EMAIL || 'teacher.brightacademy@gmail.com';
  const adminPassword = requiredSeedEnv('SEED_ADMIN_PASSWORD');
  const adminName = process.env.SEED_ADMIN_NAME || 'Dr. A. Sharma';
  const adminRole = process.env.SEED_ADMIN_ROLE;
  if (adminRole && ![UserRole.ADMIN, UserRole.SUPER_ADMIN].includes(adminRole)) throw new Error('SEED_ADMIN_ROLE must be ADMIN or SUPER_ADMIN');
  const studentEmail = process.env.SEED_STUDENT_EMAIL || 'student.brightacademy@gmail.com';
  const studentPassword = requiredSeedEnv('SEED_STUDENT_PASSWORD');
  const studentName = process.env.SEED_STUDENT_NAME || 'Priya Thapa';
  if (adminEmail === studentEmail) throw new Error('Seed staff and student emails must be different');

  const adminPasswordHash = await hashPassword(adminPassword);
  const studentPasswordHash = await hashPassword(studentPassword);
  await prisma.$transaction(async tx => {
    const staff = await tx.user.findFirst({ where: { role: { not: UserRole.STUDENT } }, select: { id: true } });
    await tx.user.upsert({
      where: { email: adminEmail, role: { not: UserRole.STUDENT } },
      update: { name: adminName, ...(adminRole ? { role: adminRole } : {}), passwordHash: adminPasswordHash },
      create: {
        email: adminEmail,
        name: adminName,
        role: staff ? (adminRole || UserRole.ADMIN) : UserRole.SUPER_ADMIN,
        passwordHash: adminPasswordHash,
        teacherProfile: { create: { department: 'Examinations' } }
      }
    });

    await tx.user.upsert({
      where: { email: studentEmail, role: UserRole.STUDENT },
      update: { name: studentName, passwordHash: studentPasswordHash },
      create: {
        email: studentEmail,
        name: studentName,
        role: UserRole.STUDENT,
        passwordHash: studentPasswordHash,
        studentProfile: { create: { className: 'Grade 12', section: 'A', guardian: 'S. Thapa' } }
      }
    });
  }, { isolationLevel: 'Serializable' });

  console.log(`Seeded admin user: ${adminEmail}`);
  console.log(`Seeded student user: ${studentEmail}`);
}

main()
  .catch(error => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
