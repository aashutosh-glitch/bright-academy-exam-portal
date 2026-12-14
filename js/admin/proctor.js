// ===================== LIVE PROCTOR =====================
let proctorSettingsLoaded = false;
let currentProctorSettings = { maxViolations: 3 };
let proctorRefreshInFlight = false;

function formatMs(ms) {
  if (ms <= 0) return 'Done';
  const mins = Math.floor(ms / 60000);
  const secs = Math.floor((ms % 60000) / 1000);
  return `${String(mins).padStart(2,'0')}:${String(secs).padStart(2,'0')}`;
}
function initialsFor(name) {
  return (name || 'ST').split(' ').map(w=>w[0]).join('').toUpperCase().slice(0,2);
}

function proctorEventLabel(type='') {
  const labels = {
    SCREENSHOT_ATTEMPT: 'Screenshot attempt',
    REVIEW_SCREENSHOT_SEQUENCE: 'Review screenshot sequence',
    PRINT_ATTEMPT: 'Print attempt',
    SCREEN_RECORDING_BLOCKED: 'Screen recording',
    TAB_HIDDEN: 'Tab switch',
    FOCUS_LOST: 'Window focus lost',
    FULLSCREEN_EXIT: 'Fullscreen exited',
    COPY_BLOCKED: 'Copy blocked',
    PASTE_BLOCKED: 'Paste blocked',
    CUT_BLOCKED: 'Cut blocked',
    CONTEXT_MENU_BLOCKED: 'Right-click blocked',
    SHORTCUT_BLOCKED: 'Shortcut blocked',
    REVIEW_SCREENSHOT_ATTEMPT: 'Review screenshot',
    REVIEW_PRINT_ATTEMPT: 'Review print attempt',
    REVIEW_TAB_HIDDEN: 'Review tab switch',
    REVIEW_FOCUS_LOST: 'Review focus lost'
  };
  return labels[type] || String(type || 'Proctor event').replace(/_/g, ' ').toLowerCase().replace(/\b\w/g, char => char.toUpperCase());
}

function eventSeverityClass(severity='') {
  const value = String(severity || '').toUpperCase();
  if (value === 'CRITICAL' || value === 'HIGH') return 'badge-red';
  if (value === 'WARNING') return 'badge-amber';
  return 'badge-grey';
}

