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

function closeQuestionFolderView() {
  qFilter = '';
  renderQuestionBank();
}

function addQuestionsForExam(examId) {
  qFilter = examId;
  renderQuestionBank();
  openQuestionModal(examId);
}

function questionFolderCard(exam) {
  const count = Number(exam.questionCount || exam.questions?.length || 0);
  const duration = exam.timerEnabled === false ? 'No timer' : `${exam.duration} min`;
  return `<article class="question-folder-card" role="button" tabindex="0" aria-label="Open exam folder: ${escapeAttr(exam.title)}" onclick="openQuestionFolder('${exam.id}')" onkeydown="if(event.key==='Enter'||event.key===' '){event.preventDefault();openQuestionFolder('${exam.id}')}">
    <div class="question-folder-card-head">
      <div class="question-folder-card-icon">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
      </div>
      ${statusBadge(exam.status)}
    </div>
    <div class="question-folder-card-title">${escapeHTML(exam.title)}</div>
    <div class="question-folder-card-meta">${escapeHTML(exam.subject)} · ${duration} · ${Number(exam.totalMarks || 100)} marks</div>
    <div class="question-folder-card-stats">
      <span>${count} question${count!==1?'s':''}</span>
      <span>${exam.reviewEnabled ? 'Review open' : 'Review closed'}</span>
    </div>
  </article>`;
}

