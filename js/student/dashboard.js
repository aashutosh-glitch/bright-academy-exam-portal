// ===================== DASHBOARD =====================
let dashboardFolderId = '';
async function joinExamGroup() {
  const input = document.getElementById('studentAccessCode');
  const accessCode = input?.value.trim();
  if (!accessCode) { showToast('Enter the access code shared by your teacher.', 'error'); return; }
  try {
    const result = await window.BrightAPI.joinGroup(accessCode);
    showToast(result.message || 'Folder joined.', 'success');
    if (input) input.value = '';
    await syncMyGroupsFromApiIfReady();
    await syncExamsFromApiIfReady();
    renderStudentPortal();
  } catch(e) {
    showToast(e.message || 'Could not join this exam folder.', 'error');
  }
}

function renderJoinedGroups(groups = getMyGroups()) {
  const el = document.getElementById('joinedGroupList');
  if (!el) return;
  if (!groups.length) {
    dashboardFolderId = '';
    el.innerHTML = '<span class="joined-group-empty">No exam folders joined yet.</span>';
    const enrolled = document.querySelector('.stat-card-block .stat-card-value');
    if (enrolled) enrolled.textContent = '0';
    return;
  }
  if (!groups.some(group => group.id === dashboardFolderId && group.enrollmentStatus === 'ACTIVE')) dashboardFolderId = '';
  el.innerHTML = `<button type="button" class="btn btn-outline btn-sm" data-folder-filter="" aria-pressed="${!dashboardFolderId}">All exams</button>` + groups.map(group => {
    const label = escapeHTML(group.name);
    if (group.enrollmentStatus === 'PENDING') {
      return `<span class="joined-group-chip is-pending">${label}<small>Waiting for approval</small></span>`;
    }
    return `<button type="button" class="btn btn-outline btn-sm" data-folder-filter="${escapeAttr(group.id)}" aria-pressed="${group.id === dashboardFolderId}">${label}</button>`;
  }).join('');
  for (const button of el.querySelectorAll('[data-folder-filter]')) {
    button.onclick = () => {
      dashboardFolderId = button.dataset.folderFilter;
      for (const option of el.querySelectorAll('[data-folder-filter]')) option.setAttribute('aria-pressed', option === button);
      renderDashExams();
    };
  }
  const enrolled = document.querySelector('.stat-card-block .stat-card-value');
  if (enrolled) enrolled.textContent = groups.filter(group => group.enrollmentStatus !== 'PENDING').length;
}

function renderDashExams({ exams = [], submissions = {} } = getSharedData() || {}) {
  const el = document.getElementById('dashExamList');
  const upcoming = exams.filter(exam => dashboardFolderId
    ? exam.groupId === dashboardFolderId && (examIsVisible(exam) || exam.missed || submissions[exam.id]?.[session.userId])
    : examIsVisible(exam));
  if (!dashboardFolderId) upcoming.splice(3);
  if (!upcoming.length) { el.innerHTML = '<div class="empty-state"><p>No exams to show.</p></div>'; return; }
  el.innerHTML = upcoming.map(exam => examCardHTML(exam, submissions)).join('');
}

function renderUpcoming({ exams = [], submissions = {} } = getSharedData() || {}) {
  const active = [];
  const past = [];
  for (const exam of exams) {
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

function renderDashboardStats({ exams = [], submissions = {} } = getSharedData() || {}) {
  const subs = submissions;
  const mySubs = Object.values(subs).map(examSubs => examSubs[session.userId]).filter(Boolean);
  const scoredSubs = mySubs.filter(sub => typeof sub.score === 'number');
  const avg = scoredSubs.length
    ? (scoredSubs.reduce((sum, sub) => sum + sub.score, 0) / scoredSubs.length).toFixed(0)+'%'
    : '—';
  const reviewCount = exams.filter(exam => isReviewAvailable(exam) && subs[exam.id] && subs[exam.id][session.userId]).length;

  document.getElementById('dashCompleted').textContent = mySubs.length;
  document.getElementById('dashAvg').textContent = avg;
  document.getElementById('dashReviews').textContent = reviewCount;
}

function examCardHTML(exam, subs) {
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
    actionBtn = `<button class="btn btn-outline btn-sm" disabled>${live || untimed ? 'No questions' : 'Not yet open'}</button>`;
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
  return exam.reviewEnabled === true && (exam.timerEnabled === false || Number(exam.end) <= Date.now());
}

function examIsVisible(exam) {
  return exam.status === 'published' && (exam.timerEnabled === false || Number(exam.end) > Date.now());
}
