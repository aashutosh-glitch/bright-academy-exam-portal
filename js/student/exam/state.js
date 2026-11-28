// ===================== EXAM RUNNER =====================
let activeExam = null, activeAttempt = null, currentQ = 0, answers = {}, violations = 0;
let flaggedQuestions = new Set();
let timerInterval = null, autoSaveInterval = null, proctorHeartbeatInterval = null, proctorActive = false;
let saveDebounceTimer = null, saveInFlight = false, pendingBackendSave = false;
let lastBackendHeartbeatAt = 0, heartbeatInFlight = false;
let blurTimer = null, lastVisibilityAt = 0;

