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
async function showPage(id, el) {
  document.querySelectorAll('.main-content > div[id^="page-"]').forEach(p => p.style.display='none');
  document.getElementById('page-'+id).style.display='block';
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  if (el) el.classList.add('active');
  if (id === 'upcoming' || id === 'results') {
    await syncExamsFromApiIfReady();
    await syncAttemptsFromApiIfReady();
    renderStudentPortal();
  }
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

