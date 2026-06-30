// ===================== LIVE PROCTOR =====================
function formatMs(ms) {
  if (ms <= 0) return 'Done';
  const mins = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  return `${String(mins).padStart(2,'0')}:${String(secs).padStart(2,'0')}`;
}
function initialsFor(name) {
  return (name || 'ST').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
}

async function getProctorSessions() {
  try {
    const result = await window.BrightAPI.getProctorFeed();
    return result.attempts || [];
  } catch(e) {
    showToast(e.message || 'Could not load live proctor feed.', 'error');
    return [];
  }
}

async function renderProctor() {
  const grid = document.getElementById('proctorGrid');
  if (!grid) return;
  const now = Date.now();
  const sessions = (await getProctorSessions())
    .filter(s => s && !['submitted','SUBMITTED','auto_submitted','AUTO_SUBMITTED'].includes(s.status))
    .sort((a,b)=>new Date(b.lastSeen||0)-new Date(a.lastSeen||0));

  const activeCount = sessions.filter(s => now - new Date(s.lastSeen||0).getTime() < 10000).length;
  const activeBadge = document.querySelector('#page-proctor .badge');
  if (activeBadge) activeBadge.textContent = `${activeCount} active`;

  if (!sessions.length) {
    grid.innerHTML = `<div class="card empty-proctor-card">
      No live student exam sessions yet. When a student enters an exam, their activity will appear here.
    </div>`;
    return;
  }

  grid.innerHTML = sessions.map(c=>{
    const lastSeenMs = new Date(c.lastSeen||0).getTime();
    const online = now - lastSeenMs < 10000;
    const idleLabel = online ? 'Live' : `Idle ${Math.max(1, Math.round((now-lastSeenMs)/60000))}m`;
    const barClass = c.violations>=3 ? 'proctor-bar-danger' : c.violations>0 ? 'proctor-bar-warning' : 'proctor-bar-ok';
    const violationClass = c.violations>0 ? 'proctor-stat-alert' : '';
    const latestEvent = (c.events && c.events[0]) ? c.events[0].reason : 'No violations';
    return `<div class="proctor-card ${c.violations>=2?'violation-flag':''}">
      <div class="proctor-card-header">
        <div class="proctor-avatar">${initialsFor(c.studentName)}</div>
        <div><div class="proctor-name">${c.studentName}</div><div class="proctor-meta">${c.examTitle || c.subject || 'Exam'} · Q${c.currentQuestion || 1}</div></div>
        <div class="proctor-online-dot ${online?'':'offline'}" title="${idleLabel}"></div>
      </div>
      <div class="proctor-progress">
        <div class="proctor-progress-label"><span>Progress</span><span>${c.answered||0}/${c.total||0}</span></div>
        <div class="progress-bar-track"><div class="progress-bar-fill ${barClass}" data-width="${c.progress}"></div></div>
      </div>
      <div class="proctor-stats">
        <div class="proctor-stat"><div class="proctor-stat-n ${violationClass}">${c.violations}</div><div class="proctor-stat-l">Violations</div></div>
        <div class="proctor-stat"><div class="proctor-stat-n proctor-stat-time">${formatMs(c.timeLeftMs||0)}</div><div class="proctor-stat-l">Time left</div></div>
      </div>
      <div class="proctor-event">${latestEvent}</div>
    </div>`;
  }).join('');
  grid.querySelectorAll('[data-width]').forEach(bar => {
    bar.style.width = `${Number(bar.dataset.width || 0)}%`;
  });
}
