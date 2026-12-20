let proctorHeartbeatInterval = null;
let proctorActive = false;
let proctorAccessSocket = null;
let blurTimer = null;
let violationBannerTimer = null;
let violationSubmitTimer = null;
let lastVisibilityAt = 0;

// ===================== PROCTOR =====================
let proctorMode = 'exam';
let reviewProctorAttemptId = '';
let reviewProctorExam = null;
let reviewViolationCount = 0;
let proctorEventQueue = [];
let proctorEventFlushTimer = null;
let lastProctorRecordToastAt = 0;
let lastLoggedViolation = { reason: '', at: 0 };
let screenshotChordTimer = null;
let screenshotChordArmed = false;
let maxAllowedViolations = 3;

function initProctor() {
  proctorMode = 'exam';
  proctorActive = true;
  watchExamEnrollment();
  loadStudentProctorSettings();
  updateProctorSession();
  attachProctorGuards();
  patchScreenCaptureApi();
}
function watchExamEnrollment() {
  if (!examState.exam?.groupId || !examState.attempt || typeof WebSocket !== 'function') return;
  const { id: attemptId } = examState.attempt;
  const groupId = examState.exam.groupId;
  try {
    const endpoint = new URL('/ws/proctor', BA_API_BASE);
    endpoint.protocol = endpoint.protocol === 'https:' ? 'wss:' : 'ws:';
    const socket = new WebSocket(endpoint);
    proctorAccessSocket = socket;
    socket.addEventListener('message', event => {
      const message = JSON.parse(event.data);
      if (message.event === 'enrollment:revoked' && message.groupId === groupId) markExamAccessRevoked(attemptId);
    });
  } catch {
    // HTTP heartbeats still enforce enrollment and update the runner.
  }
}
function stopProctor() {
  proctorActive = false;
  proctorAccessSocket?.close();
  proctorAccessSocket = null;
  clearTimeout(proctorHeartbeatInterval);
  proctorHeartbeatInterval = null;
  clearTimeout(violationSubmitTimer);
  violationSubmitTimer = null;
  clearTimeout(violationBannerTimer);
  document.getElementById('violationBanner')?.classList.add('is-hidden');
  detachProctorGuards();
  hidePrivacyShield();
}

function initReviewProctor(attemptId, exam) {
  if (!attemptId) return;
  stopReviewProctor('restart');
  proctorMode = 'review';
  reviewProctorAttemptId = attemptId;
  reviewProctorExam = exam || null;
  reviewViolationCount = 0;
  proctorActive = true;
  loadStudentProctorSettings();
  attachProctorGuards();
  patchScreenCaptureApi();
}

function stopReviewProctor(status='ended') {
  if (proctorMode !== 'review' && !reviewProctorAttemptId) return;
  proctorActive = false;
  detachProctorGuards();
  hidePrivacyShield();
  if (status !== 'restart') {
    sendReviewProctorEvent('REVIEW_ENDED', 'Review session ended', 'INFO');
  }
  reviewProctorAttemptId = '';
  reviewProctorExam = null;
  reviewViolationCount = 0;
  proctorMode = 'exam';
}

