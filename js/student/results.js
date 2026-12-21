// Mocks list the questions that missed marks straight away; correct answers wait for the teacher to release them.
function missedQuestionsText(wrongQuestions) {
  if (!Array.isArray(wrongQuestions)) return '';
  const hidden = 'Correct answers stay hidden until your teacher releases them.';
  return wrongQuestions.length
    ? `Questions that did not get full marks: ${wrongQuestions.join(', ')}. ${hidden}`
    : `Full marks on every question marked so far. ${hidden}`;
}

function dashboardScoreText(score, exam) {
  if (score === null || score === undefined) return '—';
  const marks = earnedMarksFromPercent(score, exam).toFixed(1);
  return `${marks}/${examTotalMarks(exam)} (${Number(score || 0).toFixed(1)}%)`;
}

function renderResultsPage({ exams = [], submissions = {} } = getSharedData() || {}) {
  const tbody = document.getElementById('resultsTableBody');
  if (!tbody) return;
  const subs = submissions;
  const myKey = session.userId;
  const myResults = [];
  exams.forEach(exam => {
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
    const resultLabel = Number(sub.score || 0) >= examPassPercent(exam) ? 'Pass' : 'Fail';
    const badgeCls = resultLabel === 'Pass' ? 'badge-green' : 'badge-red';
    const canReview = isReviewAvailable(exam);
    return `<tr>
      <td><strong>${escapeHTML(exam.title)}</strong></td>
      <td>${escapeHTML(exam.subject || '')}</td>
      <td>${new Date(sub.submittedAt).toLocaleDateString('en-GB',{day:'numeric',month:'short',year:'numeric'})}</td>
      <td><strong>${dashboardScoreText(sub.score, exam)}</strong>${Array.isArray(sub.wrongQuestions)
        ? `<div class="review-unavailable">${sub.wrongQuestions.length ? `Not full marks: Q${sub.wrongQuestions.join(', Q')}` : 'Full marks so far'}</div>` : ''}</td>
      <td>${sub.markingPending
        ? '<span class="badge badge-amber">Awaiting marking</span>'
        : `<span class="badge ${badgeCls} badge-dot">${resultLabel}</span>`}</td>
      <td>
        ${canReview
          ? `<button class="btn btn-outline btn-sm" onclick="openReview('${exam.id}')">Review paper</button>`
          : `<span class="review-unavailable">${exam.kind === 'MOCK' ? 'Answers not released yet' : 'Review pending'}</span>`}
      </td>
    </tr>`;
  }).join('');
}
