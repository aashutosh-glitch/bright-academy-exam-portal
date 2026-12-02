// ===================== DASHBOARD =====================
function renderDashboard({ examsLoaded = true } = {}) {
  const exams = getExams();
  document.getElementById('dashTotalExams').textContent = examsLoaded ? exams.length : '—';
  document.getElementById('dashTotalQ').textContent = exams.reduce((sum, exam)=>sum+Number(exam.questionCount || exam.questions?.length || 0),0);
  document.getElementById('dashTotalSubs').textContent = totalSubs();
  document.getElementById('dashReviewsOpen').textContent = exams.filter(e=>e.reviewEnabled).length;

  const tbody = document.getElementById('dashExamRows');
  if (!tbody) return;
  const recentExams = [...exams].sort((a, b) => new Date(b.createdAt || b.start || 0) - new Date(a.createdAt || a.start || 0)).slice(0, 5);
  tbody.innerHTML = examsLoaded ? recentExams.map(e => {
    const qCount = Number(e.questionCount || e.questions?.length || 0);
    return `<tr>
      <td><strong>${escapeHTML(e.title)}</strong><div class="exam-date-note">${escapeHTML(e.subject || '')}</div></td>
      <td>${statusBadge(e.status)}</td><td>${qCount}</td>
      <td class="row-actions"><button class="btn btn-outline btn-sm" onclick="openQuestionFolder('${e.id}')">Open paper</button></td>
    </tr>`;
  }).join('') || '<tr><td colspan="4" class="table-empty">No exams yet.</td></tr>'
    : '<tr><td colspan="4" class="table-empty">Could not load exams. Check the backend and database connection, then reload.</td></tr>';
}
