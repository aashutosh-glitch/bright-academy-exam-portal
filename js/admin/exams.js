// ===================== EXAM MANAGEMENT =====================
const examStatusChoices = new Map();

function paperStatus(exam, now = Date.now()) {
  // Weekly tests and mocks never expire; only old-style timed papers finish on their own date.
  if (exam.status === 'archived' || (!exam.kind && exam.status === 'published' && exam.timerEnabled !== false && exam.end && exam.end <= now)) return 'finished';
  return exam.status;
}

function paperStatusBadge(e) {
  return paperStatus(e) === 'finished' ? '<span class="badge badge-grey badge-dot">Finished</span>' : statusBadge(e.status);
}

function newestPaper(a, b) {
  return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
}

const publishedTimerChoices = new Map();

function timerType(paper) {
  return paper.timerEnabled === false ? 'Untimed' : 'Timed';
}

function matchesPaperFilters(scope, paper) {
  const status = examStatusChoices.get(scope);
  const timer = publishedTimerChoices.get(scope);
  return (!status || paperStatus(paper) === status) &&
    (status !== 'published' || !timer || timerType(paper) === timer);
}

function paperTabs(scope, papers) {
  const active = examStatusChoices.get(scope) || '';
  const choices = [['','All'],['draft','Drafts'],['published','Published'],['finished','Finished']];
  const statusTabs = `<div class="paper-status-tabs" role="group" aria-label="Filter papers by status" data-scope="${escapeAttr(scope)}">${choices.map(([key,label]) => {
    const count = key ? papers.filter(paper => paperStatus(paper) === key).length : papers.length;
    return `<button type="button" data-status="${key}" aria-pressed="${key === active}" onclick="choosePaperStatus(this)">${label} <small>${count}</small></button>`;
  }).join('')}</div>`;
  if (active !== 'published') return statusTabs;
  const published = papers.filter(paper => paperStatus(paper) === 'published');
  const selected = publishedTimerChoices.get(scope) || '';
  return statusTabs + `<div class="paper-status-tabs" role="group" aria-label="Published papers by timer" data-scope="${escapeAttr(scope)}">${['','Timed','Untimed'].map(timer => {
    const count = timer ? published.filter(paper => timerType(paper) === timer).length : published.length;
    return `<button type="button" data-timer="${timer}" aria-pressed="${selected === timer}" onclick="choosePaperStatus(this)">${timer || 'All published'} <small>${count}</small></button>`;
  }).join('')}</div>`;
}

function choosePaperStatus(button) {
  const scope = button.parentElement.dataset.scope;
  const isTimer = button.hasAttribute('data-timer');
  if (isTimer) publishedTimerChoices.set(scope, button.dataset.timer);
  else {
    examStatusChoices.set(scope, button.dataset.status);
    publishedTimerChoices.delete(scope);
  }
  renderExamPage();
  document.querySelector(`.paper-status-tabs[data-scope="${CSS.escape(scope)}"] [data-${isTimer ? 'timer' : 'status'}][aria-pressed="true"]`)?.focus();
}

