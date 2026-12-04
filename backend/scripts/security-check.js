import 'dotenv/config';
import { PrismaClient, UserRole } from '@prisma/client';
import { hashPassword } from '../src/utils/security.js';
import { createSubmissionHash } from '../src/services/gradingService.js';

const prisma = new PrismaClient();

const config = {
  apiBase: process.env.SECURITY_CHECK_API_BASE || `http://${process.env.HOST || '127.0.0.1'}:${process.env.PORT || '4000'}/api`
};

const runId = `sec_${Date.now()}`;
const password = `Security${runId.slice(-6)}A1`;
const csrfByCookie = new Map();
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CSRF_EXEMPT_PATHS = new Set(['/auth/login', '/auth/register']);
const state = {
  teacher: null,
  otherTeacher: null,
  studentA: null,
  studentB: null,
  exam: null,
  question: null,
  group: null,
  enrollment: null,
  attempt: null
};

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

function isUnsafeRequest(method = 'GET') {
  return !SAFE_METHODS.has(String(method).toUpperCase());
}

async function csrfToken(cookie) {
  if (!cookie) return '';
  if (csrfByCookie.has(cookie)) return csrfByCookie.get(cookie);

  const response = await fetch(`${config.apiBase}/auth/csrf`, { headers: { Cookie: cookie } });
  const text = await response.text();
  const data = text ? JSON.parse(text) : {};
  if (!response.ok) throw new Error(`/auth/csrf: ${data?.error?.message || response.status}`);

  csrfByCookie.set(cookie, data.csrfToken);
  return data.csrfToken;
}

async function request(path, options = {}, cookie = '') {
  const method = options.method || 'GET';
  const needsCsrf = cookie && isUnsafeRequest(method) && !CSRF_EXEMPT_PATHS.has(path.split('?')[0]);
  const token = needsCsrf ? await csrfToken(cookie) : '';
  const headers = {
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...(cookie ? { Cookie: cookie } : {}),
    ...(token ? { 'X-CSRF-Token': token } : {}),
    ...(options.headers || {})
  };
  const response = await fetch(`${config.apiBase}${path}`, { ...options, headers });
  const text = await response.text();
  const data = text ? JSON.parse(text) : {};
  return {
    status: response.status,
    ok: response.ok,
    data,
    cookie: response.headers.get('set-cookie')?.split(';')[0] || cookie
  };
}

async function expectStatus(label, expected, promise) {
  const result = await promise;
  assert(result.status === expected, `${label}: expected ${expected}, received ${result.status} (${JSON.stringify(result.data)})`);
  return result;
}

async function login(email) {
  const result = await expectStatus(`login ${email}`, 200, request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email, password })
  }));
  assert(result.cookie, `login ${email}: session cookie missing`);
  return result.cookie;
}

async function setup() {
  const passwordHash = await hashPassword(password);
  state.teacher = await prisma.user.create({
    data: {
      email: `${runId}.admin@gmail.com`,
      name: 'Security Admin',
      role: UserRole.ADMIN,
      passwordHash,
      teacherProfile: { create: { department: 'Security QA' } }
    }
  });
  state.studentA = await prisma.user.create({
    data: {
      email: `${runId}.student-a@gmail.com`,
      name: 'Security Student A',
      role: UserRole.STUDENT,
      passwordHash,
      studentProfile: { create: { className: 'Security', section: 'A' } }
    }
  });
  state.otherTeacher = await prisma.user.create({
    data: {
      email: `${runId}.other-teacher@gmail.com`,
      name: 'Security Other Teacher',
      role: UserRole.TEACHER,
      passwordHash,
      teacherProfile: { create: { department: 'Security QA' } }
    }
  });
  state.studentB = await prisma.user.create({
    data: {
      email: `${runId}.student-b@gmail.com`,
      name: 'Security Student B',
      role: UserRole.STUDENT,
      passwordHash,
      studentProfile: { create: { className: 'Security', section: 'B' } }
    }
  });

  const now = Date.now();
  state.exam = await prisma.exam.create({
    data: {
      title: `Security Check ${runId}`,
      subjectName: 'Security QA',
      durationMinutes: 30,
      status: 'PUBLISHED',
      reviewEnabled: false,
      startAt: new Date(now - 60_000),
      endAt: new Date(now + 60 * 60_000),
      publishedAt: new Date(),
      createdById: state.teacher.id
    }
  });
  state.question = await prisma.question.create({
    data: {
      examId: state.exam.id,
      type: 'SINGLE',
      text: 'Security ownership question?',
      options: { A: 'Allowed', B: 'Blocked' },
      correctKeys: ['A'],
      remark: 'A is correct.',
      points: 1,
      sortOrder: 1
    }
  });
  state.group = await prisma.examGroup.create({
    data: {
      name: 'Security Check Group',
      accessCode: `SEC-${runId.toUpperCase()}`,
      createdById: state.teacher.id
    }
  });
  state.enrollment = await prisma.groupEnrollment.create({
    data: { groupId: state.group.id, userId: state.studentA.id, status: 'PENDING' }
  });
}

