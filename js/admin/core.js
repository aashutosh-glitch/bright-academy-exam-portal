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
  saveSharedData({ exams: [], examFolders: [], submissions: {}, auditLog: [] });
}

// ===================== AUTH =====================
let session = null;
let proctorRefreshInterval = null;
let gradeAttemptCache = {};
const adminActionLocks = new Set();
let questionBankSelectionResetTimer = null;

document.addEventListener('DOMContentLoaded', async () => {
  const auth = await window.BrightAPI.me();
  session = auth.user;
  if (!session || session.role !== 'admin') { window.location.href = 'index.html?v=20260627'; return; }

  initSharedData();
  document.getElementById('dashTotalExams').textContent = '…';
  document.getElementById('dashExamRows').innerHTML = '<tr><td colspan="7" class="table-empty">Loading exams…</td></tr>';
  document.getElementById('appShell').style.display = 'grid';
  updateAdminSidebarAvatar();
  document.getElementById('sidebarName').textContent = session.name||'Admin';
  initFormEnterFlow();
  const examsLoaded = await syncExamsFromApiIfReady();
  await syncGroupsFromApiIfReady();
  await syncExamFoldersFromApiIfReady();
  refreshAll({ examsLoaded });
});

function refreshAll(options = {}) {
  renderDashboard(options);
  renderAccessGroups();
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
  bindEnterAdvance('newExamDuration', 'newExamTotalMarks');
  bindEnterAdvance('newExamTotalMarks', 'newExamPassMarks');
  bindEnterAdvance('newExamPassMarks', 'newExamStart');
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

function formatQuestionText(value) {
  return escapeHTML(value).replace(/\*\*([\s\S]+?)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
}

function escapeAttr(value) {
  return escapeHTML(value);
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

async function loadExamQuestions(examId) {
  const exam = getExams().find(item => item.id === examId);
  if (!exam || exam.questionsLoaded === true || (exam.questionsLoaded === undefined && Array.isArray(exam.questions))) return exam?.questions || [];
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

async function syncGroupsFromApiIfReady() {
  try {
    if (!await window.BrightAPI.isReady()) return false;
    const result = await window.BrightAPI.listGroups();
    const data = getData();
    data.groups = result.groups || [];
    saveSharedData(data);
    return true;
  } catch(e) {
    showToast(e.message || 'Could not load access groups from backend.', 'error');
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
