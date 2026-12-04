import 'dotenv/config';
import { PrismaClient, UserRole } from '@prisma/client';
import { hashPassword } from '../src/utils/security.js';
import { createSubmissionHash } from '../src/services/gradingService.js';

const prisma = new PrismaClient();

const config = {
  apiBase: process.env.INTEGRITY_CHECK_API_BASE || `http://${process.env.HOST || '127.0.0.1'}:${process.env.PORT || '4000'}/api`
};

const runId = `int_${Date.now()}`;
const password = `Integrity${runId.slice(-6)}A1`;
const csrfByCookie = new Map();
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CSRF_EXEMPT_PATHS = new Set(['/auth/login', '/auth/register']);
const state = {
  teacher: null,
  student: null,
  exam: null,
  singleQuestion: null,
  multiQuestion: null,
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
      email: `${runId}.teacher@gmail.com`,
      name: 'Integrity Teacher',
      role: UserRole.TEACHER,
      passwordHash,
      teacherProfile: { create: { department: 'Integrity QA' } }
    }
  });
  state.student = await prisma.user.create({
    data: {
      email: `${runId}.student@gmail.com`,
      name: 'Integrity Student',
      role: UserRole.STUDENT,
      passwordHash,
      studentProfile: { create: { className: 'Integrity', section: 'A' } }
    }
  });

  const now = Date.now();
  state.exam = await prisma.exam.create({
    data: {
      title: `Integrity Check ${runId}`,
      subjectName: 'Integrity QA',
      durationMinutes: 30,
      status: 'PUBLISHED',
      reviewEnabled: true,
      startAt: new Date(now - 60_000),
      endAt: new Date(now + 60 * 60_000),
      publishedAt: new Date(),
      createdById: state.teacher.id
    }
  });
  state.singleQuestion = await prisma.question.create({
    data: {
      examId: state.exam.id,
      type: 'SINGLE',
      text: 'Single answer integrity question?',
      options: { A: 'Correct', B: 'Wrong' },
      correctKeys: ['A'],
      remark: 'A is the correct answer.',
      points: 40,
      sortOrder: 1
    }
  });
  state.multiQuestion = await prisma.question.create({
    data: {
      examId: state.exam.id,
      type: 'MULTI',
      text: 'Multi answer integrity question?',
      options: { A: 'Wrong', B: 'Correct', C: 'Correct' },
      correctKeys: ['B', 'C'],
      remark: 'B and C are the correct answers.',
      points: 60,
      sortOrder: 2
    }
  });
}

async function runChecks() {
  const studentCookie = await login(state.student.email);

  const start = await expectStatus('student can start integrity attempt', 200, request(`/exams/${state.exam.id}/start`, {
    method: 'POST',
    body: JSON.stringify({})
  }, studentCookie));
  state.attempt = start.data.attempt;
  assert(!start.data.exam.questions.some(question => question.correctKeys), 'start response leaked correctKeys');
  assert(!start.data.exam.questions.some(question => question.remark), 'start response leaked teacher remarks');

  await expectStatus('review stays closed until the timed exam ends', 403, request(`/exams/${state.exam.id}/review`, {}, studentCookie));

  await expectStatus('reject option key outside question options', 400, request(`/attempts/${state.attempt.id}/answers`, {
    method: 'PATCH',
    body: JSON.stringify({
      answers: [{ questionId: state.singleQuestion.id, selected: ['Z'] }]
    })
  }, studentCookie));

  await expectStatus('reject multiple selections for single answer question', 400, request(`/attempts/${state.attempt.id}/answers`, {
    method: 'PATCH',
    body: JSON.stringify({
      answers: [{ questionId: state.singleQuestion.id, selected: ['A', 'B'] }]
    })
  }, studentCookie));

  await expectStatus('reject duplicate selected options', 400, request(`/attempts/${state.attempt.id}/answers`, {
    method: 'PATCH',
    body: JSON.stringify({
      answers: [{ questionId: state.multiQuestion.id, selected: ['B', 'B'] }]
    })
  }, studentCookie));

  await expectStatus('reject question from another exam', 400, request(`/attempts/${state.attempt.id}/answers`, {
    method: 'PATCH',
    body: JSON.stringify({
      answers: [{ questionId: 'not-a-real-question', selected: ['A'] }]
    })
  }, studentCookie));

  await expectStatus('accept answers while ignoring client score fields', 200, request(`/attempts/${state.attempt.id}/answers`, {
    method: 'PATCH',
    body: JSON.stringify({
      score: 100,
      submittedAt: new Date().toISOString(),
      answers: [
        { questionId: state.singleQuestion.id, selected: ['A'], correctKeys: ['A'], points: 999 },
        { questionId: state.multiQuestion.id, selected: ['B'], correctKeys: ['B', 'C'], points: 999 }
      ]
    })
  }, studentCookie));

  await expectStatus('autosave merges into existing answers', 200, request(`/attempts/${state.attempt.id}/answers`, {
    method: 'PATCH',
    body: JSON.stringify({
      answers: [
        { questionId: state.singleQuestion.id, selected: ['A'] },
        { questionId: state.multiQuestion.id, selected: ['B'] }
      ]
    })
  }, studentCookie));
  assert(await prisma.attemptAnswer.count({ where: { attemptId: state.attempt.id } }) === 2, 'autosave duplicated answer rows');

  const submitted = await expectStatus('submit computes server score', 200, request(`/attempts/${state.attempt.id}/submit`, {
    method: 'POST',
    body: JSON.stringify({ score: 100, status: 'SUBMITTED' })
  }, studentCookie));
  assert(submitted.data.attempt.score === 40, `expected server score 40, received ${submitted.data.attempt.score}`);
  assert(submitted.data.attempt.submissionHash, 'submission hash missing');
  assert(submitted.data.attempt.status === 'SUBMITTED', `expected SUBMITTED status, received ${submitted.data.attempt.status}`);

  await expectStatus('answers locked after submit', 403, request(`/attempts/${state.attempt.id}/answers`, {
    method: 'PATCH',
    body: JSON.stringify({
      answers: [{ questionId: state.multiQuestion.id, selected: ['B', 'C'] }]
    })
  }, studentCookie));

  // Review opens only after a timed exam closes; simulate the close instead of changing the rule.
  await prisma.exam.update({ where: { id: state.exam.id }, data: { endAt: new Date(Date.now() - 1000) } });

  const stored = await prisma.examAttempt.findUnique({
    where: { id: state.attempt.id },
    include: { answers: { orderBy: { questionId: 'asc' } } }
  });
  const expectedHash = createSubmissionHash({ attempt: stored, answers: stored.answers, score: stored.score });
  assert(stored.score === 40, `database score should be 40, received ${stored.score}`);
  assert(stored.submissionHash === expectedHash, 'stored submission hash did not match canonical hash');

  const review = await expectStatus('review exposes answers after submit when enabled', 200, request(`/exams/${state.exam.id}/review`, {}, studentCookie));
  assert(review.data.exam.questions.every(question => question.correctKeys?.length), 'review should expose correct keys after review is enabled');
  assert(review.data.exam.questions.every(question => typeof question.remark !== 'undefined'), 'review should expose teacher remarks after review is enabled');
}

async function cleanup() {
  await prisma.exam.deleteMany({ where: { title: { startsWith: `Integrity Check ${runId}` } } });
  await prisma.user.deleteMany({ where: { email: { contains: `${runId}.` } } });
}

async function main() {
  try {
    await setup();
    await runChecks();
    console.log(JSON.stringify({ ok: true, runId, checks: 15 }, null, 2));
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
