async function syncStudentSections() {
  try {
    const result = await window.BrightAPI.listStudentSections();
    studentSections = result.sections || [];
  } catch(e) {
    studentSections = [];
  }
  renderStudentSections();
  updateStudentSectionOptions();
  if (typeof updateAccessStudentSectionOptions === 'function') {
    updateAccessStudentSectionOptions();
  }
}

function studentSectionById(id) {
  return studentSections.find(section => section.id === id);
}

function renderStudentSections() {
  const el = document.getElementById('studentSectionList');
  if (!el) return;
  if (!studentSections.length) {
    el.innerHTML = `
      <div class="student-section-empty">
        <strong>No sections yet.</strong>
        <span>Create batches like FA 2026 or FA 2027 to make exam access easier.</span>
      </div>`;
    return;
  }
  el.innerHTML = studentSections.map(section => `
    <article class="student-section-card" onclick="openStudentSectionMembers('${section.id}')">
      <strong>${escapeHTML(section.name)}</strong>
      <span>${escapeHTML(section.description || 'No description')}</span>
      <span>${Number(section.studentCount || 0)} student${Number(section.studentCount || 0) === 1 ? '' : 's'}</span>
      <div class="student-section-actions">
        <button class="btn btn-outline btn-sm" onclick="event.stopPropagation();openStudentSectionMembers('${section.id}')">View students</button>
        <button class="btn btn-ghost btn-sm" onclick="event.stopPropagation();openStudentSectionModal('${section.id}')">Edit</button>
        <button class="btn btn-ghost btn-sm force-logout-btn" onclick="event.stopPropagation();deleteStudentSection('${section.id}')">Delete</button>
      </div>
    </article>`).join('');
}

function updateStudentSectionOptions(selectedId='') {
  const selects = [
    document.getElementById('userSectionFilter'),
    document.getElementById('userStudentSection')
  ].filter(Boolean);
  selects.forEach(select => {
    const current = selectedId || select.value || '';
    const first = select.id === 'userSectionFilter' ? 'All sections' : 'No section assigned';
    select.innerHTML = `<option value="">${first}</option>` + studentSections.map(section => (
      `<option value="${escapeAttr(section.id)}">${escapeHTML(section.name)}</option>`
    )).join('');
    select.value = current;
  });
}

function openStudentSectionModal(id='') {
  const section = id ? studentSectionById(id) : null;
  document.getElementById('studentSectionModalTitle').textContent = section ? 'Edit Student Section' : 'Create Student Section';
  document.getElementById('editStudentSectionId').value = section?.id || '';
  document.getElementById('studentSectionName').value = section?.name || '';
  document.getElementById('studentSectionDescription').value = section?.description || '';
  document.getElementById('studentSectionModal').style.display = 'flex';
  setTimeout(() => focusField('studentSectionName'), 50);
}

async function saveStudentSection() {
  const id = document.getElementById('editStudentSectionId').value;
  return runAdminActionOnce(`student-section:save:${id || 'new'}`, async () => {
    const name = document.getElementById('studentSectionName').value.trim();
    if (!name) { showToast('Section name is required.', 'error'); return; }
    try {
      await window.BrightAPI.saveStudentSection({
        id,
        name,
        description: document.getElementById('studentSectionDescription').value.trim()
      });
      showToast(id ? 'Section updated.' : 'Section created.', 'success');
      closeModal('studentSectionModal');
      await renderStudents();
    } catch(e) {
      showToast(e.message || 'Could not save section.', 'error');
    }
  }, { buttonSelector: '#studentSectionModal .btn-primary', busyText: 'Saving...' });
}

async function deleteStudentSection(id) {
  const section = studentSectionById(id);
  if (!section) return;
  if (!confirm(`Delete "${section.name}"?\n\nStudents will remain enrolled, but their section will be cleared. The next time they open the student portal, they will be asked to choose from the available sections.`)) return;
  return runAdminActionOnce(`student-section:delete:${id}`, async () => {
    try {
      await window.BrightAPI.deleteStudentSection(id);
      showToast('Section deleted.', 'success');
      await renderStudents();
    } catch(e) {
      showToast(e.message || 'Could not delete section.', 'error');
    }
  }, { busyText: 'Deleting...' });
}

function sectionMemberOptions(selectedId='', includeEmpty=true) {
  const empty = includeEmpty ? '<option value="">No section assigned</option>' : '';
  return empty + studentSections.map(section => (
    `<option value="${escapeAttr(section.id)}" ${section.id === selectedId ? 'selected' : ''}>${escapeHTML(section.name)}</option>`
  )).join('');
}

async function openStudentSectionMembers(id) {
  const section = studentSectionById(id);
  if (!section) return;
  activeSectionMembersId = id;
  document.getElementById('studentSectionMembersTitle').textContent = section.name;
  document.getElementById('studentSectionMembersMeta').textContent = section.description || 'Students currently assigned to this section.';
  document.getElementById('studentSectionMembersBody').innerHTML = '<div class="section-members-empty">Loading students...</div>';
  document.getElementById('studentSectionMembersModal').style.display = 'flex';
  try {
    const result = await window.BrightAPI.listUsers({ role: 'STUDENT', studentSectionId: id, limit: 500 });
    activeSectionMembers = result.users || [];
    activeSectionMembersSearch = '';
    renderStudentSectionMembers(section, activeSectionMembers);
  } catch(e) {
    document.getElementById('studentSectionMembersBody').innerHTML = `<div class="section-members-empty">${escapeHTML(e.message || 'Could not load section students.')}</div>`;
  }
}

