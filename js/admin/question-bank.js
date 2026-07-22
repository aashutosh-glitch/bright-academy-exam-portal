// ===================== QUESTION BANK =====================
let qFilter = '';
let questionDraftIds = [];
let questionDraftCounter = 0;
let questionSaveInFlight = false;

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
  const count = exam.questions.length;
  const duration = exam.timerEnabled === false ? 'No timer' : `${exam.duration} min`;
  return `<article class="question-folder-card" onclick="openQuestionFolder('${exam.id}')">
    <div class="question-folder-card-head">
      <div class="question-folder-card-icon">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M3 7a2 2 0 0 1 2-2h5l2 2h7a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/></svg>
      </div>
      ${statusBadge(exam.status)}
    </div>
    <div class="question-folder-card-title">${escapeHTML(exam.title)}</div>
    <div class="question-folder-card-meta">${escapeHTML(exam.subject)} · ${duration}</div>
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
  const filtered = selectedExam ? selectedExam.questions.map(q => ({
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
          <span class="question-folder-meta">${e.subject} · ${e.questions.length} question${e.questions.length!==1?'s':''}</span>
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
        <button class="btn btn-primary btn-sm" onclick="showPage('exams',document.querySelectorAll('.nav-item')[1]);openExamModal()">Create Exam</button>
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
    ? `${selectedExam.subject} · ${selectedExam.timerEnabled === false ? 'No timer' : `${selectedExam.duration} min`} · ${selectedExam.status}`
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
    const correctDisplay = type === 'written' ? 'Manual review' : (q.correctKeys || []).join(', ');
    const optionsDisplay = type === 'written'
      ? 'Student writes an answer'
      : Object.entries(q.options || {}).map(([k,v])=>`${k}: ${v}`).join(' · ');
    return `<tr>
      <td class="mono-muted">${i+1}</td>
      <td class="question-text-cell">
        <div class="question-text-line">${q.text}</div>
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

function filterQuestions(val) {
  qFilter = val;
  renderQuestionBank();
}

function normalizeQuestionType(type) {
  const value = String(type || 'single').toLowerCase();
  return value === 'true_false' || value === 'true-false' ? 'true_false' : value;
}

function questionTypeMeta(type) {
  const normalized = normalizeQuestionType(type);
  if (normalized === 'multi') return { label:'Multi', badgeClass:'badge-blue' };
  if (normalized === 'written') return { label:'Written', badgeClass:'badge-amber' };
  if (normalized === 'true_false') return { label:'True/False', badgeClass:'badge-green' };
  return { label:'Single', badgeClass:'badge-grey' };
}

