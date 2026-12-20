// Bright Academy — Admin Portal

// ===================== SHARED DATA =====================
let staffData = null;
function getSharedData() {
  return staffData;
}
function saveSharedData(data) {
  staffData = data;
}

function initSharedData() {
  if (getSharedData()) return;
  saveSharedData({ exams: [], examFolders: [], submissions: {}, auditLog: [] });
}

// ===================== AUTH =====================
let session = null;
let proctorRefreshInterval = null;
let folderRequestRefreshInFlight = false;
let folderRequestRevision = 0;
let gradeAttemptCache = {};
const adminActionLocks = new Set();
let questionBankSelectionResetTimer = null;

document.addEventListener('DOMContentLoaded', async () => {
  removeBrowserStorage('sessionStorage', 'ba_shared_data');
  const auth = await window.BrightAPI.me().catch(() => null);
  session = auth?.user || null;
  if (!session || session.role !== 'admin') { window.location.href = 'index.html?v=20260627'; return; }
  document.getElementById('brandingNav').disabled = session.roleRaw !== 'SUPER_ADMIN';
  const isTeacher = session.roleRaw === 'TEACHER';
  for (const id of ['examsNav', 'questionBankNav', 'auditNav', 'brandingNav']) {
    const nav = document.getElementById(id);
    if (nav && isTeacher) nav.hidden = true;
  }
  document.querySelector('.dashboard-create-paper')?.toggleAttribute('hidden', isTeacher);

  initSharedData();
  document.getElementById('dashTotalExams').textContent = '…';
  document.getElementById('dashExamRows').innerHTML = '<tr><td colspan="7" class="table-empty">Loading exams…</td></tr>';
  document.getElementById('appShell').classList.remove('is-hidden');
  updateAdminSidebarAvatar();
  document.getElementById('sidebarName').textContent = session.name||'Admin';
  document.getElementById('sidebarRole').textContent = staffRoleLabel(session.roleRaw);
  initFormEnterFlow();
  const examsLoaded = await syncExamsFromApiIfReady();
  await syncExamFoldersFromApiIfReady();
  refreshAll({ examsLoaded });
  setInterval(refreshFolderRequestCounts, 30_000);
});

function refreshAll(options = {}) {
  renderDashboard(options);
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
  try {
    await window.BrightAPI.logout();
  } catch {
    showToast('Could not sign out. Please retry.', 'error');
    return;
  }
  removeBrowserStorage('sessionStorage', 'ces_session');
  removeBrowserStorage('sessionStorage', 'ba_shared_data');
  staffData = null;
  window.location.href = 'index.html?v=20260627&logout=1';
}

// ===================== NAV =====================
function showPage(id, el) {
  if (session?.roleRaw === 'TEACHER' && ['exams', 'questionbank', 'audit', 'branding'].includes(id)) return;
  if (id === 'branding' && session?.roleRaw !== 'SUPER_ADMIN') return;
  const currentPage = Array.from(document.querySelectorAll('.main-content > div[id^="page-"]'))
    .find(page => getComputedStyle(page).display !== 'none')?.id.replace('page-', '');
  if (currentPage === 'questionbank' && id !== 'questionbank') {
    clearTimeout(questionBankSelectionResetTimer);
    questionBankSelectionResetTimer = setTimeout(() => {
      qFilter = '';
      renderQuestionBank();
      questionBankSelectionResetTimer = null;
    }, 30_000);
  } else if (id === 'questionbank') {
    clearTimeout(questionBankSelectionResetTimer);
    questionBankSelectionResetTimer = null;
  }
  document.querySelectorAll('.main-content > div[id^="page-"]').forEach(p => p.style.display='none');
  document.getElementById('page-'+id).style.display='block';
  document.querySelectorAll('.nav-item').forEach(n => n.classList.remove('active'));
  if (el) el.classList.add('active');
  if (id === 'dashboard' || id === 'exams') refreshFolderRequestCounts();
  if (id==='students') renderStudents();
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
  const buttons = new Set(options.buttonSelector ? document.querySelectorAll(options.buttonSelector) : []);
  if (document.activeElement?.tagName === 'BUTTON') buttons.add(document.activeElement);
  const locked = new Map();
  adminActionLocks.add(key);
  try {
    for (const button of buttons) {
      if (button.disabled) continue;
      locked.set(button, options.busyText ? [...button.childNodes] : null);
      button.disabled = true;
      if (options.busyText) button.textContent = options.busyText;
    }
    return await action();
  } finally {
    adminActionLocks.delete(key);
    for (const [button, content] of locked) {
      button.disabled = false;
      if (content) button.replaceChildren(...content);
    }
  }
}

