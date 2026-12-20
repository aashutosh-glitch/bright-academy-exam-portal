import { questionPoints } from '../utils/questionPoints.js';

const privateOptionKeys = new Set([
  'answer', 'tolerance', 'correctanswer', 'correctanswers', 'correctoption', 'correctoptions',
  'correctkeys', 'correctchoices', 'explanation', 'remark', 'remarkimagedata', 'remarkvideourl'
]);

function stripPrivateOptionFields(value) {
  if (Array.isArray(value)) return value.map(stripPrivateOptionFields);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value)
    .filter(([key]) => !privateOptionKeys.has(key.toLowerCase()))
    .map(([key, item]) => [key, stripPrivateOptionFields(item)]));
}

export function studentQuestionShape(question) {
  const source = question.options || {};
  const options = {};
  if (typeof source.__caseId === 'string') options.__caseId = source.__caseId;
  if (options.__caseId && typeof source.__caseTitle === 'string') {
    options.__caseTitle = source.__caseTitle;
    if (typeof source.__caseBackground === 'string') options.__caseBackground = source.__caseBackground;
    if (typeof source.__caseImage === 'string' && /^data:image\/(png|jpe?g|webp);base64,/i.test(source.__caseImage)) options.__caseImage = source.__caseImage;
    if (typeof source.__caseImageFollowUp === 'string') options.__caseImageFollowUp = source.__caseImageFollowUp;
  }
  if (source.__sectionStart === 'A' || source.__sectionStart === 'B') options.__sectionStart = source.__sectionStart;
  if (typeof source.__tablesFollowUpText === 'string' && source.__tablesFollowUpText.trim()) {
    options.__tablesFollowUpText = source.__tablesFollowUpText;
  }
  if (typeof source.__imageFollowUpText === 'string' && source.__imageFollowUpText.trim()) {
    options.__imageFollowUpText = source.__imageFollowUpText;
  }

  if (['SINGLE', 'MULTI', 'TRUE_FALSE'].includes(question.type)) {
    if (question.type !== 'TRUE_FALSE' && source.__optionLabelStyle === 'roman') options.__optionLabelStyle = 'roman';
    for (const [key, value] of Object.entries(source)) {
      if (!key.startsWith('__') && !privateOptionKeys.has(key.toLowerCase()) &&
          ['string', 'number', 'boolean'].includes(typeof value)) options[key] = value;
    }
  } else if (question.type === 'MATRIX') {
    options.rows = (Array.isArray(source.rows) ? source.rows : []).map(({ id, text }) => ({ id, text }));
    options.columns = (Array.isArray(source.columns) ? source.columns : []).map(({ id, label }) => ({ id, label }));
  } else if (question.type === 'SCENARIO') {
    options.parts = (Array.isArray(source.parts) ? source.parts : []).map(({ id, prompt, responseType, points, choices }) => ({ id, prompt, responseType, points, ...(Array.isArray(choices) ? { choices } : {}) }));
  }

  if (Array.isArray(source.__contentTables)) {
    options.__contentTables = source.__contentTables.map(table => ({
      ...(typeof table.reference === 'boolean' ? { reference: table.reference } : {}),
      columns: table.columns,
      rows: table.rows,
      ...(table.id !== undefined ? { id: table.id } : {}),
      ...(typeof table.followUpText === 'string' && table.followUpText.trim() ? { followUpText: table.followUpText } : {}),
      ...(table.caption !== undefined ? { caption: table.caption } : {}),
      ...(table.rowStyles !== undefined ? { rowStyles: table.rowStyles } : {}),
      ...(table.cellStyles !== undefined ? { cellStyles: table.cellStyles } : {}),
      answerCells: (Array.isArray(table.answerCells) ? table.answerCells : []).map(({ row, column, type, choices, weight }) => ({
        row,
        column,
        type,
        ...(weight !== undefined ? { weight } : {}),
        ...(Array.isArray(choices) ? { choices } : {})
      }))
    }));
  }

  return {
    id: question.id,
    type: question.type,
    text: question.text,
    options: stripPrivateOptionFields(options),
    points: questionPoints(question),
    sortOrder: question.sortOrder,
    imageData: question.imageData
  };
}