function questionDraftTemplate(draftId, number, question={}) {
  const type = normalizeQuestionType(question.type);
  const options = question.options || {};
  const correctKeys = question.correctKeys || ['A'];
  const imageData = question.imageData || '';
  const remarkImageData = question.remarkImageData || '';
  const points = Number(question.points || 1);
  const remarkVideoUrl = question.remarkVideoUrl || '';
  const removeButton = questionDraftIds.length > 1
    ? `<button class="btn btn-ghost btn-sm force-logout-btn" onclick="removeQuestionDraft('${draftId}')">Remove</button>`
    : '';
  const optionRows = ['A','B','C','D'].map(key => `
    <div class="option-row">
      <span class="opt-key">${key}</span>
      <input class="input-field" id="opt_${draftId}_${key}" placeholder="Option ${key} text" value="${escapeHTML(options[key] || '')}">
    </div>
  `).join('');
  const multiChecks = ['A','B','C','D'].map(key => `
    <label class="checkbox-group">
      <input type="checkbox" id="ck_${draftId}_${key}" value="${key}" ${correctKeys.includes(key) ? 'checked' : ''}> Option ${key}
    </label>
  `).join('');

  return `<section class="question-draft-card" data-draft-id="${draftId}">
    <div class="question-draft-head">
      <div>
        <div class="question-draft-label">Question ${number}</div>
        <div class="question-draft-subtitle">Question, options, answer key, marks, and review media.</div>
      </div>
      ${removeButton}
    </div>

    <div class="question-draft-meta-row">
      <div class="input-group">
        <label class="input-label">Type</label>
        <select class="input-field" id="qType_${draftId}" onchange="updateCorrectKeyUI('${draftId}')">
          <option value="single" ${type === 'single' ? 'selected' : ''}>Single answer</option>
          <option value="multi" ${type === 'multi' ? 'selected' : ''}>Multiple answers</option>
          <option value="written" ${type === 'written' ? 'selected' : ''}>Written response</option>
          <option value="true_false" ${type === 'true_false' ? 'selected' : ''}>True / False</option>
        </select>
      </div>
      <div class="input-group">
        <label class="input-label">Marks *</label>
        <input class="input-field" id="qPoints_${draftId}" type="number" min="1" max="100" step="1" value="${points}">
      </div>
    </div>

    ${questionComposerTemplate(draftId, imageData, question.text || '')}

    <div id="answerOptionsUI_${draftId}" class="answer-options-panel">
      <div class="options-editor-label">Answer options</div>
      <div class="options-editor-grid">${optionRows}</div>
    </div>

    <div id="singleKeyUI_${draftId}">
      <div class="input-group">
        <label class="input-label">Correct answer *</label>
        <select class="input-field" id="correctKeySingle_${draftId}">
          ${['A','B','C','D'].map(key => `<option value="${key}" ${correctKeys[0] === key ? 'selected' : ''}>${key}</option>`).join('')}
        </select>
      </div>
    </div>

    <div id="multiKeyUI_${draftId}" class="multi-key-panel is-hidden">
      <div class="options-editor-label">Correct answers (select all that apply) *</div>
      <div class="multi-key-options">${multiChecks}</div>
    </div>

    <div id="trueFalseKeyUI_${draftId}" class="true-false-key-panel is-hidden">
      <div class="options-editor-label">Correct answer *</div>
      <div class="true-false-choice-grid">
        <label class="true-false-choice">
          <input type="radio" name="tf_${draftId}" id="tf_${draftId}_TRUE" value="TRUE" ${!correctKeys.includes('FALSE') ? 'checked' : ''}>
          <span>True</span>
        </label>
        <label class="true-false-choice">
          <input type="radio" name="tf_${draftId}" id="tf_${draftId}_FALSE" value="FALSE" ${correctKeys.includes('FALSE') ? 'checked' : ''}>
          <span>False</span>
        </label>
      </div>
    </div>

    <div id="writtenAnswerUI_${draftId}" class="written-answer-panel is-hidden">
      <strong>Written response</strong>
      <span>Students will type their own answer. It is saved with the submission and shown in review for teacher assessment.</span>
    </div>

    <div class="input-group">
      <label class="input-label">Teacher explanation / remark</label>
      <textarea class="remark-editor-area" id="qRemark_${draftId}" placeholder="Explain why the correct answer(s) are right. This will be shown to students during paper review if review is enabled...">${escapeHTML(question.remark || '')}</textarea>
    </div>

    ${questionReviewMediaTemplate(draftId, remarkImageData, remarkVideoUrl)}
  </section>`;
}

function questionComposerTemplate(draftId, imageData, text='') {
  return `<div class="question-composer">
    <label class="input-label">Question *</label>
    <div class="question-composer-box">
      <textarea class="input-field question-composer-text" id="qText_${draftId}" rows="4" placeholder="Write the question here. Add a table, diagram, or supporting photo when needed.">${escapeHTML(text)}</textarea>
      ${questionImageUploadTemplate(draftId, 'imageData', 'Question photo', imageData, { compact:true })}
    </div>
  </div>`;
}

