import assert from 'node:assert/strict';
import test from 'node:test';
import { studentQuestionShape } from '../src/exam/studentQuestionShape.js';

const baseQuestion = {
  id: 'question-1',
  text: 'Question text',
  points: 1,
  sortOrder: 0,
  correctKeys: ['SECRET'],
  remark: 'Hidden explanation'
};

test('removes numeric answer data while preserving public table content', () => {
  const result = studentQuestionShape({
    ...baseQuestion,
    type: 'NUMERIC',
    options: {
      answer: '42',
      tolerance: 0.5,
      __contentTables: [{
        columns: ['Particulars'],
        rows: [['Revenue']],
        answerCells: [{ row: 0, column: 0, type: 'number', answer: '42', tolerance: 0.5, weight: 1 }]
      }]
    }
  });

  assert.deepEqual(result.options, {
    __contentTables: [{
      columns: ['Particulars'],
      rows: [['Revenue']],
      answerCells: [{ row: 0, column: 0, type: 'number', weight: 1 }]
    }]
  });
  assert.equal('correctKeys' in result, false);
  assert.equal('remark' in result, false);
});

test('removes scenario answers and tolerances but keeps answer prompts', () => {
  const result = studentQuestionShape({
    ...baseQuestion,
    type: 'SCENARIO',
    options: { parts: [{ id: 'part-1', prompt: 'Calculate profit', responseType: 'NUMERIC', points: 2, answer: '900', tolerance: 1 }] }
  });

  assert.deepEqual(result.options.parts, [{ id: 'part-1', prompt: 'Calculate profit', responseType: 'NUMERIC', points: 2 }]);
});

test('removes table answer keys, marks, and tolerances while preserving choices', () => {
  const result = studentQuestionShape({
    ...baseQuestion,
    type: 'TABLE',
    options: {
      __contentTables: [{
        id: 'table-1',
        followUpText: 'Calculate the total.',
        columns: ['Particulars', 'Amount'],
        rows: [['Revenue', '']],
        answerCells: [{ row: 0, column: 1, type: 'select', answer: 'Sales', choices: ['Sales', 'Other'], weight: 2, tolerance: 0 }]
      }]
    }
  });

  assert.equal(result.options.__contentTables[0].followUpText, 'Calculate the total.');
  assert.deepEqual(result.options.__contentTables[0].answerCells, [{ row: 0, column: 1, type: 'select', weight: 2, choices: ['Sales', 'Other'] }]);
});

test('preserves ordinary answer choices', () => {
  const result = studentQuestionShape({
    ...baseQuestion,
    type: 'SINGLE',
    options: { A: 'First option', B: 'Second option', answer: 'SECRET', correctKeys: ['SECRET'] }
  });

  assert.deepEqual(result.options, { A: 'First option', B: 'Second option' });
});

test('preserves matrix labels without exposing row or column metadata', () => {
  const result = studentQuestionShape({
    ...baseQuestion,
    type: 'MATRIX',
    options: {
      rows: [{ id: 'row-1', text: 'Proposal', correctAnswer: 'column-1' }],
      columns: [{ id: 'column-1', label: 'Yes', answer: true }]
    }
  });

  assert.deepEqual(result.options, {
    rows: [{ id: 'row-1', text: 'Proposal' }],
    columns: [{ id: 'column-1', label: 'Yes' }]
  });
});

test('includes the image follow-up even without an editable table', () => {
  const result = studentQuestionShape({
    ...baseQuestion,
    type: 'SINGLE',
    imageData: 'data:image/png;base64,AA==',
    options: { A: 'Yes', B: 'No', __imageFollowUpText: '**Read the figures above.**' }
  });
  assert.deepEqual(result.options, { A: 'Yes', B: 'No', __imageFollowUpText: '**Read the figures above.**' });
});

test('student choices preserve the Roman display style and hide correct keys', () => {
  const result = studentQuestionShape({
    ...baseQuestion,
    type: 'SINGLE',
    options: { A: 'One', B: 'Two', __optionLabelStyle: 'roman' },
    correctKeys: ['B']
  });
  assert.deepEqual(result.options, { A: 'One', B: 'Two', __optionLabelStyle: 'roman' });
  assert.equal(result.correctKeys, undefined);
});

test('student paper keeps a valid section boundary on a scenario', () => {
  const question = { ...baseQuestion, type: 'SCENARIO', options: { __sectionStart: 'B', parts: [] } };
  assert.equal(studentQuestionShape(question).options.__sectionStart, 'B');
  question.options.__sectionStart = 'invalid';
  assert.equal(studentQuestionShape(question).options.__sectionStart, undefined);
});

test('case metadata is public and fill-in task answer keys stay private', () => {
  const question = {
    ...baseQuestion,
    type: 'TABLE',
    options: {
      __caseId: 'case-id', __caseTitle: 'Trial balance', __caseBackground: 'Use the reference figures.',
      __caseImage: 'data:image/png;base64,iVBORw0KGgo=', __caseImageFollowUp: 'Amounts in thousands.',
      __contentTables: [{ id: 'task', columns: ['Amount'], rows: [['']], answerCells: [{ row: 0, column: 0, type: 'number', answer: '42', weight: 4.5 }] }]
    }
  };
  const result = studentQuestionShape(question);
  assert.equal(result.options.__caseTitle, 'Trial balance');
  assert.equal(result.options.__caseBackground, 'Use the reference figures.');
  assert.equal(result.options.__caseImage, question.options.__caseImage);
  assert.equal(result.options.__caseImageFollowUp, 'Amounts in thousands.');
  assert.equal(result.points, 4.5);
  assert.equal(result.options.__contentTables[0].answerCells[0].answer, undefined);
  assert.equal(result.options.__contentTables[0].answerCells[0].weight, 4.5);
});

test('publishes grouped options without their correct selections', () => {
  const question = studentQuestionShape({ ...baseQuestion, type: 'SCENARIO', options: { parts: [
    { id: 'p1', responseType: 'MULTI', points: 2, choices: ['A', 'B', 'C'], correctChoices: ['0', '1'] }
  ] } });
  assert.deepEqual(question.options.parts[0].choices, ['A', 'B', 'C']);
  assert.equal(question.options.parts[0].correctChoices, undefined);
});
