// ===================== USERS =====================
let studentSearch = '';
let managedUsers = [];
let studentSections = [];
let activeSectionMembersId = '';
let activeSectionMembers = [];
let activeSectionMembersSearch = '';

async function renderStudents() {
  const tbody = document.getElementById('studentRows');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="9" class="table-empty">Loading users...</td></tr>';
  await syncStudentSections();
  const role = document.getElementById('userRoleFilter')?.value || '';
  const status = document.getElementById('userStatusFilter')?.value || '';
  const studentSectionId = document.getElementById('userSectionFilter')?.value || '';
  try {
    const result = await window.BrightAPI.listUsers({ q: studentSearch, role, status, studentSectionId, limit: 500 });
    managedUsers = result.users || [];
  } catch(e) {
    showToast(e.message || 'Could not load users.', 'error');
    managedUsers = [];
  }
  renderRegistrySummary();
  if (!managedUsers.length) {
    tbody.innerHTML = '<tr><td colspan="9" class="table-empty">No users found.</td></tr>';
    return;
  }
  tbody.innerHTML = managedUsers.map(u=>{
    const isActive = u.status === 'ACTIVE';
    const statusCls = u.status === 'ACTIVE' ? 'badge-green' : u.status === 'PENDING' || u.status === 'LOCKED' ? 'badge-amber' : 'badge-red';
    const lastLogin = u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}) : 'Never';
    const approveAction = u.roleRaw === 'TEACHER' && u.status === 'PENDING'
      ? `<button class="btn btn-green btn-sm" onclick="approveTeacherAccount('${u.id}')">Approve</button>`
      : '';
    const isCurrentUser = u.id === session?.id || u.id === session?.userId;
    const logoutAction = isActive
      ? `<button class="btn btn-ghost btn-sm force-logout-btn" onclick="forceLogout('${u.id}','${escapeHTML(u.name)}')">Logout</button>`
      : `<button class="btn btn-ghost btn-sm" disabled title="Only active sessions can be force logged out">Logout</button>`;
    const statusActionLabel = isActive ? 'Disable' : 'Enable';
    const statusAction = isCurrentUser && isActive
      ? `<button class="btn btn-ghost btn-sm" disabled title="You cannot disable your own signed-in account">Disable</button>`
      : `<button class="btn btn-ghost btn-sm ${isActive?'force-logout-btn':''}" onclick="toggleUserStatus('${u.id}')">${statusActionLabel}</button>`;
    const removeAction = isCurrentUser
      ? `<button class="btn btn-ghost btn-sm" disabled title="You cannot remove your own signed-in account">Remove</button>`
      : `<button class="btn btn-ghost btn-sm force-logout-btn" onclick="deleteManagedUser('${u.id}')">Remove</button>`;
    const profile = userProfileSummary(u);
    return `<tr>
    <td><div class="registry-user-cell">${userAvatarCell(u)}<strong>${escapeHTML(u.name)}</strong></div></td>
    <td class="user-email-cell">${escapeHTML(u.email)}</td>
    <td class="user-profile-cell">
      <div class="user-profile-summary">${profile.primary}</div>
      <div class="user-profile-sub">${profile.secondary}</div>
    </td>
    <td><span class="badge badge-grey">${escapeHTML(u.roleRaw || u.role)}</span></td>
    <td><span class="badge ${statusCls} badge-dot">${escapeHTML(u.status)}</span></td>
    <td>${u.attemptCount || 0}</td>
    <td>${u.violationCount>0?`<span class="badge ${u.violationCount>=3?'badge-red':'badge-amber'} badge-dot">${u.violationCount}</span>`:'<span class="badge badge-grey">0</span>'}</td>
    <td class="table-muted">${lastLogin}</td>
    <td class="user-actions-cell">
      ${approveAction}
      <button class="btn btn-ghost btn-sm" onclick="openStudentProfileDetails('${u.id}')">Details</button>
      <button class="btn btn-ghost btn-sm" onclick="openUserModal('${u.id}')">Edit</button>
      <button class="btn btn-ghost btn-sm" onclick="resetManagedPassword('${u.id}')">Reset</button>
      ${logoutAction}
      ${statusAction}
      ${removeAction}
    </td>
  </tr>`;
  }).join('');
}
function filterStudents(v) { studentSearch=v.toLowerCase(); renderStudents(); }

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
      profile.phone,
      profile.guardian,
      profile.address
    ].some(value => String(value || '').toLowerCase().includes(query));
  });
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
              <small>${escapeHTML([profile.className, profile.phone, profile.guardian].filter(Boolean).join(' · ') || 'No extra details')}</small>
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

