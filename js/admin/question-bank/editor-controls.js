function boldQuestionSelection(draftId) {
  const field = document.getElementById(`qText_${draftId}`);
  if (!field) return;
  const start = field.selectionStart;
  const end = field.selectionEnd;
  const selected = field.value.slice(start, end);
  field.setRangeText(`**${selected}**`, start, end, 'select');
  field.setSelectionRange(start + 2, start + 2 + selected.length);
  field.focus();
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
  const optionInputs = Array.from(document.querySelectorAll(`#questionOptions_${draftId} .question-option-input`));
  optionInputs.forEach((input, index) => bindEnterAdvance(input.id, optionInputs[index + 1]?.id || (() => {
    const typeEl = document.getElementById(`qType_${draftId}`);
    if (typeEl?.value === 'multi') focusField(`ck_${draftId}_A`);
    else if (typeEl?.value === 'true_false') focusField(`tf_${draftId}_TRUE`);
    else focusField(typeEl?.value === 'written' ? `qRemark_${draftId}` : `correctKeySingle_${draftId}`);
  })));
  bindEnterAdvance(`correctKeySingle_${draftId}`, `qRemark_${draftId}`);
  const multiKeys = Array.from(document.querySelectorAll(`#multiKeyUI_${draftId} input[type="checkbox"]`));
  multiKeys.forEach((input, index) => bindEnterAdvance(input.id, multiKeys[index + 1]?.id || `qRemark_${draftId}`));
}

