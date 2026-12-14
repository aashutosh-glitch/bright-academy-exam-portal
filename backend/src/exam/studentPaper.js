import { prisma } from '../db/prisma.js';
import { studentQuestionShape } from './studentQuestionShape.js';

const papers = new Map();
const ttlMs = 5000;
const maxPapers = 8;
const maxCachedBytes = 8 * 1024 * 1024;

export function invalidateStudentPaper(examId) {
  clearTimeout(papers.get(examId)?.expiry);
  papers.delete(examId);
}

export function loadStudentPaper(exam) {
  const {
    id, title, groupId, subjectName, durationMinutes, totalMarks,
    passMarks, timerEnabled, startAt, endAt, reviewEnabled
  } = exam;
  const metadata = { id, title, groupId, subjectName, durationMinutes, totalMarks, passMarks, timerEnabled, startAt, endAt, reviewEnabled };
  const key = JSON.stringify(metadata);
  let entry = papers.get(id);
  if (entry?.key === key) return entry.promise;
  invalidateStudentPaper(id);

  const discard = () => {
    if (papers.get(id) === entry) invalidateStudentPaper(id);
  };
  entry = {
    key,
    promise: prisma.question.findMany({
      where: { examId: id },
      orderBy: { sortOrder: 'asc' },
      select: { id: true, type: true, text: true, options: true, points: true, sortOrder: true, imageData: true }
    }).then(rows => {
      const questions = rows.map(studentQuestionShape);
      const responseTail = Buffer.from(`,"exam":${JSON.stringify({ ...metadata, questions })}}`);
      if (responseTail.length > maxCachedBytes) discard();
      return { responseTail, questionCount: questions.length };
    }).catch(error => {
      discard();
      throw error;
    })
  };
  papers.set(id, entry);
  if (papers.size > maxPapers) invalidateStudentPaper(papers.keys().next().value);
  // shortcut: other API processes refresh within five seconds, use shared invalidation for immediate cross-process edits.
  entry.expiry = setTimeout(discard, ttlMs).unref();
  return entry.promise;
}