function filterStudentSectionMembers(value) {
  activeSectionMembersSearch = String(value || '').trim().toLowerCase();
  if (activeSectionMembersId) {
    const section = studentSectionById(activeSectionMembersId);
    if (section) renderStudentSectionMembers(section, activeSectionMembers);
  }
}

function renderStudentSectionMembers(section, users=[]) {
  const body = document.getElementById('studentSectionMembersBody');
  if (!body) return;
  const query = activeSectionMembersSearch;
  const filteredUsers = users.filter(user => {
    if (!query) return true;
    const profile = user.profile || {};
    return [
      user.name,
      user.email,
      profile.studentSectionName,
      profile.className,
      profile.rollNumber,
      profile.phone,
      profile.guardian,
      profile.address
    ].some(value => String(value || '').toLowerCase().includes(query));
  }).sort((a, b) => compareStudentRollNumbers({ ...a.profile, name: a.name }, { ...b.profile, name: b.name }));
  if (!users.length) {
    body.innerHTML = '<div class="section-members-empty">No students are assigned to this section yet.</div>';
    return;
  }
  body.innerHTML = `
    <div class="section-members-toolbar">
      <span>${users.length} student${users.length === 1 ? '' : 's'} in ${escapeHTML(section.name)}</span>
      <input class="input-field section-members-search" value="${escapeAttr(activeSectionMembersSearch)}" placeholder="Search this section" oninput="filterStudentSectionMembers(this.value)">
      <button class="btn btn-outline btn-sm" onclick="renderStudents()">Refresh registry</button>
    </div>
    ${filteredUsers.length ? '' : '<div class="section-members-empty">No students match this search.</div>'}
    <div class="section-members-list">
      ${filteredUsers.map(user => {
        const profile = user.profile || {};
        return `
          <div class="section-member-row">
            ${userAvatarCell(user)}
            <div class="section-member-main">
              <strong>${escapeHTML(user.name || user.email)}</strong>
              <span>${escapeHTML(user.email)}</span>
              <small>${escapeHTML([profile.rollNumber && `Roll no. ${profile.rollNumber}`, profile.className, profile.phone, profile.guardian].filter(Boolean).join(' · ') || 'No extra details')}</small>
            </div>
            <select class="input-field section-member-select" id="sectionMove_${escapeAttr(user.id)}" data-current-section="${escapeAttr(profile.studentSectionId || '')}" onchange="updateSectionMoveButton('${escapeAttr(user.id)}')">
              ${sectionMemberOptions(profile.studentSectionId || '')}
            </select>
            <button class="btn btn-outline btn-sm" id="sectionMoveBtn_${escapeAttr(user.id)}" onclick="moveSectionMember('${escapeAttr(user.id)}')" disabled>Move</button>
            <button class="btn btn-ghost btn-sm force-logout-btn" onclick="removeSectionMember('${escapeAttr(user.id)}')">Remove</button>
          </div>`;
      }).join('')}
    </div>`;
}

function updateSectionMoveButton(userId) {
  const select = document.getElementById(`sectionMove_${userId}`);
  const button = document.getElementById(`sectionMoveBtn_${userId}`);
  if (!select || !button) return;
  const current = String(select.dataset.currentSection || '');
  const next = String(select.value || '');
  button.disabled = !next || next === current;
}

async function updateMemberSection(userId, studentSectionId) {
  const existing = managedUsers.find(user => user.id === userId)
    || (await window.BrightAPI.listUsers({ role: 'STUDENT', limit: 500 })).users.find(user => user.id === userId);
  if (!existing) throw new Error('Student account not found.');
  const profile = existing.profile || {};
  const result = await window.BrightAPI.saveUser({
    id: existing.id,
    name: existing.name,
    email: existing.email,
    role: existing.roleRaw || 'STUDENT',
    status: existing.status,
    profile: {
      ...profile,
      studentSectionId,
      className: profile.className || '',
      department: '',
      section: profile.section || '',
      rollNumber: profile.rollNumber || '',
      phone: profile.phone || '',
      guardian: profile.guardian || '',
      address: profile.address || ''
    }
  });
  return result.user;
}

async function moveSectionMember(userId) {
  const select = document.getElementById(`sectionMove_${userId}`);
  const sectionId = select?.value || '';
  if (!sectionId) { showToast('Choose a destination section or use Remove.', 'error'); return; }
  return runAdminActionOnce(`section-member:move:${userId}`, async () => {
    try {
      await updateMemberSection(userId, sectionId);
      showToast('Student section updated.', 'success');
      await renderStudents();
      if (activeSectionMembersId) openStudentSectionMembers(activeSectionMembersId);
    } catch(e) {
      showToast(e.message || 'Could not move student.', 'error');
    }
  }, { busyText: 'Moving...' });
}

async function removeSectionMember(userId) {
  if (!confirm('Remove this student from the section?\n\nThe account stays active. The student will be asked to choose an available section in their portal.')) return;
  return runAdminActionOnce(`section-member:remove:${userId}`, async () => {
    try {
      await updateMemberSection(userId, '');
      showToast('Student removed from section.', 'success');
      await renderStudents();
      if (activeSectionMembersId) openStudentSectionMembers(activeSectionMembersId);
    } catch(e) {
      showToast(e.message || 'Could not remove student from section.', 'error');
    }
  }, { busyText: 'Removing...' });
}

function setRegistryText(id, value) {
  const el = document.getElementById(id);
  if (el) el.textContent = value;
}

