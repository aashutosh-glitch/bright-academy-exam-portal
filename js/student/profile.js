let pendingProfileImageData = '';
let studentProfileSections = [];
let studentSectionPromptShown = false;

async function loadStudentProfileSections() {
  try {
    const result = await window.BrightAPI.listPublicStudentSections();
    studentProfileSections = result.sections || [];
  } catch(e) {
    studentProfileSections = [];
  }
}

function studentProfileSectionOptions(selectedId='') {
  return '<option value="">Select section</option>' + studentProfileSections.map(section => (
    `<option value="${escapeAttr(section.id)}" ${section.id === selectedId ? 'selected' : ''}>${escapeHTML(section.name)}</option>`
  )).join('');
}

async function ensureStudentSectionAssigned() {
  const shell = document.getElementById('appShell');
  if (studentSectionPromptShown || session?.role !== 'student' || shell?.inert) return;
  await loadStudentProfileSections();
  if (studentSectionPromptShown || session?.role !== 'student' || shell?.inert || !studentProfileSections.length) return;
  const sectionId = session.profile?.studentSectionId || '';
  const sectionExists = sectionId && studentProfileSections.some(section => section.id === sectionId);
  if (sectionExists) return;
  studentSectionPromptShown = true;
  showToast('Choose your current section to continue.', 'info');
  renderStudentProfile();
}

async function syncStudentProfileFromApi() {
  try {
    if (!await window.BrightAPI.isBackendOnline()) return;
    const result = await window.BrightAPI.me();
    if (!result.user || result.user.role !== 'student' || result.user.userId !== session?.userId) {
      saveSharedData(null);
      window.location.href = 'index.html?forceLogin=1';
      return;
    }
    const previousSectionId = session?.profile?.studentSectionId || '';
    session = { ...session, ...result.user };
    updateSidebarAvatar();
    document.getElementById('sidebarName').textContent = session.name || 'Student';
    document.getElementById('welcomeLine').textContent = 'Welcome back, ' + (session.name || 'Student');
    const nextSectionId = session.profile?.studentSectionId || '';
    if (previousSectionId !== nextSectionId) renderStudentPortal();
    if (!nextSectionId) {
      if (previousSectionId) studentSectionPromptShown = false;
      await ensureStudentSectionAssigned();
    }
  } catch(e) {
    // Profile sync is a background convenience; normal API errors are shown elsewhere.
  }
}

function profileAvatarHTML(name, imageData, sizeClass='profile-avatar-lg') {
  const initials = (name||'ST').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
  return `<div class="${escapeAttr(sizeClass)}" id="profilePhotoPreview">${imageData ? `<img src="${escapeAttr(imageData)}" alt="">` : escapeHTML(initials)}</div>`;
}

function updateSidebarAvatar() {
  const avatar = document.getElementById('sidebarAvatar');
  if (!avatar) return;
  const initials = (session.name||'ST').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
  avatar.innerHTML = session.profileImageData ? `<img src="${escapeAttr(session.profileImageData)}" alt="">` : escapeHTML(initials);
}

function readProfilePhoto(input) {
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
    pendingProfileImageData = String(reader.result || '');
    const preview = document.getElementById('profilePhotoPreview');
    if (preview) preview.innerHTML = `<img src="${escapeAttr(pendingProfileImageData)}" alt="">`;
  };
  reader.readAsDataURL(file);
}

function removeProfilePhoto() {
  pendingProfileImageData = '';
  const preview = document.getElementById('profilePhotoPreview');
  if (preview) {
    preview.textContent = (session.name||'ST').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
  }
}

async function openProfileModal() {
  const trigger = document.activeElement;
  await loadStudentProfileSections();
  if (session?.role !== 'student' || document.getElementById('appShell')?.inert) return;
  rememberPortalDialogTrigger(document.getElementById('profileModal'), trigger);
  renderStudentProfile();
}