function renderRegistrySummary() {
  const total = managedUsers.length;
  const activeStudents = managedUsers.filter(user => user.roleRaw === 'STUDENT' && user.status === 'ACTIVE').length;
  const pendingTeachers = managedUsers.filter(user => user.roleRaw === 'TEACHER' && user.status === 'PENDING').length;
  const restricted = managedUsers.filter(user => ['DISABLED', 'LOCKED'].includes(user.status)).length;
  setRegistryText('registryTotalCount', total);
  setRegistryText('registryActiveStudentCount', activeStudents);
  setRegistryText('registryPendingTeacherCount', pendingTeachers);
  setRegistryText('registryRestrictedCount', restricted);
  setRegistryText('registryVisibleCount', `${total} shown`);
}

function userById(id) {
  return managedUsers.find(user => user.id === id);
}

function userAvatarCell(user) {
  const initials = (user.name || 'U').split(' ').map(part => part[0]).join('').toUpperCase().slice(0, 2);
  return `<span class="registry-user-avatar">${user.profileImageData ? `<img src="${escapeHTML(user.profileImageData)}" alt="">` : escapeHTML(initials)}</span>`;
}

function updateUserRoleFields() {
  const role = document.getElementById('userRole')?.value || 'STUDENT';
  const sectionGroup = document.getElementById('userStudentSectionGroup');
  if (sectionGroup) sectionGroup.style.display = role === 'STUDENT' ? 'block' : 'none';
}

function openUserModal(id='') {
  const user = id ? userById(id) : null;
  document.getElementById('userModalTitle').textContent = user ? 'Edit User' : 'Create User';
  document.getElementById('editUserId').value = user?.id || '';
  document.getElementById('userName').value = user?.name || '';
  document.getElementById('userEmail').value = user?.email || '';
  document.getElementById('userRole').value = user?.roleRaw || 'STUDENT';
  updateUserRoleFields();
  document.getElementById('userStatus').value = user?.status || 'ACTIVE';
  const passwordInput = document.getElementById('userPassword');
  passwordInput.value = '';
  passwordInput.type = 'password';
  document.querySelector('[data-password-toggle="userPassword"]')?.setAttribute('aria-pressed', 'false');
  document.querySelector('[data-password-toggle="userPassword"]')?.setAttribute('aria-label', 'Show password');
  document.getElementById('userPasswordGroup').style.display = user ? 'none' : 'block';
  const profile = user?.profile || {};
  updateStudentSectionOptions(profile.studentSectionId || '');
  document.getElementById('userStudentSection').value = profile.studentSectionId || '';
  document.getElementById('userClass').value = profile.className || profile.department || '';
  document.getElementById('userPhone').value = profile.phone || '';
  document.getElementById('userGuardian').value = profile.guardian || '';
  document.getElementById('userAddress').value = profile.address || '';
  document.getElementById('userModal').style.display = 'flex';
}

function userProfileSummary(user) {
  const profile = user?.profile || {};
  if ((user.roleRaw || '').toUpperCase() === 'TEACHER') {
    return {
      primary: escapeHTML(profile.department || 'No department'),
      secondary: escapeHTML(profile.phone || 'No phone')
    };
  }
  const classLine = [profile.studentSectionName, profile.className].filter(Boolean).join(' · ');
  const contactLine = [profile.phone, profile.guardian].filter(Boolean).join(' · ');
  return {
    primary: escapeHTML(classLine || 'No class details'),
    secondary: escapeHTML(contactLine || profile.address || 'No contact details')
  };
}

