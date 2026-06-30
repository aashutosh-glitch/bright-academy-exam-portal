// ===================== AUDIT =====================
async function renderAudit() {
  const tbody = document.getElementById('auditRows');
  if (!tbody) return;
  tbody.innerHTML = '<tr><td colspan="5" class="table-empty">Loading audit log...</td></tr>';
  let log = [];
  try {
    const result = await window.BrightAPI.listAuditLogs({ limit: 150 });
    log = result.logs || [];
  } catch(e) {
    tbody.innerHTML = `<tr><td colspan="5" class="table-empty">${escapeHTML(e.message || 'Could not load audit log.')}</td></tr>`;
    return;
  }
  const colorMap = {
    EXAM_CREATED:'badge-grey', EXAM_UPDATED:'badge-grey', EXAM_PUBLISHED:'badge-green', EXAM_DELETED:'badge-red',
    QUESTION_CREATED:'badge-blue', QUESTION_UPDATED:'badge-blue', QUESTION_DELETED:'badge-red',
    REVIEW_ENABLED:'badge-green', REVIEW_DISABLED:'badge-amber',
    USER_CREATED:'badge-blue', USER_UPDATED:'badge-grey', USER_REGISTERED:'badge-blue',
    PASSWORD_RESET:'badge-amber', FORCE_LOGOUT:'badge-red', USER_LOGIN:'badge-grey',
    SUBMITTED:'badge-green', AUTO_SUBMITTED:'badge-red', ATTEMPT_STARTED:'badge-grey',
    PROFILE_UPDATED:'badge-grey', EXAM_AUTO_SUBMIT:'badge-red',
  };
  tbody.innerHTML = log.map(a=>`<tr>
    <td class="mono-muted">${a.createdAt ? new Date(a.createdAt).toLocaleString('en-GB',{day:'numeric',month:'short',hour:'2-digit',minute:'2-digit'}) : '—'}</td>
    <td class="audit-actor-cell">${escapeHTML(a.actorEmail || a.actorName || 'System')}</td>
    <td><span class="badge ${colorMap[a.action]||'badge-grey'}">${escapeHTML(a.action)}</span></td>
    <td class="mono-muted">${escapeHTML(`${a.entityType || '—'}${a.entityId ? `:${a.entityId}` : ''}`)}</td>
    <td><code class="mono-code-muted">${escapeHTML((a.id || '').slice(0,16))}…</code></td>
  </tr>`).join('') || '<tr><td colspan="5" class="table-empty">No audit entries.</td></tr>';
}