function attachProctorGuards() {
  document.removeEventListener('visibilitychange', handleVisibility);
  document.removeEventListener('fullscreenchange', handleFullscreenChange);
  document.removeEventListener('copy', handleClipboardAttempt);
  document.removeEventListener('cut', handleClipboardAttempt);
  document.removeEventListener('paste', handleClipboardAttempt);
  document.removeEventListener('contextmenu', handleContextMenu);
  document.removeEventListener('keydown', handleProctorKeydown, true);
  document.removeEventListener('keyup', handleProctorKeyup, true);
  window.removeEventListener('blur', handleWindowBlur);
  window.removeEventListener('focus', handleWindowFocus);
  window.removeEventListener('beforeunload', handleBeforeUnload);
  window.removeEventListener('beforeprint', handleBeforePrint);
  window.removeEventListener('afterprint', handleAfterPrint);

  document.addEventListener('visibilitychange', handleVisibility);
  document.addEventListener('fullscreenchange', handleFullscreenChange);
  document.addEventListener('copy', handleClipboardAttempt);
  document.addEventListener('cut', handleClipboardAttempt);
  document.addEventListener('paste', handleClipboardAttempt);
  document.addEventListener('contextmenu', handleContextMenu);
  document.addEventListener('keydown', handleProctorKeydown, true);
  document.addEventListener('keyup', handleProctorKeyup, true);
  window.addEventListener('blur', handleWindowBlur);
  window.addEventListener('focus', handleWindowFocus);
  window.addEventListener('beforeunload', handleBeforeUnload);
  window.addEventListener('beforeprint', handleBeforePrint);
  window.addEventListener('afterprint', handleAfterPrint);
  document.body.classList.add('proctor-secure-active');
}

