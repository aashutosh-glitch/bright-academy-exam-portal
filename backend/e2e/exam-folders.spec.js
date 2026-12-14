import { request, test, expect } from '@playwright/test';
import sharp from 'sharp';
import { csrfToken, signIn, testState } from './support.js';

const apiBaseURL = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:4000';

test('teachers can review pending folder requests from the dashboard and Exams', async ({ page }) => {
  const { runId, accounts } = await testState();
  const name = `${runId} Folder requests`;
  const student = await request.newContext();
  try {
    await signIn(page, accounts.teacher, 'admin');
    const headers = { 'x-csrf-token': await csrfToken(page.request) };
    const createFolder = await page.request.post(`${apiBaseURL}/api/exam-folders`, { headers, data: { name } });
    expect(createFolder.ok()).toBeTruthy();
    const { folder } = await createFolder.json();
    const createAccess = await page.request.post(`${apiBaseURL}/api/folder-access`, {
      headers, data: { folderId: folder.id, accessMode: 'APPROVAL_REQUIRED', students: [{ email: accounts.student.email }] }
    });
    expect(createAccess.ok()).toBeTruthy();
    const { group } = await createAccess.json();
    await page.reload();
    const card = page.locator('#dashFolderRequests');
    const tile = page.locator('.folder-tile').filter({ hasText: name });
    await expect(tile).toBeAttached();
    await expect(card).toBeHidden();

    const login = await student.post(`${apiBaseURL}/api/auth/login`, { data: accounts.student });
    expect(login.ok()).toBeTruthy();
    const studentHeaders = { 'x-csrf-token': await csrfToken(student) };
    const photo = await sharp({ create: { width: 32, height: 32, channels: 3, background: '#bb2233' } }).png().toBuffer();
    const profile = await student.patch(`${apiBaseURL}/api/profile`, {
      headers: studentHeaders, data: {
        name: 'E2E student', email: accounts.student.email, className: 'Grade 11', section: 'A',
        rollNumber: '27', profileImageData: `data:image/png;base64,${photo.toString('base64')}`
      }
    });
    expect(profile.ok(), await profile.text()).toBeTruthy();
    const join = await student.post(`${apiBaseURL}/api/folder-access/join`, {
      headers: studentHeaders, data: { accessCode: group.accessCode }
    });
    expect(join.ok()).toBeTruthy();
    await page.evaluate(() => refreshFolderRequestCounts());
    await expect(card).toContainText(name);
    await expect(card).toContainText('1 pending');

    await page.getByRole('button', { name: 'Exams', exact: true }).click();
    await expect(tile).toContainText('1 pending');
    await tile.click();
    await page.getByRole('button', { name: 'Review requests (1)', exact: true }).click();
    await expect(page.locator('#accessRequestsButton')).toHaveAttribute('aria-pressed', 'true');
    const row = page.locator('#accessEnrollmentList .access-enrollment-item');
    await expect(row.locator('img')).toHaveJSProperty('naturalWidth', 32);
    await expect(row.getByText('Grade 11')).toBeHidden();
    await row.getByText('Details', { exact: true }).click();
    await expect(row.getByText('Grade 11')).toBeVisible();
    await expect(row.getByText('27', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Close', exact: true }).click();

    await page.locator('.nav-item').first().click();
    await card.getByRole('button', { name: 'Review requests' }).click();
    await page.getByRole('button', { name: 'Approve', exact: true }).click();
    await expect(page.locator('#accessPendingCount')).toBeHidden();
    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await expect(card).toBeHidden();
    await page.getByRole('button', { name: 'Exams', exact: true }).click();
    await expect(tile.locator('.badge')).toBeHidden();
    await expect(page.locator(`#folder-access-${folder.id}`)).toHaveText('Access');
  } finally {
    await student.dispose();
  }
});

test('admin organizes papers in folders and deleting a folder keeps papers unfiled', async ({ page }) => {
  const { runId, accounts } = await testState();
  const folderName = `${runId} Accounting`;
  const paperTitle = `${runId} Folder paper`;
  await signIn(page, accounts.admin, 'admin');
  await page.getByRole('button', { name: 'Exams' }).click();

  await page.locator('#newExamFolderName').fill(folderName);
  await page.getByRole('button', { name: '+ Create folder' }).click();
  await expect(page.locator('#examFolderList')).toContainText(folderName);
  const adminFolders = await page.request.get(`${apiBaseURL}/api/exam-folders`);
  const folderId = (await adminFolders.json()).folders.find(folder => folder.name === folderName).id;

  const teacherApi = await request.newContext();
  try {
    const login = await teacherApi.post(`${apiBaseURL}/api/auth/login`, { data: accounts.teacher });
    expect(login.ok()).toBeTruthy();
    const csrf = await csrfToken(teacherApi);
    const denied = await teacherApi.post(`${apiBaseURL}/api/exams`, {
      headers: { 'x-csrf-token': csrf },
      data: {
        title: `${runId} Unauthorized folder paper`, folderId, groupId: null, subjectName: 'E2E folder security',
        durationMinutes: 60, totalMarks: 100, passMarks: 40, timerEnabled: true,
        startAt: new Date(Date.now() + 86_400_000).toISOString(), endAt: new Date(Date.now() + 90_000_000).toISOString(),
        status: 'DRAFT', reviewEnabled: false
      }
    });
    expect(denied.status()).toBe(400);
  } finally { await teacherApi.dispose(); }

  await page.getByRole('button', { name: '+ Create Paper' }).click();
  await page.locator('#newExamTitle').fill(paperTitle);
  await page.locator('#newExamSubject').fill('E2E Folder subject');
  await page.locator('#newExamFolder').selectOption({ label: folderName });
  await page.getByRole('button', { name: 'Save Exam' }).click();
  const row = page.locator('#examPageRows tr').filter({ hasText: paperTitle });
  await expect(row).toContainText(folderName);

  await page.locator('#examFolderFilter').selectOption({ label: folderName });
  await expect(row).toBeVisible();
  await page.locator('#examFolderFilter').selectOption('__unfiled');
  await expect(row).toHaveCount(0);
  await page.locator('#examFolderFilter').selectOption('');

  await page.locator('.folder-tile').filter({ hasText: folderName }).click();
  const folderPanel = page.locator(`.folder-panel[data-folder="${folderId}"]`);
  await folderPanel.getByText('Folder settings', { exact: true }).click();
  page.once('dialog', dialog => dialog.accept());
  await folderPanel.getByRole('button', { name: 'Delete folder', exact: true }).click();
  await expect(row).toContainText('Unfiled');
  await expect(page.locator('#examFolderList')).not.toContainText(folderName);
});

test('a folder code controls student access to its papers', async ({ page, browser }) => {
  const { runId, accounts } = await testState();
  const folderName = `${runId} Shared folder`;
  const paperTitle = `${runId} Restricted practice paper`;
  const context = await browser.newContext();
  try {
    await signIn(page, accounts.admin, 'admin');
    const adminHeaders = { 'x-csrf-token': await csrfToken(page.request) };
    const api = '/api';
    const create = async (path, data) => {
      const response = await page.request.post(apiBaseURL + api + path, { headers: adminHeaders, data });
      expect(response.ok(), await response.text()).toBeTruthy();
      return response.json();
    };
    const { folder } = await create('/exam-folders', { name: folderName });
    const { exam } = await create('/exams', {
      title: paperTitle, folderId: folder.id, subjectName: 'Accounting',
      durationMinutes: 60, timerEnabled: false, totalMarks: 100, passMarks: 40,
      startAt: new Date(Date.now() - 60_000).toISOString(),
      endAt: new Date(Date.now() + 3_600_000).toISOString(),
      reviewEnabled: true
    });
    const { question } = await create(`/exams/${exam.id}/questions`, {
      text: 'Which option is correct?', options: { A: 'First', B: 'Second' }, correctKeys: ['A'], points: 100
    });
    await create(`/exams/${exam.id}/publish`, {});
    await page.reload();
    await page.getByRole('button', { name: 'Exams', exact: true }).click();
    await page.locator('.folder-tile').filter({ hasText: folderName }).click();
    await page.locator(`.folder-panel[data-folder="${folder.id}"]`).getByRole('button', { name: 'Access', exact: true }).click();
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Save access' }).click();
    const codeField = page.locator('#accessGroupCode');
    await expect(codeField).toHaveValue(/[A-Z0-9-]{16,}/);
    const initialCode = await codeField.inputValue();
    await page.getByText('More settings', { exact: true }).click();
    page.once('dialog', dialog => dialog.accept());
    await page.getByRole('button', { name: 'Generate new code' }).click();
    await expect(codeField).not.toHaveValue(initialCode);
    const currentCode = await codeField.inputValue();

    const student = await context.newPage();
    await signIn(student, accounts.tableStudent, 'student');
    await expect(student.locator('#dashExamList')).not.toContainText(paperTitle);
    const studentHeaders = { 'x-csrf-token': await csrfToken(student.request) };
    const startPath = `${apiBaseURL}/api/exams/${exam.id}/start`;
    expect((await student.request.post(startPath, { headers: studentHeaders })).status()).toBe(403);
    expect((await student.request.post(`${apiBaseURL}/api/folder-access/join`, {
      headers: studentHeaders, data: { accessCode: initialCode }
    })).status()).toBe(404);

    await student.locator('#studentAccessCode').fill(currentCode);
    await student.getByRole('button', { name: 'Join folder' }).click();
    await student.getByRole('button', { name: folderName }).click();
    await expect(student.locator('#dashExamList')).toContainText(paperTitle);
    const started = await student.request.post(startPath, { headers: studentHeaders });
    expect(started.ok(), await started.text()).toBeTruthy();
    const { attempt } = await started.json();
    const saved = await student.request.patch(`${apiBaseURL}/api/attempts/${attempt.id}/answers`, {
      headers: studentHeaders, data: { answers: [{ questionId: question.id, selected: ['A'] }] }
    });
    expect(saved.ok(), await saved.text()).toBeTruthy();
    const submission = await student.request.post(`${apiBaseURL}/api/attempts/${attempt.id}/submit`, { headers: studentHeaders });
    expect(submission.ok(), await submission.text()).toBeTruthy();
    expect((await student.request.get(`${apiBaseURL}/api/exams/${exam.id}/review`)).ok()).toBeTruthy();
    const grades = await page.request.get(`${apiBaseURL}/api/exams/${exam.id}/attempts`);
    expect((await grades.json()).attempts.find(row => row.id === attempt.id)?.score).toBe(100);

    await page.getByRole('button', { name: 'Close', exact: true }).click();
    await page.locator(`.folder-panel[data-folder="${folder.id}"]`).getByRole('button', { name: 'Access', exact: true }).click();
    await page.getByRole('button', { name: 'Students & requests' }).click();
    await page.getByRole('button', { name: 'Revoke' }).click();
    await expect(page.locator('#accessEnrollmentList')).toContainText('Revoked');
    expect((await student.request.get(`${apiBaseURL}/api/exams/${exam.id}/review`)).status()).toBe(403);
  } finally {
    await context.close();
  }
});
