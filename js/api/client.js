window.BrightAPI = {
  async isReady() {
    return apiAuthenticated();
  },

  async isBackendOnline() {
    return apiAvailable();
  },

  async me() {
    if (!await apiAvailable()) return { user: null };
    const result = await apiRequest('/auth/me');
    return { user: normalizeUser(result.user) };
  },

  async login({ email, password }) {
    if (!await apiAvailable()) throw new Error('Backend is not running.');
    const result = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email, password }
    });
    csrfToken = '';
    return { user: normalizeUser(result.user) };
  },

  async register({ name, email, password, role, profile={} }) {
    if (!await apiAvailable()) throw new Error('Backend is not running.');
    const apiRole = normalizeRole(role) === 'admin' ? 'TEACHER' : 'STUDENT';
    const result = await apiRequest('/auth/register', {
      method: 'POST',
      body: { name, email, password, role: apiRole, profile }
    });
    csrfToken = '';
    return {
      pending: Boolean(result.pending),
      message: result.message || '',
      user: normalizeUser(result.user)
    };
  },

  async bootstrapStatus() {
    if (!await apiAvailable()) return { initialAdminRequired: false, activeAdminCount: null };
    return apiRequest('/auth/bootstrap-status');
  },

  async logout() {
    if (await apiAvailable()) {
      try { await apiRequest('/auth/logout', { method: 'POST' }); } catch(e) {}
    }
    csrfToken = '';
    sessionStorage.removeItem('ces_session');
  },

  async updateProfile(profile) {
    await requireBackendAuth();
    const result = await apiRequest('/profile', { method: 'PATCH', body: profile });
    return { user: normalizeUser(result.user) };
  },

  async listExams() {
    await requireBackendAuth();
    const result = await apiRequest('/exams');
    return { exams: (result.exams || []).map(normalizeExam) };
  },

  async saveExam(exam) {
    await requireBackendAuth();
    const path = exam.id ? `/exams/${exam.id}` : '/exams';
    const method = exam.id ? 'PATCH' : 'POST';
    const result = await apiRequest(path, { method, body: examPayload(exam) });
    return { exam: normalizeExam(result.exam) };
  },

  async publishExam(id) {
    await requireBackendAuth();
    const result = await apiRequest(`/exams/${id}/publish`, { method: 'POST' });
    return { exam: normalizeExam(result.exam) };
  },

  async deleteExam(id) {
    await requireBackendAuth();
    await apiRequest(`/exams/${id}`, { method: 'DELETE' });
    return { ok: true };
  },

  async saveQuestion({ examId, questionId, question }) {
    await requireBackendAuth();
    const path = questionId ? `/questions/${questionId}` : `/exams/${examId}/questions`;
    const method = questionId ? 'PATCH' : 'POST';
    const result = await apiRequest(path, { method, body: questionPayload(question) });
    return { question: normalizeQuestion(result.question) };
  },

  async deleteQuestion(questionId, examId) {
    await requireBackendAuth();
    await apiRequest(`/questions/${questionId}`, { method: 'DELETE' });
    return { ok: true };
  },

  async updateReview(examId, enabled) {
    const data = cachedData();
    const current = (data.exams || []).find(item => item.id === examId);
    if (!current) throw new Error('Exam not found');

    await requireBackendAuth();
    const result = await apiRequest(`/exams/${examId}`, {
      method: 'PATCH',
      body: examPayload({ ...current, reviewEnabled: enabled })
    });
    return { exam: normalizeExam(result.exam) };
  },

  async listMyAttempts() {
    if (await apiAuthenticated()) {
      const result = await apiRequest('/attempts/mine');
      return { attempts: (result.attempts || []).map(normalizeAttempt) };
    }
    return { attempts: [] };
  },

  async startAttempt(examId) {
    if (!await apiAuthenticated()) throw new Error('Backend login is required to start this exam.');
    const result = await apiRequest(`/exams/${examId}/start`, { method: 'POST' });
    const exam = normalizeExam({
      ...result.exam,
      status: 'PUBLISHED',
      reviewEnabled: Boolean(result.exam?.reviewEnabled),
      timerEnabled: result.exam?.timerEnabled !== false,
      startAt: result.exam?.startAt || new Date().toISOString(),
      endAt: result.exam?.endAt || result.attempt.serverEndAt
    });
    return { exam, attempt: normalizeAttempt(result.attempt) };
  },

  async saveAttemptAnswers(attemptId, answers) {
    if (!await apiAuthenticated()) throw new Error('Backend login is required to save answers.');
    const payload = answersPayload(answers);
    if (!payload.length) return { ok: true, savedAt: new Date().toISOString() };
    return apiRequest(`/attempts/${attemptId}/answers`, {
      method: 'PATCH',
      body: { answers: payload }
    });
  },

  async submitAttempt(attemptId) {
    if (!await apiAuthenticated()) throw new Error('Backend login is required to submit.');
    const result = await apiRequest(`/attempts/${attemptId}/submit`, { method: 'POST' });
    return { attempt: normalizeAttempt(result.attempt) };
  },

  async getExamReview(examId) {
    await requireBackendAuth();
    const result = await apiRequest(`/exams/${examId}/review`);
    return {
      exam: normalizeExam(result.exam),
      attempt: normalizeAttempt(result.attempt)
    };
  },

  async sendProctorHeartbeat(attemptId, payload={}) {
    if (!await apiAuthenticated()) return { ok: false };
    return apiRequest(`/attempts/${attemptId}/proctor-heartbeat`, {
      method: 'POST',
      body: payload
    });
  },

  async sendProctorEvent(attemptId, event) {
    if (!await apiAuthenticated()) return { ok: false };
    return apiRequest(`/attempts/${attemptId}/proctor-events`, {
      method: 'POST',
      body: event
    });
  },

  async getProctorFeed(examId='') {
    if (!await apiAuthenticated()) return { attempts: [] };
    const path = examId ? `/exams/${examId}/proctor-feed` : '/proctor-feed';
    return apiRequest(path);
  },

  async listExamAttempts(examId) {
    if (await apiAuthenticated()) {
      const result = await apiRequest(`/exams/${examId}/attempts`);
      return { attempts: (result.attempts || []).map(normalizeStaffAttempt) };
    }
    return { attempts: [] };
  },

  async listUsers(params={}) {
    if (await apiAuthenticated()) {
      const query = new URLSearchParams();
      if (params.q) query.set('q', params.q);
      if (params.role) query.set('role', params.role);
      if (params.status) query.set('status', params.status);
      query.set('limit', params.limit || 500);
      const result = await apiRequest(`/users?${query.toString()}`);
      return { users: (result.users || []).map(normalizeManagedUser) };
    }
    return { users: [] };
  },

  async saveUser(user) {
    if (!await apiAuthenticated()) throw new Error('Backend login is required.');
    const path = user.id ? `/users/${user.id}` : '/users';
    const method = user.id ? 'PATCH' : 'POST';
    const payload = managedUserPayload(user);
    if (user.id) delete payload.password;
    const result = await apiRequest(path, { method, body: payload });
    return { user: normalizeManagedUser(result.user) };
  },

  async resetUserPassword(id, password) {
    if (!await apiAuthenticated()) throw new Error('Backend login is required.');
    const result = await apiRequest(`/users/${id}/reset-password`, {
      method: 'POST',
      body: { password }
    });
    return { user: normalizeManagedUser(result.user) };
  },

  async approveTeacher(id) {
    if (!await apiAuthenticated()) throw new Error('Backend login is required.');
    const result = await apiRequest(`/users/${id}/approve`, { method: 'POST' });
    return { user: normalizeManagedUser(result.user) };
  },

  async forceLogoutUser(id) {
    if (!await apiAuthenticated()) throw new Error('Backend login is required.');
    return apiRequest(`/users/${id}/force-logout`, { method: 'POST' });
  },

  async getBranding() {
    const result = await apiRequest('/branding');
    return { branding: result.branding };
  },

  async saveBranding(branding) {
    await requireBackendAuth();
    const result = await apiRequest('/branding', { method: 'PATCH', body: branding });
    return { branding: result.branding };
  },

  async bulkCreateUsers(users) {
    if (!await apiAuthenticated()) throw new Error('Backend login is required.');
    const result = await apiRequest('/users/bulk', {
      method: 'POST',
      body: { users: users.map(managedUserPayload) }
    });
    return {
      created: (result.created || []).map(normalizeManagedUser),
      errors: result.errors || []
    };
  },

  async listAuditLogs(params={}) {
    if (!await apiAuthenticated()) throw new Error('Backend login is required.');
    const query = new URLSearchParams();
    query.set('limit', params.limit || 100);
    if (params.action) query.set('action', params.action);
    if (params.entityType) query.set('entityType', params.entityType);
    if (params.actorId) query.set('actorId', params.actorId);
    const result = await apiRequest(`/audit-logs?${query.toString()}`);
    return { logs: (result.logs || []).map(normalizeAuditLog) };
  }
};
