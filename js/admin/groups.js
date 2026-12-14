// ===================== EXAM ACCESS GROUPS =====================
let accessStudentPickerUsers = [];
let accessStudentPickerSelected = new Set();
let folderAccessRequest = 0;
let folderAccessTrigger;

function parseAllowedStudentLines(value) {
  return String(value || '')
    .split(/\n|,/)
    .map(line => line.trim())
    .filter(Boolean)
    .map(line => {
      const match = line.match(/^(.*?)<([^>]+)>$/);
      if (match) return { name: match[1].trim(), email: match[2].trim().toLowerCase() };
      return { name: '', email: line.toLowerCase() };
    })
    .filter(student => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(student.email));
}

function formatAllowedStudents(students=[]) {
  return students.map(student => student.name ? `${student.name} <${student.email}>` : student.email).join('\n');
}

function accessAllowedStudentMap(students=[]) {
  const map = new Map();
  (students || []).forEach(student => {
    const email = String(student.email || '').trim().toLowerCase();
    if (email) map.set(email, { email, name: student.name || '' });
  });
  return map;
}

const folderAccessModes = {
  CODE: { help: 'Any signed-in student with the code can join.' },
  ALLOWLIST_CODE: {
    help: 'Students on the Gmail list can join with the code.',
    title: 'Allowed students',
    studentHelp: 'Choose who can join with the folder code.'
  },
  APPROVAL_REQUIRED: {
    help: 'Students on the Gmail list use the code to request access.',
    title: 'Allowed to request access',
    studentHelp: 'Review submitted requests under Students & requests.'
  },
  INVITE_ONLY: {
    help: 'Invited Gmail accounts get access automatically.',
    title: 'Invited students',
    studentHelp: 'Choose who should see the folder and its exams.'
  }
};

function enrollmentStatusLabel(status) {
  const labels = {
    ACTIVE: 'Active',
    PENDING: 'Pending approval',
    REVOKED: 'Revoked'
  };
  return labels[status] || status || 'Unknown';
}

function enrollmentBadgeClass(status) {
  if (status === 'ACTIVE') return 'badge-green';
  if (status === 'PENDING') return 'badge-amber';
  if (status === 'REVOKED') return 'badge-red';
  return 'badge-grey';
}

function showFolderAccessView(requests) {
  document.getElementById('accessSettings').hidden = requests;
  document.getElementById('accessEnrollmentPanel').hidden = !requests;
  document.getElementById('accessSaveButton').hidden = requests;
  document.getElementById('accessSettingsButton').setAttribute('aria-pressed', !requests);
  document.getElementById('accessRequestsButton').setAttribute('aria-pressed', requests);
  document.querySelector('#accessGroupModal .modal-body').scrollTop = 0;
  showAccessFeedback('');
}

function showAccessFeedback(message, type) {
  if (document.getElementById('accessGroupModal').hidden) {
    if (message) showToast(message, type);
    return;
  }
  const feedback = document.getElementById('accessFeedback');
  feedback.textContent = message;
  feedback.classList.toggle('is-error', type === 'error');
}

function closeFolderAccess() {
  ++folderAccessRequest;
  document.getElementById('accessGroupModal').hidden = true;
  document.getElementById('appShell').inert = false;
  const fallback = document.querySelector('.nav-item.active');
  (folderAccessTrigger?.isConnected ? folderAccessTrigger : fallback)?.focus();
}

function handleFolderAccessKeys(event) {
  if (event.key === 'Escape') {
    event.preventDefault();
    closeFolderAccess();
  }
  if (event.key !== 'Tab') return;
  const items = [...event.currentTarget.querySelectorAll('button, input, select, textarea, summary')]
    .filter(item => !item.disabled && !item.closest('[inert]') && item.getClientRects().length);
  const edge = event.shiftKey ? items.at(0) : items.at(-1);
  if (document.activeElement !== edge) return;
  event.preventDefault();
  (event.shiftKey ? items.at(-1) : items.at(0)).focus();
}