function detachProctorGuards() {
  document.removeEventListener('visibilitychange', handleVisibility);
  document.removeEventListener('fullscreenchange', handleFullscreenChange);
  document.removeEventListener('copy', handleClipboardAttempt);
  document.removeEventListener('cut', handleClipboardAttempt);
  document.removeEventListener('paste', handleClipboardAttempt);
  document.removeEventListener('contextmenu', handleContextMenu);
  document.removeEventListener('keydown', handleProctorKeydown, true);
  document.removeEventListener('keyup', handleProctorKeyup, true);
  window.removeEventListener('blur', handleWindowBlur);
  window.removeEventListener('focus', handleWindowFocus);
  window.removeEventListener('beforeunload', handleBeforeUnload);
  window.removeEventListener('beforeprint', handleBeforePrint);
  window.removeEventListener('afterprint', handleAfterPrint);
  clearScreenshotChord();
  clearTimeout(blurTimer);
  document.body.classList.remove('proctor-secure-active', 'proctor-content-hidden');
}
function handleVisibility() {
  if (!proctorActive || proctorMode !== 'exam') return;
  if (document.visibilityState === 'hidden') {
    lastVisibilityAt = Date.now();
    showPrivacyShield('Protected session paused while the page is hidden.');
    logViolation('Tab switch or page hidden');
  } else if (lastVisibilityAt) {
    hidePrivacyShield();
    updateProctorSession('returned');
  }
}
function handleWindowBlur() {
  if (!proctorActive || proctorMode !== 'exam') return;
  showPrivacyShield('Protected content hidden until this window is focused.');
  blurTimer = setTimeout(() => { if (proctorActive && proctorMode === 'exam') logViolation('Window focus lost'); }, 600);
}
function handleWindowFocus() {
  clearTimeout(blurTimer);
  hidePrivacyShield();
  if (proctorActive) updateProctorSession('focused');
}
function handleFullscreenChange() {
  if (proctorActive && proctorMode === 'exam' && !document.fullscreenElement) logViolation('Fullscreen exited');
}
function handleClipboardAttempt(e) {
  if (!proctorActive) return;
  e.preventDefault();
  logViolation(`${e.type[0].toUpperCase()+e.type.slice(1)} attempt blocked`);
}
function handleContextMenu(e) {
  if (proctorActive) e.preventDefault();
}
function handleProctorKeydown(e) {
  if (!proctorActive) return;
  const key = String(e.key || '').toLowerCase();
  const code = String(e.code || '').toLowerCase();
  const modifier = e.ctrlKey || e.metaKey;
  const blockedCtrl = modifier && ['c','v','x','s','p','u','a','f','g','r'].includes(key);
  const macScreenshot = e.metaKey && e.shiftKey && ['3','4','5','digit3','digit4','digit5'].includes(code || key);
  const windowsSnip = e.metaKey && e.shiftKey && (key === 's' || code === 'keys');
  const devTools = key === 'f12' ||
    (modifier && e.shiftKey && ['i','j','c'].includes(key)) ||
    (e.metaKey && e.altKey && ['i','j','c','u'].includes(key));
  if (proctorMode === 'review' && (devTools || (modifier && key === 'u'))) return;
  const printScreen = key === 'printscreen' || code === 'printscreen';
  if (e.metaKey && e.shiftKey && !devTools) armScreenshotChord();
  if (blockedCtrl || macScreenshot || windowsSnip || devTools || printScreen) {
    e.preventDefault();
    e.stopPropagation();
    const label = macScreenshot || windowsSnip || printScreen
      ? 'Screenshot shortcut blocked'
      : devTools
      ? 'Developer tools shortcut blocked'
      : `Shortcut blocked: ${e.ctrlKey||e.metaKey?'Ctrl/⌘ + ':''}${e.shiftKey?'Shift + ':''}${e.key}`;
    if (macScreenshot || windowsSnip || printScreen) showPrivacyShield('Screenshot attempt detected. Protected content is hidden.', 8000, true);
    logViolation(label);
  }
}
function handleProctorKeyup(e) {
  if (!proctorActive) return;
  if (!e.metaKey || !e.shiftKey) clearScreenshotChord();
  if (String(e.key || '').toLowerCase() === 'printscreen') {
    e.preventDefault();
    showPrivacyShield('Print Screen detected. Protected content is hidden.', 8000, true);
    logViolation('Print Screen attempt detected');
  }
}
function armScreenshotChord() {
  if (screenshotChordArmed) return;
  screenshotChordArmed = true;
  showPrivacyShield('Screenshot shortcut sequence detected. Protected content is hidden.', 8000, true);
  logViolation('Screenshot shortcut sequence detected');
  clearTimeout(screenshotChordTimer);
  screenshotChordTimer = setTimeout(() => {
    if (!proctorActive || !screenshotChordArmed) return;
    showPrivacyShield('Protected content remains hidden during screenshot selection.', 8000, true);
  }, 250);
}
function clearScreenshotChord() {
  screenshotChordArmed = false;
  clearTimeout(screenshotChordTimer);
  screenshotChordTimer = null;
}
function handleBeforePrint(e) {
  if (!proctorActive) return;
  e?.preventDefault?.();
  showPrivacyShield('Print or PDF export attempt detected. Protected content is hidden.', 8000, true);
  logViolation('Print attempt blocked');
}
function handleAfterPrint() {
  if (proctorActive) hidePrivacyShield();
}
function handleBeforeUnload() {
  if (proctorActive) updateProctorSession('navigation_attempt');
}
function updateProctorSession() {
  if (!proctorActive || proctorMode === 'review' || !examState.attempt || proctorHeartbeatInterval !== null) return;
  const timer = setTimeout(async () => {
    await sendProctorHeartbeat();
    if (proctorHeartbeatInterval !== timer) return;
    proctorHeartbeatInterval = null;
    updateProctorSession();
  }, 15000 + (Math.random() - 0.5) * 6000);
  proctorHeartbeatInterval = timer;
}

function proctorMetadata(status) {
  if (proctorMode === 'review') {
    return {
      status: status || 'review',
      mode: 'review',
      attemptId: reviewProctorAttemptId,
      examId: reviewProctorExam?.id || '',
      examTitle: reviewProctorExam?.title || '',
      currentQuestion: window.reviewState?.index + 1 || 1,
      total: window.reviewState?.questions?.length || 0,
      violationCount: reviewViolationCount,
      userAgent: navigator.userAgent
    };
  }
  if (!examState.exam) return {};
  const answered = countAnswered(examState.answers);
  const total = examState.exam.questions.length || 0;
  const examEnd = examDeadline(examState.exam, examState.attempt);
  return {
    status: status || 'active',
    examId: examState.exam.id,
    examTitle: examState.exam.title,
    subject: examState.exam.subject,
    currentQuestion: examState.questionIndex + 1,
    answered,
    total,
    progress: total ? Math.round((answered / total) * 100) : 0,
    timeLeftMs: remainingExamTime(examEnd, examNow()),
    violationCount: examState.violations,
    userAgent: navigator.userAgent
  };
}