function questionImageUploadTemplate(draftId, field, label, value='') {
  const options = typeof arguments[4] === 'object' ? arguments[4] : {};
  const inputId = `${field}_${draftId}`;
  const fileId = `${field}File_${draftId}`;
  const hasImage = Boolean(value);
  const compactClass = options.compact ? 'question-image-editor compact-upload' : 'question-image-editor';
  return `<div class="input-group ${compactClass}">
    <label class="input-label">${label}</label>
    <input type="hidden" id="${inputId}" value="${escapeAttr(value)}">
    <input class="is-hidden" type="file" accept="image/png,image/jpeg,image/webp" id="${fileId}" onchange="handleQuestionImageFile('${draftId}','${field}',this.files && this.files[0])">
    <div class="question-dropzone ${hasImage ? 'has-image' : ''}" onclick="document.getElementById('${fileId}').click()" ondragover="event.preventDefault();this.classList.add('drag-over')" ondragleave="this.classList.remove('drag-over')" ondrop="handleQuestionImageDrop(event,'${draftId}','${field}')">
      <div class="question-upload-icon" aria-hidden="true">+</div>
      <div>
        <div class="question-dropzone-copy">${hasImage ? 'Replace photo' : 'Select photo'}</div>
        <div class="question-dropzone-sub">PNG, JPG, WEBP. Use for tables and diagrams.</div>
      </div>
    </div>
    <div class="question-image-preview" id="${field}Preview_${draftId}" style="${hasImage ? '' : 'display:none'}">
      ${hasImage ? `<img src="${escapeAttr(value)}" alt="${escapeHTML(label)}">` : ''}
      <button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="clearQuestionImage('${draftId}','${field}')">Remove image</button>
    </div>
  </div>`;
}

function questionReviewMediaTemplate(draftId, imageValue='', videoValue='') {
  const fileId = `remarkMediaFile_${draftId}`;
  const hasMedia = Boolean(imageValue || videoValue);
  return `<div class="input-group question-review-media-editor">
    <label class="input-label">Review attachment</label>
    <input type="hidden" id="remarkImageData_${draftId}" value="${escapeAttr(imageValue)}">
    <input type="hidden" id="remarkVideoData_${draftId}" value="${escapeAttr(videoValue)}">
    <input class="is-hidden" type="file" accept="image/png,image/jpeg,image/webp,video/mp4,video/webm,video/ogg" id="${fileId}" onchange="handleQuestionReviewMediaFile('${draftId}',this.files && this.files[0])">
    <div class="question-dropzone review-media-dropzone ${hasMedia ? 'has-image' : ''}" onclick="document.getElementById('${fileId}').click()" ondragover="event.preventDefault();this.classList.add('drag-over')" ondragleave="this.classList.remove('drag-over')" ondrop="handleQuestionReviewMediaDrop(event,'${draftId}')">
      <div class="question-upload-icon" aria-hidden="true">+</div>
      <div>
        <div class="question-dropzone-copy">${hasMedia ? 'Replace attachment' : 'Select photo or video'}</div>
        <div class="question-dropzone-sub">Add one explanation photo or video for the review screen.</div>
      </div>
    </div>
    <div class="question-media-preview" id="remarkMediaPreview_${draftId}" style="${hasMedia ? '' : 'display:none'}">
      ${imageValue ? `<img src="${escapeAttr(imageValue)}" alt="Review attachment">` : ''}
      ${videoValue ? `<video controls src="${escapeAttr(videoValue)}"></video>` : ''}
      ${hasMedia ? `<button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="clearQuestionReviewMedia('${draftId}')">Remove attachment</button>` : ''}
    </div>
  </div>`;
}

