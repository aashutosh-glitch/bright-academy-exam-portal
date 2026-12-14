import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { setTimeout as wait } from 'node:timers/promises';
import { PrismaClient } from '@prisma/client';
import { hashPassword } from '../src/utils/security.js';

function integerEnv(name, fallback, min, max) {
  const value = Number(process.env[name] ?? fallback);
  assert.ok(Number.isSafeInteger(value) && value >= min && value <= max, `${name} must be between ${min} and ${max}`);
  return value;
}

const databaseUrl = process.env.LOAD_TEST_DATABASE_URL;
assert.ok(databaseUrl, 'Set LOAD_TEST_DATABASE_URL explicitly to a disposable database.');
const database = new URL(databaseUrl);
assert.match(database.protocol, /^postgres(?:ql)?:$/);
assert.match(decodeURIComponent(database.pathname), /^\/[\w-]+_(?:test|e2e|loadtest)$/, 'Use a database ending in _test, _e2e or _loadtest.');

const api = new URL(process.env.LOAD_TEST_API_BASE || 'http://127.0.0.1:4000/api');
assert.ok(['127.0.0.1', '[::1]', 'localhost'].includes(api.hostname) && /^https?:$/.test(api.protocol) &&
  api.pathname === '/api' && !api.search && !api.hash && !api.username && !api.password,
'Use a loopback /api endpoint from the isolated load-test host.');

const students = integerEnv('LOAD_TEST_USERS', 500, 1, 750);
const loginWave = integerEnv('LOAD_TEST_LOGIN_WAVE_MS', 60000, 0, 120000);
const activeDuration = integerEnv('LOAD_TEST_ACTIVE_MS', 120000, 1000, 1800000);
const questionCount = integerEnv('LOAD_TEST_QUESTIONS', 40, 5, 100);
const campusIps = integerEnv('LOAD_TEST_CAMPUS_IPS', 3, 1, 20);
const imagePath = process.env.LOAD_TEST_IMAGE_FILE;
const imageData = imagePath ? `data:image/png;base64,${(await readFile(imagePath)).toString('base64')}` : undefined;
if (imageData) assert.ok(imageData.length <= 1_500_000, 'Use a PNG fixture within the question image limit.');
const faultScenario = process.env.LOAD_TEST_FAULT_SCENARIO === '1';
const origin = process.env.LOAD_TEST_ORIGIN || 'https://load-test.invalid';
const prisma = new PrismaClient({ datasourceUrl: databaseUrl });
const runId = randomUUID();
const password = `LoadTest1-${runId}`;
const metrics = new Map();
const failures = [];
let recoveredRequests = 0;
const examId = randomUUID();
const identities = Array.from({ length: students + 5 }, (_, index) => ({
  id: randomUUID(),
  email: `load-${runId}-${index}@gmail.com`,
  ip: `192.0.2.${index % campusIps + 1}`,
  role: index < students ? 'STUDENT' : 'ADMIN'
}));

async function request(client, metric, path, method = 'GET', body) {
  for (let retries = 0; ; retries++) {
    try {
      const result = await performRequest(client, metric, path, method, body);
      if (retries) recoveredRequests++;
      return result;
    } catch (error) {
      if (!faultScenario || error.status !== 503 || retries === 3) throw error;
      await wait([500, 1500, 3000][retries] * (0.8 + Math.random() * 0.4));
    }
  }
}

async function performRequest(client, metric, path, method, body) {
  const started = performance.now();
  let status = 'network_error';
  let success = false;
  try {
    const response = await fetch(api.href + path, {
      method,
      redirect: 'error',
      signal: AbortSignal.timeout(12000),
      headers: {
        Origin: origin,
        'X-Forwarded-For': client.ip,
        ...(client.cookie ? { Cookie: client.cookie } : {}),
        ...(client.csrf && method !== 'GET' ? { 'X-CSRF-Token': client.csrf } : {}),
        ...(body ? { 'Content-Type': 'application/json' } : {})
      },
      body: body ? JSON.stringify(body) : undefined
    });
    status = response.status;
    const text = await response.text();
    if (!response.ok) throw Object.assign(new Error(`${metric} returned HTTP ${status}`), { status });
    const result = JSON.parse(text);
    if (path === '/auth/login') client.cookie = response.headers.get('set-cookie')?.split(';')[0];
    success = true;
    return result;
  } finally {
    if (!metrics.has(metric)) metrics.set(metric, []);
    metrics.get(metric).push({ status, success, ms: performance.now() - started });
  }
}

async function phase(name, tasks) {
  const settled = await Promise.allSettled(tasks);
  for (const outcome of settled) {
    if (outcome.status === 'rejected') failures.push(`${name}: ${outcome.reason.message}`);
  }
  return settled.filter(outcome => outcome.status === 'fulfilled').map(outcome => outcome.value);
}

