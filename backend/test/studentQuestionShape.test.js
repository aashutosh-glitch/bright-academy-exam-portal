import assert from 'node:assert/strict';
import test from 'node:test';
import { studentQuestionShape } from '../src/utils/studentQuestionShape.js';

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
      answerCells: [{ row: 0, column: 0, type: 'number' }]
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
        columns: ['Particulars', 'Amount'],
        rows: [['Revenue', '']],
        answerCells: [{ row: 0, column: 1, type: 'select', answer: 'Sales', choices: ['Sales', 'Other'], weight: 2, tolerance: 0 }]
      }]
    }
  });

  assert.deepEqual(result.options.__contentTables[0].answerCells, [{ row: 0, column: 1, type: 'select', choices: ['Sales', 'Other'] }]);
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
