import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createContext, runInContext } from 'node:vm';

function browserScripts(...paths) {
  const context = createContext({ window: {}, URL });
  for (const path of ['js/shared/portal-format.js', 'js/shared/review-video.js', 'js/shared/browser-storage.js', 'js/student/exam/state.js', ...paths]) {
    runInContext(readFileSync(new URL('../../' + path, import.meta.url), 'utf8'), context);
  }
  context.examState = runInContext('examState', context);
  return context;
}

test('staff profile shows the authenticated account role', () => {
  const ctx = browserScripts('js/admin/profile.js');
  const body = {};
  const modal = { style: {} };
  ctx.document = { getElementById: id => id === 'profileBody' ? body : modal };
  ctx.getExams = () => [];
  ctx.totalSubs = () => 0;
  for (const [roleRaw, label] of [['SUPER_ADMIN', 'Super Admin'], ['ADMIN', 'Admin'], ['TEACHER', 'Teacher']]) {
    ctx.session = { role: 'admin', roleRaw };
    ctx.openProfileModal();
    assert.ok(body.innerHTML.includes(`<span>Role</span><strong>${label}</strong>`));
  }
});

test('folder access prioritizes pending requests and keeps manual approvals pending by default', () => {
  const ctx = browserScripts('js/admin/groups.js', 'js/admin/users/management.js');
  const elements = Object.fromEntries([
    'accessEnrollmentList', 'accessPendingCount', 'accessRefreshRequests', 'accessManualEnrollment', 'accessInviteStatus'
  ].map(id => [id, { dataset: {} }]));
  ctx.document = { getElementById: id => elements[id] };
  ctx.getExamFolders = () => [];
  ctx.renderEnrollmentControl({ id: 'folder', accessMode: 'APPROVAL_REQUIRED', enrollments: [
    { id: 'active', status: 'ACTIVE', user: { name: 'Enrolled student' } },
    { id: 'pending', status: 'PENDING', user: { name: 'Waiting student' } }
  ] });
  assert.equal(elements.accessPendingCount.textContent, '1 pending');
  assert.equal(elements.accessInviteStatus.value, 'PENDING');
  const html = elements.accessEnrollmentList.innerHTML;
  assert.ok(html.indexOf('Waiting student') < html.indexOf('Enrolled student'));
  assert.match(html, /registry-user-avatar[^>]+>WS<\/span>/);
  assert.match(html, /btn-primary[^>]+>Approve</);
  ctx.renderEnrollmentControl({ id: 'folder', accessMode: 'APPROVAL_REQUIRED', enrollments: [] });
  assert.equal(elements.accessPendingCount.hidden, true);
});

test('audit navigation paginates one local calendar day and resets on a date change', async () => {
  const ctx = browserScripts('js/admin/audit.js');
  const elements = Object.fromEntries([
    'page-audit', 'auditDayHeading', 'auditRows', 'auditStatus', 'auditPages', 'auditNewer', 'auditOlder', 'auditNextDay'
  ].map(id => [id, {}]));
  elements.auditDate = {
    value: '2026-03-08',
    get valueAsDate() { return new Date(this.value); }
  };
  const calls = [];
  ctx.getComputedStyle = () => ({ display: 'block' });
  ctx.document = { getElementById: id => elements[id] };
  ctx.window.BrightAPI = { async listAuditLogs(params) {
    calls.push(params);
    return { logs: [{ action: 'USER_LOGIN', actorEmail: '<actor>' }], nextCursor: params.cursor ? null : 'entry-25' };
  } };

  await ctx.renderAudit();
  assert.equal(calls[0].from, new Date(2026, 2, 8).toISOString());
  assert.equal(calls[0].before, new Date(2026, 2, 9).toISOString());
  assert.equal(elements.auditStatus.textContent, 'Showing entries 1–1');
  assert.match(elements.auditRows.innerHTML, /&lt;actor&gt;/);
  await elements.auditOlder.onclick();
  assert.equal(calls[1].cursor, 'entry-25');
  elements.auditDate.value = '2026-03-07';
  await ctx.selectAuditDay();
  assert.equal(calls[2].cursor, null);
  assert.equal(calls[2].before, calls[0].from);

  ctx.window.BrightAPI.listAuditLogs = async () => ({ logs: [{ action: 'USER_LOGIN' }] });
  await ctx.renderAudit();
  assert.match(elements.auditStatus.textContent, /does not support audit date filtering/);
  assert.doesNotMatch(elements.auditRows.innerHTML, /USER_LOGIN/);
});

test('exam option labels and keys are rendered as data', () => {
  const ctx = browserScripts('js/student/exam/runner.js');
  const html = ctx.questionOptionHTML('A & "B"', 'Net sales < costs', false, 'single');
  assert.match(html, /data-option-key="A &amp; &quot;B&quot;"/);
  assert.match(html, /Net sales &lt; costs/);
  assert.doesNotMatch(html, /onclick=/);
});

