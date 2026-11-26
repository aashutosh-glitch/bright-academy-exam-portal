// Bright Academy — Student Portal

// ===================== BACKEND CACHE =====================
function getSharedData() {
  try { return JSON.parse(sessionStorage.getItem('ba_shared_data') || 'null'); } catch(e) { return null; }
}
function saveSharedData(data) {
  sessionStorage.setItem('ba_shared_data', JSON.stringify(data));
}

function initSharedData() {
  if (getSharedData()) return;
  saveSharedData({ exams: [], submissions: {} });
}

// ===================== AUTH =====================
let session = null;
let studentProfileSyncInterval = null;
const STUDENT_THEME_KEY = 'ba_student_theme_mode';

function studentThemePreference() {
  const value = localStorage.getItem(STUDENT_THEME_KEY);
  return value === 'dark' || value === 'light' ? value : '';
}

function studentBrandTheme() {
  const brand = window.Branding?.current || window.Branding?.defaults || {};
  return brand.theme || {};
}

function setStudentThemeMode(mode) {
  const safeMode = mode === 'dark' ? 'dark' : 'light';
  const theme = studentBrandTheme();
  const root = document.documentElement;
  root.dataset.theme = safeMode;
  if (safeMode === 'dark') {
    root.style.setProperty('--red-50', 'rgba(192, 24, 26, .16)');
    root.style.setProperty('--surface', '#0f172a');
    root.style.setProperty('--text-primary', '#f8fafc');
    root.style.setProperty('--portal-background', '#0f172a');
    root.style.setProperty('--portal-sidebar', '#111827');
    root.style.setProperty('--portal-header', '#111827');
    root.style.setProperty('--portal-card', '#111827');
    root.style.setProperty('--portal-border', '#334155');
  } else {
    root.style.setProperty('--red-50', theme.primaryLight || '#fff5f5');
    root.style.setProperty('--surface', theme.surface || '#f9fafb');
    root.style.setProperty('--text-primary', theme.text || '#111827');
    root.style.setProperty('--portal-background', theme.portalBackground || theme.surface || '#f9fafb');
    root.style.setProperty('--portal-sidebar', theme.portalSidebar || '#ffffff');
    root.style.setProperty('--portal-header', theme.portalHeader || '#ffffff');
    root.style.setProperty('--portal-card', theme.portalCard || '#ffffff');
    root.style.setProperty('--portal-border', theme.portalBorder || '#e5e7eb');
  }
  updateStudentThemeToggle(safeMode);
}

