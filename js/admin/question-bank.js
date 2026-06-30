// ===================== QUESTION BANK =====================
let qFilter = '';

function populateExamDropdowns() {
  const exams = getExams();
  const opts = exams.map(e=>`<option value="${e.id}">${e.title}</option>`).join('');

  const assignEl = document.getElementById('qExamAssign');
  if (assignEl && assignEl.tagName === 'SELECT') assignEl.innerHTML = '<option value="">— Select an exam —</option>'+opts;

  const gradeEl = document.getElementById('gradeExamSelect');
  if (gradeEl) gradeEl.innerHTML = opts;
}

function openQuestionFolder(examId) {
  showPage('questionbank', document.querySelectorAll('.nav-item')[2]);
  filterQuestions(examId);
}

function renderQuestionBank() {
  populateExamDropdowns();
  const exams = getExams();
  if (qFilter && !exams.some(e=>e.id===qFilter)) qFilter = '';
  if (!qFilter && exams.length) qFilter = exams[0].id;

  const selectedExam = exams.find(e=>e.id===qFilter);
  const filtered = selectedExam ? selectedExam.questions.map(q => ({
    ...q,
    examTitle:selectedExam.title,
    examId:selectedExam.id,
    examStatus:selectedExam.status
  })) : [];

  const folderList = document.getElementById('questionFolderList');
  const folderCount = document.getElementById('qFolderCount');
  if (folderCount) folderCount.textContent = `${exams.length}`;
  if (folderList) {
    folderList.innerHTML = exams.map(e => {
      const active = e.id === qFilter ? 'active' : '';
      return `<button class="question-folder ${active}" onclick="filterQuestions('${e.id}')">
        <span class="question-folder-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
        </span>
        <span class="question-folder-copy">
          <span class="question-folder-title">${e.title}</span>
          <span class="question-folder-meta">${e.subject} · ${e.questions.length} question${e.questions.length!==1?'s':''}</span>
        </span>
        ${statusBadge(e.status)}
      </button>`;
    }).join('') || `<div class="question-folder-empty">
      No exam folders yet.
      <button class="btn btn-primary btn-sm" onclick="showPage('exams',document.querySelectorAll('.nav-item')[1]);openExamModal()">Create exam</button>
    </div>`;
  }

  const titleEl = document.getElementById('qSelectedExamTitle');
  const metaEl = document.getElementById('qSelectedExamMeta');
  const addBtn = document.getElementById('qBankAddBtn');
  const editExamBtn = document.getElementById('qEditExamBtn');
  const deleteExamBtn = document.getElementById('qDeleteExamBtn');
  const countEl = document.getElementById('qBankCount');
  if (titleEl) titleEl.textContent = selectedExam ? selectedExam.title : 'Select an exam folder';
  if (metaEl) metaEl.textContent = selectedExam
    ? `${selectedExam.subject} · ${selectedExam.duration} min · ${selectedExam.status}`
    : 'Create an exam first, then questions can be added inside its folder.';
  if (addBtn) addBtn.disabled = !selectedExam;
  if (editExamBtn) editExamBtn.disabled = !selectedExam;
  if (deleteExamBtn) deleteExamBtn.disabled = !selectedExam;
  if (countEl) countEl.textContent = `${filtered.length} question${filtered.length!==1?'s':''}`;

  const tbody = document.getElementById('questionBankRows');
  if (!tbody) return;
  if (!selectedExam) {
    tbody.innerHTML = '<tr><td colspan="6" class="table-empty-lg">Create an exam folder before adding questions.</td></tr>';
    return;
  }
  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="table-empty-lg">No questions in this exam yet. Click "+ Add Question" to build this paper.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((q,i) => {
    const correctDisplay = q.correctKeys.join(', ');
    return `<tr>
      <td class="mono-muted">${i+1}</td>
      <td class="question-text-cell">
        <div class="question-text-line">${q.text}</div>
        <div class="question-options-line">${Object.entries(q.options).map(([k,v])=>`${k}: ${v}`).join(' · ')}</div>
      </td>
      <td><span class="badge ${q.type==='multi'?'badge-blue':'badge-grey'}">${q.type==='multi'?'Multi':'Single'}</span></td>
      <td>
        <span class="correct-key-pill">${correctDisplay}</span>
        <span class="admin-only-note">admin only</span>
      </td>
      <td class="question-remark-cell">
        ${q.remark
          ? `<span class="question-remark-preview" title="${q.remark}">${q.remark.substr(0,50)}…</span>`
          : '<span class="question-no-remark">No remark</span>'}
      </td>
      <td class="row-actions">
        <button class="btn btn-ghost btn-sm" onclick="openEditQuestion('${q.examId}','${q.id}')">Edit</button>
        <button class="btn btn-ghost btn-sm force-logout-btn" onclick="deleteQuestion('${q.examId}','${q.id}')">Delete</button>
      </td>
    </tr>`;
  }).join('');
}

function filterQuestions(val) {
  qFilter = val;
  renderQuestionBank();
}

function updateCorrectKeyUI() {
  const type = document.getElementById('qType').value;
  document.getElementById('singleKeyUI').style.display = type==='single'?'block':'none';
  document.getElementById('multiKeyUI').style.display  = type==='multi' ?'block':'none';
}