test('blank table answers use the full cell and have a non-visible accessible name', () => {
  const ctx = browserScripts('js/student/exam/runner.js');
  ctx.examState.answers = { schedule: ['tc:assets:0:1:400'] };
  const html = ctx.questionContentTablesHTML({ id: 'schedule', type: 'table', options: { __contentTables: [{
    id: 'assets', columns: ['Particulars', 'Land & buildings'], rows: [['Additions', '']],
    answerCells: [{ row: 0, column: 1, type: 'number' }]
  }] } });
  assert.match(html, /table-with-answers/);
  assert.match(html, /table-answer-cell"><input[^>]+aria-label="Row 1, Additions, Land &amp; buildings"[^>]+value="400"/);
  assert.doesNotMatch(html, /Number answer for|<label/);
});

test('matrix and scenario identifiers stay in HTML data attributes', () => {
  const ctx = browserScripts('js/student/exam/runner.js');
  const matrix = ctx.matrixQuestionHTML({ id: 'q', options: { rows: [{ id: 'r"', text: 'Row' }], columns: [{ id: "c'", label: 'Column' }] } });
  assert.match(matrix, /data-matrix-row="r&quot;"/);
  assert.match(matrix, /value="c&#39;"/);
  assert.doesNotMatch(matrix, /onchange=/);
  const scenario = ctx.scenarioQuestionHTML({ id: 'q', options: { parts: [{ id: 'p"', prompt: 'Part', responseType: 'WRITTEN' }] } });
  assert.match(scenario, /data-scenario-part="p&quot;"/);
  assert.doesNotMatch(scenario, /oninput=/);
});

test('registry logout keeps the displayed name out of the button handler', async () => {
  const ctx = browserScripts('js/admin/users/registry.js');
  let loggedOut;
  const button = { dataset: { logoutUser: 'student' } };
  const tbody = { innerHTML: '', querySelectorAll: () => [button] };
  Object.assign(ctx, {
    document: { getElementById: id => id === 'studentRows' ? tbody : { value: '', classList: { toggle() {} }, querySelectorAll: () => [] } },
    window: { BrightAPI: { listUsers: async () => ({
      users: [{ id: 'student', name: "Anne O'Neil", status: 'ACTIVE', roleRaw: 'STUDENT' }]
    }) } },
    session: { id: 'staff', roleRaw: 'ADMIN' }, studentSearch: '',
    syncStudentSections() {}, renderRegistrySummary() {}, setRegistryText() {}, userAvatarCell: () => '',
    userProfileSummary: () => ({}), forceLogout: id => { loggedOut = id; }
  });
  await ctx.renderStudents();
  assert.match(tbody.innerHTML, /Anne O&#39;Neil/);
  assert.match(tbody.innerHTML, /data-logout-user="student"/);
  assert.doesNotMatch(tbody.innerHTML, /onclick="forceLogout/);
  button.onclick();
  assert.equal(loggedOut, 'student');
});

test('Grades and Proctoring render student names as text and keep ordinary exam titles', async () => {
  const ctx = browserScripts('js/admin/grades.js', 'js/admin/proctor.js');
  const grades = {};
  const examSelect = { value: 'exam' };
  const proctor = { querySelectorAll: () => [] };
  const name = 'A & B <Study Group>';
  Object.assign(ctx, {
    document: {
      getElementById: id => ({ gradeRows: grades, gradeExamSelect: examSelect, proctorGrid: proctor, 'page-grades': {}, 'page-proctor': {} })[id],
      querySelector: () => null
    },
    getComputedStyle: () => ({ display: 'block' }),
    getExams: () => [{ id: 'exam' }],
    loadExamQuestions: async () => [],
    loadGradeEntries: async () => [{ id: 'attempt', studentName: name }],
    renderScoreChart() {},
    window: { BrightAPI: { getProctorFeed: async () => ({
      attempts: [{ studentName: name, examTitle: 'Income & Costs' }]
    }) } }
  });
  await ctx.renderGrades();
  await ctx.renderProctor();
  for (const pane of [grades, proctor]) {
    assert.match(pane.innerHTML, /A &amp; B &lt;Study Group&gt;/);
  }
  assert.match(proctor.innerHTML, /Income &amp; Costs/);
});

test('the login API sends the entered authenticator code', async () => {
  const ctx = browserScripts();
  let payload;
  Object.assign(ctx, {
    window: {},
    apiAvailable: async () => true,
    apiRequest: async (path, options) => { payload = options.body; return { user: { id: 'staff' } }; },
    normalizeUser: user => user,
    csrfToken: '',
    sessionStorage: { removeItem() {} }
  });
  runInContext(readFileSync(new URL('../../js/api/client.js', import.meta.url), 'utf8'), ctx);
  await ctx.window.BrightAPI.login({ email: 'staff@gmail.com', password: 'fixture', mfaCode: '012345' });
  assert.equal(payload.mfaCode, '012345');
});

test('staff portal data is never written to browser session storage', () => {
  let writes = 0;
  const ctx = browserScripts();
  Object.assign(ctx, {
    document: { addEventListener() {} },
    sessionStorage: { setItem: () => { writes++; }, getItem: () => null }
  });
  runInContext(readFileSync(new URL('../../js/admin/core.js', import.meta.url), 'utf8'), ctx);
  ctx.initSharedData();
  ctx.saveSharedData({ exams: [{ title: 'Staff paper' }] });
  assert.equal(writes, 0);
  assert.equal(ctx.getSharedData().exams[0].title, 'Staff paper');
});

test('student exam and both review views show the follow-up after the table', () => {
  const question = {
    id: 'q',
    type: 'single',
    options: { __contentTables: [
      { columns: ['Amount'], rows: [['100']], followUpText: 'Total < 200?' },
      { caption: '**Second table**', columns: ['**Amount**'], rows: [['**100** normal']], followUpText: '**Next step**' }
    ] }
  };
  const exam = browserScripts('js/student/exam/runner.js');
  Object.assign(exam, { answers: {}, normalizeStudentQuestionType: type => type });
  const student = browserScripts('js/student/review.js');
  const staff = browserScripts('js/admin/attempt-review.js');
  for (const render of [exam.questionContentTablesHTML, student.reviewQuestionContentTablesHTML, staff.questionContentTablesHTML]) {
    const html = render(question);
    assert.match(html, /<strong>Second table<\/strong>/);
    assert.match(html, /<th><strong>Amount<\/strong><\/th>/);
    assert.match(html, /<strong>100<\/strong> normal/);
    assert.match(html, /<strong>Next step<\/strong>/);
    assert.match(html, /<\/table>\s*<\/div>\s*<p class="question-content-table-follow-up">Total &lt; 200\?<\/p>/);
  }
});

test('teacher preview accepts its parent paper and opens review on the last question without submitting', async () => {
  const ctx = browserScripts('js/student/exam/runner.js');
  const frameParent = {};
  let initialize;
  let renders = 0;
  let reviews = 0;
  const elements = new Map();
  Object.assign(ctx, {
    URL, location: { href: 'http://localhost/paper-preview.html' },
    window: {
      parent: frameParent,
      addEventListener: (_, callback) => { initialize = callback; },
      removeEventListener() {}
    },
    document: {
      documentElement: { dataset: {} },
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, { classList: { remove() {}, add() {} }, style: {}, closest: () => ({}), setAttribute() {} });
        return elements.get(id);
      },
      querySelector: () => ({})
    },
    renderQuestion() { renders++; },
    confirmSubmit() { reviews++; }
  });
  runInContext(readFileSync(new URL('../../js/student/exam/paper-preview.js', import.meta.url), 'utf8'), ctx);
  const payload = { type: 'student-paper-preview', title: 'Fixture exam', duration: 90, questions: [{ id: 'q1' }] };
  initialize({ source: {}, origin: 'http://localhost', data: payload });
  initialize({ source: frameParent, origin: 'https://example.invalid', data: payload });
  assert.equal(renders, 0);
  initialize({ source: frameParent, origin: 'http://localhost', data: payload });
  assert.equal(renders, 1);
  assert.equal(elements.get('examRunnerTitle').textContent, 'Fixture exam');
  assert.equal(elements.get('timerDisplay').textContent, '90:00');
  assert.equal(elements.get('examThemeToggle').textContent, 'Dark mode');
  ctx.toggleStudentThemeMode();
  assert.equal(elements.get('examThemeToggle').textContent, 'Light mode');
  ctx.nextQuestion();
  assert.equal(reviews, 1);
  runInContext(readFileSync(new URL('../../js/student/exam/submission.js', import.meta.url), 'utf8'), ctx);
  ctx.doSubmit = () => assert.fail('Preview must not submit.');
  await ctx.finalSubmit();
});

test('Question Bank opens a folder and adds a question to the selected exam', () => {
  const ctx = browserScripts('js/admin/question-bank/list.js');
  const elements = new Map();
  const exam = { id: 'exam-1', title: 'Taxation', folderId: 'folder-1', questions: [] };
  const unfiled = { id: 'exam-2', title: 'Practice', questions: [] };
  let editing;
  Object.assign(ctx, {
    qFilter: '',
    getExams: () => [exam, unfiled],
    getExamFolders: () => [{ id: 'folder-1', name: 'Finance & Tax' }],
    statusBadge: () => '',
    document: { getElementById(id) {
      if (!elements.has(id)) elements.set(id, { style: {}, classList: { toggle() {} } });
      return elements.get(id);
    } },
    openQuestionModal(id) { editing = id; }
  });
  ctx.renderQuestionBank();
  const gallery = elements.get('questionFolderGallery');
  assert.match(gallery.innerHTML, /<button type="button" class="question-folder-card" data-exam-id="exam-1">/);
  const groups = gallery.innerHTML.split('</details>');
  assert.match(groups[0], /Finance &amp; Tax/);
  assert.match(groups[0], /data-exam-id="exam-1"/);
  assert.match(groups[1], /Unfiled/);
  assert.match(groups[1], /data-exam-id="exam-2"/);
  assert.equal(elements.get('qBankAddBtn').style.display, 'none');
  ctx.openQuestionFolder = id => { ctx.qFilter = id; ctx.renderQuestionBank(); };
  gallery.onclick({ target: { closest: () => ({ dataset: { examId: exam.id } }) } });
  assert.equal(elements.get('qBankAddBtn').style.display, '');
  const markup = readFileSync(new URL('../../html-src/admin/pages/question-bank.html', import.meta.url), 'utf8');
  const handler = markup.match(/id="qBankAddBtn"[^>]*onclick="([^"]+)"/)[1];
  runInContext(handler, ctx);
  assert.equal(editing, exam.id);
});