async function sendProctorHeartbeat() {
  if (!proctorActive || proctorMode === 'review' || !examState.attempt) return;
  const attemptId = examState.attempt.id;
  try {
    await window.BrightAPI.sendProctorHeartbeat(attemptId, {
      status: 'active',
      metadata: proctorMetadata('active')
    });
  } catch(e) {
    if (!handleExamAccessRevoked(e, attemptId)) console.warn('Proctor heartbeat failed:', e.message);
  }
}

function proctorEventType(reason) {
  const text = String(reason || '').toLowerCase();
  if (text.includes('screenshot') || text.includes('print screen')) return 'SCREENSHOT_ATTEMPT';
  if (text.includes('print') || text.includes('pdf')) return 'PRINT_ATTEMPT';
  if (text.includes('screen recording')) return 'SCREEN_RECORDING_BLOCKED';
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
  if (examState.violations >= maxAllowedViolations) return 'CRITICAL';
  if (text.includes('tab') || text.includes('focus') || text.includes('fullscreen')) return 'HIGH';
  return 'WARNING';
}

function normalizeViolationLimit(value) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) return 3;
  return Math.min(20, Math.max(1, Math.trunc(parsed)));
}

async function loadStudentProctorSettings() {
  try {
    const result = await window.BrightAPI.getBranding();
    maxAllowedViolations = normalizeViolationLimit(result.branding?.proctor?.maxViolations);
    updateViolationUI();
  } catch(e) {
    console.warn('Could not load proctor settings:', e.message);
    maxAllowedViolations = normalizeViolationLimit(maxAllowedViolations);
    updateViolationUI();
  }
}

async function sendProctorEvent(reason) {
  const payload = {
    type: proctorEventType(reason),
    reason,
    severity: proctorSeverity(reason),
    metadata: proctorMetadata('violation')
  };
  if (proctorMode === 'review') {
    await sendReviewProctorEvent(payload.type, reason, payload.severity);
    return;
  }
  if (!examState.attempt) return;
  queueProctorEvent(examState.attempt.id, payload);
}
async function sendReviewProctorEvent(type, reason, severity='WARNING') {
  if (!reviewProctorAttemptId) return;
  queueProctorEvent(reviewProctorAttemptId, {
    type: type.startsWith('REVIEW_') ? type : `REVIEW_${type}`,
    reason,
    severity,
    metadata: proctorMetadata('review_violation')
  });
}

function queueProctorEvent(attemptId, payload) {
  const clientEventId = globalThis.crypto?.randomUUID?.();
  if (clientEventId) payload.metadata = { ...payload.metadata, clientEventId };
  proctorEventQueue.push({ attemptId, payload, tries: 0 });
  flushProctorEvents();
}

function flushProctorEvents() {
  clearTimeout(proctorEventFlushTimer);
  proctorEventFlushTimer = setTimeout(processProctorEventQueue, 80);
}

async function processProctorEventQueue() {
  if (!proctorEventQueue.length) return;
  const item = proctorEventQueue.shift();
  try {
    await window.BrightAPI.sendProctorEvent(item.attemptId, item.payload);
    notifyProctorEventRecorded(item.payload.reason);
  } catch(e) {
    if (handleExamAccessRevoked(e, item.attemptId)) return;
    item.tries += 1;
    console.warn('Proctor event failed:', e.message);
    if (item.tries < 3) {
      proctorEventQueue.unshift(item);
      proctorEventFlushTimer = setTimeout(processProctorEventQueue, 700);
      return;
    }
    showToast('A violation was detected but could not be saved. Check the backend connection.', 'error');
  }
  if (proctorEventQueue.length) flushProctorEvents();
}

