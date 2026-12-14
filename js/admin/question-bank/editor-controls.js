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
      onpaste="pasteQuestionWithBold(event,'${draftId}','${field}')"
      ondrop="handleQuestionImageDrop(event,'${draftId}','${field}')">
      <span class="question-upload-icon" aria-hidden="true">+</span>
      <span>
        <span class="question-dropzone-copy">${hasImage ? 'Replace photo' : 'Select photo'}</span>
        <span class="question-dropzone-sub">Drop or paste a PNG, JPG, or WebP here.</span>
      </span>
    </button>
    <div class="question-image-preview" id="${field}Preview_${draftId}" style="${hasImage ? '' : 'display:none'}">
      ${hasImage ? `<img src="${escapeAttr(value)}" alt="${escapeHTML(label)}">` : ''}
      <button class="btn btn-ghost btn-sm force-logout-btn" type="button" onclick="clearQuestionImage('${draftId}','${field}')">Remove image</button>
    </div>
  </div>`;
}

const preservedReviewVideo = Symbol('existing review video');

function questionReviewMediaTemplate(draftId, imageValue='', videoValue='', persisted=false) {
  const id = `remarkVideoData_${draftId}`;
  const url = driveVideoPreview(videoValue);
  const legacy = videoValue === preservedReviewVideo || Boolean(videoValue && !url &&
    (persisted || /^data:video\//i.test(videoValue)));
  return `<div class="input-group question-review-media-editor">
    <label class="input-label">Review photo</label>
    ${questionImageUploadTemplate(draftId, 'remarkImageData', 'Review photo', imageValue)}
    <label class="input-label" for="${id}">Google Drive Video URL</label>
    <input class="input-field" type="text" inputmode="url" id="${id}" value="${escapeAttr(legacy ? '' : url || videoValue)}"
      data-legacy="${legacy}" aria-describedby="${id}_help ${id}_error" oninput="updateQuestionVideoPreview(this)">
    <p class="field-help" id="${id}_help">Share the video with students as Viewers. In Drive sharing settings, turn off download, print, and copy for viewers and commenters. Confirm processing is complete before enabling review.</p>
    <p class="question-video-error" id="${id}_error" role="status" hidden></p>
    ${legacy ? `<p class="question-video-legacy">The existing video stays attached until you replace or remove it.
      <button type="button" class="btn btn-outline btn-sm" onclick="removeLegacyReviewVideo(this, '${id}')">Remove existing video</button></p>` : ''}
    <div class="drive-review-player" id="${id}_preview" ${url ? '' : 'hidden'}>
      ${url ? `<iframe class="drive-review-frame" src="${url}" title="Google Drive video preview" sandbox="allow-scripts allow-same-origin" allow="autoplay" allowfullscreen loading="lazy" referrerpolicy="no-referrer"></iframe>` : ''}
    </div>
  </div>`;
}

function validateQuestionVideoField(input) {
  const value = input.value.trim();
  const url = driveVideoPreview(value);
  const invalid = Boolean(value && !url);
  const error = document.getElementById(`${input.id}_error`);
  input.setAttribute('aria-invalid', String(invalid));
  error.hidden = !invalid;
  error.textContent = invalid ? 'Enter a valid HTTPS Google Drive video file link.' : '';
  return url;
}

function updateQuestionVideoPreview(input) {
  const url = validateQuestionVideoField(input);
  const player = document.getElementById(`${input.id}_preview`);
  clearTimeout(input.reviewPreviewTimer);
  if (url && player.firstElementChild?.src === url) return;
  player.replaceChildren();
  player.hidden = true;
  if (url) {
    input.reviewPreviewTimer = setTimeout(() => {
      if (!input.isConnected) return;
      player.append(reviewVideoFrame(url, 'Google Drive video preview'));
      player.hidden = false;
    }, 300);
  }
}

function removeLegacyReviewVideo(button, inputId) {
  const input = document.getElementById(inputId);
  input.dataset.legacy = 'false';
  button.closest('.question-video-legacy').remove();
  input.focus();
}

function handleQuestionImageDrop(event, draftId, field) {
  event.preventDefault();
  event.currentTarget.classList.remove('drag-over');
  const file = event.dataTransfer?.files?.[0];
  handleQuestionImageFile(draftId, field, file);
}

async function handleQuestionImageFile(draftId, field, file) {
  if (!file) return;
  if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) {
    showToast('Please upload PNG, JPG, JPEG, or WEBP image.', 'error');
    return;
  }
  const input = document.getElementById(`${field}_${draftId}`);
  if (!input) return;
  input.pendingImageFile = file;
  try {
    const data = await preparePortalImage(file, 1_500_000);
    if (input.isConnected && input.pendingImageFile === file) setQuestionImage(draftId, field, data);
  } catch {
    if (input.isConnected && input.pendingImageFile === file) {
      showToast('Could not prepare this image. Try another PNG, JPEG, or WebP file.', 'error');
    }
  } finally {
    if (input.pendingImageFile === file) input.pendingImageFile = null;
  }
}

function setQuestionImage(draftId, field, dataUrl) {
  const input = document.getElementById(`${field}_${draftId}`);
  const preview = document.getElementById(`${field}Preview_${draftId}`);
  if (input) {
    input.pendingImageFile = null;
    input.value = dataUrl;
  }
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

function pasteQuestionWithBold(event, draftId, imageField) {
  if (imageField) {
    const image = Array.from(event.clipboardData?.files || []).find(file => /^image\//i.test(file.type));
    if (image) {
      event.preventDefault();
      handleQuestionImageFile(draftId, imageField, image);
      return;
    }
    if (event.currentTarget.tagName === 'BUTTON') return;
  }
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
