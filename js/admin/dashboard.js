// ===================== DASHBOARD =====================
function renderDashboard() {
  const exams = getExams();
  document.getElementById('dashTotalExams').textContent = exams.length;
  document.getElementById('dashTotalQ').textContent = exams.reduce((s,e)=>s+e.questions.length,0);
  document.getElementById('dashTotalSubs').textContent = totalSubs();
  document.getElementById('dashReviewsOpen').textContent = exams.filter(e=>e.reviewEnabled).length;

  const tbody = document.getElementById('dashExamRows');
  if (!tbody) return;
  tbody.innerHTML = exams.map(e => {
    const qCount = e.questions.length;
    const subCount = Object.keys((getSubs()[e.id]||{})).length;
    const startStr = new Date(e.start).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'});
    return `<tr>
      <td><strong>${e.title}</strong><div class="exam-date-note">${startStr}</div></td>
      <td>${e.subject}</td>
      <td>${statusBadge(e.status)}</td>
      <td><span class="text-primary">${qCount}</span></td>
      <td>${subCount}</td>
      <td>${e.reviewEnabled
        ? '<span class="badge badge-green badge-dot">Open</span>'
        : '<span class="badge badge-grey badge-dot">Closed</span>'}</td>
      <td class="row-actions">
        <button class="btn btn-outline btn-sm" onclick="openQuestionFolder('${e.id}')">Questions</button>
        <button class="btn btn-primary btn-sm" onclick="addQuestionsForExam('${e.id}')">Add Questions</button>
        <button class="btn btn-ghost btn-sm" onclick="openReviewControl('${e.id}')">Review</button>
        <button class="btn btn-ghost btn-sm" onclick="openEditExam('${e.id}')">Edit</button>
        <button class="btn btn-ghost btn-sm force-logout-btn" onclick="deleteExam('${e.id}')">Delete</button>
      </td>
    </tr>`;
  }).join('') || '<tr><td colspan="7" class="table-empty">No exams yet.</td></tr>';
}
