// ===================== DASHBOARD =====================
function getExams() { return (getSharedData()||{}).exams||[]; }
function getSubmissions() { return (getSharedData()||{}).submissions||{}; }
function getMyGroups() { return (getSharedData()||{}).groups||[]; }

async function syncMyGroupsFromApiIfReady() {
  try {
    if (!await window.BrightAPI.isReady()) return false;
    const result = await window.BrightAPI.listMyGroups();
    const data = getSharedData() || {};
    data.groups = result.groups || [];
    saveSharedData(data);
    return true;
  } catch(e) {
    showToast(e.message || 'Could not load exam groups.', 'error');
    return false;
  }
}

async function joinExamGroup() {
  const input = document.getElementById('studentAccessCode');
  const accessCode = input?.value.trim();
  if (!accessCode) { showToast('Enter the access code shared by your teacher.', 'error'); return; }
  try {
    const result = await window.BrightAPI.joinGroup(accessCode);
    showToast(result.message || 'Access group joined.', 'success');
    if (input) input.value = '';
    await syncMyGroupsFromApiIfReady();
    await syncExamsFromApiIfReady();
    renderStudentPortal();
  } catch(e) {
    showToast(e.message || 'This Gmail is not allowed for that exam group.', 'error');
  }
}

function renderJoinedGroups() {
  const el = document.getElementById('joinedGroupList');
  if (!el) return;
  const groups = getMyGroups();
  if (!groups.length) {
    el.innerHTML = '<span class="joined-group-empty">No secure groups joined yet.</span>';
    const enrolled = document.querySelector('.stat-card-block .stat-card-value');
    if (enrolled) enrolled.textContent = '0';
    return;
  }
  el.innerHTML = groups.map(group => `
    <span class="joined-group-chip ${group.enrollmentStatus === 'PENDING' ? 'is-pending' : ''}">
      ${escapeHTML(group.name)}
      <small>${group.enrollmentStatus === 'PENDING' ? 'waiting approval' : `${Number(group.examCount || group.exams?.length || 0)} exams`}</small>
    </span>
  `).join('');
  const enrolled = document.querySelector('.stat-card-block .stat-card-value');
  if (enrolled) enrolled.textContent = groups.filter(group => group.enrollmentStatus !== 'PENDING').length;
}

async function syncExamsFromApiIfReady() {
  try {
    if (!await window.BrightAPI.isReady()) return false;
    const result = await window.BrightAPI.listExams();
    const data = getSharedData() || {};
    data.exams = result.exams || [];
    saveSharedData(data);
    return true;
  } catch(e) {
    showToast(e.message || 'Could not load exams from backend.', 'error');
    return false;
  }
}

async function syncAttemptsFromApiIfReady() {
  try {
    if (!await window.BrightAPI.isReady()) return false;
    const result = await window.BrightAPI.listMyAttempts();
    const attempts = result.attempts || [];
    const data = getSharedData() || {};
    if (!data.submissions) data.submissions = {};
    if (!data.exams) data.exams = [];
    data.activeAttempts = Object.fromEntries(attempts.filter(attempt => ['started', 'in_progress'].includes(attempt.status)).map(attempt => [attempt.examId, attempt]));

    attempts.forEach(attempt => {
      if (!attempt.examId || !['submitted', 'auto_submitted'].includes(attempt.status)) return;
      if (attempt.exam && !data.exams.some(exam => exam.id === attempt.exam.id)) {
        data.exams.push({
          ...attempt.exam,
          questions: attempt.exam.questions || [],
          questionCount: attempt.exam.questionCount || (attempt.exam.questions || []).length
        });
      }
      if (!data.submissions[attempt.examId]) data.submissions[attempt.examId] = {};
      data.submissions[attempt.examId][session.userId] = {
        id: attempt.id,
        userId: session.userId,
        examId: attempt.examId,
        answers: attempt.answers || {},
        submittedAt: attempt.submittedAt ? new Date(attempt.submittedAt).toISOString() : new Date().toISOString(),
        violations: attempt.violations || 0,
        score: attempt.score,
        hash: attempt.hash || '',
        studentName: session.name
      };
    });
    saveSharedData(data);
    return true;
  } catch(e) {
    showToast(e.message || 'Could not load attempts from backend.', 'error');
    return false;
  }
}

function renderDashExams() {
  const el = document.getElementById('dashExamList');
  const upcoming = getExams().filter(e => examIsVisible(e)).slice(0,3);
  if (!upcoming.length) { el.innerHTML = '<div class="empty-state"><p>No upcoming exams.</p></div>'; return; }
  el.innerHTML = upcoming.map(e => examCardHTML(e)).join('');
}

function renderUpcoming() {
  const submissions = getSubmissions();
  const active = [];
  const past = [];
  for (const exam of getExams()) {
    const submission = submissions[exam.id]?.[session.userId];
    if (submission || exam.missed) {
      past.push({ exam, time: Date.parse(submission?.submittedAt) || exam.end });
    } else if (examIsVisible(exam)) {
      active.push(exam);
    }
  }
  past.sort((a, b) => b.time - a.time);
  document.getElementById('activeExamList').innerHTML = active.map(exam => examCardHTML(exam, submissions)).join('')
    || '<p class="exam-list-empty">No active or upcoming exams.</p>';
  document.getElementById('pastExamList').innerHTML = past.map(({ exam }) => examCardHTML(exam, submissions)).join('')
    || '<p class="exam-list-empty">No completed or missed exams yet.</p>';
}

