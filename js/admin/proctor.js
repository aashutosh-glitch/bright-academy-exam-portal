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

async function saveProctorSettings() {
  const input = document.getElementById('proctorMaxViolations');
  if (!input) return;
  const maxViolations = normalizeViolationLimit(input.value);
  input.value = String(maxViolations);
  try {
    const result = await window.BrightAPI.getBranding();
    const branding = result.branding || {};
    await window.BrightAPI.saveBranding({
      ...branding,
      proctor: {
        ...(branding.proctor || {}),
        maxViolations
      }
    });
    currentProctorSettings = { maxViolations };
    proctorSettingsLoaded = true;
    showToast(`Auto-submit limit saved at ${maxViolations} violation${maxViolations === 1 ? '' : 's'}.`, 'success');
  } catch(e) {
    showToast(e.message || 'Could not save proctor settings.', 'error');
    setProctorSettingsInput(currentProctorSettings.maxViolations);
  }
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
  const page = document.getElementById('page-proctor');
  if (!grid || !page || getComputedStyle(page).display === 'none' || proctorRefreshInFlight) return;
  proctorRefreshInFlight = true;
  try {
    await loadProctorSettings();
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
      const eventRows = (c.events || []).slice(0, 5).map(event => `
          <div class="proctor-event-row-mini">
            <div>
              <strong>${escapeHTML(proctorEventLabel(event.type))}</strong>
              <span>${escapeHTML(event.reason || 'Activity recorded')}</span>
              <small>${escapeHTML(proctorEventTime(event.at))}${event.metadata?.currentQuestion ? ` · Q${Number(event.metadata.currentQuestion)}` : ''}</small>
            </div>
            <span class="badge ${eventSeverityClass(event.severity)}">${escapeHTML(event.severity || 'INFO')}</span>
          </div>`).join('') || '<div class="proctor-event-empty">No violation events recorded.</div>';
      return `<div class="proctor-card ${c.violations>=2?'violation-flag':''}">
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
          <div class="proctor-stat"><div class="proctor-stat-n proctor-stat-time">${formatMs(c.timeLeftMs||0)}</div><div class="proctor-stat-l">Time left</div></div>
        </div>
        <div class="proctor-event-list">
          <div class="proctor-event-list-title">Recent activity</div>
          ${eventRows}
        </div>
      </div>`;
    }).join('');
    grid.querySelectorAll('[data-width]').forEach(bar => {
      bar.style.width = `${Number(bar.dataset.width || 0)}%`;
    });
  } finally {
    proctorRefreshInFlight = false;
  }
}