async function login(client, index, isStudent) {
  if (isStudent) await wait(index * loginWave / students);
  const { user } = await request(client, isStudent ? 'login' : 'observerLogin', '/auth/login', 'POST', { email: client.email, password });
  assert.equal(user?.id, client.id, 'The API must use the dedicated fixture database.');
  assert.ok(client.cookie, 'Login did not establish a session.');
  client.csrf = (await request(client, 'csrf', '/auth/csrf')).csrfToken;
  assert.ok(client.csrf, 'Missing CSRF token.');
  return client;
}

async function seedExam(endAt) {
  await prisma.exam.create({
    data: {
      id: examId,
      title: `Load test ${runId}`,
      subjectName: 'Accounting',
      status: 'PUBLISHED',
      timerEnabled: true,
      startAt: new Date(Date.now() - 1000),
      endAt: new Date(endAt),
      durationMinutes: Math.ceil((endAt - Date.now()) / 60000),
      totalMarks: questionCount,
      passMarks: Math.ceil(questionCount * 0.4),
      createdById: identities[students].id,
      questions: { create: Array.from({ length: questionCount }, (_, index) => ({
        type: 'SINGLE',
        text: `Question ${index + 1}. A business closes its accounts at the end of the year. ` +
          'The finance team reconciles the ledger against the bank statement and checks that all adjustments are accounted for. ' +
          'Which action should the finance team take to ensure a difference in timing is handled correctly?',
        options: {
          A: 'Record and explain the timing difference in the reconciliation.',
          B: 'Remove the original entry without keeping a record.',
          C: 'Post the difference directly to revenue.',
          D: 'Ignore all reconciling items until the next financial year.'
        },
        correctKeys: ['A'],
        imageData: index < 3 ? imageData : undefined,
        points: 1,
        sortOrder: index
      })) }
    }
  });
}

function submissionPath(client, action) {
  return `/attempts/${client.attemptId}/${action}`;
}

function save(client, choice) {
  return request(client, 'save', submissionPath(client, 'answers'), 'PATCH', {
    answers: client.questionIds.map(questionId => ({ questionId, selected: [choice] }))
  });
}

async function repeatUntil(cutoff, minimum, maximum, action) {
  while (true) {
    const delay = minimum + Math.random() * (maximum - minimum);
    if (Date.now() + delay >= cutoff) return;
    await wait(delay);
    if (Date.now() >= cutoff) return;
    await action();
  }
}

async function runStudent(client, index, stormAt) {
  const { attempt, exam } = await request(client, 'start', `/exams/${examId}/start`, 'POST');
  client.attemptId = attempt.id;
  client.questionIds = exam.questions.map(question => question.id);
  if (imageData) assert.equal(exam.questions.filter(question => question.imageData === imageData).length, 3);
  let choice = 'B';
  await phase('active exam', [
    repeatUntil(stormAt, 20000, 30000, async () => {
      await save(client, choice);
      choice = choice === 'B' ? 'C' : 'B';
    }),
    repeatUntil(stormAt, 12000, 18000, () => request(client, 'heartbeat', submissionPath(client, 'proctor-heartbeat'), 'POST', {
      status: 'active', metadata: { currentQuestion: 6, answered: 6, total: questionCount }
    })),
    ...(faultScenario ? [recordViolation(client, index, stormAt)] : [])
  ]);

  await wait(Math.max(0, stormAt - Date.now()) + index % 10 * 1000);
  if (Date.now() >= stormAt + 15000) throw new Error('Final save missed the deadline window.');
  await save(client, 'A');
  if (Date.now() >= stormAt + 15000) throw new Error('Submit missed the deadline window.');
  const submit = () => request(client, 'submit', submissionPath(client, 'submit'), 'POST');
  const results = await phase('submit', index % 10 === 0 ? [submit(), submit()] : [submit()]);
  assert.ok(results.length, 'No submission was acknowledged.');
  const submitted = results[0].attempt;
  assert.ok(submitted?.submissionHash, 'Submission returned no hash.');
  for (const { attempt: duplicate } of results) {
    assert.deepEqual(
      [duplicate.id, duplicate.submissionHash, duplicate.score, duplicate.submittedAt],
      [submitted.id, submitted.submissionHash, submitted.score, submitted.submittedAt]
    );
  }
}

async function recordViolation(client, index, cutoff) {
  await wait(Math.min(index % 250 * 90 + 2000, Math.max(0, cutoff - Date.now() - 2000)));
  const record = () => request(client, 'proctorEvent', submissionPath(client, 'proctor-events'), 'POST', payload);
  const payload = { type: 'WINDOW_BLUR', reason: 'Synthetic focus change', severity: 'WARNING', metadata: { clientEventId: randomUUID() } };
  const first = await record();
  if (index % 10 === 0) assert.equal((await record()).event.id, first.event.id);
}

