import 'dotenv/config';
import { PrismaClient, UserRole } from '@prisma/client';
import { hashPassword } from '../src/utils/security.js';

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
  studentA: null,
  studentB: null,
  exam: null,
  question: null,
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
      email: `${runId}.teacher@brightacademy.local`,
      name: 'Security Teacher',
      role: UserRole.TEACHER,
      passwordHash,
      teacherProfile: { create: { department: 'Security QA' } }
    }
  });
  state.studentA = await prisma.user.create({
    data: {
      email: `${runId}.student-a@brightacademy.local`,
      name: 'Security Student A',
      role: UserRole.STUDENT,
      passwordHash,
      studentProfile: { create: { className: 'Security', section: 'A' } }
    }
  });
  state.studentB = await prisma.user.create({
    data: {
      email: `${runId}.student-b@brightacademy.local`,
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
}

async function runChecks() {
  const teacherCookie = await login(state.teacher.email);
  const studentACookie = await login(state.studentA.email);
  const studentBCookie = await login(state.studentB.email);

  await expectStatus('unauthenticated exams blocked', 403, request('/exams'));
  await expectStatus('public staff registration blocked', 403, request('/auth/register', {
    method: 'POST',
    body: JSON.stringify({
      name: 'Bad Teacher',
      email: `${runId}.bad-teacher@brightacademy.local`,
      password: 'BadTeacher12345',
      role: 'TEACHER'
    })
  }));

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
  assert(!visibleExam.questions[0].correctKeys, 'student exam list leaked correctKeys');
  assert(!visibleExam.questions[0].remark, 'student exam list leaked teacher remark');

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
  await expectStatus('student A can submit own attempt', 200, request(`/attempts/${state.attempt.id}/submit`, {
    method: 'POST',
    body: JSON.stringify({})
  }, studentACookie));
  const review = await expectStatus('student A can review own submitted attempt when enabled', 200, request(`/exams/${state.exam.id}/review`, {}, studentACookie));
  assert(review.data.attempt?.userId === state.studentA.id, 'student review returned the wrong attempt');

  await expectStatus('teacher can list users', 200, request('/users', {}, teacherCookie));
  await expectStatus('teacher can read audit logs', 200, request('/audit-logs?limit=5', {}, teacherCookie));
}

async function cleanup() {
  await prisma.exam.deleteMany({ where: { title: { startsWith: `Security Check ${runId}` } } });
  await prisma.user.deleteMany({ where: { email: { contains: `${runId}.` } } });
}

async function main() {
  try {
    await setup();
    await runChecks();
    console.log(JSON.stringify({ ok: true, runId, checks: 24 }, null, 2));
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
