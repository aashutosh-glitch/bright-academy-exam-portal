import { test, expect } from '@playwright/test';
import { csrfToken, signIn, testState } from './support.js';

const api = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:4000';

test('class tests share one deadline and open mocks have no closing date', async ({ playwright, request, page, browser }) => {
  const { accounts, exam } = await testState();
  const teacher = await playwright.request.newContext();
  const login = async (client, account) => {
    expect((await client.post(api + '/api/auth/login', { data: account })).ok()).toBeTruthy();
    return { 'x-csrf-token': await csrfToken(client) };
  };
  const staff = await login(teacher, accounts.teacher);
  const student = await login(request, accounts.student);
  const url = api + '/api/exams/' + exam.id;
  const now = Date.now();
  const configure = async (start, timed) => {
    const result = await teacher.patch(url, { headers: staff, data: {
      startAt: new Date(start).toISOString(), endAt: new Date(start + 86400000).toISOString(),
      durationMinutes: 60, timerEnabled: timed
    } });
    expect(result.ok()).toBeTruthy();
    return (await result.json()).exam;
  };
  const startAttempt = () => request.post(url + '/start', { headers: student, data: {} });
  try {
    await configure(now + 3600000, true);
    expect((await startAttempt()).status()).toBe(403);
    const past = await configure(now - 7200000, true);
    expect(Date.parse(past.endAt)).toBe(now - 3600000);
    expect((await startAttempt()).status()).toBe(403);
    const missed = async () => (await (await teacher.get(url + '/attempts')).json()).missedStudents;
    expect(await missed()).not.toContainEqual(expect.objectContaining({ userId: accounts.student.id }));
    await configure(now - 3600000, true);
    expect(await missed()).toContainEqual(expect.objectContaining({ userId: accounts.student.id }));
    await signIn(page, accounts.student, 'student');
    await page.getByRole('button', { name: 'Upcoming Exams', exact: true }).click();
    const card = page.getByRole('region', { name: 'Past exams' }).locator('.exam-card').filter({ hasText: 'Student workflow' });
    await expect(card).toContainText('Missed');
    await expect(page.locator('#activeExamList')).not.toContainText('Student workflow');
    await expect(card.getByRole('button')).toHaveCount(0);
    await page.getByRole('button', { name: 'My Results' }).click();
    await expect(page.locator('#resultsTableBody')).toContainText('Missed');
    const staffPage = await browser.newPage();
    try {
      await signIn(staffPage, accounts.admin, 'admin');
      await staffPage.getByRole('button', { name: 'Grades', exact: true }).click();
      await staffPage.locator('#gradeExamSelect').selectOption(exam.id);
      const absent = staffPage.locator('#gradeRows tr').filter({ hasText: 'E2E student' });
      await expect(absent).toContainText('Missed');
      await expect(absent.getByRole('button')).toHaveCount(0);
    } finally {
      await staffPage.close();
    }
    const live = await configure(now - 3000000, true);
    const response = await startAttempt();
    expect(response.ok()).toBeTruthy();
    expect((await response.json()).attempt.serverEndAt).toBe(live.endAt);
    await configure(now - 3 * 86400000, false);
    expect(await missed()).toHaveLength(0);
    expect((await startAttempt()).ok()).toBeTruthy();
  } finally {
    await configure(now - 60000, true);
    await teacher.dispose();
  }
});
