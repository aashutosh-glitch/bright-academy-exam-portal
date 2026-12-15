import { test, expect } from '@playwright/test';
import { signIn, testState } from './support.js';

const apiBaseURL = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:4000';

test('teacher creates five-choice and three-category questions for a student exam', async ({ page, browser }, testInfo) => {
  const { runId, accounts } = await testState();
  await signIn(page, accounts.admin, 'admin');
  await page.getByRole('button', { name: 'Exams' }).click();
  await page.getByRole('button', { name: '+ Create Paper' }).click();

  const paperTitle = `${runId} Flexible answers ${testInfo.retry}`;
  await page.locator('#newExamTitle').fill(paperTitle);
  await page.locator('#newExamSubject').fill('E2E Accounting');
  await page.locator('#newExamStatus').selectOption('published');
  await page.locator('#newExamMode').selectOption('mock');
  await page.locator('#newExamTotalMarks').fill('10');
  await page.locator('#newExamPassMarks').fill('4');
  await expect(page.locator('#newExamTitle')).toHaveValue(paperTitle);
  await expect(page.locator('#newExamTotalMarks')).toHaveValue('10');
  await page.getByRole('button', { name: 'Save & Add Questions' }).click();
  await expect(page.locator('#questionModal')).toBeVisible();

  const firstDraftId = await page.locator('#questionDraftList .question-draft-card').getAttribute('data-draft-id');
  await page.locator(`#qText_${firstDraftId}`).fill('Select the fifth answer option.');
  for (const [key, label] of [['A', 'First'], ['B', 'Second'], ['C', 'Third'], ['D', 'Fourth']]) {
    await page.locator(`#opt_${firstDraftId}_${key}`).fill(label);
  }
  await page.locator(`[data-draft-id="${firstDraftId}"]`).getByRole('button', { name: '+ Add option' }).click();
  await page.locator(`#opt_${firstDraftId}_E`).fill('Fifth');
  await page.locator(`[data-draft-id="${firstDraftId}"]`).getByRole('radio', { name: 'Correct choice E' }).check();
  await page.getByRole('button', { name: 'Save Question' }).click();
  await expect(page.locator('#questionModal')).toBeHidden();
  await expect(page.locator('#questionBankRows')).toContainText('Select the fifth answer option.');

  await page.getByRole('row').filter({ hasText: paperTitle }).getByRole('button', { name: 'Add Questions' }).click();
  await expect(page.locator('#questionModal')).toBeVisible();
  const matrixDraftId = await page.locator('#questionDraftList .question-draft-card').getAttribute('data-draft-id');
  await page.locator(`#qText_${matrixDraftId}`).fill('Classify each proposal.');
  await page.locator(`#qType_${matrixDraftId}`).selectOption('matrix');
  const matrixColumns = page.locator(`#matrixColumns_${matrixDraftId} .matrix-column-input`);
  await matrixColumns.nth(0).fill('Subsidiary');
  await matrixColumns.nth(1).fill('Associate');
  await page.getByRole('button', { name: '+ Column' }).click();
  await page.locator(`#matrixCol_${matrixDraftId}_c3`).fill('Investment');
  await page.getByRole('button', { name: '+ Add statement' }).click();
  const matrixRows = page.locator(`#matrixRows_${matrixDraftId} .matrix-row-item`);
  await matrixRows.nth(0).locator('.matrix-statement-input').fill('Proposal one');
  await matrixRows.nth(1).locator('.matrix-statement-input').fill('Proposal two');
  await matrixRows.nth(0).locator('input[type="radio"]').nth(2).check();
  await matrixRows.nth(1).locator('input[type="radio"]').nth(0).check();
  await page.getByRole('button', { name: 'Save Question' }).click();
  await expect(page.locator('#questionBankRows')).toContainText('Classify each proposal.');

  const createdExam = await page.request.get(`${apiBaseURL}/api/exams`);
  expect(createdExam.ok()).toBeTruthy();
  const exams = (await createdExam.json()).exams || [];
  const exam = exams.find(item => item.title === paperTitle);
  expect(exam).toBeTruthy();
  expect(exam.questionCount).toBe(2);
  expect(exam.questions).toBeUndefined();
  const questionResponse = await page.request.get(`${apiBaseURL}/api/exams/${exam.id}/questions`);
  const questions = (await questionResponse.json()).questions;
  expect(questions).toHaveLength(2);
  expect(Object.keys(questions[0].options)).toHaveLength(5);
  expect(questions[0].correctKeys).toEqual(['E']);
  expect(questions[1].options.columns.map(column => column.label)).toEqual(['Subsidiary', 'Associate', 'Investment']);
  expect(questions[1].correctKeys).toHaveLength(2);

  await page.getByRole('button', { name: 'Question Bank' }).click();
  await page.evaluate(id => filterQuestions(id), exam.id);
  await page.getByRole('button', { name: 'Preview as student' }).click();
  const preview = page.frameLocator('#studentPaperPreviewDialog iframe');
  await expect(preview.getByRole('heading', { name: paperTitle })).toBeVisible();
  await expect(preview.locator('.option-item')).toHaveCount(5);
  await preview.getByRole('button', { name: 'Close preview' }).click();
  await expect(page.locator('#studentPaperPreviewDialog')).toBeHidden();

  const studentPage = await browser.newPage();
  try {
    await signIn(studentPage, accounts.student, 'student');
    await expect(studentPage.locator('#dashExamList')).toContainText(paperTitle);
    const studentExamResponse = await studentPage.request.get(`${apiBaseURL}/api/exams`);
    expect(studentExamResponse.ok()).toBeTruthy();
    const studentExam = (await studentExamResponse.json()).exams.find(item => item.title === paperTitle);
    expect(studentExam).toBeTruthy();
    expect(studentExam.questionCount).toBe(2);
    expect(studentExam.questions).toBeUndefined();

    await studentPage.locator('#dashExamList .exam-card').filter({ hasText: paperTitle }).getByRole('button', { name: 'Enter exam' }).click();
    await expect(studentPage.locator('#preExamModal')).toBeVisible();
    await studentPage.getByRole('button', { name: 'Next' }).click();
    await studentPage.getByRole('button', { name: 'Next' }).click();
    await studentPage.getByRole('button', { name: 'Next' }).click();
    const startedResponse = studentPage.waitForResponse(response => response.url().includes(`/api/exams/${exam.id}/start`) && response.request().method() === 'POST');
    await studentPage.getByRole('button', { name: 'Start Exam' }).click();
    const startedExam = (await (await startedResponse).json()).exam;
    expect(startedExam.questions[0].correctKeys).toBeUndefined();
    expect(startedExam.questions[1].correctKeys).toBeUndefined();
    await expect(studentPage.locator('.option-item')).toHaveCount(5);
    await studentPage.locator('.option-item').filter({ hasText: 'Fifth' }).click();
    await studentPage.locator('#nextBtn').click();
    await expect(studentPage.locator('.matrix-answer-table thead th')).toHaveCount(4);
    await expect(studentPage.locator('.matrix-answer-table')).toContainText('Investment');
    await studentPage.locator('.matrix-answer-table tbody tr').nth(0).locator('input[type="radio"]').nth(2).check();
    await studentPage.locator('.matrix-answer-table tbody tr').nth(1).locator('input[type="radio"]').nth(0).check();
    await studentPage.locator('#nextBtn').click();
    await studentPage.getByRole('button', { name: 'Confirm & Submit' }).click();
    await expect(studentPage.locator('#submittedModal')).toBeVisible();
  } finally {
    await studentPage.close();
  }
});