test('Question Bank groups case tasks under one scored case heading', () => {
  const ctx = browserScripts('js/admin/question-bank/question-data.js', 'js/admin/question-bank/list.js');
  const elements = new Map();
  const exam = { id: 'exam', title: 'Exam', questions: [
    { id: 'q1', text: 'First question', points: 1 },
    { id: 'q2', text: 'First task', points: 1.5, options: { __caseId: 'case', __sectionStart: 'B', __caseTitle: 'Asset schedule' } },
    { id: 'q3', text: 'Second task', points: 2, options: { __caseId: 'case' }, remark: '<example>' }
  ] };
  Object.assign(ctx, {
    qFilter: 'exam', getExams: () => [exam], getExamFolders: () => [], statusBadge: () => '',
    document: { getElementById(id) {
      if (!elements.has(id)) elements.set(id, { style: {}, classList: { toggle() {} } });
      return elements.get(id);
    } }
  });
  ctx.renderQuestionBank();
  const html = elements.get('questionBankRows').innerHTML;
  assert.equal(elements.get('qBankCount').textContent, '2 questions');
  assert.match(html, /Section A[\s\S]*Section B[\s\S]*Asset schedule[\s\S]*3\.5[\s\S]*Task 1[\s\S]*Task 2/);
  assert.equal((html.match(/Asset schedule/g) || []).length, 1);
  assert.match(html, /&lt;example&gt;/);
});

test('question editor continues numbering from the selected paper', () => {
  const ctx = browserScripts('js/admin/question-bank/draft-editor.js');
  const list = {};
  const edit = { value: '' };
  const exam = { id: 'exam', questionCount: 4, questions: [{ id: 'first' }, { id: 'second' }] };
  Object.assign(ctx, {
    document: { getElementById: id => ({ questionDraftList: list, qExamAssign: { value: 'exam' }, editQuestionId: edit })[id] },
    getExams: () => [exam],
    questionDraftIds: ['a', 'b'],
    questionDraftTemplate: (_, number) => `Question ${number};`,
    updateCorrectKeyUI() {},
    bindQuestionDraftEnterFlow() {},
    updateQuestionMarksSummary() {}
  });
  ctx.renderQuestionDrafts();
  assert.equal(list.innerHTML, 'Question 5;Question 6;');
  exam.questionCount = 0;
  ctx.renderQuestionDrafts();
  assert.equal(list.innerHTML, 'Question 1;Question 2;');
  ctx.questionDraftIds = ['a'];
  edit.value = 'second';
  ctx.renderQuestionDrafts();
  assert.equal(list.innerHTML, 'Question 2;');
});

test('reopening a table preserves zero and fractional marks', () => {
  const ctx = browserScripts('js/admin/question-bank/question-data.js', 'js/admin/question-bank/editor-templates.js');
  const options = { __contentTables: [{ columns: ['Working', 'Total'], rows: [['', '']], answerCells: [
    { row: 0, column: 0, type: 'number', weight: 0 },
    { row: 0, column: 1, type: 'number', weight: 0.75 }
  ] }] };
  const [table] = ctx.questionContentTables({ options });
  assert.equal(table.answerCells[0].weight, 0);
  assert.equal(table.answerCells[1].weight, 0.75);
  assert.match(ctx.contentTableEditorTemplate('draft', table, 0), /data-weight="0".*data-weight="0.75"/s);
});

test('table editor round-trips blank headings and preserves the saved row count', () => {
  const ctx = browserScripts('js/admin/question-bank/draft-editor.js', 'js/admin/question-bank/question-data.js', 'js/admin/question-bank/editor-templates.js');
  const row = { dataset: {}, querySelectorAll: () => [{ value: 'Revenue' }, { value: '100' }] };
  const card = {
    dataset: { tableId: 'table-1' },
    querySelector: () => null,
    querySelectorAll: selector => ({
      '.content-table-column': [{ value: '' }, { value: 'Amount' }],
      '.content-table-editor tbody tr': [row],
      '.content-table-editor-cell': []
    })[selector]
  };
  ctx.document = { querySelectorAll: () => [card] };
  const options = { __contentTables: ctx.collectContentTablesFromDraft('draft') };
  const [table] = ctx.questionContentTables(options);
  assert.equal(table.columns[0], '');
  assert.equal(table.rows.length, 1);
  const html = ctx.contentTableEditorTemplate('draft', table, 0);
  assert.match(html, /data-column-index="0" value="" aria-label="Heading for column A"/);
  assert.equal((html.match(/data-row-style=/g) || []).length, 1);
});

test('Enter on the final table row does not append a row', () => {
  const ctx = browserScripts('js/admin/question-bank/editor-templates.js');
  const card = { querySelectorAll: () => [{}] };
  const cell = { dataset: { rowIndex: '0', columnIndex: '0' } };
  const target = { matches: () => true, closest: selector => selector === 'td' ? cell : card };
  let intercepted = false;
  ctx.addContentTableRow = () => assert.fail('Only the explicit Add Row control should add a row.');
  ctx.handleContentTableEnter({ target, key: 'Enter', preventDefault() { intercepted = true; } });
  assert.equal(intercepted, true);
});

