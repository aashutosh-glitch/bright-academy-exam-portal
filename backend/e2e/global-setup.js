import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { randomBytes } from 'node:crypto';
import { join } from 'node:path';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/utils/security.js';

export const stateFile = join(process.cwd(), 'test-results', 'e2e-state.json');

async function removeSeed(prisma, ids) {
  if (ids.examId) {
    await prisma.examAttempt.deleteMany({ where: { examId: ids.examId } });
    await prisma.question.deleteMany({ where: { examId: ids.examId } });
    await prisma.exam.deleteMany({ where: { id: ids.examId } });
  }
  if (ids.userIds?.length) {
    await prisma.exam.deleteMany({ where: { createdById: { in: ids.userIds } } });
    await prisma.examFolder.deleteMany({ where: { createdById: { in: ids.userIds } } });
    await prisma.examGroup.deleteMany({ where: { createdById: { in: ids.userIds } } });
  }
  if (ids.userIds?.length) await prisma.user.deleteMany({ where: { id: { in: ids.userIds } } });
}

export default async function globalSetup() {
  const prisma = new PrismaClient();
  const runId = process.env.E2E_RUN_ID;
  const suffix = randomBytes(4).toString('hex');
  const password = `TestPass${randomBytes(8).toString('hex')}9`;
  const ids = { userIds: [] };

  try {
    try {
      const previous = JSON.parse(await readFile(stateFile, 'utf8'));
      await removeSeed(prisma, {
        examId: previous.exam?.id,
        userIds: Object.values(previous.accounts || {}).map(user => user.id)
      });
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }

    const passwordHash = await hashPassword(password);
    const accounts = {};
    for (const [key, role] of [['admin', 'ADMIN'], ['teacher', 'TEACHER'], ['student', 'STUDENT'], ['tableStudent', 'STUDENT']]) {
      const user = await prisma.user.create({
        data: {
          email: `${runId}-${suffix}-${key.toLowerCase()}@gmail.com`,
          name: `E2E ${key}`,
          passwordHash,
          role,
          status: 'ACTIVE',
          ...(role === 'STUDENT' ? { studentProfile: { create: {} } } : { teacherProfile: { create: {} } })
        }
      });
      ids.userIds.push(user.id);
      accounts[key] = { id: user.id, email: user.email, password };
    }

    const now = new Date();
    const exam = await prisma.exam.create({
      data: {
        title: `${runId} Student workflow`,
        subjectName: 'E2E Accounting',
        durationMinutes: 60,
        totalMarks: 100,
        passMarks: 40,
        timerEnabled: true,
        status: 'PUBLISHED',
        startAt: new Date(now.getTime() - 60_000),
        endAt: new Date(now.getTime() + 59 * 60_000),
        createdById: accounts.teacher.id,
        publishedAt: now,
        questions: {
          create: {
            type: 'SINGLE',
            text: 'E2E: Which option is correct?',
            options: { A: 'Option A', B: 'Option B' },
            correctKeys: ['A'],
            points: 100,
            sortOrder: 0
          }
        }
      },
      include: { questions: true }
    });
    ids.examId = exam.id;

    await mkdir(join(process.cwd(), 'test-results'), { recursive: true });
    await writeFile(stateFile, JSON.stringify({ runId, accounts, exam: { id: exam.id, questionId: exam.questions[0].id } }));
  } catch (error) {
    await removeSeed(prisma, ids);
    throw error;
  } finally {
    await prisma.$disconnect();
  }
}

export { removeSeed };