async function openFolderAccess(folderId, requests = false, trigger = document.activeElement) {
  const folder = getExamFolders().find(item => item.id === folderId);
  if (!folder) return;
  const dialog = document.getElementById('accessGroupModal');
  const request = ++folderAccessRequest;
  try {
    const group = folder.accessGroupId ? (await window.BrightAPI.getFolderAccess(folder.accessGroupId)).group : null;
    if (request !== folderAccessRequest || !dialog.hidden) return;
    folderAccessTrigger = trigger;
    document.getElementById('accessFolderName').textContent = folder.name;
    document.getElementById('accessFolderId').value = folder.id;
    document.getElementById('editAccessGroupId').value = group?.id || '';
    document.getElementById('accessGroupCode').value = group?.accessCode || '';
    document.getElementById('copyFolderCode').dataset.code = group?.accessCode || '';
    document.getElementById('accessGroupDescription').value = group?.description || '';
    document.getElementById('accessGroupMode').value = group?.accessMode || 'CODE';
    document.getElementById('accessGroupStudents').value = formatAllowedStudents(group?.allowedStudents || []);
    dialog.querySelectorAll('details').forEach(details => { details.open = false; });
    document.getElementById('accessInviteEmail').value = '';
    document.getElementById('accessInviteName').value = '';
    delete document.getElementById('accessInviteStatus').dataset.mode;
    updateAccessGroupModeUi();
    renderEnrollmentControl(group);
    dialog.hidden = false;
    document.getElementById('appShell').inert = true;
    showFolderAccessView(requests || Boolean(group?.enrollments?.some(enrollment => enrollment.status === 'PENDING')));
    dialog.querySelector('[aria-pressed="true"]').focus();
    const save = document.getElementById('accessSaveButton');
    const picker = document.getElementById('accessStudentPickerPanel');
    const manual = document.getElementById('accessManualEnrollment');
    save.disabled = true;
    picker.inert = manual.inert = true;
    try {
      await loadAccessStudentPicker(group, request);
    } finally {
      if (request === folderAccessRequest) {
        save.disabled = false;
        picker.inert = manual.inert = false;
      }
    }
  } catch (error) {
    showAccessFeedback(error.message || 'Could not open folder access.', 'error');
  }
}

function updateAccessGroupModeUi() {
  const mode = document.getElementById('accessGroupMode').value;
  const content = folderAccessModes[mode];
  const usesCode = mode !== 'INVITE_ONLY';
  const copy = document.getElementById('copyFolderCode');
  document.getElementById('accessStudentPickerPanel').hidden = mode === 'CODE';
  document.getElementById('accessCodeField').hidden = !usesCode;
  document.getElementById('rotateFolderCode').hidden = !usesCode || !copy.dataset.code;
  copy.hidden = !usesCode || !copy.dataset.code;
  document.getElementById('accessGroupModeHelp').textContent = content.help;
  document.getElementById('accessStudentPickerTitle').textContent = content.title || '';
  document.getElementById('accessStudentPickerHelp').textContent = content.studentHelp || '';
}

async function loadAccessStudentPicker(group, request) {
  const list = document.getElementById('accessStudentList');
  const search = document.getElementById('accessStudentSearch');
  if (search) search.value = '';
  const sectionFilter = document.getElementById('accessStudentSectionFilter');
  if (sectionFilter) sectionFilter.value = '';
  document.getElementById('accessStudentCount').textContent = '';
  if (list) list.innerHTML = '<div class="access-student-empty">Loading registered students...</div>';
  let users;
  try {
    if (typeof syncStudentSections === 'function') {
      await syncStudentSections();
    }
    const result = await window.BrightAPI.listUsers({ role: 'STUDENT', status: 'ACTIVE', limit: 500 });
    users = result.users || [];
  } catch(e) {
    users = managedUsers.filter(user => user.roleRaw === 'STUDENT' && user.status === 'ACTIVE');
    if (request === folderAccessRequest) showAccessFeedback(e.message || 'Could not load registered students for this folder.', 'error');
  }
  if (request !== folderAccessRequest) return;
  accessStudentPickerUsers = users;
  const registeredEmails = new Set(accessStudentPickerUsers.map(user => String(user.email || '').toLowerCase()));
  const allowedStudents = group?.allowedStudents || [];
  accessStudentPickerSelected = new Set(allowedStudents.map(student => student.email.toLowerCase()).filter(email => registeredEmails.has(email)));
  const extraStudents = allowedStudents.filter(student => !registeredEmails.has(student.email.toLowerCase()));
  const manualField = document.getElementById('accessGroupStudents');
  if (manualField) manualField.value = formatAllowedStudents(extraStudents);
  renderAccessStudentPicker();
}

