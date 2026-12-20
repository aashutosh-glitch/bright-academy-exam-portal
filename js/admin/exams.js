// ===================== EXAM MANAGEMENT =====================
const examStatusChoices = new Map();

function paperStatus(exam, now = Date.now()) {
  if (exam.status === 'archived' || (exam.status === 'published' && exam.timerEnabled !== false && exam.end && exam.end <= now)) return 'finished';
  return exam.status;
}

function paperStatusBadge(e) {
  return paperStatus(e) === 'finished' ? '<span class="badge badge-grey badge-dot">Finished</span>' : statusBadge(e.status);
}

function newestPaper(a, b) {
  return (Date.parse(b.createdAt) || 0) - (Date.parse(a.createdAt) || 0);
}

const publishedTimerChoices = new Map();
const paperCategoryChoices = new Map();
function paperCategory(paper) { return paper.examType || (paper.timerEnabled === false ? 'MOCK' : 'WEEKLY'); }

function timerType(paper) {
  return paper.timerEnabled === false ? 'Untimed' : 'Timed';
}

function matchesPaperFilters(scope, paper) {
  const status = examStatusChoices.get(scope);
  const timer = publishedTimerChoices.get(scope);
  const category = paperCategoryChoices.get(scope);
  return (!status || paperStatus(paper) === status) &&
    (status !== 'published' || !timer || timerType(paper) === timer) &&
    (!category || paperCategory(paper) === category);
}

function paperTabs(scope, papers) {
  const active = examStatusChoices.get(scope) || '';
  const choices = [['','All'],['draft','Drafts'],['published','Published'],['finished','Finished']];
  const statusTabs = `<div class="paper-status-tabs" role="group" aria-label="Filter papers by status" data-scope="${escapeAttr(scope)}">${choices.map(([key,label]) => {
    const count = key ? papers.filter(paper => paperStatus(paper) === key).length : papers.length;
    return `<button type="button" data-status="${key}" aria-pressed="${key === active}" onclick="choosePaperStatus(this)">${label} <small>${count}</small></button>`;
  }).join('')}</div>`;
  const selectedCategory = paperCategoryChoices.get(scope) || '';
  const categoryTabs = `<div class="paper-status-tabs" role="group" aria-label="Filter papers by category" data-scope="${escapeAttr(scope)}">${[['','All types'],['WEEKLY','Weekly tests'],['MOCK','Mock tests']].map(([key,label]) => {
    const count = key ? papers.filter(paper => paperCategory(paper) === key).length : papers.length;
    return `<button type="button" data-category="${key}" aria-pressed="${key === selectedCategory}" onclick="choosePaperStatus(this)">${label} <small>${count}</small></button>`;
  }).join('')}</div>`;
  if (active !== 'published') return statusTabs + categoryTabs;
  const published = papers.filter(paper => paperStatus(paper) === 'published');
  const selected = publishedTimerChoices.get(scope) || '';
  return statusTabs + categoryTabs + `<div class="paper-status-tabs" role="group" aria-label="Published papers by timer" data-scope="${escapeAttr(scope)}">${['','Timed','Untimed'].map(timer => {
    const count = timer ? published.filter(paper => timerType(paper) === timer).length : published.length;
    return `<button type="button" data-timer="${timer}" aria-pressed="${selected === timer}" onclick="choosePaperStatus(this)">${timer || 'All published'} <small>${count}</small></button>`;
  }).join('')}</div>`;
}

function choosePaperStatus(button) {
  const scope = button.parentElement.dataset.scope;
  const isTimer = button.hasAttribute('data-timer');
  const isCategory = button.hasAttribute('data-category');
  if (isTimer) publishedTimerChoices.set(scope, button.dataset.timer);
  else if (isCategory) paperCategoryChoices.set(scope, button.dataset.category);
  else {
    examStatusChoices.set(scope, button.dataset.status);
    publishedTimerChoices.delete(scope);
  }
  renderExamPage();
  document.querySelector(`.paper-status-tabs[data-scope="${CSS.escape(scope)}"] [data-${isTimer ? 'timer' : isCategory ? 'category' : 'status'}][aria-pressed="true"]`)?.focus();
}

