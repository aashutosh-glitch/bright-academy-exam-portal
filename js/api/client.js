/**
 * @typedef {{id: string, title: string, subject: string, timerEnabled: boolean, start: number, end: number, questionCount: number}} ExamMetadata
 * @typedef {ExamMetadata & {questionsLoaded: false, questions?: undefined}} ExamSummary
 * @typedef {ExamMetadata & {questionsLoaded: true, questions: Array<ReturnType<typeof normalizeQuestion>>}} ExamPaper
 * @typedef {Record<string, string | string[]>} ExamAnswers
 * @typedef {{ok: true, savedAt: string}} SaveAck
 * @typedef {NonNullable<ReturnType<typeof normalizeAttempt>>} BrowserAttempt
 * @typedef {{attempt: BrowserAttempt}} SubmissionResult
 */

class AnswerSaveError extends Error {
  /** @param {unknown} cause */
  constructor(cause) {
    super(cause instanceof Error ? cause.message : 'Could not save answers.', { cause });
    this.name = 'AnswerSaveError';
  }
}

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

  async login({ email, password, mfaCode }) {
    if (!await apiAvailable()) throw new Error('Backend is not running.');
    const result = await apiRequest('/auth/login', {
      method: 'POST',
      body: { email, password, mfaCode }
    });
    csrfToken = '';
    sessionStorage.removeItem('ba_shared_data');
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
      emailVerificationRequired: Boolean(result.emailVerificationRequired),
      message: result.message || '',
      user: normalizeUser(result.user)
    };
  },

  async verifyStudentEmail({ email, code }) {
    const result = await apiRequest('/auth/verify-email', { method: 'POST', body: { email, code } });
    csrfToken = '';
    return { user: normalizeUser(result.user) };
  },

  async resendStudentVerification(email) {
    return apiRequest('/auth/resend-verification', { method: 'POST', body: { email } });
  },

  async listPublicStudentSections() {
    if (!await apiAvailable()) return { sections: [] };
    const result = await apiRequest('/auth/student-sections');
    return { sections: result.sections || [] };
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
    let result = await apiRequest('/profile', { method: 'PATCH', body: profile });
    if (result.verificationRequired) {
      const emailCode = window.prompt('Enter the verification code sent to ' + profile.email);
      if (!emailCode?.trim()) throw new Error('Profile changes were not saved. Verify your new email to continue.');
      result = await apiRequest('/profile', { method: 'PATCH', body: { ...profile, emailCode: emailCode.trim() } });
    }
    return { user: normalizeUser(result.user) };
  },

  /** @returns {Promise<{exams: ExamSummary[]}>} */
  async listExams() {
    await requireBackendAuth();
    const result = await apiRequest('/exams');
    return { exams: (result.exams || []).map(normalizeExam) };
  },

  async listQuestions(examId, { studentPreview = false } = {}) {
    await requireBackendAuth();
    const result = await apiRequest(`/exams/${examId}/questions${studentPreview ? "?view=student-preview" : ""}`);
    if (studentPreview && result.studentPreview !== true) throw new Error('Student preview requires an updated backend.');
    return { questions: studentPreview ? result.questions : (result.questions || []).map(normalizeQuestion) };
  },

  async filePaper(id, folderId) {
    await requireBackendAuth();
    return apiRequest(`/exams/${id}`, { method: 'PATCH', body: { folderId } });
  },

  async saveExam(exam) {
    await requireBackendAuth();
    const path = exam.id ? `/exams/${exam.id}` : '/exams';
    const method = exam.id ? 'PATCH' : 'POST';
    const result = await apiRequest(path, { method, body: examPayload(exam) });
    return { exam: normalizeExam(result.exam) };
  },

  async saveExamSchedule(examId, sectionId, schedule) {
    await requireBackendAuth();
    return apiRequest(`/exams/${encodeURIComponent(examId)}/schedules/${encodeURIComponent(sectionId)}`, { method: 'PUT', body: schedule });
  },

  async deleteExamSchedule(examId, sectionId) {
    await requireBackendAuth();
    return apiRequest(`/exams/${encodeURIComponent(examId)}/schedules/${encodeURIComponent(sectionId)}`, { method: 'DELETE' });
  },

  async releaseMockAnswers(examId, sectionId, released) {
    await requireBackendAuth();
    return apiRequest(`/exams/${encodeURIComponent(examId)}/schedules/${encodeURIComponent(sectionId)}/answers`, { method: 'PATCH', body: { released } });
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

  async listGroups() {
    await requireBackendAuth();
    const result = await apiRequest('/groups');
    return { groups: result.groups || [] };
  },

  async listExamFolders() {
    await requireBackendAuth();
    const result = await apiRequest('/exam-folders');
    return { folders: result.folders || [] };
  },

  async saveExamFolder(folder) {
    await requireBackendAuth();
    const result = await apiRequest(folder.id ? `/exam-folders/${folder.id}` : '/exam-folders', {
      method: folder.id ? 'PATCH' : 'POST', body: { name: folder.name }
    });
    return { folder: result.folder };
  },

  async deleteExamFolder(id) {
    await requireBackendAuth();
    await apiRequest(`/exam-folders/${id}`, { method: 'DELETE' });
    return { ok: true };
  },

  async saveGroup(group) {
    await requireBackendAuth();
    const path = group.id ? `/groups/${group.id}` : '/groups';
    const method = group.id ? 'PATCH' : 'POST';
    const result = await apiRequest(path, {
      method,
      body: {
        name: group.name,
        description: group.description || '',
        accessCode: group.accessCode || undefined,
        accessMode: group.accessMode || 'ALLOWLIST_CODE',
        ...(Array.isArray(group.students) ? { students: group.students } : {})
      }
    });
    return { group: result.group };
  },

  async saveGroupAllowedStudents(groupId, students) {
    await requireBackendAuth();
    const result = await apiRequest(`/groups/${groupId}/allowed-students`, {
      method: 'PUT',
      body: { students }
    });
    return { group: result.group };
  },

  async saveGroupExamAssignments(groupId, examIds) {
    await requireBackendAuth();
    const result = await apiRequest(`/groups/${groupId}/exams`, {
      method: 'PUT',
      body: { examIds }
    });
    return { group: result.group };
  },

  async deleteGroup(groupId) {
    await requireBackendAuth();
    await apiRequest(`/groups/${groupId}`, { method: 'DELETE' });
    return { ok: true };
  },

  async inviteGroupStudent(groupId, { email, name='', status='ACTIVE' }) {
    await requireBackendAuth();
    const result = await apiRequest(`/groups/${groupId}/enrollments`, {
      method: 'POST',
      body: { email, name, status }
    });
    return result;
  },

  async updateGroupEnrollment(groupId, enrollmentId, status) {
    await requireBackendAuth();
    const result = await apiRequest(`/groups/${groupId}/enrollments/${enrollmentId}`, {
      method: 'PATCH',
      body: { status }
    });
    return { group: result.group };
  },

  async listMyGroups() {
    await requireBackendAuth();
    const result = await apiRequest('/groups/mine');
    return { groups: result.groups || [] };
  },

  async joinGroup(accessCode) {
    await requireBackendAuth();
    const result = await apiRequest('/groups/join', {
      method: 'POST',
      body: { accessCode }
    });
    return result;
  },

  async saveCaseQuestions(examId, questions, { savedTasks, section } = {}) {
    await requireBackendAuth();
    return apiRequest(`/exams/${encodeURIComponent(examId)}/case-questions`, {
      method: 'POST',
      body: { questions: questions.map(questionPayload), savedTasks, section }
    });
  },

  async saveQuestionSections(examId, questionId) {
    await requireBackendAuth();
    await apiRequest(`/exams/${encodeURIComponent(examId)}/question-sections`, {
      method: 'PATCH',
      body: { questionId }
    });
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
    await requireBackendAuth();
    const result = await apiRequest(`/exams/${examId}/review-settings`, {
      method: 'PATCH',
      body: { reviewEnabled: enabled }
    });
    return { exam: normalizeExam(result.exam), endedAttempts: result.endedAttempts || 0 };
  },

  async listMyAttempts() {
    if (await apiAuthenticated()) {
      const result = await apiRequest('/attempts/mine');
      return { attempts: (result.attempts || []).map(normalizeAttempt) };
    }
    return { attempts: [] };
  },

  /** @param {string} examId @returns {Promise<{exam: ExamPaper, attempt: BrowserAttempt}>} */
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

  /** @param {string} attemptId @param {ExamAnswers} answers @returns {Promise<SaveAck>} @throws {AnswerSaveError} */
  async saveAttemptAnswers(attemptId, answers) {
    try {
      const ack = await apiRequest(`/attempts/${attemptId}/answers`, {
        method: 'PATCH',
        body: { answers: answersPayload(answers) }
      });
      if (ack?.ok !== true || typeof ack.savedAt !== 'string' || !Number.isFinite(Date.parse(ack.savedAt))) {
        throw new Error('The server did not acknowledge the answer save.');
      }
      return ack;
    } catch (cause) {
      throw new AnswerSaveError(cause);
    }
  },

  /** @param {string} attemptId @returns {Promise<SubmissionResult>} */
  async submitAttempt(attemptId) {
    if (!await apiAuthenticated()) throw new Error('Backend login is required to submit.');
    const result = await apiRequest(`/attempts/${attemptId}/submit`, { method: 'POST' });
    if (result?.attempt?.id !== attemptId || !['SUBMITTED', 'AUTO_SUBMITTED'].includes(result.attempt.status)) {
      throw new Error('The server did not confirm submission.');
    }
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
    return apiRequest(`/attempts/${attemptId}/proctor-heartbeat`, {
      method: 'POST',
      body: payload
    });
  },

  async sendProctorEvent(attemptId, event) {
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
      return { attempts: (result.attempts || []).map(normalizeStaffAttempt), missedStudents: result.missedStudents || [] };
    }
    return { attempts: [] };
  },

  async getExamAttempt(examId, attemptId) {
    if (!await apiAuthenticated()) throw new Error('Backend login is required.');
    const result = await apiRequest(`/exams/${examId}/attempts/${attemptId}`);
    return { attempt: normalizeStaffAttempt(result.attempt) };
  },

  async markWrittenAnswer(examId, attemptId, questionId, marks) {
    await requireBackendAuth();
    return apiRequest(`/exams/${examId}/attempts/${attemptId}/questions/${questionId}/marks`, { method: 'PATCH', body: { marks } });
  },

  async listUsers(params={}) {
    if (await apiAuthenticated()) {
      const query = new URLSearchParams();
      if (params.q) query.set('q', params.q);
      if (params.role) query.set('role', params.role);
      if (params.status) query.set('status', params.status);
      if (params.studentSectionId) query.set('studentSectionId', params.studentSectionId);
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

  async listStudentSections() {
    if (!await apiAuthenticated()) return { sections: [] };
    const result = await apiRequest('/users/sections');
    return { sections: result.sections || [] };
  },

  async saveStudentSection(section) {
    if (!await apiAuthenticated()) throw new Error('Backend login is required.');
    const path = section.id ? `/users/sections/${section.id}` : '/users/sections';
    const method = section.id ? 'PATCH' : 'POST';
    const result = await apiRequest(path, {
      method,
      body: {
        name: section.name,
        description: section.description || ''
      }
    });
    return { section: result.section };
  },

  async deleteStudentSection(id) {
    if (!await apiAuthenticated()) throw new Error('Backend login is required.');
    await apiRequest(`/users/sections/${id}`, { method: 'DELETE' });
    return { ok: true };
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

  async deleteUser(id) {
    if (!await apiAuthenticated()) throw new Error('Backend login is required.');
    await apiRequest(`/users/${id}`, { method: 'DELETE' });
    return { ok: true };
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
