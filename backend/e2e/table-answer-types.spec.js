import { test, expect } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { signIn, testState } from './support.js';
import { gradeAttempt } from '../src/services/gradingService.js';
import { studentQuestionShape } from '../src/utils/studentQuestionShape.js';

const apiBaseURL = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:4000';

const offlineGrading = {};
runInNewContext(readFileSync(new URL('../../js/student/grading.js', import.meta.url), 'utf8'), offlineGrading);

test('section rows disable answer setup and normal rows allow dropdown answers', async ({ page }) => {
  const { runId, accounts } = await testState();
  await signIn(page, accounts.admin, 'admin');
  await page.getByRole('button', { name: 'Exams' }).click();
  await page.getByRole('row').filter({ hasText: `${runId} Student workflow` })
    .getByRole('button', { name: 'Add Questions' }).click();
  await expect(page.locator('#questionModal')).toBeVisible();

  const draftId = await page.locator('#questionDraftList .question-draft-card').getAttribute('data-draft-id');
  const draft = page.locator(`.question-draft-card[data-draft-id="${draftId}"]`);
  await draft.getByRole('button', { name: 'Add Table' }).click();
  const tableAnswerMode = draft.locator(`#tableAnswerMode_${draftId}`);
  await expect(tableAnswerMode).toBeVisible();
  await expect(draft.locator(`#useTableAnswers_${draftId}`)).not.toBeChecked();

  const table = page.locator(`#contentTables_${draftId} .content-table-card`);
  const rowStyle = table.locator('.content-table-row-style').first();
  const answerType = table.locator('.content-table-editor-cell').first().locator('[data-editor-answer-type]');
  await rowStyle.selectOption('section');
  await table.locator('.content-table-cell').first().click();
  await expect(answerType).toBeDisabled();
  await expect(table.locator('.content-table-editor-cell.is-selected [data-answer-type-note]')).toBeVisible();

  await rowStyle.selectOption('normal');
  await expect(answerType).toBeEnabled();
  await answerType.selectOption('select');
  await expect(table.locator('.content-table-editor-cell.is-selected .content-table-answer-choices-field')).toBeVisible();
  const dropdownCell = table.locator('.content-table-editor-cell').first();
  await dropdownCell.getByRole('textbox', { name: 'Dropdown choice 1' }).fill('Choice A');
  await dropdownCell.getByRole('button', { name: 'Add choice' }).click();
  await dropdownCell.getByRole('textbox', { name: 'Dropdown choice 2' }).fill('Choice B');
  await dropdownCell.locator('[data-editor-answer-correct]').selectOption('Choice B');
  await table.locator('.content-table-cell').nth(1).click();
  await expect(dropdownCell.locator('[data-cell-answer-preview]')).toBeVisible();
  await expect(dropdownCell.locator('[data-cell-answer-preview] select')).toHaveValue('Choice B');
  await expect(dropdownCell.locator('[data-cell-answer-preview] select option')).toHaveText(['Choose…', 'Choice A', 'Choice B']);
  await expect(dropdownCell.locator('[data-cell-answer-preview] .content-table-answer-choices-preview')).toContainText('Choice A');
  await expect(dropdownCell.locator('[data-cell-answer-preview] .content-table-answer-choices-preview')).toContainText('Choice B');
  await expect(dropdownCell.locator('[data-cell-answer-preview] li.is-correct-answer')).toHaveText('Choice B');
  const numberCell = table.locator('.content-table-editor-cell').nth(1);
  await numberCell.locator('[data-editor-answer-type]').selectOption('number');
  await numberCell.locator('[data-editor-answer-correct]').fill('42');
  await numberCell.locator('[data-editor-answer-tolerance]').fill('0.5');
  await table.locator('.content-table-cell').first().click();
  await expect(numberCell.locator('[data-cell-answer-preview] input[type="number"]')).toHaveValue('42');
  await expect(numberCell.locator('[data-cell-answer-preview]')).toContainText('accepted tolerance ±0.5');
});