async function runChecks() {
  const teacherCookie = await login(state.teacher.email);
  const otherTeacherCookie = await login(state.otherTeacher.email);
  const studentACookie = await login(state.studentA.email);
  const studentBCookie = await login(state.studentB.email);

  await expectStatus('student cannot reset login blocks', 403, request(`/users/${state.studentA.id}/reset-login`, {
    method: 'POST', body: JSON.stringify({})
  }, studentACookie));
  const resetLogin = await expectStatus('admin can reset student login blocks', 200, request(`/users/${state.studentA.id}/reset-login`, {
    method: 'POST', body: JSON.stringify({})
  }, teacherCookie));
  assert(resetLogin.data.success && resetLogin.data.clearedAttempts >= 1, 'admin login reset did not clear the student counter');

  await expectStatus('unauthenticated exams blocked', 403, request('/exams'));
  const pendingTeacher = await expectStatus('public staff registration requires approval', 200, request('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Bad Teacher',
      email: `${runId}.bad-teacher@gmail.com`,
      password,
      role: 'TEACHER'
    })
  }));
  assert(pendingTeacher.data.pending === true, 'public teacher registration did not require approval');
  assert(pendingTeacher.data.user?.status === 'PENDING', 'public teacher registration did not create a pending account');

  await expectStatus('student cannot list users', 403, request('/users', {}, studentACookie));
  await expectStatus('student cannot create exams', 403, request('/exams', {
    method: 'POST',
    body: JSON.stringify({
      title: 'Blocked Exam',
      subjectName: 'Blocked',
      durationMinutes: 30,
      startAt: new Date(Date.now() - 60_000).toISOString(),
      endAt: new Date(Date.now() + 60_000).toISOString(),
      status: 'DRAFT'
    })
  }, studentACookie));
  await expectStatus('student cannot create questions', 403, request(`/exams/${state.exam.id}/questions`, {
    method: 'POST',
    body: JSON.stringify({
      text: 'Blocked question?',
      type: 'SINGLE',
      options: { A: 'Yes', B: 'No' },
      correctKeys: ['A'],
      points: 1
    })
  }, studentACookie));
  await expectStatus('student cannot list exam attempts', 403, request(`/exams/${state.exam.id}/attempts`, {}, studentACookie));
  await expectStatus('student cannot read proctor feed', 403, request('/proctor-feed', {}, studentACookie));
  await expectStatus('student cannot change review settings', 403, request(`/exams/${state.exam.id}/review-settings`, {
    method: 'PATCH',
    body: JSON.stringify({ reviewEnabled: true })
  }, studentACookie));

  const studentExams = await expectStatus('student can list published exams', 200, request('/exams', {}, studentACookie));
  const visibleExam = studentExams.data.exams.find(exam => exam.id === state.exam.id);
  assert(visibleExam, 'student published exam list did not include security check exam');
  // examRoutes already reduces list items to a summary; assert nothing answer-related leaks.
  for (const key of ['questions', 'correctKeys', 'remark']) {
    assert(!JSON.stringify(visibleExam).includes(key), `student exam list leaked ${key}`);
  }

  const start = await expectStatus('student A can start own attempt', 200, request(`/exams/${state.exam.id}/start`, {
    method: 'POST',
    body: JSON.stringify({})
  }, studentACookie));
  state.attempt = start.data.attempt;
  assert(!start.data.exam.questions[0].correctKeys, 'student start leaked correctKeys');
  assert(!start.data.exam.questions[0].remark, 'student start leaked teacher remark');

  await expectStatus('student B cannot save student A attempt', 404, request(`/attempts/${state.attempt.id}/answers`, {
    method: 'PATCH',
    body: JSON.stringify({ answers: [{ questionId: state.question.id, selected: ['A'] }] })
  }, studentBCookie));
  await expectStatus('student B cannot emit heartbeat for student A attempt', 404, request(`/attempts/${state.attempt.id}/proctor-heartbeat`, {
    method: 'POST',
    body: JSON.stringify({ status: 'active' })
  }, studentBCookie));
  await expectStatus('student B cannot submit student A attempt', 404, request(`/attempts/${state.attempt.id}/submit`, {
    method: 'POST',
    body: JSON.stringify({})
  }, studentBCookie));

  await expectStatus('student A can save own attempt', 200, request(`/attempts/${state.attempt.id}/answers`, {
    method: 'PATCH',
    body: JSON.stringify({ answers: [{ questionId: state.question.id, selected: ['A'] }] })
  }, studentACookie));
  await expectStatus('student A review disabled before submit/review enable', 403, request(`/exams/${state.exam.id}/review`, {}, studentACookie));
  await expectStatus('teacher can list attempts', 200, request(`/exams/${state.exam.id}/attempts`, {}, teacherCookie));
  await expectStatus('teacher can update review settings', 200, request(`/exams/${state.exam.id}/review-settings`, {
    method: 'PATCH',
    body: JSON.stringify({ reviewEnabled: true })
  }, teacherCookie));
  const otherTeacherExams = await expectStatus('other teacher can list own exams', 200, request('/exams', {}, otherTeacherCookie));
  assert(!otherTeacherExams.data.exams.some(exam => exam.id === state.exam.id), 'teacher exam list exposed another teacher exam');
  await expectStatus('other teacher cannot edit another teacher exam', 403, request(`/exams/${state.exam.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ title: 'Unauthorized change' })
  }, otherTeacherCookie));
  await expectStatus('other teacher cannot add questions to another teacher exam', 403, request(`/exams/${state.exam.id}/questions`, {
    method: 'POST',
    body: JSON.stringify({ type: 'SINGLE', text: 'Unauthorized question?', options: { A: 'One', B: 'Two' }, correctKeys: ['A'] })
  }, otherTeacherCookie));
  await expectStatus('other teacher cannot change review settings', 403, request(`/exams/${state.exam.id}/review-settings`, {
    method: 'PATCH',
    body: JSON.stringify({ reviewEnabled: false })
  }, otherTeacherCookie));
  const otherTeacherGroups = await expectStatus('other teacher can list own groups', 200, request('/groups', {}, otherTeacherCookie));
  assert(!otherTeacherGroups.data.groups.some(group => group.id === state.group.id), 'teacher group list exposed another teacher group');
  await expectStatus('other teacher cannot edit another teacher group', 403, request(`/groups/${state.group.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ name: 'Unauthorized group change' })
  }, otherTeacherCookie));
  await expectStatus('other teacher cannot delete another teacher group', 403, request(`/groups/${state.group.id}`, {
    method: 'DELETE'
  }, otherTeacherCookie));
  await expectStatus('other teacher cannot change another teacher group allowlist', 403, request(`/groups/${state.group.id}/allowed-students`, {
    method: 'PUT',
    body: JSON.stringify({ students: [] })
  }, otherTeacherCookie));
  await expectStatus('other teacher cannot reassign another teacher group exams', 403, request(`/groups/${state.group.id}/exams`, {
    method: 'PUT',
    body: JSON.stringify({ examIds: [] })
  }, otherTeacherCookie));
  await expectStatus('other teacher cannot enroll students in another teacher group', 403, request(`/groups/${state.group.id}/enrollments`, {
    method: 'POST',
    body: JSON.stringify({ email: state.studentB.email })
  }, otherTeacherCookie));
  await expectStatus('other teacher cannot change another teacher group enrollment', 403, request(`/groups/${state.group.id}/enrollments/${state.enrollment.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ status: 'ACTIVE' })
  }, otherTeacherCookie));
  await expectStatus('other teacher cannot read another teacher attempts', 403, request(`/exams/${state.exam.id}/attempts`, {}, otherTeacherCookie));
  await expectStatus('other teacher cannot read another teacher proctor feed', 403, request(`/exams/${state.exam.id}/proctor-feed`, {}, otherTeacherCookie));
  const [raceSave, raceSubmit] = await Promise.all([
    request(`/attempts/${state.attempt.id}/answers`, {
      method: 'PATCH',
      body: JSON.stringify({ answers: [{ questionId: state.question.id, selected: ['B'] }] })
    }, studentACookie),
    request(`/attempts/${state.attempt.id}/submit`, { method: 'POST', body: JSON.stringify({}) }, studentACookie)
  ]);
  assert([200, 403].includes(raceSave.status), `concurrent answer save returned ${raceSave.status}`);
  assert(raceSubmit.status === 200, `concurrent submit returned ${raceSubmit.status}`);
  const finalized = await prisma.examAttempt.findUnique({
    where: { id: state.attempt.id },
    include: { answers: true }
  });
  assert(finalized.status === 'SUBMITTED', 'concurrent submit did not finalize the attempt');
  const savedAnswer = finalized.answers.find(answer => answer.questionId === state.question.id)?.selected?.[0];
  assert(['A', 'B'].includes(savedAnswer), 'final attempt has no saved answer');
  assert(finalized.score === (savedAnswer === 'A' ? 1 : 0), 'final score does not match the saved answer');
  assert(finalized.submissionHash === createSubmissionHash({
    attempt: finalized,
    answers: finalized.answers,
    score: finalized.score
  }), 'final submission hash does not match the finalized attempt');
  await expectStatus('student cannot change answers after submission', 403, request(`/attempts/${state.attempt.id}/answers`, {
    method: 'PATCH',
    body: JSON.stringify({ answers: [{ questionId: state.question.id, selected: savedAnswer === 'A' ? ['B'] : ['A'] }] })
  }, studentACookie));
  const unchanged = await prisma.examAttempt.findUnique({
    where: { id: state.attempt.id },
    include: { answers: true }
  });
  assert(unchanged.submissionHash === finalized.submissionHash, 'late answer save changed the submission hash');
  assert(unchanged.answers.find(answer => answer.questionId === state.question.id)?.selected?.[0] === savedAnswer, 'late answer save changed the submitted answer');
  await expectStatus('teacher can disable review', 200, request(`/exams/${state.exam.id}/review-settings`, {
    method: 'PATCH',
    body: JSON.stringify({ reviewEnabled: false })
  }, teacherCookie));
  await expectStatus('student cannot review after review is disabled', 403, request(`/exams/${state.exam.id}/review`, {}, studentACookie));
  // Review opens only after a timed exam closes; simulate the close instead of changing the rule.
  await prisma.exam.update({ where: { id: state.exam.id }, data: { endAt: new Date(Date.now() - 1000) } });
  await expectStatus('teacher can re-enable review', 200, request(`/exams/${state.exam.id}/review-settings`, {
    method: 'PATCH',
    body: JSON.stringify({ reviewEnabled: true })
  }, teacherCookie));
  const review = await expectStatus('student A can review own submitted attempt when enabled', 200, request(`/exams/${state.exam.id}/review`, {}, studentACookie));
  assert(review.data.attempt?.userId === state.studentA.id, 'student review returned the wrong attempt');
  assert(review.data.attempt?.answers?.find(answer => answer.questionId === state.question.id)?.selected?.[0] === savedAnswer, 'review answer differs from finalized answer');

  await expectStatus('teacher can list users', 200, request('/users', {}, teacherCookie));
  await expectStatus('teacher can read audit logs', 200, request('/audit-logs?limit=5', {}, teacherCookie));
}

async function cleanup() {
  if (state.group) await prisma.examGroup.delete({ where: { id: state.group.id } });
  await prisma.exam.deleteMany({ where: { title: { startsWith: `Security Check ${runId}` } } });
  await prisma.user.deleteMany({ where: { email: { contains: `${runId}.` } } });
}

async function main() {
  try {
    await setup();
    await runChecks();
    console.log(JSON.stringify({ ok: true, runId, checks: 38 }, null, 2));
  } finally {
    await cleanup();
  }
}

main()
  .catch(error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
