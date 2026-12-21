import { PrismaClient } from '@prisma/client';
import { test, expect } from '@playwright/test';
import { signIn, testState } from './support.js';
import { hashPassword } from '../src/utils/security.js';

const apiBaseURL = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:4000';
const MIN = 60000;

// datetime-local fields take the browser's local time, which is this machine's.
const localInput = date => {
  const pad = value => String(value).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const prisma = new PrismaClient();
const made = { sectionIds: [], examIds: [], userIds: [] };
let studentId;

test.afterAll(async () => {
  await prisma.examAttempt.deleteMany({ where: { examId: { in: made.examIds } } });
  await prisma.exam.deleteMany({ where: { id: { in: made.examIds } } });
  if (studentId) await prisma.studentProfile.update({ where: { userId: studentId }, data: { studentSectionId: null } });
  await prisma.studentSection.deleteMany({ where: { id: { in: made.sectionIds } } });
  await prisma.user.deleteMany({ where: { id: { in: made.userIds } } });
  await prisma.$disconnect();
});

async function paper(runId, teacherId, title, kind, questions) {
  const exam = await prisma.exam.create({
    data: {
      title: `${runId} ${title}`, subjectName: 'E2E FA', kind, durationMinutes: 60, totalMarks: 100, passMarks: 50,
      timerEnabled: true, status: 'PUBLISHED', publishedAt: new Date(),
      // Placeholders: a weekly test or mock takes its real dates from each section's schedule.
      startAt: new Date(), endAt: new Date(Date.now() + MIN), createdById: teacherId,
      questions: { create: questions.map((text, sortOrder) => ({
        type: 'SINGLE', text, options: { A: `${text} right`, B: `${text} wrong` }, correctKeys: ['A'], points: 1, sortOrder
      })) }
    }
  });
  made.examIds.push(exam.id);
  return exam;
}

async function schedule(page, title, { section, start, minutes, mockNumber }) {
  await page.locator('#examPageRows tr').filter({ hasText: title }).getByRole('button', { name: 'Schedules' }).click();
  const modal = page.locator('#examScheduleModal');
  await expect(modal).toBeVisible();
  await modal.locator('#scheduleSection').selectOption({ label: section });
  await modal.locator('#scheduleDuration').fill(String(minutes));
  await modal.locator('#scheduleStart').fill(localInput(start));
  if (mockNumber) await modal.locator('#scheduleMockNumber').fill(String(mockNumber));
  await modal.getByRole('button', { name: 'Save schedule' }).click();
  await expect(modal.locator('#examScheduleRows tr').filter({ hasText: section })).toBeVisible();
  await modal.getByRole('button', { name: 'Done' }).click();
}

async function sit(page, title, picks) {
  await page.locator('#dashExamList .exam-card').filter({ hasText: title }).getByRole('button', { name: 'Enter exam' }).click();
  for (let step = 0; step < 3; step += 1) await page.getByRole('button', { name: 'Next' }).click();
  await page.getByRole('button', { name: 'Start Exam' }).click();
  await expect(page.locator('#examModal')).toBeVisible();
  for (const [index, pick] of picks.entries()) {
    if (pick) await page.locator('.option-item').filter({ hasText: pick }).click();
    if (index < picks.length - 1) await page.locator('#nextBtn').click();
  }
  await page.locator('#examModal .exam-footer button').getByText('Submit Exam').click();
  await page.getByRole('button', { name: 'Confirm & Submit' }).click();
  await expect(page.locator('#submittedModal')).toBeVisible();
}

async function reviewStatus(page, examId) {
  return (await page.request.get(`${apiBaseURL}/api/exams/${examId}/review`)).status();
}

test('weekly tests and mocks run per section: in-order mocks, wrong-question list and answer release', async ({ browser }) => {
  test.setTimeout(180_000);
  const { runId, accounts } = await testState();
  studentId = accounts.student.id;
  const mine = await prisma.studentSection.create({ data: { name: `${runId} December intake` } });
  const other = await prisma.studentSection.create({ data: { name: `${runId} March intake` } });
  made.sectionIds.push(mine.id, other.id);
  // Its own teacher: logins are limited to 8 per account every 15 minutes, and other tests share theirs.
  const teacher = { email: `${runId}-mock-teacher@gmail.com`, password: accounts.teacher.password };
  const teacherRow = await prisma.user.create({ data: {
    email: teacher.email, name: 'E2E mock teacher', passwordHash: await hashPassword(teacher.password),
    role: 'TEACHER', status: 'ACTIVE', teacherProfile: { create: {} }
  } });
  made.userIds.push(teacherRow.id);
  await prisma.studentProfile.update({ where: { userId: studentId }, data: { studentSectionId: mine.id } });

  const weekly = await paper(runId, teacherRow.id, 'Weekly test 1', 'WEEKLY', ['W1']);
  const mock1 = await paper(runId, teacherRow.id, 'FA Mock one', 'MOCK', ['M1 q1', 'M1 q2', 'M1 q3']);
  const mock2 = await paper(runId, teacherRow.id, 'FA Mock two', 'MOCK', ['M2 q1']);

  // Teacher schedules each paper per section.
  const teacherPage = await (await browser.newContext()).newPage();
  teacherPage.on('dialog', dialog => dialog.accept());
  await signIn(teacherPage, teacher, 'admin');
  await teacherPage.getByRole('button', { name: 'Exams' }).click();
  const opens = new Date(Math.floor((Date.now() - 2 * MIN) / MIN) * MIN);
  await schedule(teacherPage, weekly.title, { section: mine.name, start: opens, minutes: 30 });
  await schedule(teacherPage, weekly.title, { section: other.name, start: new Date(opens.getTime() + 7 * 24 * 60 * MIN), minutes: 45 });
  await schedule(teacherPage, mock1.title, { section: mine.name, start: opens, minutes: 120, mockNumber: 1 });
  await schedule(teacherPage, mock2.title, { section: mine.name, start: opens, minutes: 120, mockNumber: 2 });
  const mockRow = teacherPage.locator('#examPageRows tr').filter({ hasText: mock1.title });
  await mockRow.getByRole('button', { name: 'Schedules' }).click();
  const mineRow = teacherPage.locator('#examScheduleRows tr').filter({ hasText: mine.name });
  await expect(mineRow).toContainText('Mock 1');
  await expect(mineRow).toContainText('No close');
  await expect(mineRow).toContainText('Hidden');
  await teacherPage.locator('#examScheduleModal').getByRole('button', { name: 'Done' }).click();

  // Student: Mock 1 is open, Mock 2 is locked until Mock 1 is submitted.
  const page = await (await browser.newContext()).newPage();
  await signIn(page, accounts.student, 'student');
  const card = title => page.locator('#dashExamList .exam-card').filter({ hasText: title });
  await expect(card(mock1.title)).toContainText('Mock 1');
  await expect(card(mock1.title).getByRole('button', { name: 'Enter exam' })).toBeVisible();
  await expect(card(mock2.title).getByRole('button', { name: 'Locked' })).toBeDisabled();
  await expect(card(mock2.title)).toContainText('Finish Mock 1 first');
  const blocked = await page.request.post(`${apiBaseURL}/api/exams/${mock2.id}/start`, {
    headers: { 'x-csrf-token': (await (await page.request.get(`${apiBaseURL}/api/auth/csrf`)).json()).csrfToken }
  });
  expect(blocked.status()).toBe(403);
  expect((await blocked.json()).error.message).toBe('Finish Mock 1 first');

  // Weekly test: the student's own section dates; everyone finishes at start + length.
  const listed = (await (await page.request.get(`${apiBaseURL}/api/exams`)).json()).exams.find(exam => exam.id === weekly.id);
  expect(new Date(listed.startAt).getTime()).toBe(opens.getTime());
  expect(listed.durationMinutes).toBe(30);
  await sit(page, weekly.title, ['W1 right']);
  await page.getByRole('button', { name: 'Return to portal' }).click();
  const attempts = async () => (await (await page.request.get(`${apiBaseURL}/api/attempts/mine`)).json()).attempts;
  const weeklyAttempt = (await attempts()).find(attempt => attempt.examId === weekly.id);
  expect(new Date(weeklyAttempt.serverEndAt).getTime()).toBe(opens.getTime() + 30 * MIN);
  expect(weeklyAttempt.score).toBe(100);
  expect(weeklyAttempt).not.toHaveProperty('wrongQuestions');

  // Mock 1: score and the questions that missed marks, but no correct answers.
  await sit(page, mock1.title, ['M1 q1 right', 'M1 q2 wrong', null]);
  await expect(page.locator('#submissionScore')).toContainText('33.3');
  await expect(page.locator('#submissionCopy')).toHaveText(/did not get full marks: 2, 3\. Correct answers stay hidden/);
  await expect(page.locator('#submittedReviewBtn')).toBeHidden();
  const mock1Attempt = (await attempts()).find(attempt => attempt.examId === mock1.id);
  expect(mock1Attempt.wrongQuestions).toEqual([2, 3]);
  expect(await reviewStatus(page, mock1.id)).toBe(403);

  // Submitting Mock 1 unlocks Mock 2 without a page refresh.
  await page.getByRole('button', { name: 'Return to portal' }).click();
  await expect(card(mock2.title).getByRole('button', { name: 'Enter exam' })).toBeVisible();
  await expect(card(mock2.title)).not.toContainText('Finish Mock 1 first');

  await page.getByRole('button', { name: 'Results' }).click();
  const resultRow = page.locator('#resultsTableBody tr').filter({ hasText: mock1.title });
  await expect(resultRow).toContainText('Not full marks: Q2, Q3');
  await expect(resultRow).toContainText('Answers not released yet');

  // Teacher releases Mock 1 answers for the section; the student can now review.
  await mockRow.getByRole('button', { name: 'Schedules' }).click();
  await mineRow.getByRole('button', { name: 'Release answers' }).click();
  await expect(mineRow).toContainText('Released');
  await expect(mineRow.getByRole('button', { name: 'Hide answers' })).toBeVisible();
  expect(await reviewStatus(page, mock1.id)).toBe(200);
  await page.reload();
  await page.getByRole('button', { name: 'Results' }).click();
  await resultRow.getByRole('button', { name: 'Review paper' }).click();
  // The review opens on Question 1 with its correct answer marked.
  await expect(page.getByText('M1 q1 right').first()).toBeVisible();

  // ...and hides them again.
  await mineRow.getByRole('button', { name: 'Hide answers' }).click();
  await expect(mineRow).toContainText('Hidden');
  expect(await reviewStatus(page, mock1.id)).toBe(403);
  await page.reload();
  await page.getByRole('button', { name: 'Results' }).click();
  await expect(resultRow).toContainText('Answers not released yet');
  await expect(resultRow.getByRole('button', { name: 'Review paper' })).toHaveCount(0);
});