function initFormEnterFlow() {
  bindEnterAdvance('newExamTitle', 'newExamSubject');
  bindEnterAdvance('newExamSubject', 'newExamDuration');
  bindEnterAdvance('newExamDuration', 'newExamTotalMarks');
  bindEnterAdvance('newExamTotalMarks', 'newExamPassMarks');
  bindEnterAdvance('newExamPassMarks', saveExam);
  bindEnterAdvance('newExamStart', 'newExamDuration');
  bindEnterAdvance('newExamStatus', saveExam);
}
function goDashboard() {
  showPage('dashboard', document.querySelector('.nav-item'));
}
function getData() { return getSharedData() || {}; }
function getExams() { return getData().exams || []; }
function getExamFolders() { return getData().examFolders || []; }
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
    questionsLoaded: incomingHasQuestions || existing?.questionsLoaded === true,
    questionCount: incomingHasQuestions ? Number(exam.questionCount ?? exam.questions?.length ?? 0) : Number(exam.questionCount ?? existing?.questionCount ?? preservedQuestions.length ?? 0)
  };
  data.exams = [merged, ...data.exams.filter(item => item.id !== exam.id)];
  saveSharedData(data);
  return merged;
}

async function loadExamQuestions(examId, { force = false } = {}) {
  const exam = getExams().find(item => item.id === examId);
  if (!exam || (!force && (exam.questionsLoaded === true || (exam.questionsLoaded === undefined && Array.isArray(exam.questions))))) return exam?.questions || [];
  const result = await window.BrightAPI.listQuestions(examId);
  const data = getData();
  const current = (data.exams || []).find(item => item.id === examId);
  if (!current) return result.questions;
  current.questions = result.questions;
  current.questionsLoaded = true;
  current.questionCount = result.questions.length;
  saveSharedData(data);
  return result.questions;
}

function upsertQuestionLocal(examId, question) {
  const data = getData();
  const exam = (data.exams || []).find(item => item.id === examId);
  if (!exam) return null;
  if (!exam.questions) exam.questions = [];
  const existing = exam.questions.find(item => item.id === question.id);
  const merged = { ...(existing || {}), ...question };
  exam.questions = [merged, ...exam.questions.filter(item => item.id !== question.id)];
  exam.questionsLoaded = true;
  exam.questionCount = exam.questions.length;
  saveSharedData(data);
  return merged;
}

async function syncExamsFromApiIfReady() {
  try {
    if (!await window.BrightAPI.isReady()) return false;
    const result = await window.BrightAPI.listExams();
    const data = getData();
    data.exams = result.exams || [];
    saveSharedData(data);
    return true;
  } catch(e) {
    showToast(e.message || 'Could not load exams from backend.', 'error');
    return false;
  }
}

async function syncExamFoldersFromApiIfReady() {
  try {
    if (!await window.BrightAPI.isReady()) return false;
    const result = await window.BrightAPI.listExamFolders();
    const data = getData();
    data.examFolders = result.folders || [];
    saveSharedData(data);
    return true;
  } catch(e) {
    showToast(e.message || 'Could not load exam folders.', 'error');
    return false;
  }
}

async function refreshFolderRequestCounts() {
  if (!staffData || document.hidden || folderRequestRefreshInFlight ||
      !['dashboard', 'exams'].some(page => document.getElementById(`page-${page}`)?.getClientRects().length)) return;
  folderRequestRefreshInFlight = true;
  const revision = folderRequestRevision;
  try {
    const { folders } = await window.BrightAPI.listExamFolders();
    if (!staffData || revision !== folderRequestRevision) return;
    const counts = new Map(folders.map(folder => [folder.id, folder.pendingRequestCount || 0]));
    let changed = false;
    for (const folder of getExamFolders()) {
      const count = counts.get(folder.id) || 0;
      if ((folder.pendingRequestCount || 0) === count) continue;
      folder.pendingRequestCount = count;
      changed = true;
    }
    if (changed) renderFolderRequests();
  } catch {
    // Keep the last known counts until the next refresh.
  } finally {
    folderRequestRefreshInFlight = false;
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
