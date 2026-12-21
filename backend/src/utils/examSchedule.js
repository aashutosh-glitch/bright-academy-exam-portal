import { prisma } from '../db/prisma.js';

export async function studentSectionId(userId) {
  const profile = await prisma.studentProfile.findUnique({ where: { userId }, select: { studentSectionId: true } });
  return profile?.studentSectionId || null;
}

// The student's own section schedule for a weekly test or mock, or null when it is not scheduled for them.
export async function studentSchedule(userId, examId) {
  const sectionId = await studentSectionId(userId);
  if (!sectionId) return null;
  return prisma.examSchedule.findUnique({ where: { examId_sectionId: { examId, sectionId } } });
}

// Full length from the moment the student starts, but never past the section's close (a mock may have none).
// For a weekly test the close is start + length, so everyone finishes together and late joiners get the time left.
export function personalEndAt(schedule, startedAt) {
  const fullLength = startedAt.getTime() + schedule.durationMinutes * 60000;
  return new Date(schedule.endAt ? Math.min(fullLength, schedule.endAt.getTime()) : fullLength);
}

export function scheduleIsOpen(schedule, now = new Date()) {
  return now >= schedule.startAt && (!schedule.endAt || now < schedule.endAt);
}

// Show a scheduled paper with its section's own dates, so the browser needs no schedule logic.
export function withSchedule(exam, schedule) {
  if (!schedule) return exam;
  return {
    ...exam,
    startAt: schedule.startAt,
    endAt: schedule.endAt,
    durationMinutes: schedule.durationMinutes,
    mockNumber: schedule.mockNumber ?? null,
    answersReleased: Boolean(schedule.answersReleasedAt)
  };
}

export const subjectKey = subjectName => String(subjectName || '').trim().toLowerCase();

// Mocks unlock in order per section and subject: returns examId -> number of the earlier mock the student must submit first.
// exams: [{ id, kind, subjectName, mockNumber }] for the student's own section.
export async function lockedMocks(userId, sectionId, exams) {
  const locks = new Map();
  const mocks = exams.filter(exam => exam.kind === 'MOCK' && exam.mockNumber);
  if (!sectionId || !mocks.length) return locks;
  const earlier = await prisma.examSchedule.findMany({
    where: { sectionId, mockNumber: { not: null }, exam: { kind: 'MOCK', status: 'PUBLISHED' } },
    select: { examId: true, mockNumber: true, exam: { select: { subjectName: true } } }
  });
  const submitted = new Set((await prisma.examAttempt.findMany({
    where: { userId, examId: { in: earlier.map(row => row.examId) }, status: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] } },
    select: { examId: true }
  })).map(row => row.examId));
  for (const mock of mocks) {
    const previous = earlier
      .filter(row => row.mockNumber < mock.mockNumber && subjectKey(row.exam.subjectName) === subjectKey(mock.subjectName))
      .sort((a, b) => b.mockNumber - a.mockNumber)[0];
    if (previous && !submitted.has(previous.examId)) locks.set(mock.id, previous.mockNumber);
  }
  return locks;
}