function applyStudentThemePreference() {
  const preferred = studentThemePreference();
  if (preferred) setStudentThemeMode(preferred);
  else updateStudentThemeToggle(document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light');
}

function toggleStudentThemeMode() {
  const current = document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light';
  const next = current === 'dark' ? 'light' : 'dark';
  localStorage.setItem(STUDENT_THEME_KEY, next);
  setStudentThemeMode(next);
}

function updateStudentThemeToggle(mode) {
  const label = document.getElementById('studentThemeLabel');
  const icon = document.getElementById('studentThemeIcon');
  if (label) label.textContent = mode === 'dark' ? 'Light Mode' : 'Dark Mode';
  if (icon) {
    icon.innerHTML = mode === 'dark'
      ? '<circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/>'
      : '<path d="M12 3a6 6 0 0 0 9 7.5A9 9 0 1 1 12 3z"/>';
  }
}

document.addEventListener('branding:ready', applyStudentThemePreference);

document.addEventListener('DOMContentLoaded', async () => {
  try {
    applyStudentThemePreference();
    const auth = await window.BrightAPI.me();
    session = auth.user;
    if (!session || session.role !== 'student') { window.location.href = 'index.html?v=20260627'; return; }

    initSharedData();
    document.getElementById('appShell').style.display = 'grid';
    updateSidebarAvatar();
    document.getElementById('sidebarName').textContent = session.name||'Student';
    document.getElementById('welcomeLine').textContent = 'Welcome back, '+(session.name||'Student');
    await syncMyGroupsFromApiIfReady();
    await syncExamsFromApiIfReady();
    await syncAttemptsFromApiIfReady();
    renderStudentPortal();
    ensureStudentSectionAssigned();
    if (!studentProfileSyncInterval) studentProfileSyncInterval = setInterval(syncStudentProfileFromApi, 30000);
  } catch(e) {
    console.error('Student portal failed to load:', e);
    showToast(e.message || 'Student portal could not load. Please refresh.', 'error');
  }
});

function renderStudentPortal() {
  renderDashboardStats();
  renderJoinedGroups();
  renderDashExams();
  renderUpcoming();
  renderResultsPage();
}

async function logout() {
  window.BrightAPI.logout().catch(()=>{});
  if (studentProfileSyncInterval) clearInterval(studentProfileSyncInterval);
  sessionStorage.removeItem('ces_session');
  sessionStorage.removeItem('ba_shared_data');
  window.location.href = 'index.html?v=20260627&logout=1';
}

// ===================== NAV =====================
function showPage(id, el) {
  document.querySelectorAll('.main-content > div[id^="page-"]').forEach(p => p.style.display='none');
  document.getElementById('page-'+id).style.display='block';
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  if (el) el.classList.add('active');
}
function goDashboard() {
  showPage('dashboard', document.querySelector('.nav-item'));
}
function escapeAttr(value) {
  return String(value || '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function escapeHTML(value) {
  return escapeAttr(value);
}

function formatQuestionText(value) {
  return escapeHTML(value).replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
}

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
  if (studentSectionPromptShown || !session || session.role !== 'student') return;
  await loadStudentProfileSections();
  if (!studentProfileSections.length) return;
  const sectionId = session.profile?.studentSectionId || '';
  const sectionExists = sectionId && studentProfileSections.some(section => section.id === sectionId);
  if (sectionExists) return;
  studentSectionPromptShown = true;
  showToast('Choose your current section to continue.', 'info');
  await openProfileModal();
}

async function syncStudentProfileFromApi() {
  try {
    if (!await window.BrightAPI.isReady()) return;
    const result = await window.BrightAPI.me();
    if (!result.user || result.user.role !== 'student') return;
    const previousSectionId = session?.profile?.studentSectionId || '';
    session = { ...session, ...result.user };
    updateSidebarAvatar();
    document.getElementById('sidebarName').textContent = session.name || 'Student';
    document.getElementById('welcomeLine').textContent = 'Welcome back, ' + (session.name || 'Student');
    const nextSectionId = session.profile?.studentSectionId || '';
    if (previousSectionId !== nextSectionId) renderStudentPortal();
    if (!nextSectionId) {
      studentSectionPromptShown = false;
      ensureStudentSectionAssigned();
    }
  } catch(e) {
    // Profile sync is a background convenience; normal API errors are shown elsewhere.
  }
}

function profileAvatarHTML(name, imageData, sizeClass='profile-avatar-lg') {
  const initials = (name||'ST').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
  return `<div class="${sizeClass}" id="profilePhotoPreview">${imageData ? `<img src="${escapeAttr(imageData)}" alt="">` : initials}</div>`;
}

function updateSidebarAvatar() {
  const avatar = document.getElementById('sidebarAvatar');
  if (!avatar) return;
  const initials = (session.name||'ST').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
  avatar.innerHTML = session.profileImageData ? `<img src="${escapeAttr(session.profileImageData)}" alt="">` : initials;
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
  await loadStudentProfileSections();
  const subs = getSubmissions();
  const mySubs = Object.values(subs).map(examSubs => examSubs[session.userId]).filter(Boolean);
  const avg = mySubs.length ? (mySubs.reduce((sum, sub)=>sum+(sub.score||0), 0) / mySubs.length).toFixed(1)+'%' : '—';
  const reviewCount = getExams().filter(exam => reviewAvailableForProfile(exam) && subs[exam.id] && subs[exam.id][session.userId]).length;
  const initials = (session.name||'ST').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
  const profile = session.profile || {};
  pendingProfileImageData = session.profileImageData || '';
  document.getElementById('profileBody').innerHTML = `
    <div class="profile-photo-editor">
      ${profileAvatarHTML(session.name, pendingProfileImageData)}
      <div><div class="profile-name">${session.name||'Student'}</div><div class="profile-email">${session.email||'Signed in account'}</div></div>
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
  const result = await window.BrightAPI.updateProfile(payload);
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

function reviewAvailableForProfile(exam) {
  return true;
}