function renderExamPage() {
  const tbody = document.getElementById('examPageRows');
  if (!tbody) return;
  const data = getData();
  const folders = data.examFolders || [];
  const groupById = new Map((data.groups || []).map(group => [group.id, group]));
  const folderById = new Map(folders.map(folder => [folder.id, folder]));
  const folderFilter = document.getElementById('examFolderFilter');
  let selectedFolder = folderFilter?.value || '';
  if (folderFilter) {
    const current = folderFilter.value;
    folderFilter.innerHTML = '<option value="">All folders</option><option value="__unfiled">Unfiled</option>' + folders.map(folder => `<option value="${escapeAttr(folder.id)}">${escapeHTML(folder.name)}</option>`).join('');
    folderFilter.value = [...Array.from(folderFilter.options)].some(option => option.value === current) ? current : '';
    selectedFolder = folderFilter.value;
  }
  const search = (document.getElementById('examSearch')?.value || '').trim().toLowerCase();
  const status = examStatusChoices.get('library') || '';
  const matching = (data.exams || []).filter(exam => {
    const folderId = exam.folderId || exam.folder?.id || '';
    return (!search || `${exam.title} ${exam.subject}`.toLowerCase().includes(search))
      && (!selectedFolder || (selectedFolder === '__unfiled' ? !folderId : folderId === selectedFolder));
  });
  const tabs = document.getElementById('examStatusTabs');
  if (tabs) tabs.innerHTML = paperTabs('library', matching);
  const exams = matching.filter(exam => matchesPaperFilters('library', exam)).sort(newestPaper);
  const count = document.getElementById('examResultCount');
  if (count) count.textContent = `${exams.length} paper${exams.length === 1 ? '' : 's'}`;
  renderExamFolderManager(data);
  tbody.innerHTML = exams.map(e => {
    const qCount = Number(e.questionCount || e.questions?.length || 0);
    const startStr = new Date(e.start).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
    const group = groupById.get(e.groupId) || e.group;
    const folder = folderById.get(e.folderId || e.folder?.id) || e.folder;
    const groupLabel = group ? `<span class="badge badge-grey">${escapeHTML(group.name)}</span>` : '<span class="badge badge-amber">Open access</span>';
    return `<tr class="exam-navigation-row" data-paper-id="${escapeAttr(e.id)}" data-paper-folder="${escapeAttr(folder?.id || '')}" onclick="if (!event.target.closest('button')) openQuestionFolder('${e.id}')">
      <td>${paperGrip(e)}</td>
      <td>${escapeHTML(e.subject || '')}</td>
      <td>${folder ? `<span class="exam-folder-label">${escapeHTML(folder.name)}</span>` : '<span class="table-muted">Unfiled</span>'}</td>
      <td>${groupLabel}</td>
      <td>${paperStatusBadge(e)}</td>
      <td class="table-muted">${e.kind ? scheduleSummary(e) : e.timerEnabled === false ? "Open anytime" : startStr}</td>
      <td>${e.kind ? 'Per section' : e.timerEnabled === false ? 'No timer' : `${e.duration} min`}</td>
      <td>${Number(e.totalMarks || 100)} total · ${Number(e.passMarks || 40)} pass</td>
      <td><strong>${qCount}</strong> <button class="btn btn-ghost btn-sm" onclick="openQuestionFolder('${e.id}')">view</button></td>
      <td class="row-actions">
        <button class="btn btn-outline btn-sm" onclick="addQuestionsForExam('${e.id}')">Add Questions</button>
        <button class="btn btn-outline btn-sm" onclick="openEditExam('${e.id}')">Edit</button>
        ${e.kind ? `<button class="btn btn-outline btn-sm" onclick="openExamSchedules('${escapeAttr(e.id)}')">Schedules</button>` : ''}
        ${e.status==='draft'?`<button class="btn btn-green btn-sm" onclick="publishExam('${e.id}')">Publish</button>`:''}
        <span class="paper-review-actions">
          ${paperReviewButton(e)}
          <button class="btn btn-ghost btn-sm force-logout-btn" onclick="deleteExam('${e.id}')">Delete</button>
        </span>
      </td>
    </tr>`;
  }).join('') || `<tr><td colspan="10" class="table-empty">${search || status || selectedFolder ? 'No papers match these filters. Try clearing a filter.' : 'No examination papers yet. Create one above.'}</td></tr>`;
  syncFolderRows();
}

function syncFolderRows() {
  const expanded = new Set(Array.from(document.querySelectorAll('.folder-tile[aria-expanded="true"]'), item => item.dataset.folder));
  const rows = document.querySelectorAll('#examPageRows [data-paper-folder]');
  let visible = 0;
  for (const row of rows) {
    row.hidden = expanded.has(row.dataset.paperFolder);
    if (!row.hidden) visible++;
  }
  const count = document.getElementById('examResultCount');
  if (count) count.textContent = visible + (visible === 1 ? ' paper in list' : ' papers in list');
}