async function auditResults() {
  const expectedAddresses = new Map(identities.slice(0, students).map(({ id, ip }) => [id, ip]));
  const sessions = await prisma.session.findMany({
    where: { userId: { in: [...expectedAddresses.keys()] } },
    select: { userId: true, ipAddress: true }
  });
  assert.equal(sessions.length, students, 'Unexpected number of student sessions.');
  for (const session of sessions) {
    assert.equal(session.ipAddress, expectedAddresses.get(session.userId), 'The API did not resolve the simulated campus IP.');
  }
  const attempts = await prisma.examAttempt.findMany({ where: { examId }, include: { answers: true } });
  assert.equal(attempts.length, students, 'Unexpected number of attempts.');
  assert.equal(new Set(attempts.map(attempt => attempt.userId)).size, students, 'Duplicate attempts exist.');
  const hashes = new Set();
  const submitAudits = await prisma.auditLog.groupBy({
    by: ['entityId'],
    where: { entityType: 'ExamAttempt', entityId: { in: attempts.map(attempt => attempt.id) }, action: { in: ['SUBMITTED', 'AUTO_SUBMITTED'] } },
    _count: true
  });
  assert.ok(submitAudits.every(row => row._count === 1), 'Duplicate submission audits exist.');
  for (const attempt of attempts) {
    assert.ok(['SUBMITTED', 'AUTO_SUBMITTED'].includes(attempt.status), 'Attempt was not submitted.');
    assert.equal(attempt.score, 100, 'Submission lost final answers or was graded incorrectly.');
    assert.ok(attempt.submissionHash && !hashes.has(attempt.submissionHash), 'Missing or duplicate submission hash.');
    hashes.add(attempt.submissionHash);
    assert.equal(attempt.answers.length, questionCount, 'Final answers are missing.');
    if (faultScenario) assert.equal(attempt.violationCount, 1, 'A violation was lost or counted twice.');
    assert.equal(new Set(attempt.answers.map(answer => answer.questionId)).size, questionCount, 'Duplicate answers exist.');
    for (const answer of attempt.answers) assert.deepEqual(answer.selected, ['A'], 'Final answer was overwritten.');
  }
  const proctorEvents = await prisma.proctorEvent.count({ where: { attempt: { examId } } });
  if (faultScenario) assert.equal(proctorEvents, students);
  return { submitted: attempts.length, duplicateGrades: 0, verifiedAnswers: attempts.length * questionCount, proctorEvents, campusIps };
}

function report(databaseAudit) {
  const thresholds = { login: 1000, start: 500, save: 500, submit: 500 };
  const results = {};
  for (const [name, requests] of metrics) {
    const times = requests.filter(item => item.success).map(item => item.ms).sort((a, b) => a - b);
    const percentile = percent => times.length ? Math.round(times[Math.ceil(times.length * percent) - 1]) : null;
    const statuses = {};
    for (const { status } of requests) statuses[status] = (statuses[status] || 0) + 1;
    results[name] = { count: requests.length, p50Ms: percentile(.5), p95Ms: percentile(.95), p99Ms: percentile(.99), statuses };
  }
  for (const [name, limit] of Object.entries(thresholds)) {
    if (results[name]?.p95Ms == null || results[name].p95Ms > limit) failures.push(`${name}: p95 must be at most ${limit} ms`);
  }
  console.log(JSON.stringify({ runId, users: students, recoveredRequests, metrics: results, databaseAudit, failureCount: failures.length, failures: failures.slice(0, 12) }, null, 2));
  if (failures.length) process.exitCode = 1;
}

let databaseAudit = null;
try {
  const passwordHash = await hashPassword(password);
  await prisma.user.createMany({ data: identities.map(({ id, email, role }) => ({
    id, email, role, passwordHash, name: 'Load Test Account', status: 'ACTIVE'
  })) });
  // A synthetic account must work against the target before opening an exam or sending student traffic.
  const observers = await phase('observer login', identities.slice(students).map((user, index) => login(user, index, false)));
  if (observers.length !== 5) throw new Error('Could not authenticate the five synthetic observers.');
  const examEnd = Date.now() + loginWave + activeDuration + 30000;
  await seedExam(examEnd);
  const clients = await phase('login wave', identities.slice(0, students).map((user, index) => login(user, index, true)));
  const stormAt = examEnd - 15000;
  await phase('concurrent exam', [
    ...clients.map(run => runStudent(run, identities.indexOf(run), stormAt)),
    ...observers.map(observer => repeatUntil(examEnd, 2700, 3300,
      () => request(observer, 'monitor', `/exams/${examId}/proctor-feed`)))
  ]);
  databaseAudit = await auditResults();
} catch (error) {
  failures.push(error.message);
} finally {
  const ids = identities.map(user => user.id);
  try {
    await prisma.$transaction([
      prisma.auditLog.deleteMany({ where: { actorId: { in: ids } } }),
      prisma.exam.deleteMany({ where: { id: examId } }),
      prisma.user.deleteMany({ where: { id: { in: ids } } })
    ]);
  } catch (error) {
    failures.push(`fixture cleanup: ${error.message}`);
  } finally {
    await prisma.$disconnect();
    report(databaseAudit);
  }
}
