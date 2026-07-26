// ===================== EXAM ACCESS GROUPS =====================
let accessStudentPickerUsers = [];
let accessStudentPickerSelected = new Set();

function getGroups() {
  return getData().groups || [];
}

function upsertGroupLocal(group) {
  const data = getData();
  if (!data.groups) data.groups = [];
  data.groups = [group, ...data.groups.filter(item => item.id !== group.id)];
  saveSharedData(data);
  return group;
}

function removeGroupLocal(groupId) {
  const data = getData();
  data.groups = (data.groups || []).filter(group => group.id !== groupId);
  data.exams = (data.exams || []).map(exam => exam.groupId === groupId ? { ...exam, groupId: '', group: null } : exam);
  saveSharedData(data);
}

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

function accessModeLabel(mode) {
  const labels = {
    ALLOWLIST_CODE: 'Allowed Gmail + code',
    APPROVAL_REQUIRED: 'Approval required',
    INVITE_ONLY: 'Invite only'
  };
  return labels[mode] || mode || 'Allowed Gmail + code';
}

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

function accessExamStatusText(status) {
  const labels = {
    published: 'Published',
    draft: 'Draft',
    archived: 'Archived'
  };
  return labels[String(status || '').toLowerCase()] || 'Draft';
}

function pendingEnrollmentCount(group) {
  return (group.enrollments || []).filter(enrollment => enrollment.status === 'PENDING').length;
}

function groupSummary(group) {
  return group ? {
    id: group.id,
    name: group.name,
    accessMode: group.accessMode
  } : null;
}

function applyGroupExamAssignments(group) {
  const data = getData();
  const assignedIds = new Set((group.exams || []).map(exam => exam.id));
  const summary = groupSummary(group);
  data.groups = [group, ...(data.groups || []).filter(item => item.id !== group.id)];
  data.exams = (data.exams || []).map(exam => {
    if (assignedIds.has(exam.id)) return { ...exam, groupId: group.id, group: summary };
    if (exam.groupId === group.id) return { ...exam, groupId: '', group: null };
    return exam;
  });
  saveSharedData(data);
  return group;
}

function renderAccessGroups() {
  const el = document.getElementById('accessGroupList');
  if (!el) return;
  const groups = getGroups();
  if (!groups.length) {
    el.innerHTML = `
      <div class="access-group-empty">
        <strong>No secure groups yet.</strong>
        <span>Create a subject or batch folder, add allowed Gmail accounts, then assign exams to it.</span>
      </div>`;
    updateExamGroupOptions();
    return;
  }
  el.innerHTML = groups.map(group => {
    const code = escapeHTML(group.accessCode || '');
    return `
      <article class="access-group-card">
        <div class="access-group-main">
          <div>
            <h3>${escapeHTML(group.name)}</h3>
            <p>${escapeHTML(group.description || 'Secure exam folder')}</p>
          </div>
          <span class="badge badge-grey">${accessModeLabel(group.accessMode)}</span>
        </div>
        <div class="access-code-row">
          <span>${code}</span>
          <button class="btn btn-ghost btn-sm" onclick="copyAccessCode('${escapeAttr(group.accessCode || '')}')">Copy</button>
        </div>
        <div class="access-group-stats">
          <span><strong>${Number(group.examCount || group.exams?.length || 0)}</strong> exams</span>
          <span><strong>${Number(group.allowedCount || group.allowedStudents?.length || 0)}</strong> allowed</span>
          <span><strong>${Number(group.enrolledCount || group.enrollments?.length || 0)}</strong> enrolled</span>
        </div>
        ${pendingEnrollmentCount(group) ? `<div class="access-pending-note">${pendingEnrollmentCount(group)} request${pendingEnrollmentCount(group) === 1 ? '' : 's'} waiting for approval</div>` : ''}
        <div class="access-group-actions">
          <button class="btn btn-outline btn-sm" onclick="openAccessGroupModal('${group.id}')">Manage</button>
          <button class="btn btn-ghost btn-sm force-logout-btn" onclick="deleteAccessGroup('${group.id}')">Delete</button>
        </div>
      </article>`;
  }).join('');
  updateExamGroupOptions();
}

function updateExamGroupOptions(selectedId='') {
  const select = document.getElementById('newExamGroup');
  if (!select) return;
  const current = selectedId || select.value || '';
  select.innerHTML = '<option value="">Open to all active students</option>' + getGroups().map(group => (
    `<option value="${escapeAttr(group.id)}">${escapeHTML(group.name)}</option>`
  )).join('');
  select.value = current;
}