function togglePaperFolder(tile) {
  const open = tile.getAttribute('aria-expanded') === 'false';
  const folderId = tile.dataset.folder;
  renderExamFolderManager(getData(), open ? folderId : null);
  document.querySelector(`#examFolderList .folder-tile[data-folder="${CSS.escape(folderId)}"]`)?.focus({ preventScroll: true });
  syncFolderRows();
}

function paperGrip(exam) {
  return `<span class="paper-grip" title="Drag paper to a folder" data-paper-id="${escapeAttr(exam.id)}"><span aria-hidden="true">⠿</span> <strong>${escapeHTML(exam.title)}</strong></span>`;
}

function paperReviewButton(exam) {
  // Mock answers are released per section, from the Schedules box.
  if (exam.kind === 'MOCK') return `<button type="button" class="btn btn-sm paper-review-button" title="Release correct answers per section" onclick="openExamSchedules('${escapeAttr(exam.id)}')">Answers per section</button>`;
  const state = exam.reviewEnabled ? 'open' : 'closed';
  return `<button type="button" class="btn btn-sm paper-review-button review-${state}" title="Change student review settings" onclick="openReviewControl('${escapeAttr(exam.id)}')">Review ${state}</button>`;
}

function renderExamFolderManager(data = getData(), openFolder) {
  const list = document.getElementById('examFolderList');
  if (!list) return;
  const exams = data.exams || [];
  const folders = data.examFolders || [];
  const papersByFolder = new Map();
  for (const exam of exams) {
    const folderId = exam.folderId || exam.folder?.id || '';
    if (!papersByFolder.has(folderId)) papersByFolder.set(folderId, []);
    papersByFolder.get(folderId).push(exam);
  }
  if (openFolder === undefined) openFolder = list.querySelector('.folder-tile[aria-expanded="true"]')?.dataset.folder;
  const unfiledOptions = (openFolder ? papersByFolder.get('') || [] : [])
    .map(exam => `<option value="${escapeAttr(exam.id)}">${escapeHTML(exam.title)}</option>`).join('');
  list.innerHTML = [{ id: '', name: 'Unfiled' }, ...folders].map(folder => {
    const id = escapeAttr(folder.id);
    const papers = papersByFolder.get(folder.id) || [];
    const open = openFolder === folder.id;
    const tile = `<button type="button" class="folder-tile exam-folder-shortcut" data-folder="${id}" aria-controls="papers-${id}" aria-expanded="${open}" onclick="togglePaperFolder(this)"><strong>${escapeHTML(folder.name)}</strong><small>${papers.length} ${papers.length === 1 ? 'paper' : 'papers'}</small></button>`;
    const panel = `<div id="papers-${id}" class="paper-folder-body folder-panel" data-folder="${id}" ${open ? '' : 'hidden'}>`;
    if (!open) return tile + panel + '</div>';
    const filtered = papers.filter(paper => matchesPaperFilters(folder.id, paper)).sort(newestPaper);
    return `${tile}${panel}
        ${paperTabs(folder.id, papers)}
        ${filtered.map(exam => `<div class="paper-folder-row filed-paper" data-paper-id="${escapeAttr(exam.id)}"><div class="paper-title-review">${paperGrip(exam)}${paperReviewButton(exam)}</div><button class="btn btn-outline btn-sm" onclick="addQuestionsForExam('${escapeAttr(exam.id)}')">Add questions</button><button class="btn btn-ghost btn-sm" onclick="openQuestionFolder('${escapeAttr(exam.id)}')">View questions</button>${id ? `<button class="btn btn-ghost btn-sm" onclick="filePaper('${escapeAttr(exam.id)}', null)">Unfile</button>` : ''}</div>`).join('') || (papers.length ? '<p class="muted-note">No papers with this status.</p>' : '<p class="muted-note">Add a paper to start organizing its questions.</p>')}
        <div class="paper-folder-row"><button class="btn btn-primary btn-sm" onclick="openExamModal(); document.getElementById('newExamFolder').value='${id}'">New paper</button>
        ${id && unfiledOptions ? `<form class="paper-folder-row" onsubmit="event.preventDefault(); filePaper(this.elements.paper.value, '${id}')"><select class="input-field" name="paper" aria-label="Unfiled paper" required><option value="">Choose an unfiled paper</option>${unfiledOptions}</select><button class="btn btn-outline btn-sm">Add paper</button></form>` : ''}</div>
        ${id ? `<details><summary>Folder settings</summary><form class="paper-folder-row" onsubmit="saveExamFolder(event, '${id}')"><input aria-label="Folder name" class="input-field" value="${escapeAttr(folder.name)}" maxlength="120" required><button class="btn btn-outline btn-sm">Rename</button><button type="button" class="btn btn-ghost btn-sm" onclick="deleteExamFolder('${id}')">Delete folder</button></form></details>` : ''}
      </div>`;
  }).join('') || '<p class="muted-note">No folders yet.</p>';
  const select = document.getElementById('newExamFolder');
  if (select) {
    const current = select.value;
    select.innerHTML = '<option value="">Unfiled</option>' + folders.map(folder => `<option value="${escapeAttr(folder.id)}">${escapeHTML(folder.name)}</option>`).join('');
    select.value = current;
  }
}