function escapeAttr(value) {
  return String(value || '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}

function handleQuestionImageDrop(event, draftId, field) {
  event.preventDefault();
  event.currentTarget.classList.remove('drag-over');
  const file = event.dataTransfer?.files?.[0];
  handleQuestionImageFile(draftId, field, file);
}

function handleQuestionImageFile(draftId, field, file) {
  if (!file) return;
  if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) {
    showToast('Please upload PNG, JPG, JPEG, or WEBP image.', 'error');
    return;
  }
  if (file.size > 1_500_000) {
    showToast('Image is too large. Please keep it under 1.5 MB.', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => setQuestionImage(draftId, field, String(reader.result || ''));
  reader.onerror = () => showToast('Could not read image file.', 'error');
  reader.readAsDataURL(file);
}

function setQuestionImage(draftId, field, dataUrl) {
  const input = document.getElementById(`${field}_${draftId}`);
  const preview = document.getElementById(`${field}Preview_${draftId}`);
  if (input) input.value = dataUrl;
  if (preview) {
    preview.style.display = dataUrl ? 'flex' : 'none';
    preview.innerHTML = dataUrl
      ? `<img src="${escapeAttr(dataUrl)}" alt="Question attachment"><button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="clearQuestionImage('${draftId}','${field}')">Remove image</button>`
      : '';
  }
}

function clearQuestionImage(draftId, field) {
  setQuestionImage(draftId, field, '');
}

function handleQuestionReviewMediaDrop(event, draftId) {
  event.preventDefault();
  event.currentTarget.classList.remove('drag-over');
  const file = event.dataTransfer?.files?.[0];
  handleQuestionReviewMediaFile(draftId, file);
}

function handleQuestionReviewMediaFile(draftId, file) {
  if (!file) return;
  if (/^image\/(png|jpe?g|webp)$/i.test(file.type)) {
    handleQuestionReviewImageFile(draftId, file);
    return;
  }
  if (/^video\/(mp4|webm|ogg)$/i.test(file.type)) {
    handleQuestionReviewVideoFile(draftId, file);
    return;
  }
  showToast('Please select a PNG, JPG, WEBP, MP4, WEBM, or OGG file.', 'error');
}

function handleQuestionReviewImageFile(draftId, file) {
  if (file.size > 1_500_000) {
    showToast('Photo is too large. Please keep it under 1.5 MB.', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => setQuestionReviewMedia(draftId, { imageData: String(reader.result || ''), videoData: '' });
  reader.onerror = () => showToast('Could not read photo file.', 'error');
  reader.readAsDataURL(file);
}

function handleQuestionReviewVideoFile(draftId, file) {
  if (file.size > 20_000_000) {
    showToast('Video is too large for local storage. Keep it under 20 MB for now.', 'error');
    return;
  }
  const reader = new FileReader();
  reader.onload = () => setQuestionReviewMedia(draftId, { imageData: '', videoData: String(reader.result || '') });
  reader.onerror = () => showToast('Could not read video file.', 'error');
  reader.readAsDataURL(file);
}

function setQuestionReviewMedia(draftId, { imageData='', videoData='' }={}) {
  const imageInput = document.getElementById(`remarkImageData_${draftId}`);
  const videoInput = document.getElementById(`remarkVideoData_${draftId}`);
  const preview = document.getElementById(`remarkMediaPreview_${draftId}`);
  if (imageInput) imageInput.value = imageData;
  if (videoInput) videoInput.value = videoData;
  if (preview) {
    const hasMedia = Boolean(imageData || videoData);
    preview.style.display = hasMedia ? 'flex' : 'none';
    preview.innerHTML = hasMedia
      ? `${imageData ? `<img src="${escapeAttr(imageData)}" alt="Review attachment">` : ''}${videoData ? `<video controls src="${escapeAttr(videoData)}"></video>` : ''}<button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="clearQuestionReviewMedia('${draftId}')">Remove attachment</button>`
      : '';
  }
}

function clearQuestionReviewMedia(draftId) {
  setQuestionReviewMedia(draftId);
}

function bindQuestionDraftEnterFlow(draftId) {
  bindEnterAdvance(`qType_${draftId}`, `qPoints_${draftId}`);
  bindEnterAdvance(`qPoints_${draftId}`, `qText_${draftId}`);
  bindEnterAdvance(`qText_${draftId}`, `opt_${draftId}_A`, { allowShiftNewline:true });
  bindEnterAdvance(`opt_${draftId}_A`, `opt_${draftId}_B`);
  bindEnterAdvance(`opt_${draftId}_B`, `opt_${draftId}_C`);
  bindEnterAdvance(`opt_${draftId}_C`, `opt_${draftId}_D`);
  bindEnterAdvance(`opt_${draftId}_D`, () => {
    const typeEl = document.getElementById(`qType_${draftId}`);
    if (typeEl?.value === 'multi') focusField(`ck_${draftId}_A`);
    else if (typeEl?.value === 'true_false') focusField(`tf_${draftId}_TRUE`);
    else focusField(typeEl?.value === 'written' ? `qRemark_${draftId}` : `correctKeySingle_${draftId}`);
  });
  bindEnterAdvance(`correctKeySingle_${draftId}`, `qRemark_${draftId}`);
  ['A','B','C'].forEach((key, index) => bindEnterAdvance(`ck_${draftId}_${key}`, `ck_${draftId}_${['B','C','D'][index]}`));
  bindEnterAdvance(`ck_${draftId}_D`, `qRemark_${draftId}`);
}

function renderQuestionDrafts(questions=[]) {
  const list = document.getElementById('questionDraftList');
  if (!list) return;
  list.innerHTML = questionDraftIds.map((draftId, index) => questionDraftTemplate(draftId, index + 1, questions[index] || {})).join('');
  questionDraftIds.forEach(draftId => {
    updateCorrectKeyUI(draftId);
    bindQuestionDraftEnterFlow(draftId);
  });
  const saveBtn = document.getElementById('saveQuestionBtn');
  const editId = document.getElementById('editQuestionId')?.value;
  if (saveBtn) saveBtn.textContent = editId || questionDraftIds.length === 1 ? 'Save Question' : 'Save Questions';
}

function addQuestionDraft(question={}) {
  const draftId = `draft${++questionDraftCounter}`;
  questionDraftIds.push(draftId);
  renderQuestionDrafts([...collectQuestionDraftValues({ allowPartial:true }), question]);
  const targetId = `qText_${draftId}`;
  setTimeout(()=>focusField(targetId), 50);
}

function removeQuestionDraft(draftId) {
  if (questionDraftIds.length <= 1) return;
  const values = collectQuestionDraftValues({ allowPartial:true });
  const removeIndex = questionDraftIds.indexOf(draftId);
  questionDraftIds = questionDraftIds.filter(id => id !== draftId);
  values.splice(removeIndex, 1);
  renderQuestionDrafts(values);
}

function updateCorrectKeyUI(draftId) {
  const typeEl = document.getElementById(`qType_${draftId}`);
  const optionsEl = document.getElementById(`answerOptionsUI_${draftId}`);
  const singleEl = document.getElementById(`singleKeyUI_${draftId}`);
  const multiEl = document.getElementById(`multiKeyUI_${draftId}`);
  const writtenEl = document.getElementById(`writtenAnswerUI_${draftId}`);
  const trueFalseEl = document.getElementById(`trueFalseKeyUI_${draftId}`);
  if (!typeEl || !singleEl || !multiEl || !writtenEl || !trueFalseEl || !optionsEl) return;
  singleEl.style.display = typeEl.value === 'single' ? 'block' : 'none';
  multiEl.style.display = typeEl.value === 'multi' ? 'block' : 'none';
  trueFalseEl.style.display = typeEl.value === 'true_false' ? 'block' : 'none';
  writtenEl.style.display = typeEl.value === 'written' ? 'flex' : 'none';
  optionsEl.style.display = (typeEl.value === 'single' || typeEl.value === 'multi') ? 'block' : 'none';
}

function getDraftQuestionData(draftId, index, opts={}) {
  const text = document.getElementById(`qText_${draftId}`)?.value.trim() || '';
  const remark = document.getElementById(`qRemark_${draftId}`)?.value.trim() || '';
  const imageData = document.getElementById(`imageData_${draftId}`)?.value || '';
  const remarkImageData = document.getElementById(`remarkImageData_${draftId}`)?.value || '';
  const remarkVideoUrl = document.getElementById(`remarkVideoData_${draftId}`)?.value || '';
  const points = Number(document.getElementById(`qPoints_${draftId}`)?.value || 1);
  const type = normalizeQuestionType(document.getElementById(`qType_${draftId}`)?.value || 'single');
  const options = {};
  ['A','B','C','D'].forEach(key => {
    options[key] = document.getElementById(`opt_${draftId}_${key}`)?.value.trim() || '';
  });

  if (opts.allowPartial) {
    if (type === 'written') return { text, type, options: {}, correctKeys: [], remark, imageData, remarkImageData, remarkVideoUrl, points };
    if (type === 'true_false') {
      const tfKey = document.querySelector(`input[name="tf_${draftId}"]:checked`)?.value || 'TRUE';
      return { text, type, options: { TRUE:'True', FALSE:'False' }, correctKeys: [tfKey], remark, imageData, remarkImageData, remarkVideoUrl, points };
    }
    const correctKeys = type === 'single'
      ? [document.getElementById(`correctKeySingle_${draftId}`)?.value || 'A']
      : ['A','B','C','D'].filter(key => document.getElementById(`ck_${draftId}_${key}`)?.checked);
    return { text, type, options, correctKeys, remark, imageData, remarkImageData, remarkVideoUrl, points };
  }

  const label = `Question ${index + 1}`;
  if (!text) throw new Error(`${label}: please enter question text.`);
  if (!Number.isInteger(points) || points < 1 || points > 100) throw new Error(`${label}: marks must be a whole number from 1 to 100.`);

  if (type === 'written') {
    return { text, type, options: {}, correctKeys: [], remark, imageData, remarkImageData, remarkVideoUrl, points };
  }

  if (type === 'true_false') {
    const correctKey = document.querySelector(`input[name="tf_${draftId}"]:checked`)?.value;
    if (!correctKey) throw new Error(`${label}: select whether the answer is True or False.`);
    return { text, type, options: { TRUE:'True', FALSE:'False' }, correctKeys: [correctKey], remark, imageData, remarkImageData, remarkVideoUrl, points };
  }

  const missingOptions = ['A','B','C','D'].filter(key => !options[key]);
  if (missingOptions.length) throw new Error(`${label}: please fill option ${missingOptions.join(', ')}.`);

  let correctKeys = [];
  if (type === 'single') {
    correctKeys = [document.getElementById(`correctKeySingle_${draftId}`).value];
  } else {
    correctKeys = ['A','B','C','D'].filter(key => document.getElementById(`ck_${draftId}_${key}`).checked);
    if (correctKeys.length < 2) throw new Error(`${label}: select at least 2 correct answers for a multi-answer question.`);
  }

  return { text, type, options, correctKeys, remark, imageData, remarkImageData, remarkVideoUrl, points };
}

function collectQuestionDraftValues(opts={}) {
  return questionDraftIds.map((draftId, index) => getDraftQuestionData(draftId, index, opts));
}

function openQuestionModal(preselectedExamId) {
  const examId = preselectedExamId || qFilter;
  const exam = getExams().find(e=>e.id===examId);
  if (!exam) { showToast('Open an exam folder before adding a question.','error'); return; }
  questionDraftIds = [`draft${++questionDraftCounter}`];
  document.getElementById('qModalTitle').textContent = 'Add Questions';
  document.getElementById('editQuestionId').value = '';
  populateExamDropdowns();
  document.getElementById('qExamAssign').value = examId;
  document.getElementById('qExamContext').innerHTML = `<strong>${exam.title}</strong><span>${exam.subject} · ${exam.status}</span>`;
  document.getElementById('addQuestionDraftBtn').style.display = 'inline-flex';
  document.getElementById('saveQuestionBtn').textContent = 'Save Question';
  renderQuestionDrafts();
  document.getElementById('questionModal').style.display = 'flex';
  setTimeout(()=>focusField(questionDraftIds[0] ? `qText_${questionDraftIds[0]}` : ''), 50);
}

function openEditQuestion(examId, qId) {
  const exam = getExams().find(e=>e.id===examId);
  if (!exam) return;
  const q = exam.questions.find(q=>q.id===qId);
  if (!q) return;

  questionDraftIds = [`draft${++questionDraftCounter}`];
  document.getElementById('qModalTitle').textContent = 'Edit Question';
  document.getElementById('editQuestionId').value = qId;

  populateExamDropdowns();
  document.getElementById('qExamAssign').value = examId;
  document.getElementById('qExamContext').innerHTML = `<strong>${exam.title}</strong><span>${exam.subject} · ${exam.status}</span>`;
  document.getElementById('addQuestionDraftBtn').style.display = 'none';
  document.getElementById('saveQuestionBtn').textContent = 'Save Question';
  renderQuestionDrafts([q]);
  document.getElementById('questionModal').style.display = 'flex';
  setTimeout(()=>focusField(`qText_${questionDraftIds[0]}`), 50);
}

async function saveQuestion() {
  if (questionSaveInFlight) return;
  const examId = document.getElementById('qExamAssign').value;
  const editId = document.getElementById('editQuestionId').value;
  const saveBtn = document.getElementById('saveQuestionBtn');

  if (!examId) { showToast('Please select an exam.','error'); return; }

  let draftQuestions = [];
  try {
    draftQuestions = collectQuestionDraftValues();
  } catch(e) {
    showToast(e.message || 'Please complete every question.', 'error');
    return;
  }

  const exam = getExams().find(e=>e.id===examId);
  if (!exam) { showToast('Exam not found.','error'); return; }
  if (!draftQuestions.length) { showToast('Add at least one question.','error'); return; }

  try {
    questionSaveInFlight = true;
    if (saveBtn) {
      saveBtn.disabled = true;
      saveBtn.dataset.originalText = saveBtn.textContent;
      saveBtn.textContent = editId ? 'Saving...' : 'Saving questions...';
    }
    const baseOrder = (exam.questions || []).length;
    let savedCount = 0;
    for (const [index, question] of draftQuestions.entries()) {
      const result = await window.BrightAPI.saveQuestion({
        examId,
        questionId: editId || undefined,
        question: {
          ...question,
          sortOrder: editId ? undefined : baseOrder + index
        }
      });
      const savedQuestion = upsertQuestionLocal(examId, result.question);
      addAuditEntry(editId ? 'QUESTION_UPDATED' : 'QUESTION_CREATED', savedQuestion.id);
      savedCount++;
    }
    await syncExamsFromApiIfReady();
    closeModal('questionModal');
    qFilter = examId;
    refreshAll();
    showToast(editId
      ? 'Question updated.'
      : `${savedCount} question${savedCount!==1?'s':''} added to "${exam.title}".`, 'success');
  } catch(e) {
    showToast(e.message || 'Could not save question.', 'error');
  } finally {
    questionSaveInFlight = false;
    if (saveBtn) {
      saveBtn.disabled = false;
      saveBtn.textContent = saveBtn.dataset.originalText || 'Save Question';
      delete saveBtn.dataset.originalText;
    }
  }
}

async function deleteQuestion(examId, qId) {
  return runAdminActionOnce(`question:delete:${qId}`, async () => {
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
  }, { busyText: 'Deleting...' });
}
