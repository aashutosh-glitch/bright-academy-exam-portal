// ===================== EXAM MANAGEMENT =====================
function renderExamPage() {
  const tbody = document.getElementById('examPageRows');
  if (!tbody) return;
  const exams = getExams();
  tbody.innerHTML = exams.map(e => {
    const qCount = e.questions.length;
    const startStr = new Date(e.start).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
    const group = getGroups().find(item => item.id === e.groupId) || e.group;
    const groupLabel = group ? `<span class="badge badge-grey">${escapeHTML(group.name)}</span>` : '<span class="badge badge-amber">Open access</span>';
    return `<tr class="exam-navigation-row" onclick="if (!event.target.closest('button')) openQuestionFolder('${e.id}')">
      <td><strong>${e.title}</strong></td>
      <td>${e.subject}</td>
      <td>${groupLabel}</td>
      <td>${statusBadge(e.status)}</td>
      <td class="table-muted">${startStr}</td>
      <td>${e.timerEnabled === false ? 'No timer' : `${e.duration} min`}</td>
      <td>${Number(e.totalMarks || 100)} total · ${Number(e.passMarks || 40)} pass</td>
      <td><strong>${qCount}</strong> <button class="btn btn-ghost btn-sm" onclick="openQuestionFolder('${e.id}')">view</button></td>
      <td>${e.reviewEnabled?'<span class="badge badge-green badge-dot">Open</span>':'<span class="badge badge-grey badge-dot">Closed</span>'}</td>
      <td class="row-actions">
        <button class="btn btn-outline btn-sm" onclick="addQuestionsForExam('${e.id}')">Add Questions</button>
        <button class="btn btn-outline btn-sm" onclick="openEditExam('${e.id}')">Edit</button>
        <button class="btn btn-ghost btn-sm" onclick="openReviewControl('${e.id}')">Review ctrl</button>
        ${e.status==='draft'?`<button class="btn btn-green btn-sm" onclick="publishExam('${e.id}')">Publish</button>`:''}
        <button class="btn btn-ghost btn-sm force-logout-btn" onclick="deleteExam('${e.id}')">Delete</button>
      </td>
    </tr>`;
  }).join('') || '<tr><td colspan="10" class="table-empty">No examination papers yet. Create one above.</td></tr>';
}

function openExamModal() {
  document.getElementById('examModalTitle').textContent = 'Create Examination Paper';
  document.getElementById('editExamId').value = '';
  document.getElementById('newExamTitle').value = '';
  updateExamGroupOptions('');
  document.getElementById('newExamSubject').value = '';
  document.getElementById('newExamDuration').value = '60';
  document.getElementById('newExamTotalMarks').value = '100';
  document.getElementById('newExamPassMarks').value = '40';
  document.getElementById('newExamOpenAnytime').checked = true;
  document.getElementById('newExamNoTimer').checked = false;
  document.getElementById('newExamStatus').value = 'draft';
  const now = new Date(); const later = new Date(now.getTime()+7*24*60*60*1000);
  document.getElementById('newExamStart').value = toLocal(later);
  document.getElementById('newExamEnd').value   = toLocal(new Date(later.getTime()+60*60*1000));
  toggleExamTimerFields();
  document.getElementById('examModal').style.display = 'flex';
  setTimeout(()=>focusField('newExamTitle'), 50);
}

function openEditExam(id) {
  const exam = getExams().find(e=>e.id===id);
  if (!exam) return;
  document.getElementById('examModalTitle').textContent = 'Edit Examination Paper';
  document.getElementById('editExamId').value = id;
  document.getElementById('newExamTitle').value = exam.title;
  updateExamGroupOptions(exam.groupId || '');
  document.getElementById('newExamSubject').value = exam.subject;
  document.getElementById('newExamDuration').value = exam.duration;
  document.getElementById('newExamTotalMarks').value = exam.totalMarks || 100;
  document.getElementById('newExamPassMarks').value = exam.passMarks || 40;
  document.getElementById('newExamOpenAnytime').checked = examIsOpenAnytime(exam);
  document.getElementById('newExamNoTimer').checked = exam.timerEnabled === false;
  document.getElementById('newExamStatus').value = exam.status;
  document.getElementById('newExamStart').value = toLocal(new Date(exam.start));
  document.getElementById('newExamEnd').value   = toLocal(new Date(exam.end));
  toggleExamTimerFields();
  document.getElementById('examModal').style.display = 'flex';
  setTimeout(()=>focusField('newExamTitle'), 50);
}

function toLocal(d) { return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16); }

function examIsOpenAnytime(exam) {
  const now = Date.now();
  const fourYears = 4 * 365 * 24 * 60 * 60 * 1000;
  return Number(exam.start) <= now && Number(exam.end) >= now + fourYears;
}

function examDatesAreReasonable(start, end) {
  const currentYear = new Date().getFullYear();
  const minYear = currentYear - 1;
  const maxYear = currentYear + 5;
  const startYear = new Date(start).getFullYear();
  const endYear = new Date(end).getFullYear();
  return startYear >= minYear && startYear <= maxYear && endYear >= minYear && endYear <= maxYear;
}

