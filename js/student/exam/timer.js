let examTimerInterval = null;

function examDeadline(exam, attempt) {
  return attempt?.serverEndAt || Math.min(exam.end, exam.start + exam.duration * 60_000);
}

function remainingExamTime(deadline, now) {
  return Math.max(0, deadline - now);
}

function examNow() {
  const clock = examState.clock;
  return clock ? clock.serverTime + performance.now() - clock.receivedAt : Date.now();
}

function formatExamTime(remainingMs) {
  const seconds = Math.floor(remainingMs / 1000);
  return String(Math.floor(seconds / 60)).padStart(2, '0') + ':' + String(seconds % 60).padStart(2, '0');
}

function stopExamTimer() {
  clearInterval(examTimerInterval);
  examTimerInterval = null;
}

function startExamCountdown(deadline, onTick, onExpire, now = Date.now) {
  stopExamTimer();
  function tick() {
    const remaining = remainingExamTime(deadline, now());
    onTick(remaining);
    if (remaining === 0) {
      stopExamTimer();
      onExpire();
    }
  }
  examTimerInterval = setInterval(tick, 1000);
  tick();
}