function renderExamPage() {
  const tbody = document.getElementById('examPageRows');
  if (!tbody) return;
  const data = getData();
  const folders = data.examFolders || [];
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
    const folder = folderById.get(e.folderId || e.folder?.id) || e.folder;
    const groupLabel = e.groupId ? '<span class="badge badge-grey">Folder members</span>' : '<span class="badge badge-amber">Open access</span>';
    return `<tr class="exam-navigation-row" data-paper-id="${escapeAttr(e.id)}" data-paper-folder="${escapeAttr(folder?.id || '')}" onclick="if (!event.target.closest('button')) openQuestionFolder('${e.id}')">
      <td>${paperGrip(e)}</td>
      <td>${escapeHTML(e.subject)}</td>
      <td>${folder ? `<span class="exam-folder-label">${escapeHTML(folder.name)}</span>` : '<span class="table-muted">Unfiled</span>'}</td>
      <td>${groupLabel}</td>
      <td>${paperStatusBadge(e)}</td>
      <td class="table-muted">${e.timerEnabled === false ? "Open anytime" : startStr}</td>
        <td><span class="badge badge-grey">${paperCategory(e) === 'MOCK' ? 'Mock test' : 'Weekly test'}</span></td>
        <td>${e.timerEnabled === false ? 'No timer' : `${e.duration} min`}</td>
      <td>${Number(e.totalMarks || 100)} total · ${Number(e.passMarks || 40)} pass</td>
      <td class="exam-question-cell"><strong>${qCount}</strong> <button class="btn btn-ghost btn-sm" onclick="openQuestionFolder('${e.id}')">View</button></td>
      <td class="row-actions">
        <button class="btn btn-outline btn-sm" onclick="addQuestionsForExam('${e.id}')">Add Questions</button>
        <button class="btn btn-outline btn-sm" onclick="copyExamPaper('${e.id}')">Copy</button>
        <button class="btn btn-outline btn-sm" onclick="openEditExam('${e.id}')">Edit</button>
        ${e.status==='draft'?`<button class="btn btn-green btn-sm" onclick="publishExam('${e.id}')">Publish</button>`:''}
        <span class="paper-review-actions">
          ${paperReviewButton(e)}
          <button class="btn btn-ghost btn-sm force-logout-btn" onclick="deleteExam('${e.id}')">Delete</button>
        </span>
      </td>
    </tr>`;
  }).join('') || `<tr><td colspan="11" class="table-empty">${search || status || selectedFolder ? 'No papers match these filters. Try clearing a filter.' : 'No examination papers yet. Create one above.'}</td></tr>`;
  syncFolderRows();
}

async function copyExamPaper(examId) {
  const source = getExams().find(exam => exam.id === examId);
  if (!source) return;
  document.getElementById('copyExamId').value = examId;
  document.getElementById('copyExamTitle').value = `${source.title} (Copy)`;
  document.getElementById('copyExamDuration').value = Number(source.duration || 60);
  document.getElementById('copyExamReview').checked = Boolean(source.reviewEnabled);
  document.getElementById('copyExamTimer').value = source.timerEnabled === false ? 'open' : 'timed';
  document.getElementById('copyExamStart').value = toLocal(new Date(Date.now() + 86400000));
  toggleCopyExamFields();
  const select = document.getElementById('copyExamFolder');
  select.innerHTML = '<option value="">Unfiled</option>' + getExamFolders().map(folder => `<option value="${escapeAttr(folder.id)}">${escapeHTML(folder.name)}</option>`).join('');
  select.value = source.folderId || '';
  document.getElementById('copyExamModal').classList.remove('is-hidden');
  focusField('copyExamTitle');
}

function toggleCopyExamFields() {
  const open = document.getElementById('copyExamTimer')?.value === 'open';
  const startField = document.getElementById('copyExamStart')?.closest('.input-group');
  const durationField = document.getElementById('copyExamScheduleField');
  if (startField) startField.style.display = open ? 'none' : '';
  if (durationField) durationField.style.display = open ? 'none' : '';
  const help = document.getElementById('copyExamTypeHelp');
  if (help) help.textContent = open ? 'Available anytime while published; students submit when ready.' : 'Starts at the selected time and closes after the duration.';
}

