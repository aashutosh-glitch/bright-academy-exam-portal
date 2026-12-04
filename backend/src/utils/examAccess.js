import { prisma } from '../db/prisma.js';
import { forbidden, notFound } from './errors.js';

export function assertTeacherOwnsExam(user, exam) {
  if (!exam) throw notFound('Exam not found');
  if (!['ADMIN', 'SUPER_ADMIN'].includes(user.role) && exam.createdById !== user.id) {
    throw forbidden('Insufficient permissions');
  }
}

export function assertGroupOwner(user, group) {
  if (!group) throw notFound('Access group not found');
  if (!['ADMIN', 'SUPER_ADMIN'].includes(user.role) && group.createdById !== user.id) {
    throw forbidden('Insufficient permissions');
  }
}

export async function assertStudentCanAccessExam(userId, exam) {
  if (!exam.groupId) return true;
  const enrollment = await prisma.groupEnrollment.findUnique({
    where: { groupId_userId: { groupId: exam.groupId, userId } }
  });
  if (!enrollment || enrollment.status !== 'ACTIVE') {
    throw forbidden('You are not enrolled for this exam group');
  }
  return true;
}
