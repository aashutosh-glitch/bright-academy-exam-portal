// ===================== USERS =====================
let studentSearch = '';
let managedUsers = [];

async function renderStudents() {
  const tbody = document.getElementById('studentRows');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="8" class="table-empty">Loading users...</td></tr>';
  const role = document.getElementById('userRoleFilter')?.value || '';
  const status = document.getElementById('userStatusFilter')?.value || '';
  try {
    const result = await window.BrightAPI.listUsers({ q: studentSearch, role, status, limit: 500 });
    managedUsers = result.users || [];
  } catch(e) {
    showToast(e.message || 'Could not load users.', 'error');
    managedUsers = [];
  }
  if (!managedUsers.length) {
    tbody.innerHTML = '<tr><td colspan="8" class="table-empty">No users found.</td></tr>';
    return;
  }
  tbody.innerHTML = managedUsers.map(u=>{
    const isActive = u.status === 'ACTIVE';
    const statusCls = u.status === 'ACTIVE' ? 'badge-green' : u.status === 'PENDING' || u.status === 'LOCKED' ? 'badge-amber' : 'badge-red';
    const lastLogin = u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}) : 'Never';
    const approveAction = u.roleRaw === 'TEACHER' && u.status === 'PENDING'
      ? `<button class="btn btn-green btn-sm" onclick="approveTeacherAccount('${u.id}')">Approve</button>`
      : '';
    return `<tr>
    <td><strong>${escapeHTML(u.name)}</strong></td>
    <td class="user-email-cell">${escapeHTML(u.email)}</td>
    <td><span class="badge badge-grey">${escapeHTML(u.roleRaw || u.role)}</span></td>
    <td><span class="badge ${statusCls} badge-dot">${escapeHTML(u.status)}</span></td>
    <td>${u.attemptCount || 0}</td>
    <td>${u.violationCount>0?`<span class="badge ${u.violationCount>=3?'badge-red':'badge-amber'} badge-dot">${u.violationCount}</span>`:'<span class="badge badge-grey">0</span>'}</td>
    <td class="table-muted">${lastLogin}</td>
    <td class="user-actions-cell">
      ${approveAction}
      <button class="btn btn-ghost btn-sm" onclick="openUserModal('${u.id}')">Edit</button>
      <button class="btn btn-ghost btn-sm" onclick="resetManagedPassword('${u.id}')">Reset</button>
      <button class="btn btn-ghost btn-sm force-logout-btn" onclick="forceLogout('${u.id}','${escapeHTML(u.name)}')">Logout</button>
      <button class="btn btn-ghost btn-sm ${isActive?'force-logout-btn':''}" onclick="toggleUserStatus('${u.id}')">${isActive?'Disable':'Enable'}</button>
    </td>
  </tr>`;
  }).join('');
}
function filterStudents(v) { studentSearch=v.toLowerCase(); renderStudents(); }

function userById(id) {
  return managedUsers.find(user => user.id === id);
}

function openUserModal(id='') {
  const user = id ? userById(id) : null;
  document.getElementById('userModalTitle').textContent = user ? 'Edit User' : 'Create User';
  document.getElementById('editUserId').value = user?.id || '';
  document.getElementById('userName').value = user?.name || '';
  document.getElementById('userEmail').value = user?.email || '';
  document.getElementById('userRole').value = user?.roleRaw || 'STUDENT';
  document.getElementById('userStatus').value = user?.status || 'ACTIVE';
  document.getElementById('userPassword').value = '';
  document.getElementById('userPasswordGroup').style.display = user ? 'none' : 'block';
  const profile = user?.profile || {};
  document.getElementById('userClass').value = profile.className || profile.department || '';
  document.getElementById('userSection').value = profile.section || profile.rollNumber || '';
  document.getElementById('userPhone').value = profile.phone || '';
  document.getElementById('userGuardian').value = profile.guardian || '';
  document.getElementById('userAddress').value = profile.address || '';
  document.getElementById('userModal').style.display = 'flex';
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
  const sectionOrRoll = document.getElementById('userSection').value.trim();
  const payload = {
    id,
    name: document.getElementById('userName').value.trim(),
    email: document.getElementById('userEmail').value.trim(),
    role,
    status: document.getElementById('userStatus').value,
    password: document.getElementById('userPassword').value,
    profile: {
      className: role === 'STUDENT' ? classOrDepartment : '',
      department: role === 'TEACHER' ? classOrDepartment : '',
      section: role === 'STUDENT' ? sectionOrRoll : '',
      rollNumber: role === 'STUDENT' ? sectionOrRoll : '',
      phone: document.getElementById('userPhone').value.trim(),
      guardian: document.getElementById('userGuardian').value.trim(),
      address: document.getElementById('userAddress').value.trim()
    }
  };
  if (!payload.name || !payload.email) { showToast('Name and email are required.', 'error'); return; }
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
    const next = user.status === 'ACTIVE' ? 'DISABLED' : 'ACTIVE';
    if (!confirm(`${next === 'DISABLED' ? 'Disable' : 'Enable'} ${user.name}?`)) return;
    try {
      await window.BrightAPI.saveUser({ ...user, role: user.roleRaw, status: next });
      addAuditEntry(next === 'DISABLED' ? 'USER_DISABLED' : 'USER_ENABLED', id);
      showToast(`User ${next.toLowerCase()}.`, 'success');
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
