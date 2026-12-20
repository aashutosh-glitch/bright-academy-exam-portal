import { prisma } from '../db/prisma.js';
import { forbidden, notFound } from './errors.js';

export function assertTeacherOwnsExam(user, exam) {
  if (!exam) throw notFound('Exam not found');
  if (!['ADMIN', 'SUPER_ADMIN'].includes(user.role) && exam.createdById !== user.id) {
    throw forbidden('Insufficient permissions');
  }
}

export function assertGroupOwner(user, group) {
  if (!group) throw notFound('Folder access not found');
  if (!['ADMIN', 'SUPER_ADMIN'].includes(user.role) && group.createdById !== user.id) {
    throw forbidden('Insufficient permissions');
  }
}

export function studentExamAccessWhere(userId, now = new Date()) {
  return { AND: [
    { OR: [{ visibleAt: null }, { visibleAt: { lte: now } }] },
    { OR: [
    { groupId: null },
    { group: { enrollments: { some: { userId, status: 'ACTIVE' } } } }
    ] }
  ] };
}

export async function assertStudentCanAccessExam(userId, exam) {
  if (!exam.groupId) return true;
  const enrollment = await prisma.groupEnrollment.findUnique({
    where: { groupId_userId: { groupId: exam.groupId, userId } }
  });
  if (!enrollment || enrollment.status !== 'ACTIVE') {
    throw forbidden('You are not enrolled in this exam folder');
  }
  return true;
}