test('table answer toggle saves fractional marks and keeps all grading paths in sync', async ({ page }) => {
  const { runId, accounts } = await testState();
  await signIn(page, accounts.admin, 'admin');
  await page.getByRole('button', { name: 'Exams' }).click();
  await page.getByRole('row').filter({ hasText: `${runId} Student workflow` })
    .getByRole('button', { name: 'Add Questions' }).click();
  await expect(page.locator('#questionModal')).toBeVisible();

  const draftId = await page.locator('#questionDraftList .question-draft-card').getAttribute('data-draft-id');
  const draft = page.locator(`.question-draft-card[data-draft-id="${draftId}"]`);
  await draft.getByRole('button', { name: 'Add Table' }).click();
  const table = page.locator(`#contentTables_${draftId} .content-table-card`);
  const toggle = draft.locator(`#useTableAnswers_${draftId}`);
  await expect(draft.locator(`#tableAnswerMode_${draftId}`)).toBeVisible();
  await expect(toggle).not.toBeChecked();
  await table.locator('.content-table-cell').first().click();
  await table.locator('.content-table-editor-cell.is-selected [data-editor-answer-type]').selectOption('number');
  await expect(toggle).toBeChecked();
  await expect(draft.locator('[data-answer-setup-heading]')).toHaveText('Table answers');
  await expect(draft.locator(`#qPoints_${draftId}`).locator('..')).toBeHidden();
  await expect(draft.locator(`#answerOptionsUI_${draftId}`)).toBeHidden();
  await table.locator('.content-table-editor-cell.is-selected [data-editor-answer-correct]').fill('42');
  await table.locator('.content-table-editor-cell.is-selected [data-editor-answer-weight]').fill('0.5');
  await expect(page.locator('#questionMarksAssigned')).toHaveText('0.5 / 100');
  await expect(draft.locator('.table-marks-note')).toBeVisible();
  await draft.locator(`#tableAnswerMode_${draftId} .toggle-switch`).click();
  await expect(toggle).not.toBeChecked();
  await expect(draft.locator(`#answerOptionsUI_${draftId}`)).toBeVisible();
  await expect(draft.locator(`#qPoints_${draftId}`).locator('..')).toBeVisible();
  await draft.locator(`#tableAnswerMode_${draftId} .toggle-switch`).click();
  await expect(toggle).toBeChecked();
  await expect(draft.locator(`#answerOptionsUI_${draftId}`)).toBeHidden();
  const saveResponse = page.waitForResponse(response => response.request().method() === 'POST' && /\/api\/exams\/[^/]+\/questions$/.test(response.url()));
  await page.locator('#saveQuestionBtn').click();
  const savedQuestion = (await (await saveResponse).json()).question;
  expect(savedQuestion.points).toBe(0.5);
  expect(gradeAttempt({ totalMarks: 0.5, questions: [savedQuestion] }, [
    { questionId: savedQuestion.id, selected: [`tc:${savedQuestion.options.__contentTables[0].id}:0:0:42`] }
  ])).toBe(100);
  expect(studentQuestionShape({ ...savedQuestion, points: 1 }).points).toBe(0.5);
  expect(gradeAttempt({ totalMarks: 0.5, questions: [{ ...savedQuestion, points: 1 }] }, [
    { questionId: savedQuestion.id, selected: [`tc:${savedQuestion.options.__contentTables[0].id}:0:0:42`] }
  ])).toBe(100);
  expect(gradeAttempt({ totalMarks: 0.5, questions: [savedQuestion] }, [
    { questionId: savedQuestion.id, selected: [`tc:${savedQuestion.options.__contentTables[0].id}:0:0:41`] }
  ])).toBe(0);
  expect(offlineGrading.gradeSubmission({ totalMarks: 0.5, questions: [savedQuestion] }, {
    [savedQuestion.id]: [`tc:${savedQuestion.options.__contentTables[0].id}:0:0:42`]
  })).toBe(100);
});