function renderDashboardStats() {
  const subs = getSubmissions();
  const mySubs = Object.values(subs).map(examSubs => examSubs[session.userId]).filter(Boolean);
  const scoredSubs = mySubs.filter(sub => typeof sub.score === 'number');
  const avg = scoredSubs.length
    ? (scoredSubs.reduce((sum, sub) => sum + sub.score, 0) / scoredSubs.length).toFixed(0)+'%'
    : '—';
  const reviewCount = getExams().filter(exam => isReviewAvailable(exam) && subs[exam.id] && subs[exam.id][session.userId]).length;

  document.getElementById('dashCompleted').textContent = mySubs.length;
  document.getElementById('dashAvg').textContent = avg;
  document.getElementById('dashReviews').textContent = reviewCount;
}

function dashboardTotalMarks(exam) {
  return Number(exam?.totalMarks || 100);
}

function dashboardPassPercent(exam) {
  const total = dashboardTotalMarks(exam);
  return total ? (Number(exam?.passMarks || 40) / total) * 100 : 40;
}

function dashboardScoreText(score, exam) {
  if (score === null || score === undefined) return '—';
  const marks = ((Number(score || 0) / 100) * dashboardTotalMarks(exam)).toFixed(1);
  return `${marks}/${dashboardTotalMarks(exam)} (${Number(score || 0).toFixed(1)}%)`;
}

function renderResultsPage() {
  const tbody = document.getElementById('resultsTableBody');
  if (!tbody) return;
  const subs = getSubmissions();
  const myKey = session.userId;
  const allExams = getExams();
  const myResults = [];
  allExams.forEach(exam => {
    if (subs[exam.id] && subs[exam.id][myKey]) {
      myResults.push({ exam, sub: subs[exam.id][myKey] });
    } else if (exam.missed) {
      myResults.push({ exam });
    }
  });
  if (!myResults.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="table-empty-lg">No completed exams yet.</td></tr>';
    return;
  }
  tbody.innerHTML = myResults.map(({ exam, sub }) => {
    if (!sub) return `<tr><td><strong>${escapeHTML(exam.title)}</strong></td><td>${escapeHTML(exam.subject)}</td><td>—</td><td>—</td><td><span class="badge badge-amber">Missed</span></td><td>—</td></tr>`;
    const resultLabel = Number(sub.score || 0) >= dashboardPassPercent(exam) ? 'Pass' : 'Fail';
    const badgeCls = resultLabel === 'Pass' ? 'badge-green' : 'badge-red';
    const canReview = isReviewAvailable(exam);
    return `<tr>
      <td><strong>${exam.title}</strong></td>
      <td>${exam.subject}</td>
      <td>${new Date(sub.submittedAt).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}</td>
      <td><strong>${dashboardScoreText(sub.score, exam)}</strong></td>
      <td><span class="badge ${badgeCls} badge-dot">${resultLabel}</span></td>
      <td>
        ${canReview
          ? `<button class="btn btn-outline btn-sm" onclick="openReview('${exam.id}')">Review paper</button>`
          : `<span class="review-unavailable">Review pending</span>`}
      </td>
    </tr>`;
  }).join('');
}

function examCardHTML(exam, subs = getSubmissions()) {
  const now = Date.now();
  const questions = Array.isArray(exam.questions) ? exam.questions : [];
  const questionCount = questions.length || Number(exam.questionCount || 0);
  const submitted = subs[exam.id] && subs[exam.id][session.userId];
  const live = now >= Number(exam.start) && now < Number(exam.end);
  const untimed = exam.timerEnabled === false;
  const minsUntil = Math.round((exam.start - now) / 60000);
  const countdownLabel = submitted ? 'Completed' : exam.missed ? 'Missed' : untimed ? '● Open mock' : live ? '● Live now' : (minsUntil < 60 ? `in ${minsUntil}m` : minsUntil < 1440 ? `in ${Math.round(minsUntil/60)}h` : `in ${Math.round(minsUntil/1440)}d`);
  const startStr = new Date(exam.start).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});

  let actionBtn = '';
  if (submitted) {
    actionBtn = isReviewAvailable(exam)
      ? `<button class="btn btn-outline btn-sm" onclick="openReview('${exam.id}')">Review</button>`
      : `<span class="badge badge-grey badge-dot">Review pending</span>`;
  } else if (exam.missed) {
    actionBtn = '';
  } else if ((live || untimed) && questionCount > 0) {
    actionBtn = `<button class="btn btn-primary btn-sm" onclick="startExam('${exam.id}')">Enter exam</button>`;
  } else {
    actionBtn = `<button class="btn btn-outline btn-sm" disabled>${live?'No questions':'Not yet open'}</button>`;
  }

  return `<div class="exam-card">
    <div class="exam-card-info">
      <div class="exam-card-title">${escapeHTML(exam.title)}</div>
      <div class="exam-card-meta">
        <span>📅 ${untimed ? 'Open anytime' : startStr}</span>
        <span>⏱ ${untimed ? 'No timer' : `${exam.duration} min`}</span>
        <span>📝 ${questionCount} questions</span>
        <span>🎯 ${Number(exam.totalMarks || 100)} marks · pass ${Number(exam.passMarks || 40)}</span>
      </div>
    </div>
    <div class="exam-card-actions">
      <span class="countdown-chip ${live && !submitted && !exam.missed?'live':''}">${countdownLabel}</span>
      ${actionBtn}
    </div>
  </div>`;
}

function isReviewAvailable(exam) {
  return exam.reviewEnabled === true;
}

function examIsVisible(exam) {
  return exam.status === 'published' && (exam.timerEnabled === false || Number(exam.end) > Date.now());
}
