function boldQuestionSelection(fieldId) {
  const field = document.getElementById(fieldId);
  if (!field) return;
  const hasSelection = field.selectionStart !== field.selectionEnd;
  const start = hasSelection ? field.selectionStart : 0;
  const end = hasSelection ? field.selectionEnd : field.value.length;
  const selected = field.value.slice(start, end);
  field.focus();
  if (!selected.trim()) return;

  const text = selected.replace(/\*\*([\s\S]+?)\*\*/g, '$1');
  const replacement = `**${text}**`;
  if (replacement === selected
    || (hasSelection && field.value.slice(Math.max(0, start - 2), start) === '**' && field.value.slice(end, end + 2) === '**')) return;
  if (field.maxLength >= 0 && field.value.length - selected.length + replacement.length > field.maxLength) {
    showToast('Shorten the text before applying bold.');
    return;
  }
  field.setRangeText(replacement, start, end, 'select');
  field.setSelectionRange(start + 2, start + 2 + text.length);
}

function questionImageUploadTemplate(draftId, field, label, value='') {
  const inputId = `${field}_${draftId}`;
  const fileId = `${field}File_${draftId}`;
  const hasImage = Boolean(value);
  return `<div class="question-image-editor">
    <input type="hidden" id="${inputId}" value="${escapeAttr(value)}">
    <input class="is-hidden" type="file" accept="image/png,image/jpeg,image/webp" id="${fileId}" onchange="handleQuestionImageFile('${draftId}','${field}',this.files && this.files[0])">
    <button class="question-dropzone ${hasImage ? 'has-image' : ''}" type="button" id="${field}Choose_${draftId}"
      onclick="document.getElementById('${fileId}').click()"
      ondragover="event.preventDefault();this.classList.add('drag-over')"
      ondragleave="this.classList.remove('drag-over')"
      ondrop="handleQuestionImageDrop(event,'${draftId}','${field}')">
      <span class="question-upload-icon" aria-hidden="true">+</span>
      <span>
        <span class="question-dropzone-copy">${hasImage ? 'Replace photo' : 'Select photo'}</span>
        <span class="question-dropzone-sub">Drop a PNG, JPG, or WEBP here.</span>
      </span>
    </button>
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
  const choose = document.getElementById(`${field}Choose_${draftId}`);
  if (choose) {
    choose.querySelector('.question-dropzone-copy').textContent = dataUrl ? 'Replace photo' : 'Select photo';
    choose.classList.toggle('has-image', Boolean(dataUrl));
  }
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
    document.querySelector(`#questionOptions_${draftId} [data-choice-mode="${document.getElementById(`qType_${draftId}`)?.value}"] input`)?.focus();
  })));
}


function fillQuestionOptions(draftId) {
  const source = document.getElementById(`optionPaste_${draftId}`);
  const status = document.getElementById(`optionPasteStatus_${draftId}`);
  const lines = source.value.split(/\r\n|\n|\r/).map(line => line.trim()).filter(Boolean);
  if (!lines.length) {
    status.textContent = 'Paste at least one answer.';
    return;
  }
  const inputs = [...document.querySelectorAll(`#questionOptions_${draftId} .question-option-input`)];
  const style = document.getElementById(`optionLabelStyle_${draftId}`)?.value;
  const byKey = new Map(inputs.map(input => [input.closest('[data-option-key]').dataset.optionKey, input]));
  const keys = [...byKey.keys()];
  for (let index = 0; keys.length < Math.max(lines.length, 26); index++) {
    const key = contentTableColumnLabel(index);
    if (!keys.includes(key)) keys.push(key);
  }
  const label = /^(?:\(([a-z]|[ivxlcdm]+|[1-9]\d*)\)|([a-z]|[ivxlcdm]+|[1-9]\d*)[.)])\s+/i;
  const labelled = label.test(lines[0]);
  const pastedLabels = labelled ? lines.flatMap(line => {
    const match = line.match(label);
    return match ? [(match[1] || match[2]).toLowerCase()] : [];
  }) : [];
  const alphabeticalKeys = [...keys].sort((a, b) => a.length - b.length || a.localeCompare(b));
  const byLabel = [style === 'roman' ? 'roman' : 'letters', style === 'roman' ? 'letters' : 'roman', 'numbered']
    .map(labelStyle => new Map(alphabeticalKeys.map((key, index) => [
      labelStyle === 'numbered' ? String(index + 1) : questionOptionLabel(key, { __optionLabelStyle: labelStyle }).toLowerCase(), key
    ])))
    .find(labels => pastedLabels.every(value => labels.has(value)));
  if (!byLabel) {
    status.textContent = 'Use one consistent label style in the pasted list.';
    return;
  }
  const choices = new Map();
  let key;
  for (const [index, line] of lines.entries()) {
    const match = labelled && line.match(label);
    if (labelled && !match) {
      choices.set(key, `${choices.get(key)} ${line}`);
      continue;
    }
    const choiceKey = labelled ? byLabel.get((match[1] || match[2]).toLowerCase()) : keys[index];
    if (choices.has(choiceKey)) {
      status.textContent = 'Each pasted answer needs a separate matching choice box.';
      return;
    }
    key = choiceKey;
    choices.set(choiceKey, labelled ? line.slice(match[0].length) : line);
  }
  source.value = '';
  if ([...choices.keys()].some(key => !byKey.has(key))) {
    const drafts = collectQuestionDraftValues({ allowPartial: true });
    const draft = drafts[questionDraftIds.indexOf(draftId)];
    Object.assign(draft.options, Object.fromEntries(choices));
    renderQuestionDrafts(drafts);
  } else {
    for (const [key, value] of choices) byKey.get(key).value = value;
  }
  document.getElementById(`optionPasteStatus_${draftId}`).textContent = `Filled ${choices.size} answer choice${choices.size === 1 ? '' : 's'}.`;
}