test('pasted answer lists fill choices in order or by label without partial overwrites', () => {
  const ctx = browserScripts('js/admin/question-bank/editor-templates.js', 'js/admin/question-bank/editor-controls.js');
  const inputs = ['A', 'B', 'C', 'D'].map(optionKey => ({ value: '', closest: () => ({ dataset: { optionKey } }) }));
  const source = { value: 'B. Second\r\nwith wrapped text\r\nA) First\r\nC. Third\r\nD. Fourth' };
  const status = {};
  ctx.document = {
    getElementById: id => id === 'optionPaste_draft' ? source : status,
    querySelectorAll: () => inputs
  };
  ctx.fillQuestionOptions('draft');
  assert.deepEqual(inputs.map(input => input.value), ['First', 'Second with wrapped text', 'Third', 'Fourth']);
  source.value = 'One\nTwo\nThree\nFour';
  ctx.fillQuestionOptions('draft');
  assert.deepEqual(inputs.map(input => input.value), ['One', 'Two', 'Three', 'Four']);
  source.value = 'A. Replacement\nA. Duplicate';
  ctx.fillQuestionOptions('draft');
  assert.equal(inputs[0].value, 'One');
  assert.match(status.textContent, /separate matching choice box/);
});

test('Fill choices creates the fifth choice and preserves the key', () => {
  const ctx = browserScripts('js/admin/question-bank/editor-templates.js', 'js/admin/question-bank/editor-controls.js');
  const inputs = ['A', 'B', 'C', 'D'].map(optionKey => ({ closest: () => ({ dataset: { optionKey } }) }));
  const source = { value: '' };
  const status = {};
  const draft = { options: { __optionLabelStyle: 'roman' }, correctKeys: ['B'] };
  let rendered;
  Object.assign(ctx, {
    questionDraftIds: ['draft'],
    collectQuestionDraftValues: () => [draft],
    renderQuestionDrafts: drafts => { rendered = drafts; },
    document: {
      getElementById: id => ({ optionPaste_draft: source, optionLabelStyle_draft: { value: 'letters' }, optionPasteStatus_draft: status })[id],
      querySelectorAll: () => inputs
    }
  });
  source.value = 'i. One\nii. Two\niii. Three\niv. Four\nv. Five';
  ctx.fillQuestionOptions('draft');
  assert.deepEqual(draft.options, { __optionLabelStyle: 'roman', A: 'One', B: 'Two', C: 'Three', D: 'Four', E: 'Five' });
  assert.deepEqual(rendered[0].correctKeys, ['B']);
  assert.equal(status.textContent, 'Filled 5 answer choices.');
});

test('Bold applies to the whole field without a selection and to selected text otherwise', () => {
  const ctx = browserScripts('js/admin/question-bank/editor-controls.js');
  const field = {
    value: 'First **line**\nSecond line', selectionStart: 0, selectionEnd: 0, maxLength: 100,
    focus() {},
    setRangeText(text, start, end) { this.value = this.value.slice(0, start) + text + this.value.slice(end); },
    setSelectionRange(start, end) { this.selectionStart = start; this.selectionEnd = end; }
  };
  ctx.document = { getElementById: () => field };
  ctx.boldQuestionSelection('draft');
  assert.equal(field.value, '**First line\nSecond line**');
  ctx.boldQuestionSelection('draft');
  assert.equal(field.value, '**First line\nSecond line**');
  field.value = 'Second line';
  field.setSelectionRange(0, 6);
  ctx.boldQuestionSelection('draft');
  assert.equal(field.value, '**Second** line');
});

test('formatted clipboard paste marks bold runs and leaves plain paste to the browser', () => {
  const ctx = browserScripts('js/admin/question-bank/editor-controls.js');
  const text = textContent => ({ nodeType: 3, textContent });
  const node = (tagName, childNodes, fontWeight) => ({ tagName, childNodes, style: { fontWeight } });
  const template = { content: { childNodes: [
    node('P', [node('STRONG', [text('31.')]), text(' Michael manages Gamma Co.')]),
    node('P', [node('STRONG', [text('Which TWO statements apply?')])]),
    node('P', [text('(i) Plain statement')]),
    node('P', [node('SPAN', [text('(ii) Bold by style')], '700')])
  ] } };
  ctx.document = { createElement: () => template };
  ctx.Event = Event;
  let inserted;
  let prevented = false;
  const event = {
    clipboardData: { getData: () => '<p>fixture</p>' },
    currentTarget: { value: '', maxLength: -1, selectionStart: 0, selectionEnd: 0, setRangeText: value => { inserted = value; }, dispatchEvent() {} },
    preventDefault() { prevented = true; }
  };
  ctx.pasteQuestionWithBold(event);
  assert.equal(inserted, '**31.** Michael manages Gamma Co.\n**Which TWO statements apply?**\n(i) Plain statement\n**(ii) Bold by style**');
  assert.equal(prevented, true);
  prevented = false;
  event.clipboardData.getData = () => '';
  ctx.pasteQuestionWithBold(event);
  assert.equal(prevented, false);
});

test('classification preview renders live choices without preselecting the answer key', () => {
  const ctx = browserScripts('js/admin/question-bank/editor-controls.js');
  const preview = {};
  let opened = false;
  ctx.document = { getElementById: () => ({ querySelector: () => preview, showModal() { opened = true; } }) };
  ctx.getDraftQuestionData = () => ({
    options: {
      columns: [{ id: 'c1', label: 'Profitability' }, { id: 'c2', label: 'Efficiency' }],
      rows: [{ id: 'r1', text: 'Asset turnover' }, { id: 'r2', text: 'Net profit margin' }]
    },
    correctKeys: ['r1:c2', 'r2:c1']
  });
  ctx.openMatrixPreview('draft');
  assert.ok(opened);
  assert.match(preview.innerHTML, /<th scope="col">Profitability<\/th>/);
  assert.match(preview.innerHTML, /aria-label="Asset turnover — Efficiency"/);
  assert.equal((preview.innerHTML.match(/name="matrix_draft_r1"/g) || []).length, 2);
  assert.doesNotMatch(preview.innerHTML, /\bchecked\b/);
});

