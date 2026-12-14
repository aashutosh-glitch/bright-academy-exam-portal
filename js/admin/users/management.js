function renderRegistrySummary() {
  const total = managedUsers.length;
  const activeStudents = managedUsers.filter(user => user.roleRaw === 'STUDENT' && user.status === 'ACTIVE').length;
  const restricted = managedUsers.filter(user => ['DISABLED', 'LOCKED'].includes(user.status)).length;
  setRegistryText('registryTotalCount', total);
  setRegistryText('registryActiveStudentCount', activeStudents);
  setRegistryText('registryRestrictedCount', restricted);
  setRegistryText('registryVisibleCount', `${total} shown`);
}

function userById(id) {
  return managedUsers.find(user => user.id === id);
}

function userAvatarCell(user) {
  const initials = (user.name || 'U').split(' ').map(part => part[0]).join('').toUpperCase().slice(0, 2);
  return `<span class="registry-user-avatar" aria-hidden="true">${user.profileImageData ? `<img src="${escapeAttr(user.profileImageData)}" alt="" loading="lazy" decoding="async">` : escapeHTML(initials)}</span>`;
}

function updateUserRoleFields() {
  const role = document.getElementById('userRole')?.value || 'STUDENT';
  document.getElementById('userRollNumberGroup')?.classList.toggle('is-hidden', role !== 'STUDENT');
  const sectionGroup = document.getElementById('userStudentSectionGroup');
  if (sectionGroup) sectionGroup.style.display = role === 'STUDENT' ? 'block' : 'none';
}

function openUserModal(id='') {
  const user = id ? userById(id) : null;
  document.getElementById('userModalTitle').textContent = user ? 'Edit User' : 'Create User';
  document.getElementById('editUserId').value = user?.id || '';
  document.getElementById('userName').value = user?.name || '';
  document.getElementById('userEmail').value = user?.email || '';
  const roleSelect = document.getElementById('userRole');
  const role = user?.roleRaw || (registryShowingStaff ? 'TEACHER' : 'STUDENT');
  const studentProfileOnly = user?.roleRaw === 'STUDENT' && session?.roleRaw === 'TEACHER';
  document.getElementById('userEmail').readOnly = studentProfileOnly;
  document.getElementById('userStatus').disabled = studentProfileOnly;
  roleSelect.querySelector('[data-existing-role]')?.remove();
  roleSelect.disabled = studentProfileOnly || ['ADMIN', 'SUPER_ADMIN'].includes(role);
  if (['ADMIN', 'SUPER_ADMIN'].includes(role)) {
    const option = new Option(role === 'ADMIN' ? 'Admin' : 'Super admin', role);
    option.dataset.existingRole = '';
    roleSelect.add(option);
  }
  roleSelect.value = role;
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
  document.getElementById('userRollNumber').value = profile.rollNumber || '';
  document.getElementById('userClass').value = profile.className || profile.department || '';
  document.getElementById('userPhone').value = profile.phone || '';
  document.getElementById('userGuardian').value = profile.guardian || '';
  document.getElementById('userAddress').value = profile.address || '';
  document.getElementById('userModal').style.display = 'flex';
}

function userProfileSummary(user) {
  const profile = user?.profile || {};
  if (user.role === 'admin') {
    return {
      primary: escapeHTML(profile.department || 'No department'),
      secondary: escapeHTML(profile.phone || 'No phone')
    };
  }
  const classLine = [profile.studentSectionName, profile.className, profile.rollNumber && `Roll no. ${profile.rollNumber}`].filter(Boolean).join(' · ');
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
  const isTeacher = user.role === 'admin';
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
        ['Roll number', profile.rollNumber],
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
      ${isTeacher ? '' : `<div class="profile-field">
        <span>Attempts</span>
        <strong>${Number(user.attemptCount || 0)}</strong>
      </div>
      <div class="profile-field">
        <span>Violations</span>
        <strong>${Number(user.violationCount || 0)}</strong>
      </div>`}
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
      rollNumber: role === 'STUDENT' ? document.getElementById('userRollNumber').value.trim() : '',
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

async function decideTeacherRequest(id, approved) {
  return runAdminActionOnce(`user:request:${id}`, async () => {
    const user = teacherRequests.find(request => request.id === id);
    if (!user) return;
    if (!confirm(`${approved ? 'Approve' : 'Decline'} teacher access for ${user.name}?`)) return;
    try {
      await window.BrightAPI.reviewTeacherRequest(id, approved);
      addAuditEntry(approved ? 'TEACHER_APPROVED' : 'TEACHER_DECLINED', id);
      showToast(approved ? 'Teacher approved. They can sign in now.' : 'Teacher request declined.', 'success');
      await renderStudents();
      document.getElementById('registryRequestTitle').focus();
    } catch(e) {
      showToast(e.message || 'Could not update teacher request.', 'error');
    }
  }, { busyText: 'Saving…' });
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

async function forceLogout(id) {
  const name = userById(id)?.name;
  if (!name) return;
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