function renderQuestionBank() {
  populateExamDropdowns();
  const exams = getExams();
  if (qFilter && !exams.some(e=>e.id===qFilter)) qFilter = '';

  const selectedExam = exams.find(e=>e.id===qFilter);
  const filtered = selectedExam ? (selectedExam.questions || []).map(q => ({
    ...q,
    examTitle:selectedExam.title,
    examId:selectedExam.id,
    examStatus:selectedExam.status
  })) : [];

  const folderList = document.getElementById('questionFolderList');
  const folderCount = document.getElementById('qFolderCount');
  const layout = document.getElementById('questionBankLayout');
  const gallery = document.getElementById('questionFolderGallery');
  const tableCard = document.getElementById('questionTableCard');
  const backBtn = document.getElementById('qBackToFoldersBtn');
  if (folderCount) folderCount.textContent = `${exams.length}`;
  if (layout) layout.classList.toggle('folder-open', Boolean(selectedExam));
  if (folderList) {
    folderList.innerHTML = exams.map(e => {
      const active = e.id === qFilter ? 'active' : '';
      return `<button class="question-folder ${active}" onclick="filterQuestions('${e.id}')">
        <span class="question-folder-icon">
          <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
        </span>
        <span class="question-folder-copy">
          <span class="question-folder-title">${e.title}</span>
        <span class="question-folder-meta">${e.subject} · ${Number(e.questionCount || e.questions?.length || 0)} question${Number(e.questionCount || e.questions?.length || 0)!==1?'s':''}</span>
        </span>
        ${statusBadge(e.status)}
      </button>`;
    }).join('') || `<div class="question-folder-empty">
      No exam folders yet.
      <button class="btn btn-primary btn-sm" onclick="showPage('exams',document.querySelectorAll('.nav-item')[1]);openExamModal()">Create exam</button>
    </div>`;
  }
  if (gallery) {
    gallery.style.display = selectedExam ? 'none' : 'grid';
    gallery.innerHTML = exams.length
      ? exams.map(questionFolderCard).join('')
      : `<div class="question-folder-gallery-empty">
        <div class="question-folder-card-icon">
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
        </div>
        <h3>No exam folders yet</h3>
        <p>Create an exam first, then add questions continuously inside that folder.</p>
        <button class="btn btn-primary btn-sm" onclick="showPage('exams',document.querySelectorAll('.nav-item')[1]);openExamModal()">Create Paper</button>
      </div>`;
  }
  if (tableCard) tableCard.style.display = selectedExam ? 'table' : 'none';
  if (backBtn) backBtn.style.display = selectedExam ? 'inline-flex' : 'none';

  const titleEl = document.getElementById('qSelectedExamTitle');
  const metaEl = document.getElementById('qSelectedExamMeta');
  const addBtn = document.getElementById('qBankAddBtn');
  const editExamBtn = document.getElementById('qEditExamBtn');
  const deleteExamBtn = document.getElementById('qDeleteExamBtn');
  const countEl = document.getElementById('qBankCount');
  if (titleEl) titleEl.textContent = selectedExam ? selectedExam.title : 'Exam folders';
  if (metaEl) metaEl.textContent = selectedExam
    ? `${selectedExam.subject} · ${selectedExam.timerEnabled === false ? 'No timer' : `${selectedExam.duration} min`} · ${Number(selectedExam.totalMarks || 100)} marks · pass ${Number(selectedExam.passMarks || 40)} · ${selectedExam.status}`
    : 'Select an examination folder to view and manage its questions.';
  [addBtn, editExamBtn, deleteExamBtn, countEl].forEach(el => {
    if (el) el.style.display = selectedExam ? '' : 'none';
  });
  if (addBtn) addBtn.disabled = !selectedExam;
  if (editExamBtn) editExamBtn.disabled = !selectedExam;
  if (deleteExamBtn) deleteExamBtn.disabled = !selectedExam;
  if (countEl) countEl.textContent = `${filtered.length} question${filtered.length!==1?'s':''}`;

  const tbody = document.getElementById('questionBankRows');
  if (!tbody) return;
  if (!selectedExam) {
    tbody.innerHTML = '<tr><td colspan="7" class="table-empty-lg">Create an exam folder before adding questions.</td></tr>';
    return;
  }
  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="7" class="table-empty-lg">No questions in this exam yet. Click "+ Add Question" to build this paper.</td></tr>';
    return;
  }

  tbody.innerHTML = filtered.map((q,i) => {
    const type = normalizeQuestionType(q.type);
    const typeMeta = questionTypeMeta(type);
    const correctDisplay = correctAnswerSummary(q);
    const optionsDisplay = optionSummary(q);
    return `<tr>
      <td class="mono-muted">${i+1}</td>
      <td class="question-text-cell">
        <div class="question-text-line">${formatQuestionText(q.text)}</div>
        ${q.imageData ? '<div class="question-asset-note">Question image attached</div>' : ''}
        <div class="question-options-line">${optionsDisplay}</div>
      </td>
      <td><span class="badge ${typeMeta.badgeClass}">${typeMeta.label}</span></td>
      <td><span class="badge badge-grey">${Number(q.points || 1)} mark${Number(q.points || 1)!==1?'s':''}</span></td>
      <td>
        <span class="correct-key-pill">${correctDisplay}</span>
        <span class="admin-only-note">admin only</span>
      </td>
      <td class="question-remark-cell">
        ${q.remark
          ? `<span class="question-remark-preview" title="${q.remark}">${q.remark.substr(0,50)}…</span>`
          : '<span class="question-no-remark">No remark</span>'}
        ${q.remarkImageData ? '<span class="question-asset-note">Review image attached</span>' : ''}
        ${q.remarkVideoUrl ? '<span class="question-asset-note">Review video attached</span>' : ''}
      </td>
      <td class="row-actions">
        <button class="btn btn-ghost btn-sm" onclick="openEditQuestion('${q.examId}','${q.id}')">Edit</button>
        <button class="btn btn-ghost btn-sm force-logout-btn" onclick="deleteQuestion('${q.examId}','${q.id}')">Delete</button>
      </td>
    </tr>`;
  }).join('');
}

async function filterQuestions(val) {
  qFilter = val;
  if (val) {
    try {
      await loadExamQuestions(val);
    } catch (error) {
      showToast(error.message || 'Could not load exam questions.', 'error');
    }
  }
  renderQuestionBank();
}