function toggleExamTimerFields() {
  const noTimer = document.getElementById('newExamNoTimer')?.checked;
  const openAnytime = document.getElementById('newExamOpenAnytime')?.checked;
  const durationEl = document.getElementById('newExamDuration');
  const startEl = document.getElementById('newExamStart');
  const endEl = document.getElementById('newExamEnd');
  [
    [durationEl, Boolean(noTimer)],
    [startEl, Boolean(openAnytime)],
    [endEl, Boolean(openAnytime)]
  ].forEach(([input, disabled]) => {
    if (!input) return;
    input.disabled = disabled;
    input.setAttribute('aria-disabled', String(disabled));
    const group = input.closest('.input-group');
    group?.classList.toggle('is-disabled', disabled);
    group?.querySelector('.exam-timing-required')?.toggleAttribute('hidden', disabled);
  });
  if (openAnytime) {
    if (durationEl) durationEl.value = durationEl.value || '60';
    const now = new Date();
    if (startEl) startEl.value = toLocal(new Date(now.getTime() - 60000));
    if (endEl) endEl.value = toLocal(new Date(now.getTime() + 5 * 365 * 24 * 60 * 60 * 1000));
  }
}

async function saveExam(options={}) {
  const editId = document.getElementById('editExamId').value;
  return runAdminActionOnce(`exam:save:${editId || 'new'}`, () => saveExamUnlocked(options), {
    buttonSelector: '#examModal .btn-primary, #examModal .btn-outline',
    busyText: editId ? 'Saving...' : 'Creating...'
  });
}

async function saveExamUnlocked(options={}) {
  const title    = document.getElementById('newExamTitle').value.trim();
  const groupId  = document.getElementById('newExamGroup')?.value || '';
  const subject  = document.getElementById('newExamSubject').value.trim();
  const timerEnabled = !document.getElementById('newExamNoTimer')?.checked;
  const openAnytime = document.getElementById('newExamOpenAnytime')?.checked;
  const duration = parseInt(document.getElementById('newExamDuration').value) || 60;
  const totalMarks = parseInt(document.getElementById('newExamTotalMarks').value) || 100;
  const passMarks = parseInt(document.getElementById('newExamPassMarks').value) || 40;
  let start    = new Date(document.getElementById('newExamStart').value).getTime();
  let end      = new Date(document.getElementById('newExamEnd').value).getTime();
  const status   = document.getElementById('newExamStatus').value;
  const editId   = document.getElementById('editExamId').value;

  if (openAnytime) {
    const now = Date.now();
    start = now - 60000;
    end = now + 5 * 365 * 24 * 60 * 60 * 1000;
  }

  if (!title||!subject||!duration||!totalMarks||!passMarks||!start||!end) { showToast('Please complete the required paper setup fields.','error'); return; }
  if (passMarks > totalMarks) { showToast('Pass marks cannot be higher than total marks.','error'); return; }
  if (!examDatesAreReasonable(start, end)) { showToast('Please check the exam year. The date looks invalid.','error'); return; }
  if (end <= start) { showToast('End time must be after start time.','error'); return; }

  const existing = editId ? getExams().find(e=>e.id===editId) : null;
  const payload = {
    id: editId || '',
    title,
    groupId,
    subject,
    duration,
    totalMarks,
    passMarks,
    timerEnabled,
    status,
    reviewEnabled: existing ? !!existing.reviewEnabled : false,
    start,
    end,
    questions: existing?.questions || []
  };

  try {
    const result = await window.BrightAPI.saveExam(payload);
    const savedExam = upsertExamLocal(result.exam);
    addAuditEntry(editId ? 'EXAM_UPDATED' : 'EXAM_CREATED', savedExam.id);
    showToast(editId ? 'Paper updated.' : `"${title}" created. You can now add questions.`, 'success');
    closeModal('examModal');
    refreshAll();
    if (options.continueToQuestions) {
      setTimeout(() => addQuestionsForExam(savedExam.id), 80);
    }
  } catch(e) {
    showToast(e.message || 'Could not save exam.', 'error');
  }
}

async function publishExam(id) {
  return runAdminActionOnce(`exam:publish:${id}`, async () => {
    const exam = getExams().find(e=>e.id===id);
    if (!exam) return;
    if (exam.questions.length === 0) { showToast('Add at least 1 question before publishing.','error'); return; }
    if (!confirm(`Publish "${exam.title}"?`)) return;
    try {
      const result = await window.BrightAPI.publishExam(id);
      upsertExamLocal(result.exam);
      addAuditEntry('EXAM_PUBLISHED', id);
      showToast(`"${exam.title}" is now published.`,'success');
      refreshAll();
    } catch(e) {
      showToast(e.message || 'Could not publish exam.', 'error');
    }
  }, { busyText: 'Publishing...' });
}

async function deleteExam(id) {
  return runAdminActionOnce(`exam:delete:${id}`, async () => {
    const data = getData();
    const exam = data.exams.find(e=>e.id===id);
    if (!exam) return;

    const subCount = Object.keys((data.submissions && data.submissions[id]) || {}).length;
    const warning = [
      `Delete "${exam.title}"?`,
      '',
      `This will permanently remove ${exam.questions.length} question${exam.questions.length!==1?'s':''}.`,
      subCount ? `It will also remove ${subCount} submission${subCount!==1?'s':''} for this exam.` : '',
      exam.status === 'published' ? 'This exam is published, so students will no longer see it.' : ''
    ].filter(Boolean).join('\n');

    if (!confirm(warning)) return;

    try {
      await window.BrightAPI.deleteExam(id);
      data.exams = data.exams.filter(e=>e.id!==id);
      if (data.submissions) delete data.submissions[id];
      if (qFilter === id) qFilter = '';
      saveSharedData(data);
      addAuditEntry('EXAM_DELETED', id);
      showToast(`"${exam.title}" deleted.`, 'success');
      refreshAll();
    } catch(e) {
      showToast(e.message || 'Could not delete exam.', 'error');
    }
  }, { busyText: 'Deleting...' });
}
