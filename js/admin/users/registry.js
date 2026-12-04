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
  for (const button of tbody.querySelectorAll('[data-logout-user]')) {
    button.onclick = () => forceLogout(button.dataset.logoutUser);
  }
}
function filterStudents(v) { studentSearch=v.toLowerCase(); renderStudents(); }