test('choice paste follows the selected label style without changing answer keys', () => {
  const ctx = browserScripts('js/admin/question-bank/editor-templates.js', 'js/admin/question-bank/editor-controls.js', 'js/student/exam/runner.js');
  const inputs = ['A', 'B', 'C', 'D', 'E'].map(optionKey => ({ value: '', closest: () => ({ dataset: { optionKey } }) }));
  const source = { value: 'i. One\nii. Two\n(iii) Three\niv. Four\nv. Five' };
  const style = { value: 'roman' };
  const status = {};
  ctx.document = {
    getElementById: id => ({ optionPaste_draft: source, optionLabelStyle_draft: style, optionPasteStatus_draft: status })[id],
    querySelectorAll: () => inputs
  };
  ctx.fillQuestionOptions('draft');
  assert.deepEqual(inputs.map(input => input.value), ['One', 'Two', 'Three', 'Four', 'Five']);
  source.value = 'ii. Replace\nB. Wrong style';
  ctx.fillQuestionOptions('draft');
  assert.equal(inputs[0].value, 'One');
  assert.match(status.textContent, /consistent label style/);
  style.value = 'letters';
  source.value = 'ii. Recognized';
  ctx.fillQuestionOptions('draft');
  assert.equal(inputs[1].value, 'Recognized');
  source.value = '1. First\n5. Fifth';
  ctx.fillQuestionOptions('draft');
  assert.equal(inputs[0].value, 'First');
  assert.equal(inputs[4].value, 'Fifth');
  const label = ctx.questionOptionLabel('E', { __optionLabelStyle: 'roman' });
  assert.match(ctx.questionOptionHTML('E', 'Five', true, 'single', label), /data-option-key="E"[\s\S]*class="option-key">v</);
});

test('adding a choice preserves the pasted list on the same draft', () => {
  const ctx = browserScripts('js/admin/question-bank/draft-editor.js');
  const pasted = 'i. One\nii. Two\niii. Three\niv. Four\nv. Five';
  const makeField = (value, open) => {
    const details = { open };
    return { value, closest: () => details };
  };
  let field = makeField(pasted, true);
  const list = { set innerHTML(_) { field = makeField('', false); } };
  Object.assign(ctx, {
    document: { getElementById: id => id === 'questionDraftList' ? list : id === 'optionPaste_draft' ? field : null },
    getExams: () => [],
    questionDraftIds: ['draft'],
    questionDraftTemplate: () => '',
    collectQuestionDraftValues: () => [{ options: { A: '', B: '', C: '', D: '' } }],
    contentTableColumnLabel: index => 'ABCDE'[index],
    updateCorrectKeyUI() {},
    bindQuestionDraftEnterFlow() {},
    updateQuestionMarksSummary() {},
    requestAnimationFrame() {}
  });
  ctx.addQuestionOption('draft');
  assert.equal(field.value, pasted);
  assert.equal(field.closest('details').open, true);
});

test('draft navigation keeps one visible question and returns to a draft with a validation error', () => {
  const ctx = browserScripts('js/admin/question-bank/draft-editor.js');
  const elements = Object.fromEntries(
    ['questionCard_first', 'questionCard_second', 'questionDraftJump', 'questionDraftPrevious', 'questionDraftNext'].map(id => [id, {}])
  );
  const body = { scrollTop: 180 };
  Object.assign(ctx, {
    questionDraftIds: ['first', 'second'],
    getExams: () => [],
    document: { getElementById: id => elements[id], querySelector: () => body },
    getDraftQuestionData: id => {
      if (id === 'first') throw new Error('Question 5 needs text.');
      return { text: 'Unfinished draft' };
    }
  });
  ctx.showQuestionDraft('first');
  ctx.stepQuestionDraft(1);
  assert.equal(elements.questionCard_first.hidden, true);
  assert.equal(elements.questionCard_second.hidden, false);
  assert.equal(elements.questionDraftNext.disabled, true);
  assert.equal(body.scrollTop, 0);
  assert.throws(() => ctx.collectQuestionDraftValues(), /Question 5 needs text/);
  assert.equal(elements.questionCard_first.hidden, false);
  assert.equal(elements.questionCard_second.hidden, true);
  assert.equal(elements.questionDraftJump.value, 'first');
});

test('unsaved draft preview sends question content without grading fields', () => {
  const ctx = browserScripts('js/admin/question-bank/draft-editor.js');
  let preview;
  Object.assign(ctx, {
    questionDraftIds: ['draft'],
    document: { getElementById: id => id === 'qExamAssign' ? { value: 'exam' } : null },
    getExams: () => [{ id: 'exam' }],
    getDraftQuestionData: () => ({
      type: 'table',
      text: 'Calculate the total',
      correctKeys: ['secret'],
      remark: 'Teacher solution',
      options: { __contentTables: [{ columns: ['Amount'], rows: [['']], answerCells: [{ row: 0, column: 0, type: 'select', choices: ['10', '20'], answer: '20', weight: 2 }] }] }
    }),
    showStudentPaperPreview: (_, questions) => { preview = questions[0]; }
  });
  ctx.showQuestionDraft('draft');
  ctx.previewActiveQuestionDraft();
  assert.equal(preview.text, 'Calculate the total');
  assert.equal(preview.correctKeys, undefined);
  assert.equal(preview.remark, undefined);
  assert.equal(preview.options.__contentTables[0].answerCells[0].answer, undefined);
});

test('Fill-in table is hidden from the response dropdown and retained for existing questions', () => {
  const ctx = browserScripts('js/admin/question-bank/question-data.js', 'js/admin/question-bank/editor-templates.js', 'js/admin/question-bank/editor-controls.js');
  ctx.questionDraftIds = ['draft'];
  assert.doesNotMatch(ctx.questionDraftTemplate('draft', 1), /<option value="table"/);
  assert.match(ctx.questionDraftTemplate('draft', 1, { type: 'table' }), /<option value="table" hidden selected>/);
});

test('one scenario task shows independent single and multiple choice groups', () => {
  const ctx = browserScripts('js/student/exam/runner.js');
  const question = { id: 'task', options: { parts: [
    { id: 'p1', responseType: 'SINGLE', choices: ['One', 'Two'] },
    { id: 'p2', responseType: 'MULTI', choices: ['Three', 'Four', 'Five'] }
  ] } };
  const html = ctx.scenarioQuestionHTML(question, ['p1:1', 'p2:0,2']);
  assert.match(html, /type="radio" name="scenario_task_p1" value="1" checked/);
  assert.match(html, /type="checkbox" name="scenario_task_p2" value="2" checked/);
  assert.equal((html.match(/ checked/g) || []).length, 3);
  const activeGroup = ctx.scenarioQuestionHTML(question, ['p1:1', 'p2:0,2'], 1);
  assert.doesNotMatch(activeGroup, /scenario_task_p1/);
  assert.match(activeGroup, /Group 2/);
  assert.match(activeGroup, /type="checkbox" name="scenario_task_p2" value="2" checked/);
});

