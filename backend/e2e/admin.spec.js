import { request, test, expect } from '@playwright/test';
import { resetStudentLogin, signIn, testState } from './support.js';

const apiBaseURL = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:4000';

test('admin refreshes the proctor feed only while its panel is visible', async ({ page }) => {
  const { accounts } = await testState();
  const feedRequests = [];
  await signIn(page, accounts.admin, 'admin');
  page.on('request', request => {
    if (request.url().includes('/api/proctor-feed')) feedRequests.push(request);
  });

  await page.waitForTimeout(3200);
  expect(feedRequests).toHaveLength(0);

  await page.getByRole('button', { name: 'Live Proctor' }).click();
  await expect.poll(() => feedRequests.length).toBeGreaterThan(0);
});

test('admin creates and edits a paper with timing controls and can reset login blocks', async ({ page }) => {
  const { runId, accounts } = await testState();
  await signIn(page, accounts.admin, 'admin');
  await page.getByRole('button', { name: 'Exams' }).click();
  await page.getByRole('button', { name: '+ Create Paper' }).click();

  // New papers are reusable weekly tests or mocks; their dates are set per section under Schedules.
  const mode = page.locator('#newExamMode');
  await expect(mode).toHaveValue('WEEKLY');
  await expect(mode.locator('option:not([disabled])')).toHaveText(['Weekly test', 'Mock']);
  await expect(page.locator('#newExamStart')).toBeHidden();
  await expect(page.locator('#examTimingRule')).toContainText('Everyone in a section finishes together');

  const title = `${runId} Timing paper`;
  await page.locator('#newExamTitle').fill(title);
  await page.locator('#newExamSubject').fill('E2E Accounting');
  await page.getByRole('button', { name: 'Save Exam' }).click();
  const row = page.locator('#examPageRows tr').filter({ hasText: title });
  await expect(row).toBeVisible();
  await row.getByRole('button', { name: 'Review closed' }).click();
  await page.locator('#reviewToggle').locator('xpath=..').click();
  await expect(row.getByRole('button', { name: 'Review open' })).toBeVisible();
  await page.locator('.folder-tile[data-folder=""]').click();
  const filedPaper = page.locator('.filed-paper:visible').filter({ hasText: title });
  await filedPaper.getByRole('button', { name: 'Review open' }).click();
  await page.locator('#reviewToggle').locator('xpath=..').click();
  await expect(filedPaper.getByRole('button', { name: 'Review closed' })).toBeVisible();
  await page.locator('.folder-tile[data-folder=""]').click();
  await row.getByRole('button', { name: 'Edit' }).click();
  await expect(page.locator('#examModalTitle')).toHaveText('Edit Examination Paper');
  await expect(mode).toHaveValue('WEEKLY');
  await expect(page.locator('#newExamDuration')).toBeHidden();
  await mode.selectOption('MOCK');
  await expect(page.locator('#examTimingRule')).toContainText('Mocks unlock in order');
  await page.locator('#newExamSubject').fill('E2E Updated Accounting');
  await page.getByRole('button', { name: 'Save Exam' }).click();
  await expect(page.locator('#examPageRows').filter({ hasText: title })).toContainText('E2E Updated Accounting');
  // A mock's answers are released per section, so its paper-level button opens the schedules instead.
  await expect(row.getByRole('button', { name: 'Answers per section' })).toBeVisible();

  await page.getByRole('button', { name: 'Students' }).click();
  await expect(page.locator('#studentRows')).toContainText(accounts.student.email);
  await page.getByRole('button', { name: 'Live Proctor' }).click();
  await expect(page.locator('#page-proctor')).toBeVisible();

  for (let i = 0; i < 9; i += 1) {
    const failed = await page.request.post(`${apiBaseURL}/api/auth/login`, {
      data: { email: accounts.student.email, password: 'WrongPassword9' }
    });
    expect(failed.status()).toBe(403);
  }
  const reset = await resetStudentLogin(page.request, accounts.student.id);
  expect(reset.ok()).toBeTruthy();
  expect((await reset.json()).clearedAttempts).toBeGreaterThan(0);

  const nonAdmin = await request.newContext();
  try {
    const login = await nonAdmin.post(`${apiBaseURL}/api/auth/login`, { data: accounts.teacher });
    expect(login.ok()).toBeTruthy();
    const denied = await resetStudentLogin(nonAdmin, accounts.student.id);
    expect(denied.status()).toBe(403);
  } finally {
    await nonAdmin.dispose();
  }
});

test('student cannot open the teacher/admin portal', async ({ page }) => {
  const { accounts } = await testState();
  await signIn(page, accounts.student, 'student');
  await page.goto('/admin.html', { waitUntil: 'commit' });
  await expect(page).toHaveURL(/student\.html/, { timeout: 30_000 });
});

test('teacher cannot open the student portal', async ({ page }) => {
  const { accounts } = await testState();
  await signIn(page, accounts.teacher, 'admin');
  await page.goto('/student.html', { waitUntil: 'commit' });
  await expect(page).toHaveURL(/index\.html/, { timeout: 30_000 });
});