function notifyProctorEventRecorded(reason) {
  const now = Date.now();
  if (now - lastProctorRecordToastAt < 1800) return;
  lastProctorRecordToastAt = now;
  showToast(`${reason} recorded for teacher review.`, 'warning');
}
function logViolation(reason) {
  if (!proctorActive) return;
  const now = Date.now();
  if (lastLoggedViolation.reason === reason && now - lastLoggedViolation.at < 900) return;
  lastLoggedViolation = { reason, at: now };
  if (proctorMode === 'review') {
    reviewViolationCount++;
    sendProctorEvent(reason);
    showReviewViolationBanner(reason);
    return;
  }
  examState.violations++;
  sendProctorEvent(reason);
  updateProctorSession('active');
  updateViolationUI();
  const banner = document.getElementById('violationBanner');
  const limit = normalizeViolationLimit(maxAllowedViolations);
  document.getElementById('violationBannerText').textContent = `⚠ ${reason}. Warning ${examState.violations}/${limit}.${examState.violations>=limit?' Auto-submitting...':''}`;
  banner.classList.remove('is-hidden');
  clearTimeout(violationBannerTimer);
  violationBannerTimer = setTimeout(() => banner.classList.add('is-hidden'), 5000);
  if (examState.violations >= limit && violationSubmitTimer === null) {
    const attempt = examState.attempt;
    showToast('Max violations reached. Auto-submitting.', 'error');
    violationSubmitTimer = setTimeout(() => {
      violationSubmitTimer = null;
      if (proctorActive && proctorMode === 'exam' && examState.attempt === attempt) autoSubmit();
    }, 2000);
  }
}
function updateViolationUI() {
  const count = document.getElementById('violationCount');
  const limit = document.getElementById('violationLimit');
  const indicator = document.getElementById('violationIndicator');
  if (count) count.textContent = examState.violations;
  if (limit) limit.textContent = normalizeViolationLimit(maxAllowedViolations);
  if (indicator) indicator.classList.toggle('has-violations', examState.violations>0);
}

function showReviewViolationBanner(reason) {
  showToast(`${reason}. Review activity has been recorded.`, 'warning');
}

function showPrivacyShield(message='Protected content hidden.', durationMs=3500, hideProtectedContent=false) {
  let shield = document.getElementById('proctorPrivacyShield');
  if (!shield) {
    shield = document.createElement('div');
    shield.id = 'proctorPrivacyShield';
    shield.className = 'proctor-privacy-shield';
    shield.innerHTML = `<div class="proctor-privacy-card">
      <div class="proctor-privacy-title">Protected exam session</div>
      <div class="proctor-privacy-copy" id="proctorPrivacyText"></div>
    </div>`;
    document.body.appendChild(shield);
  }
  const text = document.getElementById('proctorPrivacyText');
  if (text) text.textContent = message;
  document.body.classList.toggle('proctor-content-hidden', Boolean(hideProtectedContent));
  shield.classList.add('is-visible');
  clearTimeout(shield._hideTimer);
  shield._hideTimer = setTimeout(() => hidePrivacyShield(), durationMs);
}

function hidePrivacyShield() {
  const shield = document.getElementById('proctorPrivacyShield');
  if (shield) shield.classList.remove('is-visible');
  document.body.classList.remove('proctor-content-hidden');
}

function patchScreenCaptureApi() {
  if (!navigator.mediaDevices || navigator.mediaDevices.__brightProctorPatched) return;
  const original = navigator.mediaDevices.getDisplayMedia?.bind(navigator.mediaDevices);
  if (!original) return;
  navigator.mediaDevices.getDisplayMedia = async (...args) => {
    if (proctorActive) {
      logViolation('Screen recording request blocked');
      throw new DOMException('Screen recording is blocked during protected sessions.', 'NotAllowedError');
    }
    return original(...args);
  };
  navigator.mediaDevices.__brightProctorPatched = true;
}