function openQuestionModal(preselectedExamId) {
  const examId = preselectedExamId || qFilter;
  const exam = getExams().find(e=>e.id===examId);
  if (!exam) { showToast('Open an exam folder before adding a question.','error'); return; }
  document.getElementById('qModalTitle').textContent = 'Add Question';
  document.getElementById('editQuestionId').value = '';
  document.getElementById('qText').value = '';
  document.getElementById('qRemark').value = '';
  document.getElementById('qType').value = 'single';
  ['A','B','C','D'].forEach(k => {
    document.getElementById('opt_'+k).value='';
    const ck = document.getElementById('ck_'+k);
    if (ck) ck.checked = false;
  });
  document.getElementById('correctKeySingle').value = 'A';
  populateExamDropdowns();
  document.getElementById('qExamAssign').value = examId;
  document.getElementById('qExamContext').innerHTML = `<strong>${exam.title}</strong><span>${exam.subject} · ${exam.status}</span>`;
  updateCorrectKeyUI();
  document.getElementById('questionModal').style.display = 'flex';
  setTimeout(()=>focusField('qText'), 50);
}

function openEditQuestion(examId, qId) {
  const exam = getExams().find(e=>e.id===examId);
  if (!exam) return;
  const q = exam.questions.find(q=>q.id===qId);
  if (!q) return;

  document.getElementById('qModalTitle').textContent = 'Edit Question';
  document.getElementById('editQuestionId').value = qId;
  document.getElementById('qText').value = q.text;
  document.getElementById('qRemark').value = q.remark||'';
  document.getElementById('qType').value = q.type;
  ['A','B','C','D'].forEach(k => { document.getElementById('opt_'+k).value = q.options[k]||''; });

  populateExamDropdowns();
  document.getElementById('qExamAssign').value = examId;
  document.getElementById('qExamContext').innerHTML = `<strong>${exam.title}</strong><span>${exam.subject} · ${exam.status}</span>`;

  if (q.type==='single') {
    document.getElementById('correctKeySingle').value = q.correctKeys[0]||'A';
  } else {
    ['A','B','C','D'].forEach(k => {
      document.getElementById('ck_'+k).checked = q.correctKeys.includes(k);
    });
  }
  updateCorrectKeyUI();
  document.getElementById('questionModal').style.display = 'flex';
  setTimeout(()=>focusField('qText'), 50);
}

async function saveQuestion() {
  const examId  = document.getElementById('qExamAssign').value;
  const text    = document.getElementById('qText').value.trim();
  const remark  = document.getElementById('qRemark').value.trim();
  const type    = document.getElementById('qType').value;
  const optA    = document.getElementById('opt_A').value.trim();
  const optB    = document.getElementById('opt_B').value.trim();
  const optC    = document.getElementById('opt_C').value.trim();
  const optD    = document.getElementById('opt_D').value.trim();
  const editId  = document.getElementById('editQuestionId').value;

  if (!examId)         { showToast('Please select an exam.','error'); return; }
  if (!text)           { showToast('Please enter question text.','error'); return; }
  if (!optA||!optB||!optC||!optD) { showToast('Please fill in all four options.','error'); return; }

  let correctKeys = [];
  if (type==='single') {
    correctKeys = [document.getElementById('correctKeySingle').value];
  } else {
    ['A','B','C','D'].forEach(k => { if(document.getElementById('ck_'+k).checked) correctKeys.push(k); });
    if (correctKeys.length < 2) { showToast('Select at least 2 correct answers for a multi-answer question.','error'); return; }
  }

  const exam = getExams().find(e=>e.id===examId);
  if (!exam) { showToast('Exam not found.','error'); return; }

  const qData = { text, type, options:{A:optA,B:optB,C:optC,D:optD}, correctKeys, remark };

  try {
    const result = await window.BrightAPI.saveQuestion({ examId, questionId: editId, question: qData });
    const savedQuestion = upsertQuestionLocal(examId, result.question);
    addAuditEntry(editId ? 'QUESTION_UPDATED' : 'QUESTION_CREATED', savedQuestion.id);
    showToast(editId ? 'Question updated.' : 'Question added to "'+exam.title+'"', 'success');
    closeModal('questionModal');
    qFilter = examId;
    refreshAll();
  } catch(e) {
    showToast(e.message || 'Could not save question.', 'error');
  }
}

async function deleteQuestion(examId, qId) {
  const data = getData();
  const exam = data.exams.find(e=>e.id===examId);
  if (!exam) return;
  const question = exam.questions.find(q=>q.id===qId);
  if (!question) return;
  const warning = [
    'Delete this question?',
    '',
    question.text,
    exam.status === 'published' ? 'This exam is published, so the question will be removed from the live paper.' : '',
    'This cannot be undone.'
  ].filter(Boolean).join('\n');
  if (!confirm(warning)) return;
  try {
    await window.BrightAPI.deleteQuestion(qId, examId);
    exam.questions = exam.questions.filter(q=>q.id!==qId);
    saveSharedData(data);
    addAuditEntry('QUESTION_DELETED', qId);
    showToast('Question deleted.','success');
    refreshAll();
  } catch(e) {
    showToast(e.message || 'Could not delete question.', 'error');
  }
}