test('section boundaries survive draft collection and follow question order', () => {
  const ctx = browserScripts('js/admin/question-bank/question-data.js', 'js/admin/question-bank/draft-editor.js');
  const fields = { qType_draft: { value: 'written' }, qSection_draft: { value: 'B' }, qText_draft: { value: 'Read the case.' } };
  ctx.document = { getElementById: id => fields[id], querySelectorAll: () => [] };
  const question = ctx.getDraftQuestionData('draft', 0, { allowPartial: true });
  assert.equal(question.options.__sectionStart, 'B');
  const paper = [{}, question, {}, { options: { __sectionStart: 'A' } }];
  assert.deepEqual(paper.map((_, index) => ctx.examSectionAt(paper, index)), ['A', 'B', 'B', 'A']);
  assert.equal(ctx.examSectionAt([{}], 0), '');
  fields.qSection_draft.value = '';
  assert.equal(ctx.getDraftQuestionData('draft', 0, { allowPartial: true }).options.__sectionStart, undefined);
});

test('starting Section B opens a new question with its boundary selected', () => {
  const ctx = browserScripts('js/admin/question-bank/editor-templates.js', 'js/admin/question-bank/actions.js');
  const elements = new Map();
  Object.assign(ctx, {
    getExams: () => [{ id: 'exam' }],
    questionDraftCounter: 35,
    document: { getElementById(id) {
      if (!elements.has(id)) elements.set(id, { style: {} });
      return elements.get(id);
    } },
    populateExamDropdowns: () => {},
    setTimeout: () => {}
  });
  let draft;
  ctx.renderQuestionDrafts = questions => { [draft] = questions; };
  ctx.openQuestionModal('exam', 'B');
  assert.equal(draft.options.__sectionStart, 'B');
  assert.equal(elements.get('qModalTitle').textContent, 'Start Section B');
  assert.equal(elements.get('questionModal').style.display, 'flex');
});

test('section navigator previews a new split and saves only the selected boundary', async () => {
  const ctx = browserScripts('js/admin/question-bank/list.js');
  const questions = [
    { id: 'q1', text: 'First' },
    { id: 'q2', text: 'Second', options: { __sectionStart: 'B' } },
    { id: 'q3', text: 'Third' }
  ];
  let saved;
  let notification;
  let closed = false;
  const elements = {
    questionSectionsDialog: { showModal() {}, close() { closed = true; } },
    questionSectionsForm: { querySelector: () => ({}) },
    questionSectionStart: {},
    questionSectionARange: {},
    questionSectionBRange: {},
    questionSectionsStatus: {},
    questionSectionNext: {}
  };
  Object.assign(ctx, {
    qFilter: 'exam',
    document: { getElementById: id => elements[id] },
    getExams: () => [{ id: 'exam', questions }],
    loadExamQuestions: async () => {},
    renderQuestionBank: () => {},
    showToast: message => { notification = message; }
  });
  ctx.window.BrightAPI = { saveQuestionSections: async (...args) => { saved = args; } };
  ctx.openQuestionSections();
  assert.equal(elements.questionSectionARange.textContent, 'Q1');
  assert.equal(elements.questionSectionBRange.textContent, 'Q2–Q3');
  assert.equal(elements.questionSectionNext.hidden, true);
  elements.questionSectionStart.value = 'q3';
  elements.questionSectionStart.onchange();
  assert.equal(elements.questionSectionARange.textContent, 'Q1–Q2');
  assert.equal(elements.questionSectionBRange.textContent, 'Q3');
  await elements.questionSectionsForm.onsubmit({ preventDefault() {} });
  assert.deepEqual(saved, ['exam', 'q3']);
  assert.equal(closed, true);
  assert.equal(notification, 'Exam sections saved successfully.');

  closed = false;
  ctx.window.BrightAPI.saveQuestionSections = async () => {
    throw Object.assign(new Error('API request failed (404)'), { status: 404 });
  };
  await elements.questionSectionsForm.onsubmit({ preventDefault() {} });
  assert.equal(closed, false);
  assert.match(elements.questionSectionsStatus.textContent, /Restart it with the updated code/);
});

