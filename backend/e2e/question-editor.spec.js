import { test, expect } from '@playwright/test';
import { signIn, testState } from './support.js';

test('the Add Questions editor shows one panel and closes on the first action', async ({ page }) => {
  const { runId, accounts } = await testState();
  await signIn(page, accounts.admin, 'admin');

  await page.getByRole('button', { name: 'Exams' }).click();
  await page.getByRole('button', { name: '+ Create Paper' }).click();
  await page.locator('#newExamTitle').fill(`${runId} Editor close`);
  await page.locator('#newExamSubject').fill('E2E Accounting');
  await page.getByRole('button', { name: 'Save & Add Questions' }).click();

  const editor = page.locator('#questionModal');
  const openOverlays = () => page.locator('.modal-backdrop:visible, dialog[open]');

  await expect(editor).toBeVisible();
  await expect(editor.locator('.question-builder-modal')).toHaveCount(1);
  await expect(openOverlays()).toHaveCount(1);

  await editor.getByRole('button', { name: 'Close question editor' }).click();
  await expect(editor).toBeHidden();
  await expect(openOverlays()).toHaveCount(0);

  const examId = await page.evaluate(() => document.getElementById('qExamAssign').value);
  await page.getByRole('button', { name: 'Question Bank' }).click();
  await page.evaluate(id => filterQuestions(id), examId);
  await page.getByRole('button', { name: '+ Add question' }).click();
  await expect(editor).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(editor).toBeHidden();
  await expect(openOverlays()).toHaveCount(0);

  await page.getByRole('button', { name: '+ Add question' }).click();
  await expect(editor).toBeVisible();
  await page.mouse.click(5, 5);
  await expect(editor).toBeHidden();
  await expect(openOverlays()).toHaveCount(0);
});

// The prompt used to grow only while focused, which shifted every control below
// it between mousedown and mouseup (clicks on "+ Add table" were swallowed).
test('the question prompt keeps one height so the controls below stay clickable', async ({ page }) => {
  const { runId, accounts } = await testState();
  await signIn(page, accounts.admin, 'admin');
  await page.getByRole('button', { name: 'Exams' }).click();
  await page.getByRole('button', { name: '+ Create Paper' }).click();
  await page.locator('#newExamTitle').fill(`${runId} Editor height`);
  await page.locator('#newExamSubject').fill('E2E Accounting');
  await page.getByRole('button', { name: 'Save & Add Questions' }).click();

  const editor = page.locator('#questionModal');
  await expect(editor).toBeVisible();
  const prompt = editor.locator('.question-composer-text').first();
  const resting = await prompt.boundingBox();
  await prompt.click();
  const focused = await prompt.boundingBox();
  expect(Math.abs(focused.height - resting.height)).toBeLessThanOrEqual(1);

  await editor.getByRole('button', { name: 'Add table' }).click();
  await expect(editor.locator('dialog[open]')).toBeVisible();
});

test('a pasted large question image is resized proportionally', async ({ page }) => {
  const { runId, accounts } = await testState();
  await signIn(page, accounts.admin, 'admin');
  await page.getByRole('button', { name: 'Exams' }).click();
  await page.getByRole('button', { name: '+ Create Paper' }).click();
  await page.locator('#newExamTitle').fill(`${runId} Pasted image`);
  await page.locator('#newExamSubject').fill('E2E Accounting');
  await page.getByRole('button', { name: 'Save & Add Questions' }).click();

  const editor = page.locator('#questionModal');
  await editor.locator('.question-composer-text').first().evaluate(async prompt => {
    const canvas = document.createElement('canvas');
    canvas.width = 5500;
    canvas.height = 3000;
    canvas.getContext('2d').fillRect(0, 0, canvas.width, canvas.height);
    const blob = await new Promise(resolve => canvas.toBlob(resolve, 'image/png'));
    const clipboardData = new DataTransfer();
    clipboardData.items.add(new File([blob], 'fixture.png', { type: blob.type }));
    prompt.dispatchEvent(new ClipboardEvent('paste', { clipboardData, bubbles: true, cancelable: true }));
  });
  const image = editor.locator('.question-composer .question-image-preview img');
  await expect(image).toBeVisible();
  await expect.poll(() => image.evaluate(img => img.naturalWidth)).toBe(3000);
  expect(await image.evaluate(img => img.naturalHeight)).toBe(1636);
});