document.addEventListener('pointerdown', down => {
  const source = down.target.closest('[data-paper-id]');
  if (!source || !down.isPrimary || down.button !== 0 || down.target.closest('button,input,select,a')) return;
  down.preventDefault();
  const id = source.dataset.paperId;
  let ghost, target;
  function move(event) {
    if (event.pointerId !== down.pointerId) return;
    if (!ghost) {
      if (Math.hypot(event.clientX-down.clientX, event.clientY-down.clientY) < 5) return;
      ghost = document.createElement('div');
      ghost.className = 'moving-paper';
      ghost.textContent = getExams().find(exam => exam.id === id)?.title || 'Paper';
      ghost.setAttribute('aria-hidden', 'true');
      document.getSelection()?.removeAllRanges();
      document.body.classList.add('filing-paper');
      document.body.append(ghost);
      source.setPointerCapture(event.pointerId);
    }
    ghost.style.transform = `translate3d(${event.clientX + 12}px, ${event.clientY + 12}px, 0)`;
    target?.classList.remove('drop-ready');
    target = document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-folder]');
    target?.classList.add('drop-ready');
    const pane = source.closest('.page-body');
    if (event.clientY < 80 || event.clientY > innerHeight - 80) {
      const delta = event.clientY < 80 ? -48 : 48;
      let scroller = pane;
      while (scroller && scroller.scrollHeight <= scroller.clientHeight) scroller = scroller.parentElement;
      (scroller || document.scrollingElement).scrollBy(0,delta);
    }
  }
  function finish(event) {
    if (event.pointerId !== down.pointerId) return;
    document.removeEventListener('pointermove',move);
    document.removeEventListener('pointerup',finish);
    document.removeEventListener('pointercancel',finish);
    if (!ghost) return;
    document.body.classList.remove('filing-paper');
    ghost.remove();
    target?.classList.remove('drop-ready');
    if (event.type === 'pointercancel') return;
    const blockClick = click => { click.preventDefault(); click.stopImmediatePropagation(); };
    document.addEventListener('click',blockClick,true);
    setTimeout(()=>document.removeEventListener('click',blockClick,true),0);
    const destination = document.elementFromPoint(event.clientX,event.clientY)?.closest('[data-folder]');
    const folderId = destination?.dataset.folder || null;
    const exam = getExams().find(item => item.id === id);
    if (destination && exam && (exam.folderId || null) !== folderId) filePaper(id,folderId);
  }
  document.addEventListener('pointermove',move);
  document.addEventListener('pointerup',finish);
  document.addEventListener('pointercancel',finish);
});

