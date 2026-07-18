// ===================== EXAM RUNNER =====================
let activeExam = null, activeAttempt = null, currentQ = 0, answers = {}, violations = 0;
let timerInterval = null, autoSaveInterval = null, proctorHeartbeatInterval = null, proctorActive = false;
let saveDebounceTimer = null, saveInFlight = false, pendingBackendSave = false;
let lastBackendHeartbeatAt = 0, heartbeatInFlight = false;
let blurTimer = null, lastVisibilityAt = 0;

async function startExam(examId) {
  const data = getSharedData();
  activeExam = data.exams.find(e => e.id === examId);
  if (!activeExam) return;
  // Check if already submitted
  if (data.submissions[examId] && data.submissions[examId][session.userId]) {
    showToast('You have already submitted this exam.', 'warning'); return;
  }
  currentQ = 0; answers = {}; violations = 0; activeAttempt = null;

  if (await window.BrightAPI.isReady()) {
    try {
      const result = await window.BrightAPI.startAttempt(examId);
      activeExam = {
        ...activeExam,
        ...result.exam,
        reviewEnabled: result.exam.reviewEnabled !== undefined ? result.exam.reviewEnabled : activeExam.reviewEnabled,
        timerEnabled: result.exam.timerEnabled !== false
      };
      activeAttempt = result.attempt;
      answers = activeAttempt.answers || {};
    } catch(e) {
      if (e.status === 403 && /submitted/i.test(e.message)) {
        await syncAttemptsFromApiIfReady();
        renderDashExams(); renderUpcoming(); renderResultsPage();
      }
      showToast(e.message || 'Could not start exam.', 'error');
      return;
    }
  }

  document.getElementById('examModal').style.display = 'flex';
  document.getElementById('examRunnerTitle').textContent = activeExam.title;
  document.getElementById('examRunnerSubject').textContent = activeExam.subject;
  updateViolationUI();
  renderQuestionNav();
  renderQuestion();
  startTimer();
  startAutoSave();
  initProctor();
}

function renderQuestionNav() {
  const nav = document.getElementById('questionNav');
  nav.innerHTML = activeExam.questions.map((q,i) => {
    const ans = answers[q.id];
    const answered = ans && (Array.isArray(ans) ? ans.length > 0 : ans !== '');
    return `<button class="q-nav-btn ${answered?'answered':''} ${i===currentQ?'current':''}" onclick="jumpToQuestion(${i})">${i+1}</button>`;
  }).join('');
}

function renderQuestion() {
  const q = activeExam.questions[currentQ];
  document.getElementById('questionNumber').textContent = `Question ${currentQ+1} of ${activeExam.questions.length}`;
  document.getElementById('questionText').textContent = q.text;
  const imageWrap = document.getElementById('questionImageWrap');
  if (imageWrap) {
    imageWrap.innerHTML = q.imageData
      ? `<img class="question-asset-image" src="${q.imageData}" alt="Question attachment">`
      : '';
    imageWrap.style.display = q.imageData ? 'block' : 'none';
  }
  document.getElementById('totalCount').textContent = activeExam.questions.length;
  document.getElementById('answeredCount').textContent = Object.keys(answers).filter(k => {
    const a = answers[k]; return Array.isArray(a) ? a.length > 0 : !!a;
  }).length;

  const pct = ((currentQ+1)/activeExam.questions.length*100).toFixed(0);
  document.getElementById('examProgress').style.width = pct+'%';

  const typeHint = document.getElementById('questionTypeHint');
  if (q.type === 'multi') {
    typeHint.textContent = '★ Select ALL correct answers';
    typeHint.style.display = 'block';
  } else {
    typeHint.style.display = 'none';
  }

  const opts = document.getElementById('optionsList');
  const currentAns = answers[q.id] || (q.type==='multi' ? [] : '');

  opts.innerHTML = Object.entries(q.options).map(([key, text]) => {
    const isSelected = q.type === 'multi'
      ? (currentAns.includes(key))
      : (currentAns === key);
    return `<div class="option-item ${isSelected?'selected':''}" onclick="selectAnswer('${q.id}','${key}',this,'${q.type}')">
      <div class="option-key">${key}</div>
      <div class="option-text">${text}</div>
      ${q.type==='multi' ? `<div class="option-check-wrap"><input type="checkbox" class="option-check" ${isSelected?'checked':''} readonly onclick="return false"></div>` : ''}
    </div>`;
  }).join('');

  document.getElementById('prevBtn').disabled = currentQ === 0;
  document.getElementById('nextBtn').textContent = currentQ === activeExam.questions.length-1 ? 'Review & Submit' : 'Next →';
  renderQuestionNav();
}

function selectAnswer(qId, key, el, type) {
  const q = activeExam.questions.find(q => q.id === qId);
  if (type === 'multi') {
    if (!answers[qId]) answers[qId] = [];
    const idx = answers[qId].indexOf(key);
    if (idx > -1) answers[qId].splice(idx, 1);
    else answers[qId].push(key);
  } else {
    answers[qId] = key;
  }
  renderQuestion();
  queueBackendSave();
  updateProctorSession();
}

function nextQuestion() {
  if (currentQ < activeExam.questions.length-1) {
    currentQ++;
    renderQuestion();
    updateProctorSession();
    return;
  }
  confirmSubmit();
}
function prevQuestion() { if (currentQ > 0) { currentQ--; renderQuestion(); updateProctorSession(); } }
function jumpToQuestion(i) { currentQ = i; renderQuestion(); updateProctorSession(); }
