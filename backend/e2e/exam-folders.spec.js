import { request, test, expect } from '@playwright/test';
import { csrfToken, signIn, testState } from './support.js';

const apiBaseURL = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:4000';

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