test('case tasks share a navigator entry and keep ordinary question indices', () => {
  const ctx = browserScripts('js/student/exam/runner.js');
  const questions = [
    { id: 'short' },
    { id: 'table', options: { __caseId: 'case', __sectionStart: 'B' } },
    { id: 'grid', options: { __caseId: 'case' } },
    { id: 'choice', options: { __caseId: 'case' } },
    { id: 'next', options: { __caseId: 'other' } }
  ];
  const rows = {};
  Object.assign(ctx, {
    document: { getElementById: () => rows }
  });
  Object.assign(ctx.examState, { exam: { questions }, questionIndex: 2 });
  ctx.renderQuestionNavigatorRows();
  assert.equal((rows.innerHTML.match(/class="q-nav-btn/g) || []).length, 3);
  assert.match(rows.innerHTML, /Question 2, current/);
  assert.match(rows.innerHTML, /Section B/);
  assert.match(rows.innerHTML, /data-action="navigator-question" data-question-index="4"/);
});

test('moving the first case task keeps background and reference tables at the case start', () => {
  const ctx = browserScripts('js/admin/question-bank/draft-editor.js');
  const tasks = [
    { text: 'Fill the table', options: {
      __caseId: 'case', __caseTitle: 'Trial balance', __caseBackground: 'Read the figures.',
      __sectionStart: 'B', __contentTables: [{ id: 'reference' }, { id: 'answers', answerCells: [{ row: 0 }] }]
    } },
    { text: 'Pick a choice', options: { __caseId: 'case' } }
  ];
  let rendered;
  Object.assign(ctx, {
    questionDraftIds: ['first', 'second'],
    document: { getElementById: () => null },
    collectQuestionDraftValues: () => tasks,
    renderQuestionDrafts: values => { rendered = values; }
  });
  ctx.showQuestionDraft('first');
  ctx.moveCaseTask(1);
  assert.equal(rendered[0].text, 'Pick a choice');
  assert.equal(rendered[0].options.__caseTitle, 'Trial balance');
  assert.equal(rendered[0].options.__sectionStart, 'B');
  assert.equal(rendered[0].options.__contentTables[0].id, 'reference');
  assert.equal(rendered[1].options.__caseTitle, undefined);
  assert.equal(rendered[1].options.__contentTables[0].id, 'answers');
});

test('classification editor starts with one statement and retains legacy True/False editing', () => {
  const ctx = browserScripts('js/admin/question-bank/question-data.js', 'js/admin/question-bank/editor-templates.js', 'js/admin/question-bank/editor-controls.js');
  ctx.questionDraftIds = ['draft'];
  const grid = ctx.matrixAnswerTemplate('draft', { options: { __caseId: 'case' } });
  assert.equal(grid, ctx.matrixAnswerTemplate('draft'));
  assert.match(grid, /<table class="matrix-editor-table"/);
  assert.match(grid, /aria-label="Answer column 1"[^>]+value="Yes"/);
  const weighted = ctx.matrixAnswerTemplate('draft', { points: 2, options: {
    rows: [{ id: 'r1', text: 'First', points: 0.5 }, { id: 'r2', text: 'Second', points: 1.5 }]
  } });
  assert.match(weighted, /aria-label="Marks for statement 1" value="0.5"/);
  assert.match(weighted, /aria-label="Marks for statement 2" value="1.5"/);
  assert.equal((grid.match(/class="matrix-row-item"/g) || []).length, 1);
  assert.doesNotMatch(ctx.questionDraftTemplate('draft', 1), /<option value="true_false"/);
  assert.match(ctx.questionDraftTemplate('draft', 1, { type: 'true_false' }), /<option value="true_false" selected>/);
});

test('converting a blank question creates Task 1 without an extra task', () => {
  const ctx = browserScripts('js/admin/question-bank/draft-editor.js');
  const original = { text: '', imageData: '', options: {} };
  let rendered;
  Object.assign(ctx, {
    crypto: { getRandomValues: array => array.fill(5) },
    questionDraftIds: ['draft'],
    collectQuestionDraftValues: () => [original],
    renderQuestionDrafts: values => { rendered = values; },
    document: { getElementById: () => ({ focus() {} }) }
  });
  ctx.startQuestionCase();
  assert.equal(rendered.length, 1);
  assert.equal(rendered[0].options.__caseTitle, '');
  assert.match(rendered[0].options.__caseId, /^[a-f0-9]{32}$/);
});

test('text below tables is available before the first table is added', () => {
  const ctx = browserScripts('js/admin/question-bank/question-data.js', 'js/admin/question-bank/editor-templates.js', 'js/admin/question-bank/draft-editor.js');
  const html = ctx.questionContentTablesTemplate('draft');
  assert.match(html, /Add table<\/button>[\s\S]*id="tablesFollowUp_draft"[\s\S]*<dialog/);
  const fields = { qType_draft: { value: 'written' }, tablesFollowUp_draft: { value: 'Use the figures above.' } };
  ctx.document = { getElementById: id => fields[id], querySelectorAll: () => [] };
  assert.equal(ctx.getDraftQuestionData('draft', 0, { allowPartial: true }).options.__tablesFollowUpText, 'Use the figures above.');
});

test('admin theme survives reload and the subsequent branding update', () => {
  const stored = new Map();
  function loadPage() {
    const document = Object.assign(new EventTarget(), {
      readyState: 'loading',
      documentElement: { dataset: {}, style: { setProperty() {} } },
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => []
    });
    const ctx = browserScripts();
    Object.assign(ctx, {
      document,
      CustomEvent,
      localStorage: {
        getItem: key => stored.get(key),
        setItem: (key, value) => stored.set(key, value)
      }
    });
    for (const path of ['branding.js', 'admin/theme.js']) {
      runInContext(readFileSync(new URL('../../js/' + path, import.meta.url), 'utf8'), ctx);
    }
    return ctx;
  }

  const first = loadPage();
  first.window.Branding.apply({ theme: { mode: 'light' } });
  first.toggleAdminThemeMode();
  const reloaded = loadPage();
  reloaded.window.Branding.apply({ theme: { mode: 'light' } });
  assert.equal(reloaded.document.documentElement.dataset.theme, 'dark');
  reloaded.toggleAdminThemeMode();
  reloaded.window.Branding.apply({ theme: { mode: 'dark' } });
  assert.equal(reloaded.document.documentElement.dataset.theme, 'light');
});

test('the in-exam theme toggle uses the saved student preference', () => {
  const ctx = browserScripts();
  const stored = new Map();
  const toggle = {};
  Object.assign(ctx, {
    localStorage: {
      getItem: key => stored.get(key),
      setItem: (key, value) => stored.set(key, value)
    },
    document: {
      addEventListener() {},
      documentElement: { dataset: {}, style: { setProperty() {} } },
      getElementById: id => id === 'examThemeToggle' ? toggle : null
    }
  });
  runInContext(readFileSync(new URL('../../js/student/core.js', import.meta.url), 'utf8'), ctx);
  ctx.toggleStudentThemeMode();
  assert.equal(toggle.textContent, 'Light mode');
  ctx.document.documentElement.dataset.theme = 'light';
  ctx.applyStudentThemePreference();
  assert.equal(ctx.document.documentElement.dataset.theme, 'dark');
  ctx.toggleStudentThemeMode();
  assert.equal(toggle.textContent, 'Dark mode');
});

test('review navigation updates its fixed controls and resets question scrolling', () => {
  const ctx = browserScripts('js/student/review.js');
  const fields = Object.fromEntries(
    ['reviewBody', 'reviewPrevious', 'reviewNext', 'reviewQuestionCount', 'reviewQuestionProgress']
      .map(id => [id, { style: {} }])
  );
  ctx.document = { getElementById: id => fields[id] };
  ctx.reviewQuestionCardHTML = question => question.text;
  ctx.window.reviewState.questions = [{ text: 'Short prompt' }, { text: 'Long prompt '.repeat(200) }];
  ctx.renderReviewStep();
  assert.equal(fields.reviewPrevious.disabled, true);
  assert.equal(fields.reviewNext.disabled, false);
  fields.reviewBody.scrollTop = 300;
  ctx.nextReviewQuestion();
  assert.equal(fields.reviewBody.scrollTop, 0);
  assert.equal(fields.reviewNext.disabled, true);
  assert.equal(fields.reviewPrevious.disabled, false);
  assert.equal(fields.reviewQuestionCount.textContent, 'Question 2 of 2');
  assert.equal(fields.reviewQuestionProgress.style.width, '100%');
});

test('student grade history distinguishes a zero score from an absence or pending grade', () => {
  const ctx = browserScripts('js/admin/grades.js');
  const exam = { totalMarks: 80, passMarks: 40 };
  assert.equal(ctx.studentExamResultStatus({ exam, status: 'SUBMITTED', score: 0 })[0], 'Fail');
  assert.equal(ctx.studentExamResultStatus({ exam, status: 'AUTO_SUBMITTED', score: 50 })[0], 'Pass');
  assert.equal(ctx.studentExamResultStatus({ exam, status: 'SUBMITTED', score: null })[0], 'Awaiting grade');
  assert.equal(ctx.studentExamResultStatus({ exam, status: 'MISSED' })[0], 'Absent');
  assert.equal(ctx.studentExamResultStatus({ exam, status: 'IN_PROGRESS' })[0], 'In progress');
});

test('exam analytics distinguish absent and ungraded results and count grouped choices', () => {
  const ctx = browserScripts('js/admin/grades.js');
  const fields = Object.fromEntries(['gradeSubmitted', 'gradePassRate', 'gradeAverage', 'gradeAbsent'].map(id => [id, {}]));
  ctx.document = { getElementById: id => fields[id] };
  const exam = { totalMarks: 80, passMarks: 40 };
  ctx.renderGradeMetrics([{ score: 75, exam }, { score: 0, exam }, { score: null, exam }, { status: 'missed' }]);
  assert.deepEqual(Object.values(fields).map(field => field.textContent), [3, '50%', '37.5%', 1]);
  const question = { id: 'q', type: 'scenario', options: { parts: [
    { id: 'p', responseType: 'MULTI', correctChoices: ['0', '2'] },
    { id: 'n', responseType: 'NUMERIC', answer: 0 }
  ] } };
  assert.equal(ctx.isQuestionCorrect({ answers: { q: ['p:2,0', 'n:0'] } }, question), true);
  assert.equal(ctx.isQuestionCorrect({ answers: { q: ['p:0', 'n:0'] } }, question), false);
});

test('grade result rows share review actions and reserve them for submitted attempts', () => {
  const ctx = browserScripts('js/admin/grades.js');
  const exam = { id: 'exam', totalMarks: 100, passMarks: 40 };
  const submitted = ctx.gradeResultCells({
    id: 'attempt', exam, status: 'AUTO_SUBMITTED', score: 0, violationCount: 2,
    submissionHash: '0123456789abcdef123456'
  });
  assert.match(submitted, /0\/100/);
  assert.match(submitted, /badge-amber">2/);
  assert.doesNotMatch(submitted, /0123456789abcdef/);
  assert.match(submitted, /data-exam-id="exam" data-attempt-id="attempt"/);
  assert.doesNotMatch(ctx.gradeResultCells({ exam, id: 'attempt', status: 'IN_PROGRESS' }), /Review/);
  assert.doesNotMatch(ctx.gradeResultCells({ exam, status: 'MISSED' }), /Review/);
});

test('student progress orders graded exams and includes zero scores without plotting absences', () => {
  const ctx = browserScripts('js/admin/grades.js');
  const results = [
    { exam: { title: 'Latest' }, status: 'SUBMITTED', score: 72, submittedAt: '2026-12-11' },
    { exam: { title: 'Absent exam' }, status: 'MISSED', score: null },
    { exam: { title: 'First & earliest' }, status: 'AUTO_SUBMITTED', score: 0, submittedAt: '2026-12-01' },
    { exam: { title: 'Previous', subjectName: 'Accounting' }, status: 'SUBMITTED', score: 65, submittedAt: '2026-12-09' }
  ];
  const html = ctx.gradeStudentProgressHTML(results);
  assert.match(html, /Latest 72% · Previous 65% · Up 7 percentage points/);
  assert.match(html, /points="16\.\d+,100 50,35 83\.\d+,28"/);
  assert.match(html, /First &amp; earliest · .* · 0%/);
  assert.doesNotMatch(html, /Absent exam/);
  assert.match(html, /title="Accounting">Accounting<\/span>/);
  assert.doesNotMatch(ctx.gradeStudentProgressHTML([results[0]]), /Previous/);
  assert.match(ctx.gradeStudentProgressHTML([results[1]]), /No graded exams yet/);
});

test('submission details copy the full hash or select it when clipboard access fails', async () => {
  const ctx = browserScripts('js/admin/attempt-review.js');
  const hash = 'a'.repeat(64);
  let copied;
  let manuallySelected = false;
  ctx.document = { getElementById: () => ({ value: hash, focus() {}, select() { manuallySelected = true; } }) };
  ctx.navigator = { clipboard: { async writeText(value) { copied = value; } } };
  ctx.showToast = () => {};
  await ctx.copyAttemptSubmissionHash();
  assert.equal(copied, hash);
  ctx.navigator = {};
  await ctx.copyAttemptSubmissionHash();
  assert.equal(manuallySelected, true);
});

test('student roll numbers sort numerically and missing values come last', () => {
  const ctx = browserScripts();
  const students = [{ rollNumber: '10' }, { rollNumber: '' }, { rollNumber: '02' }, { rollNumber: '1' }];
  assert.deepEqual(students.sort(ctx.compareStudentRollNumbers).map(item => item.rollNumber), ['1', '02', '10', '']);
});

test('admin profile edits preserve the account role and use the staff profile', () => {
  const ctx = browserScripts('js/api/user-normalizers.js', 'js/api/payloads.js');
  const user = ctx.normalizeManagedUser({
    id: 'admin', role: 'ADMIN',
    studentProfile: { rollNumber: '42' },
    teacherProfile: { department: 'Examinations' }
  });
  assert.equal(user.profile.department, 'Examinations');
  assert.equal(user.profile.rollNumber, '');
  assert.equal(ctx.managedUserPayload({ ...user, role: user.roleRaw }).role, undefined);
  assert.equal(ctx.managedUserPayload({ id: 'teacher', role: 'TEACHER' }).role, 'TEACHER');
});

test('CSV results respect the selected columns and preserve roll order and result values', () => {
  const ctx = browserScripts('js/admin/grades.js');
  const exam = { totalMarks: 60, passMarks: 30 };
  const rows = [
    { studentName: '  =formula()', rollNumber: '2', score: 0, status: 'SUBMITTED', exam },
    { studentName: 'Last, "First"', rollNumber: '10', status: 'MISSED', exam }
  ];
  assert.equal(ctx.gradeResultsCSV(rows, ['name', 'roll', 'marks', 'result']),
    `"Student name","Roll no.","Marks earned","Result"\r\n"'  =formula()","2","0","Fail"\r\n"Last, ""First""","10","","Absent"`);
  assert.equal(ctx.gradeResultsCSV(rows, []), '');
});

test('right-click is silent in exams and review permits developer tools and video focus', () => {
  const ctx = browserScripts('js/student/proctor.js');
  const violations = [];
  ctx.logViolation = reason => violations.push(reason);
  ctx.showPrivacyShield = () => assert.fail('Review focus should not hide the video');
  for (const mode of ['exam', 'review']) {
    runInContext(`proctorActive = true; proctorMode = '${mode}';`, ctx);
    let blocked = false;
    ctx.handleContextMenu({ preventDefault() { blocked = true; } });
    assert.equal(blocked, true);
    assert.equal(violations.length, 0);
    for (const shortcut of [{ key: 'F12' }, { key: 'I', ctrlKey: true, shiftKey: true }, { key: 'i', metaKey: true, altKey: true }]) {
      blocked = false;
      ctx.handleProctorKeydown({ ...shortcut, preventDefault() { blocked = true; }, stopPropagation() {} });
      assert.equal(blocked, mode === 'exam');
    }
    assert.equal(violations.length, mode === 'exam' ? 3 : 0);
    violations.length = 0;
    if (mode === 'review') {
      ctx.handleWindowBlur();
      ctx.handleFullscreenChange();
      ctx.handleVisibility();
      assert.equal(violations.length, 0);
    }
  }
});
