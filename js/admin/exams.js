// ===================== EXAM MANAGEMENT =====================
const examStatusChoices = new Map();

function paperStatus(exam, now = Date.now()) {
  if (exam.status === 'archived' || (exam.status === 'published' && exam.timerEnabled !== false && exam.end && exam.end < now)) return 'finished';
  return exam.status;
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
  const folders = getExamFolders();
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
  const matching = getExams().filter(exam => {
    const folderId = exam.folderId || exam.folder?.id || '';
    return (!search || `${exam.title} ${exam.subject}`.toLowerCase().includes(search))
      && (!selectedFolder || (selectedFolder === '__unfiled' ? !folderId : folderId === selectedFolder));
  });
  const tabs = document.getElementById('examStatusTabs');
  if (tabs) tabs.innerHTML = paperTabs('library', matching);
  const exams = matching.filter(exam => matchesPaperFilters('library', exam)).sort(newestPaper);
  const count = document.getElementById('examResultCount');
  if (count) count.textContent = `${exams.length} paper${exams.length === 1 ? '' : 's'}`;
  renderExamFolderManager();
  tbody.innerHTML = exams.map(e => {
    const qCount = Number(e.questionCount || e.questions?.length || 0);
    const startStr = new Date(e.start).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
    const group = getGroups().find(item => item.id === e.groupId) || e.group;
    const folder = folders.find(item => item.id === (e.folderId || e.folder?.id)) || e.folder;
    const groupLabel = group ? `<span class="badge badge-grey">${escapeHTML(group.name)}</span>` : '<span class="badge badge-amber">Open access</span>';
    return `<tr class="exam-navigation-row" data-paper-id="${escapeAttr(e.id)}" data-paper-folder="${escapeAttr(folder?.id || '')}" onclick="if (!event.target.closest('button')) openQuestionFolder('${e.id}')">
      <td>${paperGrip(e.id,e.title)}</td>
      <td>${e.subject}</td>
      <td>${folder ? `<span class="badge badge-grey">${escapeHTML(folder.name)}</span>` : '<span class="table-muted">Unfiled</span>'}</td>
      <td>${groupLabel}</td>
      <td>${paperStatus(e) === 'finished' ? '<span class="badge badge-grey badge-dot">Finished</span>' : statusBadge(e.status)}</td>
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
  }).join('') || `<tr><td colspan="11" class="table-empty">${search || status || selectedFolder ? 'No papers match these filters. Try clearing a filter.' : 'No examination papers yet. Create one above.'}</td></tr>`;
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
  for (const button of document.querySelectorAll('#examFolderList .folder-tile')) {
    const selected = open && button === tile;
    button.setAttribute('aria-expanded', String(selected));
    document.getElementById(button.getAttribute('aria-controls')).hidden = !selected;
  }
  syncFolderRows();
}

function paperGrip(id, title) {
  return `<span class="paper-grip" title="Drag paper to a folder" data-paper-id="${escapeAttr(id)}"><span aria-hidden="true">⠿</span> <strong>${escapeHTML(title)}</strong></span>`;
}

function renderExamFolderManager() {
  const list = document.getElementById('examFolderList');
  if (!list) return;
  const exams = getExams();
  const expanded = new Set(Array.from(list.querySelectorAll('.folder-tile[aria-expanded="true"]'), item => item.dataset.folder));
  list.innerHTML = [{ id: '', name: 'Unfiled' }, ...getExamFolders()].map(folder => {
    const id = escapeAttr(folder.id);
    const papers = exams.filter(exam => (exam.folderId || exam.folder?.id || '') === folder.id);
    const filtered = papers.filter(paper => matchesPaperFilters(folder.id, paper)).sort(newestPaper);
    const available = exams.filter(exam => !exam.folderId);
    const open = expanded.has(folder.id);
    return `<button type="button" class="folder-tile exam-folder-shortcut" data-folder="${id}" aria-controls="papers-${id}" aria-expanded="${open}" onclick="togglePaperFolder(this)"><strong>${escapeHTML(folder.name)}</strong><small>${papers.length} ${papers.length === 1 ? 'paper' : 'papers'}</small></button>
      <div id="papers-${id}" class="paper-folder-body folder-panel" data-folder="${id}" ${open ? '' : 'hidden'}>
        ${paperTabs(folder.id, papers)}
        ${filtered.map(exam => `<div class="paper-folder-row filed-paper" data-paper-id="${escapeAttr(exam.id)}">${paperGrip(exam.id,exam.title)}<button class="btn btn-outline btn-sm" onclick="addQuestionsForExam('${escapeAttr(exam.id)}')">Add questions</button><button class="btn btn-ghost btn-sm" onclick="openQuestionFolder('${escapeAttr(exam.id)}')">View questions</button>${id ? `<button class="btn btn-ghost btn-sm" onclick="filePaper('${escapeAttr(exam.id)}', null)">Unfile</button>` : ''}</div>`).join('') || (papers.length ? '<p class="muted-note">No papers with this status.</p>' : '<p class="muted-note">Add a paper to start organizing its questions.</p>')}
        <div class="paper-folder-row"><button class="btn btn-primary btn-sm" onclick="openExamModal(); document.getElementById('newExamFolder').value='${id}'">New paper</button>
        ${id && available.length ? `<form class="paper-folder-row" onsubmit="event.preventDefault(); filePaper(this.elements.paper.value, '${id}')"><select class="input-field" name="paper" aria-label="Unfiled paper" required><option value="">Choose an unfiled paper</option>${available.map(e => `<option value="${escapeAttr(e.id)}">${escapeHTML(e.title)}</option>`).join('')}</select><button class="btn btn-outline btn-sm">Add paper</button></form>` : ''}</div>
        ${id ? `<details><summary>Folder settings</summary><form class="paper-folder-row" onsubmit="saveExamFolder(event, '${id}')"><input aria-label="Folder name" class="input-field" value="${escapeAttr(folder.name)}" maxlength="120" required><button class="btn btn-outline btn-sm">Rename</button><button type="button" class="btn btn-ghost btn-sm" onclick="deleteExamFolder('${id}')">Delete folder</button></form></details>` : ''}
      </div>`;
  }).join('') || '<p class="muted-note">No folders yet.</p>';
  const select = document.getElementById('newExamFolder');
  if (select) {
    const current = select.value;
    select.innerHTML = '<option value="">Unfiled</option>' + getExamFolders().map(folder => `<option value="${escapeAttr(folder.id)}">${escapeHTML(folder.name)}</option>`).join('');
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
  renderExamFolderManager();
  document.getElementById('newExamFolder').value = exam.folderId || exam.folder?.id || '';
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
  const folderId = document.getElementById('newExamFolder')?.value || '';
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
    folderId,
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