async function filePaper(examId, folderId) {
  try {
    await window.BrightAPI.filePaper(examId, folderId);
    const data = getData();
    const exam = data.exams.find(item => item.id === examId);
    exam.folderId = folderId;
    exam.folder = data.examFolders.find(item => item.id === folderId) || null;
    for (const folder of data.examFolders) folder.examCount = data.exams.filter(item => item.folderId === folder.id).length;
    saveSharedData(data);
    refreshAll();
    showToast(folderId ? 'Paper added to folder.' : 'Paper moved to Unfiled.', 'success');
  } catch (error) { showToast(error.message || 'Could not move paper.', 'error'); }
}

async function createExamFolder(event) {
  event.preventDefault();
  const input = document.getElementById('newExamFolderName');
  const name = input.value.trim();
  if (!name) return;
  try {
    const { folder } = await window.BrightAPI.saveExamFolder({ name });
    const data = getData();
    data.examFolders = [...(data.examFolders || []).filter(item => item.id !== folder.id), folder];
    saveSharedData(data); input.value = ''; refreshAll();
    showToast('Folder created.', 'success');
  } catch (error) { showToast(error.message || 'Could not create folder.', 'error'); }
}

async function saveExamFolder(event, id) {
  event.preventDefault();
  const name = event.currentTarget.querySelector('input').value.trim();
  try {
    const { folder } = await window.BrightAPI.saveExamFolder({ id, name });
    const data = getData(); data.examFolders = data.examFolders.map(item => item.id === id ? folder : item);
    saveSharedData(data); refreshAll(); showToast('Folder renamed.', 'success');
  } catch (error) { showToast(error.message || 'Could not rename folder.', 'error'); }
}

async function deleteExamFolder(id) {
  const folder = getExamFolders().find(item => item.id === id);
  if (!folder || !confirm(`Delete “${folder.name}”? Papers will stay and become Unfiled.`)) return;
  try {
    await window.BrightAPI.deleteExamFolder(id);
    const data = getData();
    data.examFolders = data.examFolders.filter(item => item.id !== id);
    data.exams = data.exams.map(exam => exam.folderId === id ? { ...exam, folderId: '', folder: null } : exam);
    saveSharedData(data); refreshAll(); showToast('Folder deleted. Papers were kept Unfiled.', 'success');
  } catch (error) { showToast(error.message || 'Could not delete folder.', 'error'); }
}

function openExamModal() {
  document.getElementById('examModalTitle').textContent = 'Create Examination Paper';
  document.getElementById('editExamId').value = '';
  document.getElementById('newExamTitle').value = '';
  renderExamFolderManager();
  document.getElementById('newExamFolder').value = '';
  updateExamGroupOptions('');
  document.getElementById('newExamSubject').value = '';
  document.getElementById('newExamDuration').value = '60';
  document.getElementById('newExamTotalMarks').value = '100';
  document.getElementById('newExamPassMarks').value = '40';
  setExamModeChoices(false);
  document.getElementById('newExamMode').value = 'WEEKLY';
  document.getElementById('newExamStatus').value = 'draft';
  const now = new Date(); const later = new Date(now.getTime()+7*24*60*60*1000);
  document.getElementById('newExamStart').value = toLocal(later);
  toggleExamTimerFields();
  document.getElementById('examModal').style.display = 'flex';
  focusField('newExamTitle');
}