function openAccessGroupModal(groupId='') {
  const group = getGroups().find(item => item.id === groupId);
  document.getElementById('accessGroupModalTitle').textContent = group ? 'Manage Access Group' : 'Create Access Group';
  document.getElementById('editAccessGroupId').value = group?.id || '';
  document.getElementById('accessGroupName').value = group?.name || '';
  document.getElementById('accessGroupCode').value = group?.accessCode || '';
  document.getElementById('accessGroupDescription').value = group?.description || '';
  document.getElementById('accessGroupMode').value = group?.accessMode || 'ALLOWLIST_CODE';
  document.getElementById('accessGroupStudents').value = formatAllowedStudents(group?.allowedStudents || []);
  document.getElementById('accessInviteEmail').value = '';
  document.getElementById('accessInviteName').value = '';
  document.getElementById('accessInviteStatus').value = 'ACTIVE';
  renderAccessExamAssignments(group);
  loadAccessStudentPicker(group);
  renderEnrollmentControl(group);
  document.getElementById('accessGroupModal').style.display = 'flex';
  setTimeout(() => focusField('accessGroupName'), 50);
}

async function loadAccessStudentPicker(group) {
  const list = document.getElementById('accessStudentList');
  const search = document.getElementById('accessStudentSearch');
  if (search) search.value = '';
  const sectionFilter = document.getElementById('accessStudentSectionFilter');
  if (sectionFilter) sectionFilter.value = '';
  accessStudentPickerSelected = new Set((group?.allowedStudents || []).map(student => String(student.email || '').toLowerCase()));
  if (list) list.innerHTML = '<div class="access-student-empty">Loading registered students...</div>';
  try {
    if (typeof syncStudentSections === 'function') {
      await syncStudentSections();
    }
    const result = await window.BrightAPI.listUsers({ role: 'STUDENT', status: 'ACTIVE', limit: 500 });
    accessStudentPickerUsers = result.users || [];
  } catch(e) {
    accessStudentPickerUsers = managedUsers.filter(user => user.roleRaw === 'STUDENT' && user.status === 'ACTIVE');
    showToast(e.message || 'Could not load registered students for this group.', 'error');
  }
  const registeredEmails = new Set(accessStudentPickerUsers.map(user => String(user.email || '').toLowerCase()));
  const extraStudents = (group?.allowedStudents || []).filter(student => !registeredEmails.has(String(student.email || '').toLowerCase()));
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
        <input type="checkbox" class="access-student-check" value="${escapeAttr(email)}" ${accessStudentPickerSelected.has(email) ? 'checked' : ''} onchange="toggleAccessStudent('${escapeAttr(email)}', this.checked)">
        <span class="access-student-avatar">${user.profileImageData ? `<img src="${escapeAttr(user.profileImageData)}" alt="">` : escapeHTML((user.name || 'S').split(' ').map(part => part[0]).join('').slice(0,2).toUpperCase())}</span>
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
    showToast('Choose a section first.', 'error');
    return;
  }
  accessStudentPickerUsers.forEach(user => {
    if (user.profile?.studentSectionId === sectionId) {
      accessStudentPickerSelected.add(String(user.email || '').toLowerCase());
    }
  });
  renderAccessStudentPicker();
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

function renderAccessExamAssignments(group) {
  const list = document.getElementById('accessExamList');
  const count = document.getElementById('accessExamCount');
  if (!list || !count) return;
  const exams = getExams();
  const selectedIds = new Set(group?.id
    ? exams.filter(exam => exam.groupId === group.id).map(exam => exam.id)
    : []);
  count.textContent = `${selectedIds.size} selected`;
  if (!exams.length) {
    list.innerHTML = '<div class="access-exam-empty">No exams yet. Create exams first, then assign them to a group.</div>';
    return;
  }
  list.innerHTML = exams.map(exam => {
    const currentGroup = exam.groupId ? getGroups().find(item => item.id === exam.groupId) || exam.group : null;
    const checked = selectedIds.has(exam.id) ? 'checked' : '';
    const note = currentGroup && currentGroup.id !== group?.id
      ? `Currently in ${currentGroup.name}`
      : `${Number(exam.questions?.length || exam.questionCount || 0)} questions`;
    return `
      <label class="access-exam-item">
        <input type="checkbox" class="access-exam-check" value="${escapeAttr(exam.id)}" ${checked} onchange="updateAccessExamSelectionCount()">
        <span>
          <strong>${escapeHTML(exam.title)}</strong>
          <small>${escapeHTML(exam.subject || 'No subject')} · ${accessExamStatusText(exam.status)} · ${escapeHTML(note)}</small>
        </span>
      </label>`;
  }).join('');
}

function updateAccessExamSelectionCount() {
  const count = document.getElementById('accessExamCount');
  if (!count) return;
  const selected = document.querySelectorAll('#accessExamList .access-exam-check:checked').length;
  count.textContent = `${selected} selected`;
}

function selectedAccessExamIds() {
  return Array.from(document.querySelectorAll('#accessExamList .access-exam-check:checked')).map(input => input.value);
}

