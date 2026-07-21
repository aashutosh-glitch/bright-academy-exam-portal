// Bright Academy — Admin Portal

// ===================== SHARED DATA =====================
function getSharedData() {
  try { return JSON.parse(sessionStorage.getItem('ba_shared_data') || 'null'); } catch(e) { return null; }
}
function saveSharedData(data) {
  sessionStorage.setItem('ba_shared_data', JSON.stringify(data));
}

function initSharedData() {
  if (getSharedData()) return;
  saveSharedData({ exams: [], submissions: {}, auditLog: [] });
}

// ===================== AUTH =====================
let session = null;
let proctorRefreshInterval = null;
let gradeAttemptCache = {};
const adminActionLocks = new Set();

document.addEventListener('DOMContentLoaded', async () => {
  const auth = await window.BrightAPI.me();
  session = auth.user;
  if (!session || session.role !== 'admin') { window.location.href = 'index.html?v=20260627'; return; }

  initSharedData();
  document.getElementById('appShell').style.display = 'grid';
  const initials = (session.name||'AD').split(' ').map(w=>w[0]).join('').toUpperCase().substr(0,2);
  document.getElementById('sidebarAvatar').textContent = initials;
  document.getElementById('sidebarName').textContent = session.name||'Admin';
  initFormEnterFlow();
  await syncExamsFromApiIfReady();
  refreshAll();
});

function refreshAll() {
  renderDashboard();
  renderExamPage();
  renderQuestionBank();
  renderStudents();
  renderProctor();
  if (!proctorRefreshInterval) proctorRefreshInterval = setInterval(renderProctor, 3000);
  renderGradeExamSelect();
  renderGrades();
  renderAudit();
}

async function logout() {
  window.BrightAPI.logout().catch(()=>{});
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
  if (id==='grades') renderGrades();
  if (id==='audit') renderAudit();
}

function focusField(id) {
  const el = document.getElementById(id);
  if (!el) return;
  el.focus();
  if (typeof el.select === 'function' && el.tagName !== 'SELECT') el.select();
}

function bindEnterAdvance(fromId, toId, opts={}) {
  const el = document.getElementById(fromId);
  if (!el) return;
  el.addEventListener('keydown', e => {
    if (e.key !== 'Enter') return;
    if (opts.allowShiftNewline && e.shiftKey) return;
    e.preventDefault();
    if (typeof toId === 'function') toId();
    else focusField(toId);
  });
}

async function runAdminActionOnce(key, action, options={}) {
  if (adminActionLocks.has(key)) return null;
  adminActionLocks.add(key);
  const buttons = [
    ...(options.buttonSelector ? Array.from(document.querySelectorAll(options.buttonSelector)) : []),
    ...(document.activeElement?.tagName === 'BUTTON' ? [document.activeElement] : [])
  ].filter(Boolean);
  const uniqueButtons = [...new Set(buttons)];
  uniqueButtons.forEach(button => {
    button.dataset.originalText = button.dataset.originalText || button.textContent;
    button.disabled = true;
    if (options.busyText) button.textContent = options.busyText;
  });
  try {
    return await action();
  } finally {
    adminActionLocks.delete(key);
    uniqueButtons.forEach(button => {
      button.disabled = false;
      if (button.dataset.originalText) {
        button.textContent = button.dataset.originalText;
        delete button.dataset.originalText;
      }
    });
  }
}

function initFormEnterFlow() {
  bindEnterAdvance('newExamTitle', 'newExamSubject');
  bindEnterAdvance('newExamSubject', 'newExamDuration');
  bindEnterAdvance('newExamDuration', 'newExamStart');
  bindEnterAdvance('newExamStart', 'newExamEnd');
  bindEnterAdvance('newExamEnd', 'newExamStatus');
  bindEnterAdvance('newExamStatus', saveExam);
}
function goDashboard() {
  showPage('dashboard', document.querySelector('.nav-item'));
}
function escapeHTML(value) {
  return String(value ?? '').replace(/[&<>"']/g, ch => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
}
function openProfileModal() {
  const exams = getExams();
  const questionCount = exams.reduce((sum, exam)=>sum+exam.questions.length, 0);
  const initials = (session.name||'AD').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
  document.getElementById('profileBody').innerHTML = `
    <div class="profile-summary">
      <div class="profile-avatar-lg">${initials}</div>
      <div><div class="profile-name">${session.name||'Admin'}</div><div class="profile-email">${session.email||'Signed in account'}</div></div>
    </div>
    <div class="profile-grid">
      <div class="profile-field"><span>Role</span><strong>Teacher / Admin</strong></div>
      <div class="profile-field"><span>User ID</span><strong>${session.userId||'—'}</strong></div>
      <div class="profile-field"><span>Total exams</span><strong>${exams.length}</strong></div>
      <div class="profile-field"><span>Questions managed</span><strong>${questionCount}</strong></div>
      <div class="profile-field"><span>Submissions</span><strong>${totalSubs()}</strong></div>
      <div class="profile-field"><span>Reviews open</span><strong>${exams.filter(e=>e.reviewEnabled).length}</strong></div>
    </div>`;
  document.getElementById('profileModal').style.display = 'flex';
}

// ===================== HELPERS =====================
function getData() { return getSharedData() || {}; }
function getExams() { return getData().exams || []; }
function getSubs() { return getData().submissions || {}; }

function upsertExamLocal(exam) {
  const data = getData();
  if (!data.exams) data.exams = [];
  const existing = data.exams.find(item => item.id === exam.id);
  const incomingHasQuestions = exam.questionsLoaded === true || Array.isArray(exam.questions);
  const preservedQuestions = existing?.questions || [];
  const merged = {
    ...(existing || {}),
    ...exam,
    questions: incomingHasQuestions ? (exam.questions || []) : preservedQuestions,
    questionCount: incomingHasQuestions ? Number(exam.questionCount || exam.questions?.length || 0) : Number(existing?.questionCount || preservedQuestions.length || 0)
  };
  delete merged.questionsLoaded;
  data.exams = [merged, ...data.exams.filter(item => item.id !== exam.id)];
  saveSharedData(data);
  return merged;
}

function upsertQuestionLocal(examId, question) {
  const data = getData();
  const exam = (data.exams || []).find(item => item.id === examId);
  if (!exam) return null;
  if (!exam.questions) exam.questions = [];
  const existing = exam.questions.find(item => item.id === question.id);
  const merged = { ...(existing || {}), ...question };
  exam.questions = [merged, ...exam.questions.filter(item => item.id !== question.id)];
  saveSharedData(data);
  return merged;
}

async function syncExamsFromApiIfReady() {
  try {
    if (!await window.BrightAPI.isReady()) return false;
    const result = await window.BrightAPI.listExams();
    const data = getData();
    data.exams = (result.exams || []).map(exam => {
      const normalized = { ...exam, questions: exam.questions || [] };
      delete normalized.questionsLoaded;
      return normalized;
    });
    saveSharedData(data);
    return true;
  } catch(e) {
    showToast(e.message || 'Could not load exams from backend.', 'error');
    return false;
  }
}

function statusBadge(status) {
  const m = { published:'<span class="badge badge-green badge-dot">Published</span>', draft:'<span class="badge badge-amber badge-dot">Draft</span>', archived:'<span class="badge badge-grey badge-dot">Archived</span>' };
  return m[status] || status;
}

function totalSubs() {
  const subs = getSubs();
  let count = 0;
  Object.values(subs).forEach(examSubs => count += Object.keys(examSubs).length);
  return count;
}

function addAuditEntry(action, entity) {
  renderAudit();
}
