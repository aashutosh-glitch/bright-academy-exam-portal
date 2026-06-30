// ===================== DASHBOARD =====================
function getExams() { return (getSharedData()||{}).exams||[]; }
function getSubmissions() { return (getSharedData()||{}).submissions||{}; }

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
  const upcoming = getExams().filter(e => e.end > Date.now() && e.status==='published').slice(0,3);
  if (!upcoming.length) { el.innerHTML = '<div class="empty-state"><p>No upcoming exams.</p></div>'; return; }
  el.innerHTML = upcoming.map(e => examCardHTML(e)).join('');
}

function renderUpcoming() {
  const el = document.getElementById('upcomingList');
  const list = getExams().filter(e => e.end > Date.now() && e.status==='published');
  if (!list.length) { el.innerHTML = '<div class="empty-state"><div class="empty-state-icon">📋</div><p>No exams available.</p></div>'; return; }
  el.innerHTML = list.map(e => examCardHTML(e)).join('');
}

function renderDashboardStats() {
  const subs = getSubmissions();
  const mySubs = Object.values(subs).map(examSubs => examSubs[session.userId]).filter(Boolean);
  const scoredSubs = mySubs.filter(sub => typeof sub.score === 'number');
  const avg = scoredSubs.length
    ? (scoredSubs.reduce((sum, sub) => sum + sub.score, 0) / scoredSubs.length).toFixed(0)+'%'
    : '—';
  const reviewCount = getExams().filter(exam => exam.reviewEnabled && subs[exam.id] && subs[exam.id][session.userId]).length;

  document.getElementById('dashCompleted').textContent = mySubs.length;
  document.getElementById('dashAvg').textContent = avg;
  document.getElementById('dashReviews').textContent = reviewCount;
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
    }
  });
  if (!myResults.length) {
    tbody.innerHTML = '<tr><td colspan="6" class="table-empty-lg">No completed exams yet.</td></tr>';
    return;
  }
  tbody.innerHTML = myResults.map(({ exam, sub }) => {
    const pct = sub.score !== null ? sub.score.toFixed(0)+'%' : '—';
    const grade = sub.score >= 90 ? 'A+' : sub.score >= 80 ? 'A' : sub.score >= 70 ? 'B+' : sub.score >= 60 ? 'B' : sub.score >= 50 ? 'C' : 'F';
    const badgeCls = sub.score >= 60 ? 'badge-green' : 'badge-red';
    const canReview = exam.reviewEnabled;
    return `<tr>
      <td><strong>${exam.title}</strong></td>
      <td>${exam.subject}</td>
      <td>${new Date(sub.submittedAt).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}</td>
      <td><strong>${pct}</strong></td>
      <td><span class="badge ${badgeCls} badge-dot">${grade}</span></td>
      <td>
        ${canReview
          ? `<button class="btn btn-outline btn-sm" onclick="openReview('${exam.id}')">Review paper</button>`
          : `<span class="review-unavailable">Review not available</span>`}
      </td>
    </tr>`;
  }).join('');
}

function examCardHTML(exam) {
  const now = Date.now();
  const subs = getSubmissions();
  const submitted = subs[exam.id] && subs[exam.id][session.userId];
  const live = now >= exam.start && now <= exam.end;
  const minsUntil = Math.round((exam.start - now) / 60000);
  const countdownLabel = live ? '● Live now' : (minsUntil < 60 ? `in ${minsUntil}m` : minsUntil < 1440 ? `in ${Math.round(minsUntil/60)}h` : `in ${Math.round(minsUntil/1440)}d`);
  const startStr = new Date(exam.start).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});

  let actionBtn = '';
  if (submitted) {
    actionBtn = exam.reviewEnabled
      ? `<button class="btn btn-outline btn-sm" onclick="openReview('${exam.id}')">Review</button>`
      : `<span class="badge badge-green badge-dot">Submitted</span>`;
  } else if (live && exam.questions.length) {
    actionBtn = `<button class="btn btn-primary btn-sm" onclick="startExam('${exam.id}')">Enter exam</button>`;
  } else {
    actionBtn = `<button class="btn btn-outline btn-sm" disabled>${live?'No questions':'Not yet open'}</button>`;
  }

  return `<div class="exam-card">
    <div class="exam-card-info">
      <div class="exam-card-title">${exam.title}</div>
      <div class="exam-card-meta">
        <span>📅 ${startStr}</span>
        <span>⏱ ${exam.duration} min</span>
        <span>📝 ${exam.questions.length} questions</span>
      </div>
    </div>
    <div class="exam-card-actions">
      <span class="countdown-chip ${live?'live':''}">${countdownLabel}</span>
      ${actionBtn}
    </div>
  </div>`;
}