function openStudentProfileDetails(id) {
  const user = userById(id);
  if (!user) return;
  const profile = user.profile || {};
  const isTeacher = (user.roleRaw || '').toUpperCase() === 'TEACHER';
  document.getElementById('studentProfileDetailTitle').textContent = user.name || 'Profile';
  document.getElementById('studentProfileDetailMeta').textContent = `${user.email || ''} · ${user.roleRaw || user.role || ''}`;
  const fields = isTeacher
    ? [
        ['Department', profile.department],
        ['Phone', profile.phone],
        ['Address', profile.address]
      ]
    : [
        ['Section', profile.studentSectionName],
        ['Class', profile.className],
        ['Phone', profile.phone],
        ['Guardian', profile.guardian],
        ['Address', profile.address]
      ];
  document.getElementById('studentProfileDetailBody').innerHTML = `
    <div class="profile-detail-grid">
      <div class="profile-field profile-photo-field">
        <span>Photo</span>
        <strong>${user.profileImageData ? `<img class="profile-detail-photo" src="${escapeHTML(user.profileImageData)}" alt="">` : 'No photo'}</strong>
      </div>
      ${fields.map(([label, value]) => `<div class="profile-field">
        <span>${escapeHTML(label)}</span>
        <strong>${escapeHTML(value || '—')}</strong>
      </div>`).join('')}
      <div class="profile-field">
        <span>Status</span>
        <strong>${escapeHTML(user.status || '—')}</strong>
      </div>
      <div class="profile-field">
        <span>Attempts</span>
        <strong>${Number(user.attemptCount || 0)}</strong>
      </div>
      <div class="profile-field">
        <span>Violations</span>
        <strong>${Number(user.violationCount || 0)}</strong>
      </div>
      <div class="profile-field">
        <span>Last login</span>
        <strong>${user.lastLoginAt ? escapeHTML(new Date(user.lastLoginAt).toLocaleString('en-GB',{day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit'})) : 'Never'}</strong>
      </div>
    </div>`;
  document.getElementById('studentProfileDetailModal').style.display = 'flex';
}

async function saveManagedUser() {
  const id = document.getElementById('editUserId').value;
  return runAdminActionOnce(`user:save:${id || 'new'}`, () => saveManagedUserUnlocked(), {
    buttonSelector: '#userModal .btn-primary',
    busyText: id ? 'Saving...' : 'Creating...'
  });
}

async function saveManagedUserUnlocked() {
  const id = document.getElementById('editUserId').value;
  const role = document.getElementById('userRole').value;
  const classOrDepartment = document.getElementById('userClass').value.trim();
  const payload = {
    id,
    name: document.getElementById('userName').value.trim(),
    email: document.getElementById('userEmail').value.trim(),
    role,
    status: document.getElementById('userStatus').value,
    password: document.getElementById('userPassword').value,
    profile: {
      studentSectionId: role === 'STUDENT' ? document.getElementById('userStudentSection').value : '',
      className: role === 'STUDENT' ? classOrDepartment : '',
      department: role === 'TEACHER' ? classOrDepartment : '',
      section: '',
      rollNumber: '',
      phone: document.getElementById('userPhone').value.trim(),
      guardian: document.getElementById('userGuardian').value.trim(),
      address: document.getElementById('userAddress').value.trim()
    }
  };
  if (!payload.name || !payload.email) { showToast('Name and email are required.', 'error'); return; }
  if (role === 'STUDENT' && !payload.profile.studentSectionId) { showToast('Select a student section before saving this account.', 'error'); return; }
  if (!id && !isStrongPassword(payload.password)) { showToast('Password needs 10+ chars with uppercase, lowercase, and number.', 'error'); return; }
  try {
    await window.BrightAPI.saveUser(payload);
    addAuditEntry(id ? 'USER_UPDATED' : 'USER_CREATED', payload.email);
    showToast(id ? 'User updated.' : 'User created.', 'success');
    closeModal('userModal');
    renderStudents();
  } catch(e) {
    showToast(e.message || 'Could not save user.', 'error');
  }
}

async function toggleUserStatus(id) {
  return runAdminActionOnce(`user:status:${id}`, async () => {
    const user = userById(id);
    if (!user) return;
    if ((user.id === session?.id || user.id === session?.userId) && user.status === 'ACTIVE') {
      showToast('You cannot disable your own signed-in account.', 'error');
      return;
    }
    const next = user.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    if (!confirm(`${next === 'DISABLED' ? 'Disable' : 'Enable'} ${user.name}?`)) return;
    try {
      await window.BrightAPI.saveUser({ ...user, role: user.roleRaw, status: next });
      addAuditEntry(next === 'DISABLED' ? 'USER_DISABLED' : 'USER_ENABLED', id);
      showToast(next === 'DISABLED' ? 'User disabled and active sessions revoked.' : 'User enabled.', 'success');
      renderStudents();
    } catch(e) {
      showToast(e.message || 'Could not update status.', 'error');
    }
  }, { busyText: 'Updating...' });
}

