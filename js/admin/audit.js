// ===================== AUDIT =====================
const auditCursors = [null];
const AUDIT_PAGE_SIZE = 25;
let auditRequest = 0;

function auditDateValue(date) {
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

function selectAuditDay(offset = 0) {
  const date = document.getElementById('auditDate');
  if (offset && !date.value) return;
  if (offset) date.stepUp(offset);
  auditCursors.length = 1;
  return renderAudit();
}

async function renderAudit() {
  const page = document.getElementById('page-audit');
  if (!page || getComputedStyle(page).display === 'none') return;

  const request = ++auditRequest;
  const date = document.getElementById('auditDate');
  const heading = document.getElementById('auditDayHeading');
  const tbody = document.getElementById('auditRows');
  const status = document.getElementById('auditStatus');
  const pager = document.getElementById('auditPages');
  const newer = document.getElementById('auditNewer');
  const older = document.getElementById('auditOlder');
  date.max = auditDateValue(new Date());
  newer.disabled = older.disabled = true;
  status.textContent = 'Loading audit entries…';
  tbody.innerHTML = '';

  let logs, nextCursor;
  try {
    if (!date.value) {
      const latest = await window.BrightAPI.listAuditLogs({ limit: 1 });
      if (request !== auditRequest) return;
      date.value = latest.logs.length ? auditDateValue(new Date(latest.logs[0].createdAt)) : date.max;
    }
    document.getElementById('auditNextDay').disabled = date.value >= date.max;
    const start = new Date(`${date.value}T00:00:00`);
    const followingDay = date.valueAsDate;
    followingDay.setUTCDate(followingDay.getUTCDate() + 1);
    const end = new Date(`${followingDay.toISOString().slice(0, 10)}T00:00:00`);
    heading.textContent = start.toLocaleDateString('en-GB', { dateStyle: 'full' });
    ({ logs, nextCursor } = await window.BrightAPI.listAuditLogs({
      limit: AUDIT_PAGE_SIZE, from: start.toISOString(), before: end.toISOString(), cursor: auditCursors.at(-1)
    }));
    if (nextCursor === undefined) throw new Error('The server does not support audit date filtering yet. Restart or update the backend, then retry.');
  } catch (error) {
    if (request !== auditRequest) return;
    status.textContent = error.message || 'Could not load audit entries.';
    tbody.innerHTML = `<tr><td colspan="5" class="table-empty"><button class="btn btn-outline" type="button" onclick="renderAudit()">Retry</button></td></tr>`;
    newer.disabled = auditCursors.length === 1;
    return;
  }
  if (request !== auditRequest) return;

  newer.disabled = auditCursors.length === 1;
  older.disabled = !nextCursor;
  pager.hidden = newer.disabled && older.disabled;
  newer.onclick = () => { auditCursors.pop(); return renderAudit(); };
  older.onclick = () => { auditCursors.push(nextCursor); return renderAudit(); };
  const firstEntry = (auditCursors.length - 1) * AUDIT_PAGE_SIZE + 1;
  status.textContent = logs.length ? `Showing entries ${firstEntry}–${firstEntry + logs.length - 1}` : '';
  const colorMap = {
    EXAM_CREATED:'badge-grey', EXAM_UPDATED:'badge-grey', EXAM_PUBLISHED:'badge-green', EXAM_DELETED:'badge-red',
    QUESTION_CREATED:'badge-blue', QUESTION_UPDATED:'badge-blue', QUESTION_DELETED:'badge-red',
    REVIEW_ENABLED:'badge-green', REVIEW_DISABLED:'badge-amber',
    USER_CREATED:'badge-blue', USER_UPDATED:'badge-grey', USER_REGISTERED:'badge-blue',
    PASSWORD_RESET:'badge-amber', FORCE_LOGOUT:'badge-red', USER_LOGIN:'badge-grey',
    SUBMITTED:'badge-green', AUTO_SUBMITTED:'badge-red', ATTEMPT_STARTED:'badge-grey',
    PROFILE_UPDATED:'badge-grey', EXAM_AUTO_SUBMIT:'badge-red',
  };
  tbody.innerHTML = logs.map(a=>`<tr>
    <td class="mono-muted">${a.createdAt ? new Date(a.createdAt).toLocaleTimeString('en-GB',{hour:'2-digit',minute:'2-digit'}) : '—'}</td>
    <td class="audit-actor-cell">${escapeHTML(a.actorEmail || a.actorName || 'System')}</td>
    <td><span class="badge ${colorMap[a.action]||'badge-grey'}">${escapeHTML(a.action)}</span></td>
    <td class="mono-muted">${escapeHTML(`${a.entityType || '—'}${a.entityId ? `:${a.entityId}` : ''}`)}</td>
    <td><code class="mono-code-muted" title="${escapeAttr(a.id || '')}">${a.id ? escapeHTML(a.id.slice(0, 16)) + (a.id.length > 16 ? '…' : '') : '—'}</code></td>
  </tr>`).join('') || '<tr><td colspan="5" class="table-empty">No audit entries for this date.</td></tr>';
}
