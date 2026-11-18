import 'dotenv/config';
import { PrismaClient, UserRole } from '@prisma/client';
import { hashPassword } from '../src/utils/security.js';

const prisma = new PrismaClient();

const config = {
  apiBase: process.env.LOAD_TEST_API_BASE || `http://${process.env.HOST || '127.0.0.1'}:${process.env.PORT || '4000'}/api`,
  users: Number(process.env.LOAD_TEST_USERS || 50),
  concurrency: Number(process.env.LOAD_TEST_CONCURRENCY || 25),
  cleanup: String(process.env.LOAD_TEST_CLEANUP || 'true').toLowerCase() !== 'false',
  adminEmail: process.env.SEED_ADMIN_EMAIL,
  adminPassword: process.env.SEED_ADMIN_PASSWORD
};

const runId = `lt_${Date.now()}`;
const password = `LoadTest${runId.slice(-6)}A1`;
const metrics = new Map();
const csrfByCookie = new Map();
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
const CSRF_EXEMPT_PATHS = new Set(['/auth/login', '/auth/register']);

function record(name, ms, ok=true) {
  if (!metrics.has(name)) metrics.set(name, []);
  metrics.get(name).push({ ms, ok });
}

function percentile(values, pct) {
  if (!values.length) return 0;
  const sorted = values.slice().sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.floor((pct / 100) * sorted.length))];
}

async function timed(name, fn) {
  const started = performance.now();
  try {
    const result = await fn();
    record(name, performance.now() - started, true);
    return result;
  } catch (error) {
    record(name, performance.now() - started, false);
    throw error;
  }
}

function isUnsafeRequest(method='GET') {
  return !SAFE_METHODS.has(String(method).toUpperCase());
}

async function csrfToken(cookie) {
  if (!cookie) return '';
  if (csrfByCookie.has(cookie)) return csrfByCookie.get(cookie);

  const response = await fetch(`${config.apiBase}/auth/csrf`, { headers: { Cookie: cookie } });
  const text = await response.text();
  const data = text ? JSON.parse(text) : {};
  if (!response.ok) {
    const message = data?.error?.message || `HTTP ${response.status}`;
    throw new Error(`/auth/csrf: ${message}`);
  }

  csrfByCookie.set(cookie, data.csrfToken);
  return data.csrfToken;
}

async function request(path, options={}, cookie='') {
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
  if (!response.ok) {
    const message = data?.error?.message || `HTTP ${response.status}`;
    const error = new Error(`${path}: ${message}`);
    error.status = response.status;
    error.data = data;
    throw error;
  }
  return { data, cookie: response.headers.get('set-cookie')?.split(';')[0] || cookie };
}

async function mapLimit(items, limit, worker) {
  const results = new Array(items.length);
  let next = 0;
  async function run() {
    while (next < items.length) {
      const index = next++;
      results[index] = await worker(items[index], index);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, run));
  return results;
}

async function setupUsers() {
  const passwordHash = await hashPassword(password);
  const users = Array.from({ length: config.users }, (_, index) => ({
    email: `${runId}_${String(index + 1).padStart(4, '0')}@gmail.com`,
    name: `Load Student ${index + 1}`,
    role: UserRole.STUDENT,
    status: 'ACTIVE',
    passwordHash,
    studentProfile: {
      create: { className: 'Load Test', section: String((index % 10) + 1), rollNumber: String(index + 1) }
    }
  }));

  const created = [];
  for (const user of users) {
    created.push(await prisma.user.create({ data: user }));
  }
  return created;
}

