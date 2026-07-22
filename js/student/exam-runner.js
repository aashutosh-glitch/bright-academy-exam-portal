// ===================== EXAM RUNNER =====================
let activeExam = null, activeAttempt = null, currentQ = 0, answers = {}, violations = 0;
let questionVisitState = {};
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
  currentQ = 0; answers = {}; violations = 0; activeAttempt = null; questionVisitState = {};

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
    const status = questionStatus(q);
    return `<button class="q-nav-btn ${status} ${i===currentQ?'current':''}" title="Question ${i+1}: ${status}" onclick="jumpToQuestion(${i})">${i+1}</button>`;
  }).join('');
  renderQuestionNavigatorRows();
}

function renderQuestion() {
  const q = activeExam.questions[currentQ];
  questionVisitState[q.id] = true;
  document.getElementById('questionNumber').textContent = `Question ${currentQ+1} of ${activeExam.questions.length}`;
  const markText = Number(q.points || 1) === 1 ? '1 mark' : `${Number(q.points || 1)} marks`;
  document.getElementById('questionNumber').textContent = `Question ${currentQ+1} of ${activeExam.questions.length} · ${markText}`;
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
  } else if (q.type === 'written') {
    typeHint.textContent = 'Type your answer in the response box';
    typeHint.style.display = 'block';
  } else if (q.type === 'true_false') {
    typeHint.textContent = 'Select True or False';
    typeHint.style.display = 'block';
  } else {
    typeHint.style.display = 'none';
  }

  const opts = document.getElementById('optionsList');
  const currentAns = answers[q.id] || (q.type==='multi' ? [] : '');

  if (q.type === 'written') {
    opts.innerHTML = `<div class="written-answer-box">
      <label class="written-answer-label" for="writtenAnswer_${q.id}">Your answer</label>
      <textarea id="writtenAnswer_${q.id}" class="written-answer-input" rows="8" maxlength="8000" placeholder="Write your answer here..." oninput="writeAnswer('${q.id}', this.value)">${escapeAttr(currentAns)}</textarea>
      <div class="written-answer-help">Saved with your submission for teacher review.</div>
    </div>`;
  } else {
    const options = q.type === 'true_false'
      ? { TRUE: 'True', FALSE: 'False' }
      : (q.options || {});
    opts.innerHTML = Object.entries(options).map(([key, text]) => {
    const isSelected = q.type === 'multi'
      ? (currentAns.includes(key))
      : (currentAns === key);
    return `<div class="option-item ${isSelected?'selected':''}" onclick="selectAnswer('${q.id}','${key}',this,'${q.type}')">
      <div class="option-key">${key}</div>
      <div class="option-text">${text}</div>
      ${q.type==='multi' ? `<div class="option-check-wrap"><input type="checkbox" class="option-check" ${isSelected?'checked':''} readonly onclick="return false"></div>` : ''}
    </div>`;
    }).join('');
  }

  document.getElementById('prevBtn').disabled = currentQ === 0;
  document.getElementById('nextBtn').textContent = currentQ === activeExam.questions.length-1 ? 'Review & Submit' : 'Next →';
  renderQuestionNav();
}

function answerComplete(qId) {
  const ans = answers[qId];
  return Array.isArray(ans) ? ans.length > 0 : Boolean(ans);
}

function questionStatus(question) {
  if (answerComplete(question.id)) return 'complete';
  return questionVisitState[question.id] ? 'incomplete' : 'unseen';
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

function writeAnswer(qId, value) {
  answers[qId] = value.trim() ? value : '';
  renderQuestionNav();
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

function openQuestionNavigator() {
  renderQuestionNavigatorRows();
  document.getElementById('questionNavigatorModal').style.display = 'flex';
}

function closeQuestionNavigator() {
  document.getElementById('questionNavigatorModal').style.display = 'none';
}

function jumpFromNavigator(index) {
  closeQuestionNavigator();
  jumpToQuestion(index);
}

function renderQuestionNavigatorRows() {
  const body = document.getElementById('questionNavigatorRows');
  if (!body || !activeExam) return;
  body.innerHTML = activeExam.questions.map((q, index) => {
    const status = questionStatus(q);
    const statusLabel = status === 'complete' ? 'Complete' : status === 'incomplete' ? 'Incomplete' : 'Unseen';
    const markText = Number(q.points || 1) === 1 ? '1 mark' : `${Number(q.points || 1)} marks`;
    return `<tr class="${index === currentQ ? 'current' : ''}" onclick="jumpFromNavigator(${index})">
      <td>Question ${index + 1}</td>
      <td><span class="navigator-status ${status}">${statusLabel}</span></td>
      <td>${markText}</td>
      <td><button class="btn btn-ghost btn-sm" type="button">Go</button></td>
    </tr>`;
  }).join('');
}