function updateAccessStudentSectionOptions(selectedId='') {
  const select = document.getElementById('accessStudentSectionFilter');
  if (!select) return;
  const current = selectedId || select.value || '';
  const sections = typeof studentSections !== 'undefined' ? studentSections : [];
  select.innerHTML = '<option value="">All sections</option>' + sections.map(section => (
    `<option value="${escapeAttr(section.id)}">${escapeHTML(section.name)}</option>`
  )).join('');
  select.value = current;
}

function renderAccessStudentPicker() {
  const list = document.getElementById('accessStudentList');
  const count = document.getElementById('accessStudentCount');
  if (!list || !count) return;
  const q = String(document.getElementById('accessStudentSearch')?.value || '').trim().toLowerCase();
  const sectionId = String(document.getElementById('accessStudentSectionFilter')?.value || '').trim();
  const users = accessStudentPickerUsers.filter(user => {
    if (sectionId && user.profile?.studentSectionId !== sectionId) return false;
    if (!q) return true;
    return String(user.name || '').toLowerCase().includes(q) || String(user.email || '').toLowerCase().includes(q);
  });
  count.textContent = `${accessStudentPickerSelected.size} selected`;
  if (!users.length) {
    list.innerHTML = '<div class="access-student-empty">No active registered students match this search.</div>';
    return;
  }
  list.innerHTML = users.map(user => {
    const email = String(user.email || '').toLowerCase();
    const profile = user.profile || {};
    const info = [profile.studentSectionName, profile.className, profile.section || profile.rollNumber].filter(Boolean).join(' · ') || 'Student account';
    return `
      <label class="access-student-item">
        <input type="checkbox" class="access-student-check" value="${escapeAttr(email)}" ${accessStudentPickerSelected.has(email) ? 'checked' : ''} onchange="toggleAccessStudent(this.value, this.checked)">
        <span>
          <strong>${escapeHTML(user.name || user.email)}</strong>
          <small>${escapeHTML(user.email)} · ${escapeHTML(info)}</small>
        </span>
      </label>`;
  }).join('');
}

function selectAccessStudentSection() {
  const sectionId = String(document.getElementById('accessStudentSectionFilter')?.value || '').trim();
  if (!sectionId) {
    showAccessFeedback('Choose a section first.', 'error');
    return;
  }
  let added = 0;
  accessStudentPickerUsers.forEach(user => {
    if (user.profile?.studentSectionId === sectionId) {
      const email = String(user.email || '').toLowerCase();
      if (email && !accessStudentPickerSelected.has(email)) added += 1;
      if (email) accessStudentPickerSelected.add(email);
    }
  });
  renderAccessStudentPicker();
  const sectionName = document.getElementById('accessStudentSectionFilter')?.selectedOptions?.[0]?.textContent || 'section';
  showAccessFeedback(added ? `${added} student${added === 1 ? '' : 's'} selected from ${sectionName}.` : `All students from ${sectionName} were already selected.`, 'success');
}

function toggleAccessStudent(email, checked) {
  const normalized = String(email || '').toLowerCase();
  if (!normalized) return;
  if (checked) accessStudentPickerSelected.add(normalized);
  else accessStudentPickerSelected.delete(normalized);
  const count = document.getElementById('accessStudentCount');
  if (count) count.textContent = `${accessStudentPickerSelected.size} selected`;
}

function setAllAccessStudents(checked) {
  const visible = Array.from(document.querySelectorAll('#accessStudentList .access-student-check'));
  visible.forEach(input => {
    input.checked = checked;
    toggleAccessStudent(input.value, checked);
  });
}

function selectedAllowedStudents() {
  const manualMap = accessAllowedStudentMap(parseAllowedStudentLines(document.getElementById('accessGroupStudents')?.value || ''));
  accessStudentPickerUsers.forEach(user => {
    const email = String(user.email || '').trim().toLowerCase();
    if (accessStudentPickerSelected.has(email)) {
      manualMap.set(email, { email, name: user.name || '' });
    }
  });
  accessStudentPickerSelected.forEach(email => {
    if (!manualMap.has(email)) manualMap.set(email, { email, name: '' });
  });
  return Array.from(manualMap.values());
}

