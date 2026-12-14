// ===================== DASHBOARD =====================
function renderDashboard({ examsLoaded = true } = {}) {
  const exams = getExams();
  document.getElementById('dashTotalExams').textContent = examsLoaded ? exams.length : '—';
  document.getElementById('dashTotalQ').textContent = exams.reduce((sum, exam)=>sum+Number(exam.questionCount || exam.questions?.length || 0),0);
  document.getElementById('dashTotalSubs').textContent = totalSubs();
  document.getElementById('dashReviewsOpen').textContent = exams.filter(e=>e.reviewEnabled).length;
  renderFolderRequests();

  const tbody = document.getElementById('dashExamRows');
  if (!tbody) return;
  const recentExams = [...exams].sort((a, b) => new Date(b.createdAt || b.start || 0) - new Date(a.createdAt || a.start || 0)).slice(0, 5);
  tbody.innerHTML = examsLoaded ? recentExams.map(e => {
    const qCount = Number(e.questionCount || e.questions?.length || 0);
    return `<tr>
      <td><strong>${escapeHTML(e.title)}</strong><div class="exam-date-note">${escapeHTML(e.subject || '')}</div></td>
      <td>${paperStatusBadge(e)}</td><td>${qCount}</td>
      <td class="row-actions"><button class="btn btn-outline btn-sm" onclick="openQuestionFolder('${e.id}')">Open paper</button></td>
    </tr>`;
  }).join('') || '<tr><td colspan="4" class="table-empty">No exams yet.</td></tr>'
    : '<tr><td colspan="4" class="table-empty">Could not load exams. Check the backend and database connection, then reload.</td></tr>';
}

function renderFolderRequests() {
  const card = document.getElementById('dashFolderRequests');
  if (!card) return;
  const folders = getExamFolders();
  const pending = folders.filter(folder => folder.pendingRequestCount > 0);
  const rows = document.getElementById('dashFolderRequestRows');
  const focusedFolder = rows.contains(document.activeElement) && document.activeElement.dataset.folderId;
  rows.innerHTML = pending.map(folder => `<tr>
    <td><strong>${escapeHTML(folder.name)}</strong></td>
    <td><span class="badge badge-amber">${folder.pendingRequestCount} pending</span></td>
    <td><button type="button" class="btn btn-outline btn-sm" data-folder-id="${escapeAttr(folder.id)}" onclick="openFolderAccess(this.dataset.folderId, true, this)">Review requests</button></td>
  </tr>`).join('');
  card.hidden = !pending.length;
  if (focusedFolder) {
    (rows.querySelector(`[data-folder-id="${CSS.escape(focusedFolder)}"]`) || document.querySelector('.nav-item.active'))?.focus();
  }
  for (const folder of folders) {
    const badge = document.getElementById(`folder-pending-${folder.id}`);
    const button = document.getElementById(`folder-access-${folder.id}`);
    const count = folder.pendingRequestCount || 0;
    if (badge) {
      badge.hidden = !count;
      badge.textContent = count ? `${count} pending` : '';
    }
    if (button) {
      button.dataset.requests = String(Boolean(count));
      button.textContent = count ? `Review requests (${count})` : 'Access';
    }
  }
}