async function setupExam(adminCookie) {
  const startAt = new Date(Date.now() - 60_000).toISOString();
  const endAt = new Date(Date.now() + 60 * 60_000).toISOString();
  const exam = (await timed('admin:create_exam', () => request('/exams', {
    method: 'POST',
    body: JSON.stringify({
      title: `Load Test Exam ${runId}`,
      subjectName: 'Load Testing',
      durationMinutes: 30,
      startAt,
      endAt,
      status: 'DRAFT',
      reviewEnabled: true
    })
  }, adminCookie))).data.exam;

  for (let i = 1; i <= 5; i++) {
    await timed('admin:create_question', () => request(`/exams/${exam.id}/questions`, {
      method: 'POST',
      body: JSON.stringify({
        text: `Load test question ${i}?`,
        type: 'SINGLE',
        options: { A: 'Correct', B: 'Wrong', C: 'Wrong', D: 'Wrong' },
        correctKeys: ['A'],
        remark: 'A is the configured correct answer.',
        points: 1,
        sortOrder: i
      })
    }, adminCookie));
  }

  await timed('admin:publish_exam', () => request(`/exams/${exam.id}/publish`, {
    method: 'POST',
    body: JSON.stringify({})
  }, adminCookie));

  return exam;
}

async function studentFlow(user, examId) {
  const login = await timed('student:login', () => request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: user.email, password })
  }));
  const cookie = login.cookie;

  const started = await timed('student:start', () => request(`/exams/${examId}/start`, {
    method: 'POST',
    body: JSON.stringify({})
  }, cookie));
  const attempt = started.data.attempt;
  const questions = started.data.exam.questions;

  await timed('student:autosave', () => request(`/attempts/${attempt.id}/answers`, {
    method: 'PATCH',
    body: JSON.stringify({
      answers: questions.map(question => ({ questionId: question.id, selected: ['A'] }))
    })
  }, cookie));

  await timed('student:heartbeat', () => request(`/attempts/${attempt.id}/proctor-heartbeat`, {
    method: 'POST',
    body: JSON.stringify({ status: 'active', metadata: { answered: questions.length, total: questions.length } })
  }, cookie));

  const submitted = await timed('student:submit', () => request(`/attempts/${attempt.id}/submit`, {
    method: 'POST',
    body: JSON.stringify({})
  }, cookie));

  return submitted.data.attempt.score;
}

async function cleanup(examId) {
  if (!config.cleanup) return;
  await prisma.exam.deleteMany({ where: { id: examId } });
  await prisma.user.deleteMany({ where: { email: { startsWith: `${runId}_` } } });
}

function printReport(scores, failures, startedAt) {
  const elapsed = performance.now() - startedAt;
  const report = {
    runId,
    users: config.users,
    concurrency: config.concurrency,
    elapsedMs: Math.round(elapsed),
    throughputPerSecond: Number((config.users / (elapsed / 1000)).toFixed(2)),
    successfulSubmissions: scores.length,
    failures: failures.length,
    averageScore: scores.length ? Number((scores.reduce((sum, score) => sum + score, 0) / scores.length).toFixed(2)) : 0,
    metrics: Object.fromEntries([...metrics.entries()].map(([name, rows]) => {
      const okRows = rows.filter(row => row.ok).map(row => row.ms);
      return [name, {
        count: rows.length,
        errors: rows.filter(row => !row.ok).length,
        p50Ms: Math.round(percentile(okRows, 50)),
        p95Ms: Math.round(percentile(okRows, 95)),
        maxMs: Math.round(okRows.length ? Math.max(...okRows) : 0)
      }];
    })),
    failureSamples: failures.slice(0, 8)
  };
  console.log(JSON.stringify(report, null, 2));
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Load testing in production is forbidden.');
  }
  if (!config.adminEmail || !config.adminPassword) {
    throw new Error('SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD must be explicitly configured for load testing.');
  }

  const startedAt = performance.now();
  let examId = '';
  const failures = [];
  const adminLogin = await timed('admin:login', () => request('/auth/login', {
    method: 'POST',
    body: JSON.stringify({ email: config.adminEmail, password: config.adminPassword })
  }));

  const users = await timed('setup:users', setupUsers);
  const exam = await setupExam(adminLogin.cookie);
  examId = exam.id;

  const scores = (await mapLimit(users, config.concurrency, async user => {
    try {
      return await studentFlow(user, exam.id);
    } catch (error) {
      failures.push({ email: user.email, status: error.status, message: error.message });
      return null;
    }
  })).filter(score => typeof score === 'number');

  await cleanup(examId);
  printReport(scores, failures, startedAt);
}

main()
  .catch(async error => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => prisma.$disconnect());
