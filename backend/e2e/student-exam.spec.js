import { PrismaClient } from '@prisma/client';
import { test, expect } from '@playwright/test';
import { signIn, testState } from './support.js';

test('student starts, saves, submits, and cannot change a submitted answer', async ({ page }) => {
  const { accounts, exam } = await testState();
  const prisma = new PrismaClient();
  await prisma.examAttempt.deleteMany({ where: { examId: exam.id, userId: accounts.student.id } });
  await prisma.$disconnect();

  await signIn(page, accounts.student, 'student');
  await expect(page.locator('#dashExamList')).toContainText('Student workflow');
  await page.getByRole('button', { name: 'Enter exam' }).click();
  const started = await page.waitForResponse(response => response.url().includes(`/api/exams/${exam.id}/start`) && response.request().method() === 'POST');
  const attemptId = (await started.json()).attempt.id;
  await expect(page.locator('#examModal')).toBeVisible();
  const timer = page.locator('#timerDisplay');
  await expect(timer).toHaveText(/\d{2}:\d{2}/);
  const initialTime = await timer.textContent();
  await expect.poll(() => timer.textContent()).not.toBe(initialTime);
  await page.locator('.option-item').filter({ hasText: 'Option A' }).click();
  await expect(page.locator('#lastSaved')).not.toHaveText('—');
  await page.locator('#examModal .exam-footer button').getByText('Submit Exam').click();
  await page.getByRole('button', { name: 'Confirm & Submit' }).click();
  await expect(page.locator('#submittedModal')).toBeVisible();
  await expect(page.locator('#submissionHash')).toHaveText(/^[a-f0-9]{64}$/);

  const mine = await page.request.get('http://127.0.0.1:4000/api/attempts/mine');
  const result = (await mine.json()).attempts.find(attempt => attempt.id === attemptId);
  expect(result.status).toBe('SUBMITTED');
  expect(result.score).toBe(100);
  expect(result.submissionHash).toMatch(/^[a-f0-9]{64}$/);
  expect(result.answers.find(answer => answer.questionId === exam.questionId).selected).toEqual(['A']);

  const csrf = (await (await page.request.get('http://127.0.0.1:4000/api/auth/csrf')).json()).csrfToken;
  const lateSave = await page.request.patch(`http://127.0.0.1:4000/api/attempts/${attemptId}/answers`, {
    headers: { 'x-csrf-token': csrf },
    data: { answers: [{ questionId: exam.questionId, selected: ['B'] }] }
  });
  expect(lateSave.status()).toBe(403);
  const unchanged = await page.request.get('http://127.0.0.1:4000/api/attempts/mine');
  const finalAttempt = (await unchanged.json()).attempts.find(attempt => attempt.id === attemptId);
  expect(finalAttempt.answers.find(answer => answer.questionId === exam.questionId).selected).toEqual(['A']);
});