async function approveTeacherAccount(id) {
  return runAdminActionOnce(`user:approve:${id}`, async () => {
    const user = userById(id);
    if (!user) return;
    if (!confirm(`Approve teacher access for ${user.name}?`)) return;
    try {
      await window.BrightAPI.approveTeacher(id);
      addAuditEntry('TEACHER_APPROVED', id);
      showToast('Teacher approved. They can sign in now.', 'success');
      renderStudents();
    } catch(e) {
      showToast(e.message || 'Could not approve teacher.', 'error');
    }
  }, { busyText: 'Approving...' });
}

async function resetManagedPassword(id) {
  return runAdminActionOnce(`user:reset:${id}`, async () => {
    const user = userById(id);
    if (!user) return;
    const password = prompt(`New temporary password for ${user.name} (10+ chars with uppercase, lowercase, and number):`);
    if (!password) return;
    if (!isStrongPassword(password)) { showToast('Password needs 10+ chars with uppercase, lowercase, and number.', 'error'); return; }
    try {
      await window.BrightAPI.resetUserPassword(id, password);
      addAuditEntry('PASSWORD_RESET', id);
      showToast('Password reset and sessions revoked.', 'success');
    } catch(e) {
      showToast(e.message || 'Could not reset password.', 'error');
    }
  }, { busyText: 'Resetting...' });
}

async function forceLogout(id,name) {
  return runAdminActionOnce(`user:logout:${id}`, async () => {
    if(!confirm(`Force logout ${name}?`)) return;
    try {
      await window.BrightAPI.forceLogoutUser(id);
      addAuditEntry('FORCE_LOGOUT',id);
      showToast(`${name}'s sessions revoked.`,'success');
    } catch(e) {
      showToast(e.message || 'Could not force logout.', 'error');
    }
  }, { busyText: 'Logging out...' });
}

async function deleteManagedUser(id) {
  return runAdminActionOnce(`user:delete:${id}`, async () => {
    const user = userById(id);
    if (!user) return;
    if (user.id === session?.id || user.id === session?.userId) {
      showToast('You cannot remove your own signed-in account.', 'error');
      return;
    }
    const message = `Remove ${user.name}?\n\nThis will permanently delete the account, profile, sessions, exam attempts, and violation records for this user.`;
    if (!confirm(message)) return;
    try {
      await window.BrightAPI.deleteUser(id);
      addAuditEntry('USER_DELETED', id);
      showToast('User removed.', 'success');
      renderStudents();
    } catch(e) {
      showToast(e.message || 'Could not remove user.', 'error');
    }
  }, { busyText: 'Removing...' });
}

function openBulkUserModal() {
  document.getElementById('bulkUserCsv').value = 'name,email,role,password,className,section,phone,guardian,address\n';
  document.getElementById('bulkUserResult').textContent = '';
  document.getElementById('bulkUserModal').style.display = 'flex';
}

function isStrongPassword(password) {
  return typeof password === 'string'
    && password.length >= 10
    && /[A-Z]/.test(password)
    && /[a-z]/.test(password)
    && /[0-9]/.test(password);
}

function parseCsv(text) {
  const lines = text.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  if (lines.length < 2) return [];
  const headers = lines[0].split(',').map(h => h.trim());
  return lines.slice(1).map(line => {
    const cells = line.split(',').map(c => c.trim());
    const row = Object.fromEntries(headers.map((h, i) => [h, cells[i] || '']));
    return {
      name: row.name,
      email: row.email,
      role: (row.role || 'STUDENT').toUpperCase(),
      password: row.password,
      profile: {
        className: row.className,
        section: row.section,
        phone: row.phone,
        guardian: row.guardian,
        address: row.address
      }
    };
  });
}

async function importUsersFromCsv() {
  return runAdminActionOnce('user:bulk-import', importUsersFromCsvUnlocked, {
    buttonSelector: '#bulkUserModal .btn-primary',
    busyText: 'Importing...'
  });
}

async function importUsersFromCsvUnlocked() {
  const users = parseCsv(document.getElementById('bulkUserCsv').value);
  if (!users.length) { showToast('Paste at least one CSV user row.', 'error'); return; }
  try {
    const result = await window.BrightAPI.bulkCreateUsers(users);
    document.getElementById('bulkUserResult').textContent = `Created ${result.created.length}. Errors ${result.errors.length}.`;
    showToast(`Imported ${result.created.length} users.`, result.errors.length ? 'warning' : 'success');
    addAuditEntry('USER_BULK_IMPORT', String(result.created.length));
    renderStudents();
  } catch(e) {
    showToast(e.message || 'Could not import users.', 'error');
  }
}