function renderEnrollmentControl(group) {
  const list = document.getElementById('accessEnrollmentList');
  const indicator = document.getElementById('accessPendingCount');
  const enrollments = group?.enrollments || [];
  const pending = enrollments.filter(enrollment => enrollment.status === 'PENDING').length;
  const folder = group?.id && getExamFolders().find(item => item.accessGroupId === group.id);
  if (folder) {
    ++folderRequestRevision;
    if ((folder.pendingRequestCount || 0) !== pending) {
      folder.pendingRequestCount = pending;
      renderFolderRequests();
    }
  }
  indicator.hidden = !pending;
  indicator.textContent = pending ? `${pending} pending` : '';
  document.getElementById('accessRefreshRequests').hidden = !group?.id;
  document.getElementById('accessManualEnrollment').hidden = !group?.id;
  if (!group?.id) {
    list.innerHTML = '<p class="access-enrollment-empty">Save access settings to start managing students and requests.</p>';
    return;
  }
  const statusSelect = document.getElementById('accessInviteStatus');
  if (statusSelect.dataset.mode !== group.accessMode) {
    statusSelect.dataset.mode = group.accessMode;
    statusSelect.disabled = group.accessMode === 'INVITE_ONLY';
    statusSelect.value = group.accessMode === 'APPROVAL_REQUIRED' ? 'PENDING' : 'ACTIVE';
  }
  if (!enrollments.length) {
    list.innerHTML = '<p class="access-enrollment-empty">No requests or enrolled students yet.</p>';
    return;
  }
  const ordered = [...enrollments].sort((a, b) => (b.status === 'PENDING') - (a.status === 'PENDING'));
  list.innerHTML = ordered.map(enrollment => {
    const user = enrollment.user || {};
    const profile = user.studentProfile;
    const fields = [
      ['Class / grade', profile?.className],
      ['Section', profile?.studentSection?.name || profile?.section],
      ['Roll number', profile?.rollNumber]
    ];
    const status = enrollment.status || 'PENDING';
    const canApprove = status !== 'ACTIVE';
    const canRevoke = status !== 'REVOKED';
    return `
      <div class="access-enrollment-item${status === 'PENDING' ? ' is-pending' : ''}">
        <div class="access-enrollment-student">
          ${userAvatarCell(user)}
          <div>
            <strong>${escapeHTML(user.name || user.email || 'Student')}</strong>
            <small>${escapeHTML(user.email || '')}</small>
            <details class="access-enrollment-details">
              <summary>Details</summary>
              <dl>${fields.map(([label, value]) => `<dt>${label}</dt><dd>${escapeHTML(value || '—')}</dd>`).join('')}</dl>
            </details>
          </div>
        </div>
        <span class="badge ${enrollmentBadgeClass(status)}">${enrollmentStatusLabel(status)}</span>
        <div class="access-enrollment-actions">
          ${canApprove ? `<button type="button" class="btn ${status === 'PENDING' ? 'btn-primary' : 'btn-outline'} btn-sm" onclick="updateAccessEnrollment('${group.id}','${enrollment.id}','ACTIVE', this)">${status === 'REVOKED' ? 'Restore' : 'Approve'}</button>` : ''}
          ${canRevoke ? `<button type="button" class="btn btn-ghost btn-sm force-logout-btn" onclick="updateAccessEnrollment('${group.id}','${enrollment.id}','REVOKED', this)">Revoke</button>` : ''}
        </div>
      </div>`;
  }).join('');
}

async function refreshAccessRequests() {
  const id = document.getElementById('editAccessGroupId').value;
  if (!id) return;
  return runAdminActionOnce(`group:requests:${id}`, async () => {
    try {
      const { group } = await window.BrightAPI.getFolderAccess(id);
      if (document.getElementById('editAccessGroupId').value === id) {
        renderEnrollmentControl(group);
        showAccessFeedback('Requests refreshed.');
      }
    } catch (error) {
      showAccessFeedback(error.message || 'Could not refresh requests.', 'error');
    }
  }, { buttonSelector: '#accessRefreshRequests', busyText: 'Refreshing…' });
}