function renderStudentProfile() {
  const subs = getSubmissions();
  const mySubs = Object.values(subs).map(examSubs => examSubs[session.userId]).filter(Boolean);
  const avg = mySubs.length ? (mySubs.reduce((sum, sub)=>sum+(sub.score||0), 0) / mySubs.length).toFixed(1)+'%' : '—';
  const reviewCount = getExams().filter(exam => subs[exam.id]?.[session.userId]).length;
  const profile = session.profile || {};
  pendingProfileImageData = session.profileImageData || '';
  document.getElementById('profileBody').innerHTML = `
    <div class="profile-photo-editor">
      ${profileAvatarHTML(session.name, pendingProfileImageData)}
      <div><div class="profile-name">${escapeHTML(session.name || 'Student')}</div><div class="profile-email">${escapeHTML(session.email || 'Signed in account')}</div></div>
      <div class="profile-photo-actions">
        <label class="btn btn-outline btn-sm">Change Photo<input type="file" accept="image/png,image/jpeg,image/webp" class="is-hidden" onchange="readProfilePhoto(this)"></label>
        <button class="btn btn-ghost btn-sm" type="button" onclick="removeProfilePhoto()">Remove</button>
        <div class="profile-photo-hint">PNG, JPG, or WEBP under 500 KB.</div>
      </div>
    </div>
    <div class="profile-section-title">Personal information</div>
    <div class="profile-edit-grid">
      <div class="input-group"><label class="input-label" for="profileName">Full name</label><input class="input-field" id="profileName" value="${escapeAttr(session.name)}"></div>
      <div class="input-group"><label class="input-label" for="profileEmail">Email</label><input class="input-field" id="profileEmail" value="${escapeAttr(session.email)}"></div>
      <div class="input-group"><label class="input-label" for="profileClass">Class / Grade</label><input class="input-field" id="profileClass" value="${escapeAttr(profile.className)}" placeholder="e.g. Grade 12"></div>
      <div class="input-group"><label class="input-label" for="profileStudentSection">Student section *</label><select class="input-field" id="profileStudentSection">${studentProfileSectionOptions(profile.studentSectionId || '')}</select></div>
      <div class="input-group"><label class="input-label" for="profilePhone">Phone</label><input class="input-field" id="profilePhone" value="${escapeAttr(profile.phone)}" placeholder="Student phone"></div>
      <div class="input-group"><label class="input-label" for="profileGuardian">Guardian</label><input class="input-field" id="profileGuardian" value="${escapeAttr(profile.guardian)}" placeholder="Guardian name"></div>
      <div class="input-group profile-wide"><label class="input-label" for="profileAddress">Address</label><input class="input-field" id="profileAddress" value="${escapeAttr(profile.address)}" placeholder="Current address"></div>
    </div>
    <div class="profile-section-title">Exam summary</div>
    <div class="profile-grid">
      <div class="profile-field"><span>Role</span><strong>Student</strong></div>
      <div class="profile-field"><span>Section</span><strong>${escapeHTML(profile.studentSectionName || '—')}</strong></div>
      <div class="profile-field"><span>User ID</span><strong>${session.userId||'—'}</strong></div>
      <div class="profile-field"><span>Completed exams</span><strong>${mySubs.length}</strong></div>
      <div class="profile-field"><span>Average score</span><strong>${avg}</strong></div>
      <div class="profile-field"><span>Reviews available</span><strong>${reviewCount}</strong></div>
      <div class="profile-field"><span>Login time</span><strong>${session.loginTime ? new Date(session.loginTime).toLocaleString('en-GB') : '—'}</strong></div>
    </div>`;
  document.getElementById('profileModal').style.display = 'flex';
}
async function saveStudentProfile() {
  const name = document.getElementById('profileName').value.trim();
  const email = document.getElementById('profileEmail').value.trim();
  if (!name || !email) { showToast('Name and email are required.','error'); return; }

  const payload = {
    name,
    email,
    profileImageData: pendingProfileImageData,
    studentSectionId: document.getElementById('profileStudentSection').value,
    className: document.getElementById('profileClass').value.trim(),
    section: '',
    rollNumber: '',
    phone: document.getElementById('profilePhone').value.trim(),
    guardian: document.getElementById('profileGuardian').value.trim(),
    address: document.getElementById('profileAddress').value.trim()
  };
  if (!payload.studentSectionId) { showToast('Select your student section.','error'); return; }
  let result;
  try {
    result = await window.BrightAPI.updateProfile(payload);
  } catch (error) {
    showToast(error.message || 'Could not update profile.', 'error');
    return;
  }
  const updated = result.user || {};
  session.name = updated.name || name;
  session.email = updated.email || email;
  session.profileImageData = updated.profileImageData || pendingProfileImageData || '';
  session.profile = updated.profile || updated.studentProfile || {
    studentSectionId: payload.studentSectionId,
    className: payload.className,
    section: payload.section,
    phone: payload.phone,
    guardian: payload.guardian,
    address: payload.address
  };
  document.getElementById('sidebarName').textContent = session.name;
  document.getElementById('welcomeLine').textContent = 'Welcome back, '+session.name;
  updateSidebarAvatar();
  showToast('Profile updated.','success');
  closeModal('profileModal');
}
function closeModal(id) { document.getElementById(id).style.display = 'none'; }
