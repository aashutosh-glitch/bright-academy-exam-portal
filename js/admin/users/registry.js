let registryShowingStaff = false;
let registryLoadVersion = 0;
let teacherRequests = [];

function setRegistryView(showStaff) {
  registryShowingStaff = showStaff;
  for (const [id, selected] of [['registryStudentsTab', !showStaff], ['registryStaffTab', showStaff]]) {
    const button = document.getElementById(id);
    button.setAttribute('aria-pressed', selected);
    button.classList.toggle('btn-primary', selected);
    button.classList.toggle('btn-outline', !selected);
  }
  for (const id of ['registryStudentSections', 'registrySectionFilterGroup', 'registryActiveStudentCard']) {
    document.getElementById(id).classList.toggle('is-hidden', showStaff);
  }
  document.getElementById('registryListTitle').textContent = showStaff ? 'Teacher and admin accounts' : 'Student accounts';
  return renderStudents();
}

function renderTeacherRequests(error) {
  setRegistryText('registryPendingTeacherCount', error ? 'Unavailable' : teacherRequests.length === 500 ? '500+' : teacherRequests.length);
  const list = document.getElementById('registryRequestList');
  if (error) {
    list.innerHTML = '<p class="registry-request-empty">Could not load teacher requests. <button type="button" class="btn btn-outline btn-sm" onclick="renderStudents()">Retry</button></p>';
    return;
  }
  list.innerHTML = teacherRequests.map(user => `<article class="registry-request-row">
    <div>
      <h3>${escapeHTML(user.name)}</h3>
      <div class="table-muted">${escapeHTML(user.email)}</div>
      <div class="table-muted">${escapeHTML([user.profile?.department, user.createdAt && new Date(user.createdAt).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })].filter(Boolean).join(' · '))}</div>
    </div>
    <div class="toolbar-row">
      <button type="button" class="btn btn-primary btn-sm" data-approve="${escapeAttr(user.id)}" aria-label="Approve ${escapeAttr(user.name)}">Approve</button>
      <button type="button" class="btn btn-outline btn-sm" data-decline="${escapeAttr(user.id)}" aria-label="Decline ${escapeAttr(user.name)}">Decline</button>
    </div>
  </article>`).join('') || '<p class="registry-request-empty">No pending teacher requests.</p>';
  for (const button of list.querySelectorAll('[data-approve], [data-decline]')) {
    button.onclick = () => decideTeacherRequest(button.dataset.approve || button.dataset.decline, button.hasAttribute('data-approve'));
  }
}

async function renderStudents() {
  const tbody = document.getElementById('studentRows');
  if (!tbody) return;
  const version = ++registryLoadVersion;
  const staff = registryShowingStaff;
  const columnCount = staff ? 7 : 9;
  document.getElementById('registryAttemptsHeader').hidden = staff;
  document.getElementById('registryViolationsHeader').hidden = staff;
  const canReview = ['ADMIN', 'SUPER_ADMIN'].includes(session?.roleRaw);
  document.getElementById('registryRequests').classList.toggle('is-hidden', !staff || !canReview);
  tbody.innerHTML = `<tr><td colspan="${columnCount}" class="table-empty">Loading accounts…</td></tr>`;
  if (!staff) await syncStudentSections();
  if (version !== registryLoadVersion) return;
  const status = document.getElementById('userStatusFilter').value;
  const studentSectionId = staff ? '' : document.getElementById('userSectionFilter').value;
  const [accounts, requests] = await Promise.allSettled([
    window.BrightAPI.listUsers({ q: studentSearch, role: staff ? 'STAFF' : 'STUDENT', status, studentSectionId, limit: 500 }),
    canReview ? window.BrightAPI.listUsers({ role: 'TEACHER', status: 'PENDING', limit: 500 }) : null
  ]);
  if (version !== registryLoadVersion) return;
  if (canReview) {
    teacherRequests = requests.value?.users || [];
    renderTeacherRequests(requests.status === 'rejected');
  }
  if (accounts.status === 'rejected') {
    managedUsers = [];
    renderRegistrySummary();
    tbody.innerHTML = `<tr><td colspan="${columnCount}" class="table-empty">Could not load accounts. <button type="button" class="btn btn-outline btn-sm" onclick="renderStudents()">Retry</button></td></tr>`;
    return;
  }
  managedUsers = (accounts.value.users || []).filter(user => !staff || user.roleRaw !== 'TEACHER' || user.status !== 'PENDING');
  if (!staff) {
    managedUsers.sort((a, b) =>
      String(a.profile?.studentSectionName || '').localeCompare(String(b.profile?.studentSectionName || '')) ||
      compareStudentRollNumbers({ ...a.profile, name: a.name }, { ...b.profile, name: b.name }));
  }
  renderRegistrySummary();
  if (!managedUsers.length) {
    tbody.innerHTML = `<tr><td colspan="${columnCount}" class="table-empty">No users found.</td></tr>`;
    return;
  }
  tbody.innerHTML = managedUsers.map(u=>{
    const isActive = u.status === 'ACTIVE';
    const statusCls = u.status === 'ACTIVE' ? 'badge-green' : u.status === 'PENDING' || u.status === 'LOCKED' ? 'badge-amber' : 'badge-red';
    const lastLogin = u.lastLoginAt ? new Date(u.lastLoginAt).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}) : 'Never';
    const isCurrentUser = u.id === session?.id || u.id === session?.userId;
    const canManageAccount = canReview && (session?.roleRaw === 'SUPER_ADMIN' || !['ADMIN', 'SUPER_ADMIN'].includes(u.roleRaw));
    const canEditProfile = canManageAccount || u.roleRaw === 'STUDENT';
    const logoutAction = isActive
      ? `<button class="btn btn-ghost btn-sm force-logout-btn" data-logout-user="${escapeAttr(u.id)}">Logout</button>`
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
    ${staff ? '' : `<td>${u.attemptCount || 0}</td>
    <td>${u.violationCount>0?`<span class="badge ${u.violationCount>=3?'badge-red':'badge-amber'} badge-dot">${u.violationCount}</span>`:'<span class="badge badge-grey">0</span>'}</td>`}
    <td class="table-muted">${lastLogin}</td>
    <td class="user-actions-cell">
      <button class="btn btn-ghost btn-sm" onclick="openStudentProfileDetails('${u.id}')">Details</button>
      ${canEditProfile ? `<button class="btn btn-ghost btn-sm" onclick="openUserModal('${u.id}')">Edit</button>` : ''}
      ${canManageAccount ? `<button class="btn btn-ghost btn-sm" onclick="resetManagedPassword('${u.id}')">Reset</button>${logoutAction}${statusAction}${removeAction}` : ''}
    </td>
  </tr>`;
  }).join('');
  for (const button of tbody.querySelectorAll('[data-logout-user]')) {
    button.onclick = () => forceLogout(button.dataset.logoutUser);
  }
}
function filterStudents(v) { studentSearch=v.toLowerCase(); renderStudents(); }

