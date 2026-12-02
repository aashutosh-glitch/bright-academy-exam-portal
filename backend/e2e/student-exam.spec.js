import { PrismaClient } from '@prisma/client';
import { request, test, expect } from '@playwright/test';
import { signIn, testState } from './support.js';

const apiBaseURL = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:4000';

test('student starts, saves, submits, and cannot change a submitted answer', async ({ page }) => {
  const { accounts, exam, runId } = await testState();
  const prisma = new PrismaClient();
  await prisma.examAttempt.deleteMany({ where: { examId: exam.id, userId: accounts.student.id } });
  await prisma.$disconnect();

  await signIn(page, accounts.student, 'student');
  await expect(page.locator('#dashExamList')).toContainText('Student workflow');
  await page.locator('#dashExamList .exam-card').filter({ hasText: `${runId} Student workflow` })
    .getByRole('button', { name: 'Enter exam' }).click();
  await expect(page.locator('#preExamModal')).toBeVisible();
  await expect(page.locator('#preExamTitle')).toHaveText('Answering and navigating');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('#preExamTitle')).toHaveText('Exam progress');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('#preExamTitle')).toHaveText('Timer, flags, and submission');
  await page.getByRole('button', { name: 'Next' }).click();
  await expect(page.locator('#preExamTitle')).toHaveText('Start Exam');
  await page.getByRole('button', { name: 'Start Exam' }).click();
  const started = await page.waitForResponse(response => response.url().includes(`/api/exams/${exam.id}/start`) && response.request().method() === 'POST');
  const attemptId = (await started.json()).attempt.id;
  await expect(page.locator('#examModal')).toBeVisible();
  const timer = page.locator('#timerDisplay');
  await expect(timer).toHaveText(/\d{2}:\d{2}/);
  const initialTime = await timer.textContent();
  await expect.poll(() => timer.textContent()).not.toBe(initialTime);
  const flagButton = page.getByRole('button', { name: 'Flag' });
  await flagButton.click();
  await expect(page.locator('#questionFlagBtn')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByRole('button', { name: 'Remove Flag' })).toBeVisible();
  await page.getByRole('button', { name: 'Remove Flag' }).click();
  await expect(page.locator('#questionFlagBtn')).toHaveAttribute('aria-pressed', 'false');
  await page.getByRole('button', { name: 'Flag' }).click();
  await page.getByRole('button', { name: /Navigator/ }).click();
  await expect(page.locator('#questionNavigatorRows').getByRole('button', { name: 'Question 1, current, flagged for review' })).toBeVisible();
  await page.locator('#questionNavigatorModal').getByRole('button', { name: 'Close', exact: true }).click();
  await page.locator('.option-item').filter({ hasText: 'Option A' }).click();
  await expect(page.locator('#lastSaved')).not.toHaveText('—');
  await page.locator('#examModal .exam-footer button').getByText('Submit Exam').click();
  await page.getByRole('button', { name: 'Confirm & Submit' }).click();
  await expect(page.locator('#submittedModal')).toBeVisible();
  await expect(page.locator('#submissionHash')).toHaveText(/^[a-f0-9]{64}$/);

  const mine = await page.request.get(`${apiBaseURL}/api/attempts/mine`);
  const result = (await mine.json()).attempts.find(attempt => attempt.id === attemptId);
  expect(result.status).toBe('SUBMITTED');
  expect(result.score).toBe(100);
  expect(result.submissionHash).toMatch(/^[a-f0-9]{64}$/);
  expect(result.answers.find(answer => answer.questionId === exam.questionId).selected).toEqual(['A']);

  const csrf = (await (await page.request.get(`${apiBaseURL}/api/auth/csrf`)).json()).csrfToken;
  const lateSave = await page.request.patch(`${apiBaseURL}/api/attempts/${attemptId}/answers`, {
    headers: { 'x-csrf-token': csrf },
    data: { answers: [{ questionId: exam.questionId, selected: ['B'] }] }
  });
  expect(lateSave.status()).toBe(403);
  const unchanged = await page.request.get(`${apiBaseURL}/api/attempts/mine`);
  const finalAttempt = (await unchanged.json()).attempts.find(attempt => attempt.id === attemptId);
  expect(finalAttempt.answers.find(answer => answer.questionId === exam.questionId).selected).toEqual(['A']);

  await page.reload();
  await page.getByRole('button', { name: 'Upcoming Exams', exact: true }).click();
  await expect(page.locator('#pastExamList .exam-card').filter({ hasText: 'Student workflow' })).toContainText('Completed');
  await expect(page.locator('#activeExamList')).not.toContainText('Student workflow');

  const teacher = await request.newContext();
  try {
    await teacher.post(`${apiBaseURL}/api/auth/login`, { data: accounts.teacher });
    const summaries = await teacher.get(`${apiBaseURL}/api/exams/${exam.id}/attempts`);
    const listedAttempt = (await summaries.json()).attempts.find(attempt => attempt.id === attemptId);
    expect(summaries.ok()).toBeTruthy();
    expect(listedAttempt).toBeTruthy();
    expect(listedAttempt.exam.questionCount).toBe(1);
    expect(listedAttempt).not.toHaveProperty('answers');
    expect(listedAttempt).not.toHaveProperty('proctorEvents');
    expect(listedAttempt.exam).not.toHaveProperty('questions');

    const detailResponse = await teacher.get(`${apiBaseURL}/api/exams/${exam.id}/attempts/${attemptId}`);
    const detail = (await detailResponse.json()).attempt;
    expect(detailResponse.ok()).toBeTruthy();
    expect(detail.answers.find(answer => answer.questionId === exam.questionId).selected).toEqual(['A']);
    expect(detail.exam.questions).toHaveLength(1);
    expect(detail.proctorEvents).toBeInstanceOf(Array);
  } finally {
    await teacher.dispose();
  }
});