function pasteQuestionWithBold(event) {
  const html = event.clipboardData?.getData('text/html');
  if (!html) return;
  const template = document.createElement('template');
  template.innerHTML = html;
  const text = formattedClipboardText(template.content);
  if (!text.includes('**')) return;
  const field = event.currentTarget;
  const length = field.value.length - (field.selectionEnd - field.selectionStart) + text.length;
  if (field.maxLength >= 0 && length > field.maxLength) return;
  event.preventDefault();
  field.setRangeText(text, field.selectionStart, field.selectionEnd, 'end');
  field.dispatchEvent(new Event('input', { bubbles: true }));
}

function formattedClipboardText(root) {
  // Keep clipboard styles detached so they cannot affect the portal.
  const styles = root.querySelectorAll?.('style');
  const rules = [];
  if (styles?.length && typeof CSSStyleSheet === 'function') {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync(Array.from(styles, style => style.textContent).join('\n'));
    for (const rule of sheet.cssRules) {
      if (rule.selectorText && (rule.style.fontWeight || rule.style.fontFamily)) rules.push(rule);
    }
  }

  const runs = [];
  const blocks = new Set(['P', 'DIV', 'LI', 'TR', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6']);
  function append(text, bold) {
    if (!text) return;
    const last = runs.at(-1);
    if (last?.bold === bold) last.text += text;
    else runs.push({ text, bold });
  }
  function lineBreak() {
    if (runs.length && !runs.at(-1).text.endsWith('\n')) append('\n', false);
  }
  function read(node, bold = false) {
    if (node.nodeType === 3) {
      append(node.textContent.replace(/\s+/g, ' '), bold);
      return;
    }
    const tag = node.tagName;
    if (['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEMPLATE'].includes(tag)) return;
    if (tag === 'BR') {
      append('\n', false);
      return;
    }
    if (blocks.has(tag)) lineBreak();
    let copiedWeight;
    let copiedFamily;
    if (node.matches) {
      for (const rule of rules) {
        if (!node.matches(rule.selectorText)) continue;
        copiedWeight = rule.style.fontWeight || copiedWeight;
        copiedFamily = rule.style.fontFamily || copiedFamily;
      }
    }
    const weight = node.style?.fontWeight || copiedWeight;
    const family = node.style?.fontFamily || copiedFamily;
    const namedBold = /(?:bold|demi|heavy|black)(?:["']|[, -]|$)/i.test(family || '');
    const isBold = weight === 'inherit' ? bold
      : weight && weight !== 'normal' ? weight === 'bold' || weight === 'bolder' || Number(weight) >= 600
      : namedBold || (!weight && (bold || ['B', 'STRONG', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'].includes(tag)));
    for (const child of node.childNodes) read(child, isBold);
    if (blocks.has(tag)) lineBreak();
  }
  read(root);
  return runs.map(run => run.bold ? run.text.replace(/\S(?:.*\S)?/g, value => `**${value}**`) : run.text).join('').trim();
}

function openMatrixPreview(draftId) {
  const dialog = document.getElementById(`matrixPreview_${draftId}`);
  const { options } = getDraftQuestionData(draftId, 0, { allowPartial: true });
  dialog.querySelector('[data-matrix-preview]').innerHTML = matrixQuestionHTML({ id: draftId, options });
  dialog.showModal();
}

function updateMatrixColumnLabels(draftId, column) {
  const inputs = document.querySelectorAll(`#matrixRows_${draftId} .matrix-row-correct input`);
  for (const radio of inputs) {
    if (radio.value === column.dataset.columnId) radio.nextElementSibling.textContent = column.value.trim() || 'Unnamed choice';
  }
}


function updateQuestionOptionLabels(draftId) {
  const control = document.getElementById(`optionLabelStyle_${draftId}`);
  const options = { __optionLabelStyle: control.value };
  const card = control.closest('.question-draft-card');
  for (const label of card.querySelectorAll('[data-option-label]')) {
    const text = questionOptionLabel(label.dataset.optionLabel, options);
    label.textContent = text;
  }
  for (const row of card.querySelectorAll('.option-row')) {
    const text = questionOptionLabel(row.dataset.optionKey, options);
    const input = row.querySelector('.question-option-input');
    input.setAttribute('aria-label', `Option ${text}`);
    input.placeholder = `Option ${text} text`;
    row.querySelector('button')?.setAttribute('aria-label', `Remove option ${text}`);
    for (const key of row.querySelectorAll('.question-choice-key input')) key.setAttribute('aria-label', `Correct choice ${text}`);
  }
}
