import { z } from 'zod/v3';
import { badRequest } from '../utils/errors.js';

export const answerSaveSchema = z.object({
  answers: z.array(z.object({
    questionId: z.string(),
    selected: z.array(z.string().max(8000)).max(100)
  })).min(1)
});

export function validateAttemptAnswers(questions, answers) {
  const questionById = new Map(questions.map(question => [question.id, question]));
  for (const answer of answers) {
    const question = questionById.get(answer.questionId);
    if (!question) throw badRequest('Question does not belong to this attempt');

    const uniqueSelected = new Set(answer.selected);
    if (uniqueSelected.size !== answer.selected.length) throw badRequest('Duplicate option selected');
    if (question.type === 'WRITTEN') {
      if (answer.selected.length > 1) throw badRequest('Written-answer questions accept one response');
      continue;
    }

    if (question.type === 'NUMERIC') {
      if (answer.selected.length > 1) throw badRequest('Numeric questions accept one response');
      if (answer.selected[0] && Number.isNaN(Number(answer.selected[0]))) throw badRequest('Numeric response must be a number');
      continue;
    }

    if (question.type === 'MATRIX') {
      const rows = Array.isArray(question.options?.rows) ? question.options.rows : [];
      const columns = Array.isArray(question.options?.columns) ? question.options.columns : [];
      const valid = new Set();
      rows.forEach(row => columns.forEach(column => valid.add(`${row.id}:${column.id}`)));
      const invalid = answer.selected.filter(key => !valid.has(key));
      if (invalid.length) throw badRequest(`Matrix response not found: ${invalid.join(', ')}`);
      continue;
    }

    if (question.type === 'SCENARIO') {
      const parts = Array.isArray(question.options?.parts) ? question.options.parts : [];
      const byId = new Map(parts.map(part => [part.id, part]));
      const seen = new Set();
      answer.selected.forEach(value => {
        const [partId, ...rest] = String(value).split(':');
        const part = byId.get(partId);
        if (!part || seen.has(partId)) throw badRequest('Invalid or duplicate scenario response part');
        seen.add(partId);
        if (['SINGLE', 'MULTI'].includes(part.responseType)) {
          const keys = rest.join(':').split(',');
          if ((part.responseType === 'SINGLE' && keys.length !== 1) || new Set(keys).size !== keys.length
            || keys.some(key => !/^(0|[1-9]\d*)$/.test(key) || Number(key) >= part.choices.length)) throw badRequest('Invalid scenario choice');
        }
      });
      continue;
    }

    if (question.type === 'TABLE') {
      const cells = (question.options?.__contentTables || []).flatMap(table => (table.answerCells || []).map(cell => ({ ...cell, tableId: table.id })));
      const cellMap = new Map(cells.map(cell => [`tc:${cell.tableId}:${cell.row}:${cell.column}`, cell]));
      const answeredCells = new Set();
      answer.selected.forEach(value => {
        const [prefix, tableId, row, column, ...rest] = String(value).split(':');
        const key = `${prefix}:${tableId}:${row}:${column}`;
        const cell = cellMap.get(key);
        const response = rest.join(':');
        if (prefix !== 'tc' || !cell || !response) throw badRequest('Table answer cell not found');
        if (answeredCells.has(key)) throw badRequest('Table answer cell was submitted more than once');
        answeredCells.add(key);
        if (cell.type === 'select' && !cell.choices?.includes(response)) throw badRequest('Table dropdown answer is invalid');
        if (cell.type === 'number' && !Number.isFinite(Number(response))) throw badRequest('Table response must be a number');
      });
      continue;
    }

    if ((question.type === 'SINGLE' || question.type === 'TRUE_FALSE') && answer.selected.length > 1) {
      throw badRequest('Single-answer questions accept only one option');
    }

    const optionKeys = new Set(Object.keys(question.options || {}).filter(key => !key.startsWith('__')));
    const invalidKeys = answer.selected.filter(key => !optionKeys.has(key));
    if (invalidKeys.length) throw badRequest(`Selected option not found: ${invalidKeys.join(', ')}`);
  }
}