async function saveAccessGroup() {
  const groupId = document.getElementById('editAccessGroupId').value;
  return runAdminActionOnce(`group:save:${groupId || 'new'}`, async () => {
    const folder = getExamFolders().find(item => item.id === document.getElementById('accessFolderId').value);
    if (!folder) return;
    const accessCode = document.getElementById('accessGroupCode').value.trim();
    if (!groupId && folder.examCount && !confirm('Restrict student access to the papers already in this folder?')) return;
    const accessMode = document.getElementById('accessGroupMode').value;
    if (accessCode && accessCode.length < 4) { showAccessFeedback('Access code must be at least 4 characters.', 'error'); return; }
    const students = selectedAllowedStudents();
    try {
      const saved = await window.BrightAPI.saveGroup({
        id: groupId,
        folderId: folder.id,
        accessCode: accessMode === 'INVITE_ONLY' ? undefined : accessCode,
        description: document.getElementById('accessGroupDescription').value.trim(),
        accessMode,
        students
      });
      folder.accessGroupId = saved.group.id;
      document.getElementById('editAccessGroupId').value = saved.group.id;
      document.getElementById('accessGroupCode').value = saved.group.accessCode || '';
      document.getElementById('copyFolderCode').dataset.code = saved.group.accessCode || '';
      updateAccessGroupModeUi();
      renderEnrollmentControl(saved.group);
      await syncExamsFromApiIfReady();
      renderExamPage();
      showAccessFeedback('Folder access saved.', 'success');
    } catch(e) {
      showAccessFeedback(e.message || 'Could not save folder access.', 'error');
    }
  }, { buttonSelector: '#accessSaveButton', busyText: 'Saving…' });
}

async function inviteAccessGroupStudent() {
  const groupId = document.getElementById('editAccessGroupId').value;
  if (!groupId) { showAccessFeedback('Save folder access before adding students.', 'error'); return; }
  const email = document.getElementById('accessInviteEmail').value.trim().toLowerCase();
  const name = document.getElementById('accessInviteName').value.trim();
  const status = document.getElementById('accessInviteStatus').value || 'ACTIVE';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showAccessFeedback('Enter a valid Gmail address.', 'error');
    return;
  }
  return runAdminActionOnce(`group:requests:${groupId}`, async () => {
    try {
      const result = await window.BrightAPI.inviteGroupStudent(groupId, { email, name, status });
      document.getElementById('accessInviteEmail').value = '';
      document.getElementById('accessInviteName').value = '';
      if (accessStudentPickerUsers.some(user => user.email.toLowerCase() === email)) {
        accessStudentPickerSelected.add(email);
        renderAccessStudentPicker();
      } else {
        const field = document.getElementById('accessGroupStudents');
        const emails = accessAllowedStudentMap(parseAllowedStudentLines(field.value));
        if (!emails.has(email)) field.value += `${field.value.trim() ? '\n' : ''}${formatAllowedStudents([{ email, name }])}`;
      }
      renderEnrollmentControl(result.group);
      showAccessFeedback(result.message || 'Student access updated.', 'success');
    } catch(e) {
      showAccessFeedback(e.message || 'Could not add student.', 'error');
    }
  }, { buttonSelector: '#accessInviteButton', busyText: 'Adding…' });
}

async function updateAccessEnrollment(groupId, enrollmentId, status, button) {
  return runAdminActionOnce(`group:requests:${groupId}`, async () => {
    try {
      const result = await window.BrightAPI.updateGroupEnrollment(groupId, enrollmentId, status);
      if (document.getElementById('editAccessGroupId').value !== groupId) return;
      renderEnrollmentControl(result.group);
      if (button && !button.isConnected && !document.getElementById('accessGroupModal').hidden) document.getElementById('accessRefreshRequests').focus();
      showAccessFeedback(status === 'ACTIVE' ? 'Student approved.' : 'Student access updated.', 'success');
    } catch(e) {
      showAccessFeedback(e.message || 'Could not update enrollment.', 'error');
    }
  });
}

async function rotateFolderCode() {
  const id = document.getElementById('editAccessGroupId').value;
  if (!id || !confirm('Generate a new code? The existing code will stop working.')) return;
  return runAdminActionOnce(`folder-code:${id}`, async () => {
    try {
      const { group } = await window.BrightAPI.saveGroup({ id, rotateCode: true });
      document.getElementById('accessGroupCode').value = group.accessCode;
      document.getElementById('copyFolderCode').dataset.code = group.accessCode;
      showAccessFeedback('New folder code generated.', 'success');
    } catch (error) {
      showAccessFeedback(error.message || 'Could not generate a new code.', 'error');
    }
  });
}

async function copyAccessCode(code) {
  if (!code) return;
  try {
    await navigator.clipboard.writeText(code);
    showAccessFeedback('Folder code copied.', 'success');
  } catch {
    showAccessFeedback(`Saved folder code: ${code}`, 'info');
  }
}
