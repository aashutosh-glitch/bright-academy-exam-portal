// ===================== PROCTOR =====================
function initProctor() {
  proctorActive = true;
  updateProctorSession('started');
  sendProctorHeartbeat('started', true);
  document.addEventListener('visibilitychange', handleVisibility);
  document.addEventListener('fullscreenchange', handleFullscreenChange);
  document.addEventListener('copy', handleClipboardAttempt);
  document.addEventListener('cut', handleClipboardAttempt);
  document.addEventListener('paste', handleClipboardAttempt);
  document.addEventListener('contextmenu', handleContextMenu);
  document.addEventListener('keydown', handleProctorKeydown);
  window.addEventListener('blur', handleWindowBlur);
  window.addEventListener('focus', handleWindowFocus);
  window.addEventListener('beforeunload', handleBeforeUnload);
  proctorHeartbeatInterval = setInterval(() => updateProctorSession(), 2500);
}
function stopProctor(status='ended') {
  proctorActive = false;
  clearInterval(proctorHeartbeatInterval);
  document.removeEventListener('visibilitychange', handleVisibility);
  document.removeEventListener('fullscreenchange', handleFullscreenChange);
  document.removeEventListener('copy', handleClipboardAttempt);
  document.removeEventListener('cut', handleClipboardAttempt);
  document.removeEventListener('paste', handleClipboardAttempt);
  document.removeEventListener('contextmenu', handleContextMenu);
  document.removeEventListener('keydown', handleProctorKeydown);
  window.removeEventListener('blur', handleWindowBlur);
  window.removeEventListener('focus', handleWindowFocus);
  window.removeEventListener('beforeunload', handleBeforeUnload);
  updateProctorSession(status);
  sendProctorHeartbeat(status, true);
}
function handleVisibility() {
  if (!proctorActive) return;
  if (document.visibilityState === 'hidden') {
    lastVisibilityAt = Date.now();
    logViolation('Tab switch or page hidden');
  } else if (lastVisibilityAt) {
    updateProctorSession('returned');
  }
}
function handleWindowBlur() {
  blurTimer = setTimeout(() => { if (proctorActive) logViolation('Window focus lost'); }, 600);
}
function handleWindowFocus() {
  clearTimeout(blurTimer);
  if (proctorActive) updateProctorSession('focused');
}
function handleFullscreenChange() {
  if (proctorActive && !document.fullscreenElement) logViolation('Fullscreen exited');
}
function handleClipboardAttempt(e) {
  if (!proctorActive) return;
  e.preventDefault();
  logViolation(`${e.type[0].toUpperCase()+e.type.slice(1)} attempt blocked`);
}
function handleContextMenu(e) {
  if (!proctorActive) return;
  e.preventDefault();
  logViolation('Right-click blocked');
}
function handleProctorKeydown(e) {
  if (!proctorActive) return;
  const key = e.key.toLowerCase();
  const blockedCtrl = (e.ctrlKey || e.metaKey) && ['c','v','x','s','p','u','a','f'].includes(key);
  const blockedKeys = ['printscreen', 'f12'];
  if (blockedCtrl || blockedKeys.includes(key)) {
    e.preventDefault();
    logViolation(`Shortcut blocked: ${e.ctrlKey||e.metaKey?'Ctrl/⌘ + ':''}${e.key}`);
  }
}
function handleBeforeUnload() {
  if (proctorActive) updateProctorSession('navigation_attempt');
}
function updateProctorSession(status) {
  if (!activeExam) return;
  sendProctorHeartbeat(status);
}

function proctorMetadata(status) {
  if (!activeExam) return {};
  const answered = Object.keys(answers).filter(k => {
    const a = answers[k]; return Array.isArray(a) ? a.length > 0 : !!a;
  }).length;
  const total = activeExam.questions.length || 0;
  const examEnd = activeAttempt?.serverEndAt || Math.min(activeExam.end, activeExam.start + activeExam.duration*60*1000);
  return {
    status: status || 'active',
    examId: activeExam.id,
    examTitle: activeExam.title,
    subject: activeExam.subject,
    currentQuestion: currentQ + 1,
    answered,
    total,
    progress: total ? Math.round((answered / total) * 100) : 0,
    timeLeftMs: Math.max(0, examEnd - Date.now()),
    violationCount: violations,
    userAgent: navigator.userAgent
  };
}

async function sendProctorHeartbeat(status, force=false) {
  if (!activeAttempt || heartbeatInFlight) return;
  const now = Date.now();
  if (!force && now - lastBackendHeartbeatAt < 5000) return;
  lastBackendHeartbeatAt = now;
  heartbeatInFlight = true;
  try {
    await window.BrightAPI.sendProctorHeartbeat(activeAttempt.id, {
      status: status || 'active',
      metadata: proctorMetadata(status)
    });
  } catch(e) {
    console.warn('Proctor heartbeat failed:', e.message);
  } finally {
    heartbeatInFlight = false;
  }
}

function proctorEventType(reason) {
  const text = String(reason || '').toLowerCase();
  if (text.includes('tab') || text.includes('hidden')) return 'TAB_HIDDEN';
  if (text.includes('focus') || text.includes('window')) return 'FOCUS_LOST';
  if (text.includes('fullscreen')) return 'FULLSCREEN_EXIT';
  if (text.includes('copy')) return 'COPY_BLOCKED';
  if (text.includes('paste')) return 'PASTE_BLOCKED';
  if (text.includes('cut')) return 'CUT_BLOCKED';
  if (text.includes('right-click')) return 'CONTEXT_MENU_BLOCKED';
  if (text.includes('shortcut')) return 'SHORTCUT_BLOCKED';
  return 'PROCTOR_VIOLATION';
}

function proctorSeverity(reason) {
  const text = String(reason || '').toLowerCase();
  if (violations >= 3) return 'CRITICAL';
  if (text.includes('tab') || text.includes('focus') || text.includes('fullscreen')) return 'HIGH';
  return 'WARNING';
}

async function sendProctorEvent(reason) {
  if (!activeAttempt) return;
  try {
    await window.BrightAPI.sendProctorEvent(activeAttempt.id, {
      type: proctorEventType(reason),
      reason,
      severity: proctorSeverity(reason),
      metadata: proctorMetadata('violation')
    });
  } catch(e) {
    console.warn('Proctor event failed:', e.message);
  }
}
function logViolation(reason) {
  if (!proctorActive) return;
  violations++;
  sendProctorEvent(reason);
  updateProctorSession('active');
  updateViolationUI();
  const banner = document.getElementById('violationBanner');
  document.getElementById('violationBannerText').textContent = `⚠ ${reason}. Warning ${violations}/3.${violations>=3?' Auto-submitting...':''}`;
  banner.style.display = 'flex';
  setTimeout(()=>{ banner.style.display='none'; }, 5000);
  if (violations >= 3) { showToast('Max violations reached. Auto-submitting.','error'); setTimeout(()=>autoSubmit(), 2000); }
}
function updateViolationUI() {
  document.getElementById('violationCount').textContent = violations;
  document.getElementById('violationIndicator').classList.toggle('has-violations', violations>0);
}
