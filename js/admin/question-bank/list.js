function populateExamDropdowns() {
  const exams = getExams();
  const opts = exams.map(e=>`<option value="${escapeAttr(e.id)}">${escapeHTML(e.title)}</option>`).join('');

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

async function addQuestionsForExam(examId) {
  qFilter = examId;
  try {
    await loadExamQuestions(examId);
  } catch (error) {
    showToast(error.message || 'Could not load exam questions.', 'error');
    return;
  }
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
          <span class="question-folder-title">${escapeHTML(e.title)}</span>
        <span class="question-folder-meta">${escapeHTML(e.subject)} · ${Number(e.questionCount || e.questions?.length || 0)} question${Number(e.questionCount || e.questions?.length || 0)!==1?'s':''}</span>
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
    tbody.innerHTML = '<tr><td colspan="4" class="table-empty-lg">Create an exam folder before adding questions.</td></tr>';
    return;
  }
  if (!filtered.length) {
    tbody.innerHTML = '<tr><td colspan="4" class="table-empty-lg">No questions in this exam yet. Click "+ Add Question" to build this paper.</td></tr>';
    return;
  }

  const groups = examQuestionGroups(filtered);
  if (countEl) countEl.textContent = `${groups.length} question${groups.length === 1 ? '' : 's'}`;
  let currentSection;
  tbody.innerHTML = groups.map((group, index) => {
    const questions = filtered.slice(group.start, group.end + 1);
    const first = questions[0];
    const explicitSection = first.options?.__sectionStart;
    const section = explicitSection === 'A' || explicitSection === 'B' ? explicitSection : currentSection || examSectionAt(filtered, group.start);
    let heading = '';
    if (index === 0 || section !== currentSection) {
      const next = groups.slice(index + 1).findIndex(item => ['A', 'B'].includes(filtered[item.start].options?.__sectionStart) && filtered[item.start].options.__sectionStart !== section);
      const count = next < 0 ? groups.length - index : next + 1;
      heading = `<tr class="question-section-row"><th colspan="4">${section ? `Section ${section}` : 'Questions'} <span>${count} question${count === 1 ? '' : 's'}</span></th></tr>`;
    }
    currentSection = section;
    if (group.caseId) {
      const marks = Number(questions.reduce((sum, question) => sum + Number(question.points ?? 1), 0).toFixed(2));
      heading += `<tr class="question-case-row">
        <th scope="row">Q${index + 1}</th>
        <td><strong>${formatQuestionText(first.options?.__caseTitle || 'Case question')}</strong><div class="question-row-meta">${questions.length} task${questions.length === 1 ? '' : 's'}</div></td>
        <td class="question-row-marks">${marks}</td>
        <td><button class="btn btn-outline btn-sm" onclick="openEditQuestion('${escapeAttr(first.examId)}','${escapeAttr(first.id)}')">Edit case</button></td>
      </tr>`;
    }
    return heading + questions.map((question, taskIndex) => questionBankRow(question, index + 1, group.caseId ? taskIndex + 1 : null)).join('');
  }).join('');
}

function questionBankRow(question, number, task) {
  const type = normalizeQuestionType(question.type);
  const typeLabel = ({
    single: 'Single answer', multi: 'Multiple answers', matrix: 'Classification grid', table: 'Fill-in table',
    scenario: question.options?.parts?.some(part => ['SINGLE', 'MULTI'].includes(part.responseType)) ? 'Grouped choices' : 'Scenario'
  })[type] || questionTypeMeta(type).label;
  const examId = escapeAttr(question.examId);
  const id = escapeAttr(question.id);
  return `<tr class="question-bank-item${task ? ' question-task-row' : ''}">
    <th scope="row">${task ? `Task ${task}` : `Q${number}`}</th>
    <td>
      <div class="question-text-line">${formatQuestionText(question.text || (question.imageData ? 'Image question' : 'Question'))}</div>
      <div class="question-row-meta">${typeLabel}${question.imageData ? ' · Image attached' : ''}</div>
      <details class="question-row-details">
        <summary>Answer &amp; details</summary>
        <div><strong>Answer key</strong> ${escapeHTML(correctAnswerSummary(question) || '—')}</div>
        <div>${formatQuestionText(optionSummary(question))}</div>
        ${question.remark ? `<div><strong>Teacher remark</strong> ${formatQuestionText(question.remark)}</div>` : ''}
        ${question.remarkImageData ? '<div>Review image attached</div>' : ''}
        ${question.remarkVideoUrl ? '<div>Review video attached</div>' : ''}
      </details>
    </td>
    <td class="question-row-marks">${Number(question.points ?? 1)}</td>
    <td><div class="row-actions">
      <button class="btn btn-ghost btn-sm" onclick="openEditQuestion('${examId}','${id}')">${task ? 'Edit task' : 'Edit'}</button>
      <button class="btn btn-ghost btn-sm force-logout-btn" onclick="deleteQuestion('${examId}','${id}')">Delete</button>
    </div></td>
  </tr>`;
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
      duration: exam.duration,
      timerEnabled: exam.timerEnabled,
      theme: document.documentElement.dataset.theme,
      questions
    }, '*');
  }, { once: true });
  frame.src = 'paper-preview.html?v=20261211-centered-section-a';
  dialog.append(frame);
  function closeFromPreview(event) {
    if (event.source === frame.contentWindow && event.origin === 'null' && event.data === 'close-paper-preview') dialog.close();
  }
  window.addEventListener('message', closeFromPreview);
  dialog.addEventListener('close', () => {
    window.removeEventListener('message', closeFromPreview);
    frame.remove();
  }, { once: true });
  dialog.showModal();
}
