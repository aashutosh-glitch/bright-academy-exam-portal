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
  return `<button type="button" class="question-folder-card" data-exam-id="${escapeAttr(exam.id)}">
    <span class="question-folder-card-head">
      <span class="question-folder-card-icon" aria-hidden="true">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
      </span>
      ${statusBadge(exam.status)}
    </span>
    <span class="question-folder-card-title">${escapeHTML(exam.title)}</span>
    <span class="question-folder-card-meta">${escapeHTML(exam.subject)} · ${escapeHTML(duration)} · ${Number(exam.totalMarks || 100)} marks</span>
    <span class="question-folder-card-stats">
      <span>${count} question${count!==1?'s':''}</span>
      <span>${exam.reviewEnabled ? 'Review open' : 'Review closed'}</span>
    </span>
  </button>`;
}

function questionFolderGroups(exams, folders) {
  const groups = new Map(folders.map(folder => [folder.id, { name: folder.name, exams: [] }]));
  const unfiled = { name: 'Unfiled', exams: [] };
  for (const exam of exams) {
    const group = groups.get(exam.folderId || exam.folder?.id) || unfiled;
    group.exams.push(exam);
  }
  if (unfiled.exams.length) groups.set('', unfiled);
  return Array.from(groups.values(), group => {
    const count = group.exams.length;
    return `<details class="question-folder-group" ${count ? 'open' : ''}>
      <summary><strong>${escapeHTML(group.name)}</strong> <span class="muted-note">${count} ${count === 1 ? 'exam' : 'exams'}</span></summary>
      ${count ? `<div class="question-folder-gallery">${group.exams.map(questionFolderCard).join('')}</div>` : '<p class="muted-note">No exams in this folder yet.</p>'}
    </details>`;
  }).join('');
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
    gallery.onclick = event => {
      const card = event.target.closest('.question-folder-card');
      if (card) openQuestionFolder(card.dataset.examId);
    };
    gallery.innerHTML = questionFolderGroups(exams, getExamFolders()) || `<div class="question-folder-gallery-empty">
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
  const sectionBtn = document.getElementById('qBankSectionBtn');
  const previewBtn = document.getElementById('qPreviewExamBtn');
  const editExamBtn = document.getElementById('qEditExamBtn');
  const deleteExamBtn = document.getElementById('qDeleteExamBtn');
  const countEl = document.getElementById('qBankCount');
  if (titleEl) titleEl.textContent = selectedExam ? selectedExam.title : 'Exam folders';
  if (metaEl) metaEl.textContent = selectedExam
    ? `${selectedExam.subject} · ${selectedExam.timerEnabled === false ? 'No timer' : `${selectedExam.duration} min`} · ${Number(selectedExam.totalMarks || 100)} marks · pass ${Number(selectedExam.passMarks || 40)} · ${selectedExam.status}`
    : 'Exams are grouped by folder. Open an exam to manage its questions.';
  [addBtn, sectionBtn, previewBtn, editExamBtn, deleteExamBtn, countEl].forEach(el => {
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

  const groups = examQuestionGroups(filtered);
  tbody.innerHTML = filtered.map((q,i) => {
    const groupIndex = groups.findIndex(group => i <= group.end);
    const group = groups[groupIndex];
    const type = normalizeQuestionType(q.type);
    const typeMeta = questionTypeMeta(type);
    const correctDisplay = correctAnswerSummary(q);
    const optionsDisplay = optionSummary(q);
    return `<tr>
      <td class="mono-muted">${groupIndex + 1}${group.caseId ? `<div>Task ${i - group.start + 1}</div>` : ''}</td>
      <td class="question-text-cell">
        ${q.options?.__sectionStart === 'A' || q.options?.__sectionStart === 'B' ? `<div class="question-asset-note">Starts Section ${q.options.__sectionStart}</div>` : ''}
        ${q.options?.__caseTitle ? `<div class="question-asset-note">Case · ${escapeHTML(q.options.__caseTitle)}</div>` : ''}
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
      <td><div class="row-actions">
        ${!group.caseId || i === group.start ? `<button class="btn btn-ghost btn-sm" onclick="openEditQuestion('${q.examId}','${q.id}')">${group.caseId ? 'Edit case' : 'Edit'}</button>` : ''}
        <button class="btn btn-ghost btn-sm force-logout-btn" onclick="deleteQuestion('${q.examId}','${q.id}')">Delete</button>
      </div></td>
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


function openQuestionSections() {
  const exam = getExams().find(paper => paper.id === qFilter);
  if (!exam) return;
  const questions = exam.questions || [];
  const dialog = document.getElementById('questionSectionsDialog');
  const form = document.getElementById('questionSectionsForm');
  const select = document.getElementById('questionSectionStart');
  const sectionA = document.getElementById('questionSectionARange');
  const sectionB = document.getElementById('questionSectionBRange');
  const status = document.getElementById('questionSectionsStatus');
  const next = document.getElementById('questionSectionNext');
  const save = form.querySelector('[type="submit"]');
  const groups = examQuestionGroups(questions);
  const sectionQuestions = groups.map(group => questions[group.start]);
  const start = sectionQuestions.find(question => question.options?.__sectionStart === 'B');
  select.innerHTML = '<option value="">No Section B</option>' + sectionQuestions.map((question, index) =>
    `<option value="${escapeAttr(question.id)}">Q${index + 1} · ${escapeHTML((question.options?.__caseTitle || question.text || 'Image question').replace(/\*\*/g, '').replace(/\s+/g, ' ').slice(0, 90))}</option>`
  ).join('');
  select.value = start?.id || '';
  const range = (first, last) => first > last ? 'No questions' : first === last ? `Q${first}` : `Q${first}–Q${last}`;
  select.onchange = () => {
    const index = sectionQuestions.findIndex(question => question.id === select.value);
    sectionA.textContent = range(1, index < 0 ? sectionQuestions.length : index);
    sectionB.textContent = index < 0 ? 'No questions' : range(index + 1, sectionQuestions.length);
  };
  select.onchange();
  status.textContent = '';
  next.hidden = Boolean(start);
  next.onclick = () => {
    dialog.close();
    openQuestionModal(exam.id, 'B');
  };
  form.onsubmit = async event => {
    event.preventDefault();
    if (save.disabled) return;
    save.disabled = select.disabled = next.disabled = true;
    status.textContent = 'Saving sections…';
    try {
      await window.BrightAPI.saveQuestionSections(exam.id, select.value || null);
      dialog.close();
      showToast('Exam sections saved successfully.', 'success');
      try {
        await loadExamQuestions(exam.id, { force: true });
        if (qFilter === exam.id) renderQuestionBank();
      } catch {
        showToast('Sections saved. Refresh the Question Bank to see the updated split.', 'error');
      }
    } catch (error) {
      const routeMissing = error.status === 404 && (!error.data?.error?.message || /Route PATCH/i.test(error.data.error.message));
      status.textContent = routeMissing
        ? 'The running backend does not support saving sections. Restart it with the updated code and try again.'
        : error.message || 'Could not save exam sections. Try again.';
    } finally {
      save.disabled = select.disabled = next.disabled = false;
    }
  };
  dialog.showModal();
}

async function openStudentPaperPreview() {
  const exam = getExams().find(paper => paper.id === qFilter);
  if (!exam) return;
  const button = document.getElementById('qPreviewExamBtn');
  const dialog = document.getElementById('studentPaperPreviewDialog');
  button.disabled = true;
  try {
    const { questions } = await window.BrightAPI.listQuestions(exam.id, { studentPreview: true });
    if (qFilter !== exam.id || dialog.open) return;
    if (!questions.length) {
      showToast('Add a question to preview this paper.');
      return;
    }
    showStudentPaperPreview(exam, questions);
  } catch (error) {
    showToast(error.message || 'Could not open the paper preview.', 'error');
  } finally {
    button.disabled = false;
  }
}

function showStudentPaperPreview(exam, questions) {
  const dialog = document.getElementById('studentPaperPreviewDialog');
  if (dialog.open) return;
  const frame = document.createElement('iframe');
  frame.title = 'Student view of the examination paper';
  frame.setAttribute('sandbox', 'allow-scripts');
  frame.addEventListener('load', () => {
    frame.contentWindow.postMessage({
      type: 'student-paper-preview',
      title: exam.title,
      subject: exam.subject,
      theme: document.documentElement.dataset.theme,
      questions
    }, '*');
  }, { once: true });
  frame.src = 'paper-preview.html?v=20261205-visible-table-text';
  dialog.append(frame);
  dialog.addEventListener('close', () => frame.remove(), { once: true });
  dialog.showModal();
}