test('students can answer dropdown and numeric cells in a saved exam table', async ({ page, browser }) => {
  const { runId, accounts, exam } = await testState();
  await signIn(page, accounts.admin, 'admin');
  await page.getByRole('button', { name: 'Exams' }).click();
  await page.getByRole('row').filter({ hasText: `${runId} Student workflow` })
    .getByRole('button', { name: 'Add Questions' }).click();
  const draftId = await page.locator('#questionDraftList .question-draft-card').getAttribute('data-draft-id');
  const draft = page.locator(`.question-draft-card[data-draft-id="${draftId}"]`);
  await draft.getByRole('button', { name: 'Add Table' }).click();
  const table = page.locator(`#contentTables_${draftId} .content-table-card`);
  const firstCell = table.locator('.content-table-editor-cell').nth(0);
  await table.locator('.content-table-cell').nth(0).fill('Choose an account');
  await firstCell.locator('[data-editor-answer-type]').selectOption('select');
  await firstCell.getByRole('textbox', { name: 'Dropdown choice 1' }).fill('Cash');
  await firstCell.getByRole('button', { name: 'Add choice' }).click();
  await firstCell.getByRole('textbox', { name: 'Dropdown choice 2' }).fill('Receivables');
  await firstCell.locator('[data-editor-answer-correct]').selectOption('Cash');

  const secondCell = table.locator('.content-table-editor-cell').nth(1);
  await table.locator('.content-table-cell').nth(1).fill('Enter the balance');
  await secondCell.locator('[data-editor-answer-type]').selectOption('number');
  await secondCell.locator('[data-editor-answer-correct]').fill('125');
  await secondCell.locator('[data-editor-answer-weight]').fill('0.5');
  const saveResponse = page.waitForResponse(response => response.request().method() === 'POST' && /\/api\/exams\/[^/]+\/questions$/.test(response.url()));
  await page.locator('#saveQuestionBtn').click();
  const savedQuestion = (await (await saveResponse).json()).question;
  expect(savedQuestion.type).toBe('TABLE');
  expect(savedQuestion.options.__contentTables[0].answerCells).toHaveLength(2);

  const studentContext = await browser.newContext();
  try {
    const studentPage = await studentContext.newPage();
    await signIn(studentPage, accounts.tableStudent, 'student');
    await studentPage.setViewportSize({ width: 390, height: 844 });
    await studentPage.locator('#dashExamList .exam-card').filter({ hasText: `${runId} Student workflow` })
      .getByRole('button', { name: 'Enter exam' }).click();
    await expect(studentPage.locator('#preExamModal')).toBeVisible();
    while (await studentPage.getByRole('button', { name: 'Next', exact: true }).isVisible().catch(() => false)) {
      await studentPage.getByRole('button', { name: 'Next', exact: true }).click();
      if (await studentPage.getByRole('button', { name: 'Start Exam', exact: true }).isVisible().catch(() => false)) break;
    }
    const started = studentPage.waitForResponse(response => response.url().includes(`/api/exams/${exam.id}/start`) && response.request().method() === 'POST');
    await studentPage.getByRole('button', { name: 'Start Exam', exact: true }).click();
    const startPayload = await (await started).json();
    const deliveredQuestion = startPayload.exam.questions.find(question => question.id === savedQuestion.id);
    expect(deliveredQuestion.options.__contentTables[0].answerCells).toEqual([
      { row: 0, column: 0, type: 'select', choices: ['Cash', 'Receivables'] },
      { row: 0, column: 1, type: 'number' }
    ]);
    expect(JSON.stringify(deliveredQuestion)).not.toContain('125');
    await expect(studentPage.locator('#examModal')).toBeVisible();
    const tableQuestionIndex = startPayload.exam.questions.findIndex(question => question.id === savedQuestion.id);
    for (let index = 0; index < tableQuestionIndex; index++) {
      await studentPage.getByRole('button', { name: 'Next →' }).click();
    }
    const renderedQuestion = await studentPage.evaluate(() => {
      const question = activeExam.questions[currentQ];
      return {
        type: question.type,
        tableQuestion: normalizeStudentQuestionType(question.type) === 'table',
        answerCells: question.options.__contentTables[0].answerCells,
        html: questionContentTablesHTML(question)
      };
    });
    expect(renderedQuestion.tableQuestion).toBe(true);
    expect(renderedQuestion.html).toContain('table-answer-select');
    const footer = studentPage.locator('.exam-footer');
    await expect(footer.locator('#prevBtn')).toBeVisible();
    await expect(footer.locator('#nextBtn')).toBeVisible();
    await expect(footer.getByRole('button', { name: /Navigator/ })).toBeVisible();
    await expect(footer.locator('#questionFlagBtn')).toBeVisible();
    const footerBottom = await footer.evaluate(element => element.getBoundingClientRect().bottom);
    const viewportHeight = await studentPage.evaluate(() => window.innerHeight);
    expect(Math.abs(footerBottom - viewportHeight)).toBeLessThanOrEqual(2);
    await expect(studentPage.locator('#questionContentTablesWrap select.table-answer-select option')).toHaveText(['Choose…', 'Cash', 'Receivables']);
    await expect(studentPage.locator('#questionContentTablesWrap input.table-answer-number')).toBeVisible();
    await studentPage.locator('#questionContentTablesWrap select.table-answer-select').selectOption('Cash');
    await studentPage.locator('#questionContentTablesWrap input.table-answer-number').fill('125');
    await expect(studentPage.locator('#lastSaved')).not.toHaveText('—');
    const mine = await studentPage.request.get(`${apiBaseURL}/api/attempts/mine`);
    const attempt = (await mine.json()).attempts.find(item => item.examId === exam.id);
    expect(attempt.answers.find(answer => answer.questionId === savedQuestion.id).selected).toEqual([
      `tc:${savedQuestion.options.__contentTables[0].id}:0:0:Cash`,
      `tc:${savedQuestion.options.__contentTables[0].id}:0:1:125`
    ]);
  } finally {
    await studentContext.close();
  }
});