function openEditExam(id) {
  const exam = getExams().find(e=>e.id===id);
  if (!exam) return;
  document.getElementById('examModalTitle').textContent = 'Edit Examination Paper';
  document.getElementById('editExamId').value = id;
  document.getElementById('newExamTitle').value = exam.title;
  renderExamFolderManager();
  document.getElementById('newExamFolder').value = exam.folderId || exam.folder?.id || '';
  updateExamGroupOptions(exam.groupId || '');
  document.getElementById('newExamSubject').value = exam.subject;
  document.getElementById('newExamDuration').value = exam.duration;
  document.getElementById('newExamTotalMarks').value = exam.totalMarks || 100;
  document.getElementById('newExamPassMarks').value = exam.passMarks || 40;
  // Old-style choices stay available only for papers made before weekly tests and mocks.
  setExamModeChoices(!exam.kind);
  document.getElementById('newExamMode').value = exam.kind || (exam.timerEnabled === false ? 'mock' : 'class');
  document.getElementById('newExamStatus').value = exam.status;
  document.getElementById('newExamStart').value = toLocal(new Date(exam.start));
  toggleExamTimerFields();
  document.getElementById('examModal').style.display = 'flex';
  focusField('newExamTitle');
}

function toLocal(d) { return new Date(d.getTime()-d.getTimezoneOffset()*60000).toISOString().slice(0,16); }

function examDatesAreReasonable(start, end) {
  const currentYear = new Date().getFullYear();
  const minYear = currentYear - 1;
  const maxYear = currentYear + 5;
  const startYear = new Date(start).getFullYear();
  const endYear = new Date(end).getFullYear();
  return startYear >= minYear && startYear <= maxYear && endYear >= minYear && endYear <= maxYear;
}

function setExamModeChoices(showLegacy) {
  document.querySelectorAll('#newExamMode option[data-legacy]').forEach(option => {
    option.hidden = !showLegacy;
    option.disabled = !showLegacy;
  });
}