async function submitCopyExam() {
  const source = getExams().find(exam => exam.id === document.getElementById('copyExamId').value);
  const title = document.getElementById('copyExamTitle').value.trim();
  const openMock = document.getElementById('copyExamTimer').value === 'open';
  const startAt = openMock ? new Date().toISOString() : new Date(document.getElementById('copyExamStart').value).toISOString();
  const durationMinutes = openMock ? 60 : Number(document.getElementById('copyExamDuration').value);
  if (!source || title.length < 3 || !Number.isInteger(durationMinutes) || durationMinutes < 5 || Number.isNaN(Date.parse(startAt))) return showToast('Complete the copy details first.', 'error');
  try {
    const result = await window.BrightAPI.copyExam(source.id, {
      title, folderId: document.getElementById('copyExamFolder').value || null, startAt, durationMinutes,
      timerEnabled: document.getElementById('copyExamTimer').value === 'timed', reviewEnabled: document.getElementById('copyExamReview').checked
    });
    upsertExamLocal(result.exam);
    closeModal('copyExamModal');
    renderExamPage();
    showToast('Paper copied as a draft.', 'success');
  } catch (error) { showToast(error.message || 'Could not copy the paper.', 'error'); }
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

function paperReviewButton(exam, inFolder = false) {
  const state = exam.reviewEnabled ? 'open' : 'closed';
  const icon = exam.reviewEnabled
    ? '<path d="M12 20H4V4h8m2 11-4 1 1-4 7-7 3 3-7 7Z"/>'
    : '<path d="m5 12 4 4L19 6"/>';
  return `<button type="button" class="btn btn-sm paper-review-button review-${state}" title="Change student review settings" onclick="openReviewControl('${escapeAttr(exam.id)}')">${inFolder ? `<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${icon}</svg>` : ''}Review ${state}</button>`;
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
  const previousFolder = list.querySelector('.folder-tile[aria-expanded="true"]')?.dataset.folder;
  if (openFolder === undefined) openFolder = previousFolder;
  const allFolders = [{ id: '', name: 'Unfiled' }, ...folders];
  const activeFolder = allFolders.find(folder => folder.id === openFolder);
  const opening = activeFolder && openFolder !== previousFolder;
  const tiles = allFolders.map(folder => {
    const id = escapeAttr(folder.id);
    const count = papersByFolder.get(folder.id)?.length || 0;
    return `<button type="button" class="folder-tile exam-folder-shortcut" data-folder="${id}" id="folder-tab-${id}" aria-controls="papers-${id}" aria-expanded="${folder === activeFolder}" onclick="togglePaperFolder(this)">
      <strong>${escapeHTML(folder.name)}</strong><small>${count} ${count === 1 ? 'paper' : 'papers'}
        ${id ? `<span class="badge badge-amber" id="folder-pending-${id}"${folder.pendingRequestCount ? '' : ' hidden'}>${folder.pendingRequestCount || 0} pending</span>` : ''}</small>
    </button>`;
  }).join('');
  const panels = allFolders.map(folder => {
    const id = escapeAttr(folder.id);
    if (folder !== activeFolder) return `<div id="papers-${id}" hidden></div>`;
    const papers = papersByFolder.get(folder.id) || [];
    paperCategoryChoices.delete(folder.id);
    const filtered = papers.filter(paper => matchesPaperFilters(folder.id, paper)).sort(newestPaper);
    const unfiledOptions = id ? (papersByFolder.get('') || [])
      .map(exam => `<option value="${escapeAttr(exam.id)}">${escapeHTML(exam.title)}</option>`).join('') : '';
    return `<section id="papers-${id}" class="folder-panel${opening ? ' is-opening' : ''}" data-folder="${id}" aria-labelledby="folder-tab-${id}">
      <header class="paper-folder-header">
        <div class="paper-folder-heading">
          <h3>${escapeHTML(folder.name)}</h3>
          ${id ? `<span>${folder.accessGroupId ? 'Folder members' : 'Open access'}</span>` : ''}
        </div>
        <div class="paper-folder-actions">
          <button type="button" class="btn btn-primary btn-sm" onclick="openExamModal(); document.getElementById('newExamFolder').value='${id}'">New paper</button>
          ${id ? `<button type="button" class="btn btn-outline btn-sm" id="folder-access-${id}" data-folder-id="${id}" data-requests="${Boolean(folder.pendingRequestCount)}" onclick="openFolderAccess(this.dataset.folderId, this.dataset.requests === 'true', this)">${folder.pendingRequestCount ? `Review requests (${folder.pendingRequestCount})` : 'Access'}</button>
          <details class="paper-folder-settings">
            <summary class="btn btn-ghost btn-sm">Folder settings</summary>
            <form class="paper-folder-row" onsubmit="saveExamFolder(event, '${id}')">
              <input aria-label="Folder name" class="input-field" value="${escapeAttr(folder.name)}" maxlength="120" required>
              <button class="btn btn-outline btn-sm">Rename</button>
              <button type="button" class="btn btn-ghost btn-sm" onclick="copyExamFolder('${id}')">Copy folder</button>
              <button type="button" class="btn btn-ghost btn-sm" onclick="deleteExamFolder('${id}')">Delete folder</button>
            </form>
          </details>` : ''}
        </div>
      </header>
      <div class="paper-folder-body">
        ${unfiledOptions ? `<form class="paper-folder-row paper-folder-file" onsubmit="event.preventDefault(); filePaper(this.elements.paper.value, '${id}')"><select class="input-field" name="paper" aria-label="Unfiled paper" required><option value="">Choose an unfiled paper</option>${unfiledOptions}</select><button class="btn btn-outline btn-sm">Add paper</button></form>` : ''}
        <div class="folder-category-grid">${['WEEKLY','MOCK'].map(category => {
          const label = category === 'MOCK' ? 'Mock tests' : 'Weekly tests';
          const categoryPapers = filtered.filter(paper => paperCategory(paper) === category);
          return `<section class="folder-category-column" aria-labelledby="${id}-${category}-heading">
            <header class="folder-category-header"><div><h4 id="${id}-${category}-heading">${label}</h4><span>${categoryPapers.length} ${categoryPapers.length === 1 ? 'paper' : 'papers'}</span></div>
              <button type="button" class="btn btn-outline btn-sm" onclick="openExamModal(); document.getElementById('newExamFolder').value='${id}'; document.getElementById('newExamCategory').value='${category}'">+ Add ${category === 'MOCK' ? 'mock' : 'weekly test'}</button></header>
            <div class="paper-folder-papers">${categoryPapers.length ? '<div class="paper-folder-columns"><span>Paper</span><span>Status</span><span>Actions</span></div>' : `<p class="paper-folder-empty">No ${category === 'MOCK' ? 'mock' : 'weekly'} tests yet.</p>`}
          ${categoryPapers.map(exam => `<div class="paper-folder-row filed-paper" data-paper-id="${escapeAttr(exam.id)}">
            <div class="paper-summary">${paperGrip(exam)}<div class="paper-meta"><span>${Number(exam.questionCount || exam.questions?.length || 0)} questions</span><span>${exam.timerEnabled === false ? 'Open mock' : `${Number(exam.duration || 0)} min`}</span><span>${exam.status === 'published' ? 'Published' : 'Draft'}</span></div></div>
            ${paperReviewButton(exam, true)}
            <div class="paper-folder-actions">
              <button class="btn btn-outline btn-sm" onclick="addQuestionsForExam('${escapeAttr(exam.id)}')">Add questions</button>
              <button class="btn btn-outline btn-sm" onclick="copyExamPaper('${escapeAttr(exam.id)}')">Copy</button>
              <button class="btn btn-ghost btn-sm" onclick="openEditExam('${escapeAttr(exam.id)}')">Edit</button>
              <button class="btn btn-ghost btn-sm" onclick="openQuestionFolder('${escapeAttr(exam.id)}')">View questions</button>
              <button class="btn btn-ghost btn-sm danger-action" onclick="deleteExam('${escapeAttr(exam.id)}')">Delete</button>
              ${id ? `<button class="btn btn-ghost btn-sm" onclick="filePaper('${escapeAttr(exam.id)}', null)">Unfile</button>` : ''}
            </div>
          </div>`).join('')}</div></section>`;
        }).join('')}</div>
      </div>
    </section>`;
  }).join('');
  list.innerHTML = `<div class="paper-folder-rail">${tiles}</div>${panels}`;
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

function confirmPaperMove(exam, destination) {
  if ((exam.groupId || '') === (destination?.accessGroupId || '')) return false;
  const audience = destination?.accessGroupId ? `members of “${destination.name}”` : 'all active students';
  return confirm(`Move “${exam.title}”? When available, this paper will be accessible to ${audience}.`) || null;
}

async function filePaper(examId, folderId) {
  const data = getData();
  const exam = data.exams.find(item => item.id === examId);
  const destination = data.examFolders.find(item => item.id === folderId) || null;
  if (!exam) return;
  const confirmAccessChange = confirmPaperMove(exam, destination);
  if (confirmAccessChange === null) return;
  try {
    const result = await window.BrightAPI.filePaper(examId, folderId, confirmAccessChange);
    exam.folderId = result.exam.folderId;
    exam.groupId = result.exam.groupId;
    exam.folder = destination;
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

async function copyExamFolder(id) {
  const source = getExamFolders().find(folder => folder.id === id);
  if (!source) return;
  const name = window.prompt('Name for the copied folder', `${source.name} Copy`);
  if (!name?.trim()) return;
  try {
    const { folder } = await window.BrightAPI.copyExamFolder(id, name.trim());
    const data = getData();
    data.examFolders = [...(data.examFolders || []), folder];
    saveSharedData(data); await syncExamsFromApiIfReady(); refreshAll();
    showToast('Folder copied as independent drafts.', 'success');
  } catch (error) { showToast(error.message || 'Could not copy folder.', 'error'); }
}

async function deleteExamFolder(id) {
  const folder = getExamFolders().find(item => item.id === id);
  if (folder?.accessGroupId && folder.examCount) { showToast('Move the papers before deleting this restricted folder.', 'error'); return; }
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
  document.getElementById('newExamSubject').value = '';
  document.getElementById('newExamCategory').value = 'WEEKLY';
  document.getElementById('newExamDuration').value = '60';
  document.getElementById('newExamTotalMarks').value = '100';
  document.getElementById('newExamPassMarks').value = '40';
  document.getElementById('newExamMode').value = 'class';
  document.getElementById('newExamStatus').value = 'draft';
  const now = new Date(); const later = new Date(now.getTime()+7*24*60*60*1000);
  document.getElementById('newExamStart').value = toLocal(later);
  document.getElementById('newExamVisibleAt').value = '';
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
  document.getElementById('newExamSubject').value = exam.subject;
  document.getElementById('newExamCategory').value = exam.examType || 'WEEKLY';
  document.getElementById('newExamDuration').value = exam.duration;
  document.getElementById('newExamTotalMarks').value = exam.totalMarks || 100;
  document.getElementById('newExamPassMarks').value = exam.passMarks || 40;
  document.getElementById('newExamMode').value = exam.timerEnabled === false ? 'mock' : 'class';
  document.getElementById('newExamStatus').value = exam.status;
  document.getElementById('newExamVisibleAt').value = exam.visibleAt ? toLocal(new Date(exam.visibleAt)) : '';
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

function toggleExamTimerFields() {
  const mock = document.getElementById('newExamMode').value === 'mock';
  document.getElementById('classTestSchedule').style.display = mock ? 'none' : '';
  const start = new Date(document.getElementById('newExamStart').value).getTime();
  const minutes = Number(document.getElementById('newExamDuration').value);
  const end = new Date(start + minutes * 60000);
  document.getElementById('examTimingRule').textContent = mock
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
  const folderId = document.getElementById('newExamFolder')?.value || '';
  const subject  = document.getElementById('newExamSubject').value.trim();
  const timerEnabled = document.getElementById('newExamMode').value === 'class';
  const duration = timerEnabled ? Number(document.getElementById('newExamDuration').value) : 60;
  if (!Number.isInteger(duration) || duration < 5 || duration > 360) { showToast('Choose a duration from 5 to 360 minutes.', 'error'); return; }
  const totalMarks = parseInt(document.getElementById('newExamTotalMarks').value) || 100;
  const passMarks = parseInt(document.getElementById('newExamPassMarks').value) || 40;
  const status = options.continueToQuestions ? 'draft' : document.getElementById('newExamStatus').value;
  const editId = document.getElementById('editExamId').value;
  const existing = editId ? getExams().find(e=>e.id===editId) : null;
  const start = timerEnabled ? new Date(document.getElementById('newExamStart').value).getTime() : existing?.start || Date.now();
  const end = start + duration * 60000;

  if (!title||!subject||!duration||!totalMarks||!passMarks||!start||!end) { showToast('Please complete the required paper setup fields.','error'); return; }
  if (passMarks > totalMarks) { showToast('Pass marks cannot be higher than total marks.','error'); return; }
  if (!examDatesAreReasonable(start, end)) { showToast('Please check the exam year. The date looks invalid.','error'); return; }
  if (end <= start) { showToast('End time must be after start time.','error'); return; }

  const confirmAccessChange = Boolean(existing && (existing.folderId || '') !== folderId)
    && confirmPaperMove(existing, getExamFolders().find(folder => folder.id === folderId));
  if (confirmAccessChange === null) return;

  const payload = {
    id: editId || '',
    title,
    folderId,
    confirmAccessChange,
    subject,
    examType: document.getElementById('newExamCategory').value,
    duration,
    totalMarks,
    passMarks,
    timerEnabled,
    status,
    visibleAt: document.getElementById('newExamVisibleAt').value ? new Date(document.getElementById('newExamVisibleAt').value).toISOString() : null,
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