function proctorEventTime(value) {
  if (!value) return '';
  return new Date(value).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function normalizeViolationLimit(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 3;
  return Math.min(20, Math.max(1, Math.trunc(parsed)));
}

function setProctorSettingsInput(value) {
  const input = document.getElementById('proctorMaxViolations');
  if (!input) return;
  input.value = String(normalizeViolationLimit(value));
}

async function loadProctorSettings() {
  const input = document.getElementById('proctorMaxViolations');
  if (!input || proctorSettingsLoaded) return;
  try {
    const result = await window.BrightAPI.getBranding();
    currentProctorSettings = {
      maxViolations: normalizeViolationLimit(result.branding?.proctor?.maxViolations)
    };
    setProctorSettingsInput(currentProctorSettings.maxViolations);
    proctorSettingsLoaded = true;
  } catch(e) {
    console.warn('Could not load proctor settings:', e.message);
  }
}

async function getProctorSessions() {
  try {
    const result = await window.BrightAPI.getProctorFeed();
    return result.attempts || [];
  } catch(e) {
    showToast(e.message || 'Could not load live proctor feed.', 'error');
    return null;
  }
}

let proctorCardMarkup = new Map();

function updateProctorCards(grid, cards) {
  const desired = new Map(cards.map(card => [card.key, card.markup]));
  if (!grid.firstElementChild || !proctorCardMarkup.size) {
    grid.innerHTML = cards.map(card => card.markup).join('');
  } else {
    const existing = new Map(Array.from(grid.children, node => [node.dataset.proctorKey, node]));
    for (const [key, node] of existing) if (!desired.has(key)) node.remove();
    for (const [index, card] of cards.entries()) {
      let node = existing.get(card.key);
      if (!node || proctorCardMarkup.get(card.key) !== card.markup) {
        const template = document.createElement('template');
        template.innerHTML = card.markup;
        const replacement = template.content.firstElementChild;
        node?.replaceWith(replacement);
        node = replacement;
      }
      if (grid.children[index] !== node) grid.insertBefore(node, grid.children[index] || null);
    }
  }
  proctorCardMarkup = desired;
  grid.querySelectorAll('[data-width]').forEach(bar => {
    const width = `${Number(bar.dataset.width || 0)}%`;
    if (bar.style.width !== width) bar.style.width = width;
  });
  grid.querySelectorAll('[data-proctor-time]').forEach((node, index) => {
    const time = formatMs(cards[index].timeLeftMs || 0);
    if (node.textContent !== time) node.textContent = time;
  });
}

async function renderProctor() {
  const grid = document.getElementById('proctorGrid');
  const page = document.getElementById('page-proctor');
  if (!grid || !page || getComputedStyle(page).display === 'none' || proctorRefreshInFlight) return;
  proctorRefreshInFlight = true;
  try {
    await loadProctorSettings();
    const now = Date.now();
    const onlineWindow = 25000;
    const feed = await getProctorSessions();
    if (!feed) return;
    const sessions = feed
      .filter(s => s && !['submitted','SUBMITTED','auto_submitted','AUTO_SUBMITTED'].includes(s.status))
      .sort((a,b)=>new Date(b.lastSeen||0)-new Date(a.lastSeen||0));

    const activeCount = sessions.filter(s => now - new Date(s.lastSeen||0).getTime() < onlineWindow).length;
    const activeBadge = document.querySelector('#page-proctor .badge');
    if (activeBadge) activeBadge.textContent = `${activeCount} active`;

    if (!sessions.length) {
      proctorCardMarkup.clear();
      grid.innerHTML = `<div class="card empty-proctor-card">
        No live student exam sessions yet. When a student enters an exam, their activity will appear here.
      </div>`;
      return;
    }

    const cards = sessions.map(c=>{
      const lastSeenMs = new Date(c.lastSeen||0).getTime();
      const online = now - lastSeenMs < onlineWindow;
      const idleLabel = online ? 'Live' : `Idle ${Math.max(1, Math.round((now-lastSeenMs)/60000))}m`;
      const barClass = c.violations>=3 ? 'proctor-bar-danger' : c.violations>0 ? 'proctor-bar-warning' : 'proctor-bar-ok';
      const violationClass = c.violations>0 ? 'proctor-stat-alert' : '';
      const eventRows = (c.events || []).slice(0, 5).map(event => `
          <div class="proctor-event-row-mini">
            <div>
              <strong>${escapeHTML(proctorEventLabel(event.type))}</strong>
              <span>${escapeHTML(event.reason || 'Activity recorded')}</span>
              <small>${escapeHTML(proctorEventTime(event.at))}${event.metadata?.currentQuestion ? ` · Q${Number(event.metadata.currentQuestion)}` : ''}</small>
            </div>
            <span class="badge ${eventSeverityClass(event.severity)}">${escapeHTML(event.severity || 'INFO')}</span>
          </div>`).join('') || '<div class="proctor-event-empty">No violation events recorded.</div>';
      const key = c.attemptId || c.key;
      const markup = `<div class="proctor-card ${c.violations>=2?'violation-flag':''}" data-proctor-key="${escapeAttr(key)}">
        <div class="proctor-card-header">
          <div class="proctor-avatar">${escapeHTML(initialsFor(c.studentName))}</div>
          <div><div class="proctor-name">${escapeHTML(c.studentName)}</div><div class="proctor-meta">${escapeHTML(c.examTitle || c.subject || 'Exam')} · Q${Number(c.currentQuestion) || 1}</div></div>
          <div class="proctor-online-dot ${online?'':'offline'}" title="${idleLabel}"></div>
        </div>
        <div class="proctor-progress">
          <div class="proctor-progress-label"><span>Progress</span><span>${c.answered||0}/${c.total||0}</span></div>
          <div class="progress-bar-track"><div class="progress-bar-fill ${barClass}" data-width="${c.progress}"></div></div>
        </div>
        <div class="proctor-stats">
          <div class="proctor-stat"><div class="proctor-stat-n ${violationClass}">${c.violations}</div><div class="proctor-stat-l">Violations</div></div>
          <div class="proctor-stat"><div class="proctor-stat-n proctor-stat-time" data-proctor-time></div><div class="proctor-stat-l">Time left</div></div>
        </div>
        <div class="proctor-event-list">
          <div class="proctor-event-list-title">Recent activity</div>
          ${eventRows}
        </div>
      </div>`;
      return { key, markup, timeLeftMs: c.timeLeftMs };
    });
    updateProctorCards(grid, cards);
  } finally {
    proctorRefreshInFlight = false;
  }
}