function toggleExamTimerFields() {
  const mode = document.getElementById('newExamMode').value;
  const mock = mode === 'mock';
  document.getElementById('classTestSchedule').style.display = mode === 'class' ? '' : 'none';
  const start = new Date(document.getElementById('newExamStart').value).getTime();
  const minutes = Number(document.getElementById('newExamDuration').value);
  const end = new Date(start + minutes * 60000);
  document.getElementById('examTimingRule').textContent = mode === 'WEEKLY'
    ? 'Reusable paper. After saving, use Schedules to give each section its start time and length. Everyone in a section finishes together.'
    : mode === 'MOCK'
    ? 'Reusable paper. After saving, use Schedules to give each section an open date, a length and a mock number. Mocks unlock in order; each student gets the full length from when they start. Correct answers stay hidden until you release them for the section.'
    : mock
    ? 'Available anytime while published. Students submit when ready.'
    : Number.isFinite(start) && minutes >= 5 && minutes <= 360
      ? 'Closes for everyone on ' + end.toLocaleString() + '. Late arrivals get the remaining time.'
      : 'Choose a start time and a duration from 5 to 360 minutes.';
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
  const folderId = document.getElementById('newExamFolder')?.value || '';
  const subject  = document.getElementById('newExamSubject').value.trim();
  const mode = document.getElementById('newExamMode').value;
  const kind = ['WEEKLY', 'MOCK'].includes(mode) ? mode : '';
  const fixedSitting = mode === 'class';
  const timerEnabled = Boolean(kind) || fixedSitting;
  const editId = document.getElementById('editExamId').value;
  const existing = editId ? getExams().find(e=>e.id===editId) : null;
  // Weekly tests and mocks take their dates from section schedules; the paper keeps placeholder timing.
  const duration = fixedSitting ? Number(document.getElementById('newExamDuration').value) : Number(existing?.duration || 60);
  if (!Number.isInteger(duration) || duration < 5 || duration > 360) { showToast('Choose a duration from 5 to 360 minutes.', 'error'); return; }
  const totalMarks = parseInt(document.getElementById('newExamTotalMarks').value) || 100;
  const passMarks = parseInt(document.getElementById('newExamPassMarks').value) || 40;
  const status = document.getElementById('newExamStatus').value;
  const start = fixedSitting ? new Date(document.getElementById('newExamStart').value).getTime() : (!kind && existing?.start) || Date.now();
  const end = start + duration * 60000;

  if (!title||!subject||!duration||!totalMarks||!passMarks||!start||!end) { showToast('Please complete the required paper setup fields.','error'); return; }
  if (passMarks > totalMarks) { showToast('Pass marks cannot be higher than total marks.','error'); return; }
  if (!kind && !examDatesAreReasonable(start, end)) { showToast('Please check the exam year. The date looks invalid.','error'); return; }
  if (end <= start) { showToast('End time must be after start time.','error'); return; }

  const payload = {
    id: editId || '',
    title,
    groupId,
    folderId,
    subject,
    kind,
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
    if (Number(exam.questionCount || exam.questions?.length || 0) === 0) { showToast('Add at least 1 question before publishing.','error'); return; }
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
      `This will permanently remove ${Number(exam.questionCount || exam.questions?.length || 0)} question${Number(exam.questionCount || exam.questions?.length || 0)!==1?'s':''}.`,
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

// ===================== SECTION SCHEDULES =====================
function examKindLabel(kind) {
  return kind === 'MOCK' ? 'Mock' : 'Weekly test';
}

function scheduleSummary(exam) {
  const count = (exam.schedules || []).length;
  return `${examKindLabel(exam.kind)} · ${count ? `${count} section${count === 1 ? '' : 's'}` : 'not scheduled yet'}`;
}

function scheduleDate(value) {
  return new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

async function openExamSchedules(examId) {
  const exam = getExams().find(e => e.id === examId);
  if (!exam) return;
  if (!studentSections.length) await syncStudentSections();
  const mock = exam.kind === 'MOCK';
  document.getElementById('examScheduleExamId').value = examId;
  document.getElementById('examScheduleTitle').textContent = `${exam.title} · ${examKindLabel(exam.kind)}`;
  document.getElementById('examScheduleRule').textContent = mock
    ? 'Students in the section can start any time from the open date (and before the close, if you set one). Each gets the full length from when they start. Mocks unlock in number order per subject: Mock 2 opens for a student once they have submitted Mock 1. Students see their score and which questions missed marks straight away; correct answers stay hidden until you release them for the section.'
    : 'Nobody can start early. Everyone in the section finishes at the same time, so a late joiner only gets the time left.';
  document.getElementById('scheduleStartLabel').textContent = mock ? 'Open from' : 'Starts at';
  document.getElementById('scheduleEndGroup').style.display = mock ? '' : 'none';
  document.getElementById('scheduleNumberGroup').style.display = mock ? '' : 'none';
  document.getElementById('scheduleMockNumber').required = mock;
  document.getElementById('scheduleSection').innerHTML = studentSections.length
    ? '<option value="">Choose a section</option>' + studentSections.map(section => `<option value="${escapeAttr(section.id)}">${escapeHTML(section.name)}</option>`).join('')
    : '<option value="">No sections yet: create one on the Students page</option>';
  renderExamScheduleRows(exam);
  document.getElementById('examScheduleModal').style.display = 'flex';
}

function renderExamScheduleRows(exam) {
  const mock = exam.kind === 'MOCK';
  document.getElementById('examScheduleRows').innerHTML = (exam.schedules || []).map(schedule => {
    const sectionId = escapeAttr(schedule.sectionId);
    const started = Number(schedule._count?.attempts || 0);
    return `<tr>
      <td>${escapeHTML(schedule.section?.name || 'Section')}</td>
      <td>${schedule.mockNumber ? `Mock ${Number(schedule.mockNumber)}` : '—'}</td>
      <td>${scheduleDate(schedule.startAt)}</td>
      <td>${schedule.endAt ? scheduleDate(schedule.endAt) : 'No close'}</td>
      <td>${Number(schedule.durationMinutes)} min</td>
      <td>${started}</td>
      <td>${!mock ? '—' : schedule.answersReleasedAt ? 'Released' : 'Hidden'}</td>
      <td class="row-actions">
        <button class="btn btn-outline btn-sm" type="button" onclick="fillExamScheduleForm('${sectionId}')">Change dates</button>
        ${mock ? `<button class="btn btn-outline btn-sm" type="button" onclick="releaseMockAnswers('${sectionId}', ${!schedule.answersReleasedAt})">${schedule.answersReleasedAt ? 'Hide answers' : 'Release answers'}</button>` : ''}
        ${started ? '' : `<button class="btn btn-ghost btn-sm" type="button" onclick="removeExamSchedule('${sectionId}')">Remove</button>`}
      </td>
    </tr>`;
  }).join('') || '<tr><td colspan="8" class="table-empty">Not scheduled for any section yet.</td></tr>';
}

function fillExamScheduleForm(sectionId) {
  const exam = getExams().find(e => e.id === document.getElementById('examScheduleExamId').value);
  const schedule = (exam?.schedules || []).find(item => item.sectionId === sectionId);
  if (!schedule) return;
  document.getElementById('scheduleSection').value = sectionId;
  document.getElementById('scheduleDuration').value = schedule.durationMinutes;
  document.getElementById('scheduleStart').value = toLocal(new Date(schedule.startAt));
  document.getElementById('scheduleEnd').value = schedule.endAt ? toLocal(new Date(schedule.endAt)) : '';
  document.getElementById('scheduleMockNumber').value = schedule.mockNumber || '';
  focusField('scheduleStart');
}

async function reloadExamSchedules(examId) {
  const result = await window.BrightAPI.listExams();
  const fresh = (result.exams || []).find(exam => exam.id === examId);
  if (fresh) renderExamScheduleRows(upsertExamLocal(fresh));
  refreshAll();
}

async function saveExamSchedule(event) {
  event.preventDefault();
  const examId = document.getElementById('examScheduleExamId').value;
  const exam = getExams().find(e => e.id === examId);
  const sectionId = document.getElementById('scheduleSection').value;
  const start = new Date(document.getElementById('scheduleStart').value);
  const endValue = document.getElementById('scheduleEnd').value;
  const body = { startAt: start.toISOString(), durationMinutes: Number(document.getElementById('scheduleDuration').value) };
  if (exam?.kind === 'MOCK') {
    body.endAt = endValue ? new Date(endValue).toISOString() : null;
    body.mockNumber = Number(document.getElementById('scheduleMockNumber').value);
  }
  return runAdminActionOnce(`schedule:save:${examId}`, async () => {
    try {
      await window.BrightAPI.saveExamSchedule(examId, sectionId, body);
      await reloadExamSchedules(examId);
      showToast('Schedule saved.', 'success');
    } catch (error) {
      showToast(error.message || 'Could not save the schedule.', 'error');
    }
  }, { buttonSelector: '#examScheduleModal form .btn-primary', busyText: 'Saving...' });
}

async function removeExamSchedule(sectionId) {
  const examId = document.getElementById('examScheduleExamId').value;
  if (!confirm('Remove this section\'s schedule? Students in the section will no longer see the paper.')) return;
  try {
    await window.BrightAPI.deleteExamSchedule(examId, sectionId);
    await reloadExamSchedules(examId);
    showToast('Schedule removed.', 'success');
  } catch (error) {
    showToast(error.message || 'Could not remove the schedule.', 'error');
  }
}

async function releaseMockAnswers(sectionId, released) {
  const examId = document.getElementById('examScheduleExamId').value;
  if (released && !confirm('Release the correct answers to this section? Students who have submitted can then review the paper with its answers.')) return;
  return runAdminActionOnce(`schedule:answers:${examId}:${sectionId}`, async () => {
    try {
      await window.BrightAPI.releaseMockAnswers(examId, sectionId, released);
      await reloadExamSchedules(examId);
      showToast(released ? 'Answers released to the section.' : 'Answers hidden again.', 'success');
    } catch (error) {
      showToast(error.message || 'Could not change answer release.', 'error');
    }
  });
}