function renderEnrollmentControl(group) {
  const panel = document.getElementById('accessEnrollmentPanel');
  const list = document.getElementById('accessEnrollmentList');
  if (!panel || !list) return;
  if (!group?.id) {
    panel.classList.add('is-muted');
    list.innerHTML = '<div class="access-enrollment-empty">Save this group first, then invite students or approve requests.</div>';
    return;
  }
  panel.classList.remove('is-muted');
  const enrollments = group.enrollments || [];
  if (!enrollments.length) {
    list.innerHTML = '<div class="access-enrollment-empty">No enrolled or pending students yet.</div>';
    return;
  }
  list.innerHTML = enrollments.map(enrollment => {
    const user = enrollment.user || {};
    const status = enrollment.status || 'PENDING';
    const canApprove = status !== 'ACTIVE';
    const canRevoke = status !== 'REVOKED';
    return `
      <div class="access-enrollment-item">
        <div>
          <strong>${escapeHTML(user.name || user.email || 'Student')}</strong>
          <span>${escapeHTML(user.email || '')}</span>
        </div>
        <span class="badge ${enrollmentBadgeClass(status)}">${enrollmentStatusLabel(status)}</span>
        <div class="access-enrollment-actions">
          ${canApprove ? `<button class="btn btn-outline btn-sm" onclick="updateAccessEnrollment('${group.id}','${enrollment.id}','ACTIVE')">Approve</button>` : ''}
          ${canRevoke ? `<button class="btn btn-ghost btn-sm force-logout-btn" onclick="updateAccessEnrollment('${group.id}','${enrollment.id}','REVOKED')">Revoke</button>` : ''}
        </div>
      </div>`;
  }).join('');
}

async function saveAccessGroup() {
  const groupId = document.getElementById('editAccessGroupId').value;
  return runAdminActionOnce(`group:save:${groupId || 'new'}`, async () => {
    const name = document.getElementById('accessGroupName').value.trim();
    const accessCode = document.getElementById('accessGroupCode').value.trim();
    if (!name) { showToast('Group name is required.', 'error'); return; }
    if (accessCode && accessCode.length < 4) { showToast('Access code must be at least 4 characters.', 'error'); return; }
    const students = selectedAllowedStudents();
    try {
      const saved = await window.BrightAPI.saveGroup({
        id: groupId,
        name,
        accessCode,
        description: document.getElementById('accessGroupDescription').value.trim(),
        accessMode: document.getElementById('accessGroupMode').value,
        students
      });
      let group = upsertGroupLocal(saved.group);
      const examIds = selectedAccessExamIds();
      if (window.BrightAPI.saveGroupExamAssignments) {
        const assigned = await window.BrightAPI.saveGroupExamAssignments(group.id, examIds);
        group = applyGroupExamAssignments(assigned.group);
      }
      showToast('Access group saved.', 'success');
      closeModal('accessGroupModal');
      refreshAll();
    } catch(e) {
      showToast(e.message || 'Could not save access group.', 'error');
    }
  }, { buttonSelector: '#accessGroupModal .btn-primary', busyText: 'Saving...' });
}

async function inviteAccessGroupStudent() {
  const groupId = document.getElementById('editAccessGroupId').value;
  if (!groupId) { showToast('Save the group before adding students.', 'error'); return; }
  const email = document.getElementById('accessInviteEmail').value.trim().toLowerCase();
  const name = document.getElementById('accessInviteName').value.trim();
  const status = document.getElementById('accessInviteStatus').value || 'ACTIVE';
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    showToast('Enter a valid Gmail address.', 'error');
    return;
  }
  return runAdminActionOnce(`group:invite:${groupId}:${email}`, async () => {
    try {
      const result = await window.BrightAPI.inviteGroupStudent(groupId, { email, name, status });
      upsertGroupLocal(result.group);
      document.getElementById('accessInviteEmail').value = '';
      document.getElementById('accessInviteName').value = '';
      await loadAccessStudentPicker(result.group);
      renderEnrollmentControl(result.group);
      renderAccessGroups();
      showToast(result.message || 'Student access updated.', 'success');
    } catch(e) {
      showToast(e.message || 'Could not add student.', 'error');
    }
  }, { buttonSelector: '#accessEnrollmentPanel .access-invite-row .btn', busyText: 'Adding...' });
}

async function updateAccessEnrollment(groupId, enrollmentId, status) {
  return runAdminActionOnce(`group:enrollment:${enrollmentId}:${status}`, async () => {
    try {
      const result = await window.BrightAPI.updateGroupEnrollment(groupId, enrollmentId, status);
      upsertGroupLocal(result.group);
      renderEnrollmentControl(result.group);
      renderAccessGroups();
      showToast(status === 'ACTIVE' ? 'Student approved.' : 'Student access updated.', 'success');
    } catch(e) {
      showToast(e.message || 'Could not update enrollment.', 'error');
    }
  });
}

async function deleteAccessGroup(groupId) {
  const group = getGroups().find(item => item.id === groupId);
  if (!group) return;
  if (!confirm(`Delete "${group.name}"?\n\nExams assigned to this group will become open to all active students until assigned to another group.`)) return;
  try {
    await window.BrightAPI.deleteGroup(groupId);
    removeGroupLocal(groupId);
    showToast('Access group deleted.', 'success');
    refreshAll();
  } catch(e) {
    showToast(e.message || 'Could not delete access group.', 'error');
  }
}

function copyAccessCode(code) {
  if (!code) return;
  navigator.clipboard?.writeText(code).then(
    () => showToast('Access code copied.', 'success'),
    () => showToast(code, 'info')
  );
}
