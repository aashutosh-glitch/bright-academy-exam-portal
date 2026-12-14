let pendingAdminProfileImageData = '';

function adminAvatarHTML(name, imageData, id='profilePhotoPreview') {
  const initials = (name||'AD').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
  return `<div class="profile-avatar-lg" id="${escapeAttr(id)}">${imageData ? `<img src="${escapeAttr(imageData)}" alt="">` : escapeHTML(initials)}</div>`;
}

function updateAdminSidebarAvatar() {
  const avatar = document.getElementById('sidebarAvatar');
  if (!avatar) return;
  const initials = (session.name||'AD').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
  avatar.innerHTML = session.profileImageData ? `<img src="${escapeAttr(session.profileImageData)}" alt="">` : escapeHTML(initials);
}

function staffRoleLabel(role) {
  return { SUPER_ADMIN: 'Super Admin', ADMIN: 'Admin', TEACHER: 'Teacher' }[role] || 'Staff';
}

function readAdminProfilePhoto(input) {
  const file = input.files?.[0];
  if (!file) return;
  if (!/^image\/(png|jpe?g|webp)$/i.test(file.type)) {
    showToast('Choose a PNG, JPG, or WEBP profile picture.', 'error');
    input.value = '';
    return;
  }
  if (file.size > 500 * 1024) {
    showToast('Profile picture must be under 500 KB.', 'error');
    input.value = '';
    return;
  }
  const reader = new FileReader();
  reader.onload = () => {
    pendingAdminProfileImageData = String(reader.result || '');
    const preview = document.getElementById('profilePhotoPreview');
    if (preview) preview.innerHTML = `<img src="${escapeAttr(pendingAdminProfileImageData)}" alt="">`;
  };
  reader.readAsDataURL(file);
}

function removeAdminProfilePhoto() {
  pendingAdminProfileImageData = '';
  const preview = document.getElementById('profilePhotoPreview');
  if (preview) preview.textContent = (session.name||'AD').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
}

function openProfileModal() {
  const exams = getExams();
  const questionCount = exams.reduce((sum, exam)=>sum+Number(exam.questionCount || exam.questions?.length || 0), 0);
  const profile = session.profile || {};
  pendingAdminProfileImageData = session.profileImageData || '';
  document.getElementById('profileBody').innerHTML = `
    <div class="profile-photo-editor">
      ${adminAvatarHTML(session.name, pendingAdminProfileImageData)}
      <div><div class="profile-name">${escapeHTML(session.name || 'Admin')}</div><div class="profile-email">${escapeHTML(session.email || 'Signed in account')}</div></div>
      <div class="profile-photo-actions">
        <label class="btn btn-outline btn-sm">Change Photo<input type="file" accept="image/png,image/jpeg,image/webp" class="is-hidden" onchange="readAdminProfilePhoto(this)"></label>
        <button class="btn btn-ghost btn-sm" type="button" onclick="removeAdminProfilePhoto()">Remove</button>
        <div class="profile-photo-hint">PNG, JPG, or WEBP under 500 KB.</div>
      </div>
    </div>
    <div class="profile-edit-grid">
      <div class="input-group"><label class="input-label">Full name</label><input class="input-field" id="profileName" value="${escapeAttr(session.name)}"></div>
      <div class="input-group"><label class="input-label">Email</label><input class="input-field" id="profileEmail" value="${escapeAttr(session.email)}"></div>
      <div class="input-group"><label class="input-label">Department</label><input class="input-field" id="profileDepartment" value="${escapeAttr(profile.department)}"></div>
      <div class="input-group"><label class="input-label">Phone</label><input class="input-field" id="profilePhone" value="${escapeAttr(profile.phone)}"></div>
    </div>
    <div class="profile-grid">
      <div class="profile-field"><span>Role</span><strong>${staffRoleLabel(session.roleRaw)}</strong></div>
      <div class="profile-field"><span>User ID</span><strong>${session.userId||'—'}</strong></div>
      <div class="profile-field"><span>Total exams</span><strong>${exams.length}</strong></div>
      <div class="profile-field"><span>Questions managed</span><strong>${questionCount}</strong></div>
      <div class="profile-field"><span>Submissions</span><strong>${totalSubs()}</strong></div>
      <div class="profile-field"><span>Reviews open</span><strong>${exams.filter(e=>e.reviewEnabled).length}</strong></div>
    </div>`;
  document.getElementById('profileModal').style.display = 'flex';
}

async function saveAdminProfile() {
  const name = document.getElementById('profileName').value.trim();
  const email = document.getElementById('profileEmail').value.trim();
  if (!name || !email) { showToast('Name and email are required.', 'error'); return; }
  try {
    const result = await window.BrightAPI.updateProfile({
      name,
      email,
      profileImageData: pendingAdminProfileImageData,
      department: document.getElementById('profileDepartment').value.trim(),
      phone: document.getElementById('profilePhone').value.trim()
    });
    const updated = result.user || {};
    session.name = updated.name || name;
    session.email = updated.email || email;
    session.profileImageData = updated.profileImageData || pendingAdminProfileImageData || '';
    session.profile = updated.profile || updated.teacherProfile || {};
    document.getElementById('sidebarName').textContent = session.name;
    updateAdminSidebarAvatar();
    showToast('Profile updated.', 'success');
    closeModal('profileModal');
  } catch(e) {
    showToast(e.message || 'Could not update profile.', 'error');
  }
}

// ===================== HELPERS =====================
