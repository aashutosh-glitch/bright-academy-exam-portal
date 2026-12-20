import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { publicUser } from '../src/utils/publicUser.js';

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'test-only-configuration-for-fixture';
process.env.DATABASE_URL = 'postgresql://unused:unused@localhost/unused_test';
process.env.GMAIL_USER = 'fixture@gmail.com';
process.env.GMAIL_APP_PASSWORD = 'fixture';
const { prisma } = await import('../src/db/prisma.js');
const { auditSnapshot } = await import('../src/utils/audit.js');
const { registerAuditRoutes } = await import('../src/routes/auditRoutes.js');
const { registerBrandingRoutes } = await import('../src/routes/brandingRoutes.js');
const { registerProfileRoutes } = await import('../src/routes/profileRoutes.js');
const { registerProctorSocket, publishProctorEvent, publishEnrollmentRevocation } = await import('../src/websocket/proctorSocket.js');
const { env } = await import('../src/config/env.js');
const { buildApp } = await import('../src/app.js');
const { csrfTokenForSession } = await import('../src/middleware/csrf.js');
const { sha256 } = await import('../src/utils/security.js');

test('production startup rejects the shipped credential placeholders without logging values', () => {
  const template = readFileSync(new URL('../.env.production.example', import.meta.url), 'utf8');
  const placeholder = key => template.match(new RegExp(`^${key}=(.*)$`, 'm'))[1];
  const config = {
    NODE_ENV: 'production', SESSION_SECRET: 'fixture-production-session-key-for-test-only',
    DATABASE_URL: 'postgresql://fixture@localhost/fixture_test', REDIS_URL: 'redis://localhost:6379',
    FRONTEND_ORIGINS: 'https://fixture.invalid', GMAIL_USER: 'fixture@gmail.com', GMAIL_APP_PASSWORD: 'mail-fixture'
  };
  for (const key of ['SESSION_SECRET', 'GMAIL_APP_PASSWORD']) {
    const value = placeholder(key);
    const result = spawnSync(process.execPath, ['--input-type=module', '-e', "await import('./src/config/env.js')"], {
      cwd: new URL('../', import.meta.url), env: { ...config, [key]: value }, encoding: 'utf8'
    });
    assert.equal(result.status, 1);
    assert.match(result.stderr, new RegExp(`${key} must be replaced`));
    assert.ok(!result.stderr.includes(value));
  }
});

test('the local API configuration allows both default static server hostnames', () => {
  const result = spawnSync(process.execPath, ['--input-type=module', '-e',
    "const { env } = await import('./src/config/env.js'); console.log(JSON.stringify(env.frontendOrigins));"], {
    cwd: new URL('../', import.meta.url), encoding: 'utf8',
    env: { NODE_ENV: 'development', SESSION_SECRET: process.env.SESSION_SECRET, DATABASE_URL: process.env.DATABASE_URL }
  });
  assert.equal(result.status, 0, result.stderr);
  const origins = JSON.parse(result.stdout);
  for (const origin of ['http://127.0.0.1:3000', 'http://localhost:3000', 'http://127.0.0.1:8790']) {
    assert.ok(origins.includes(origin));
  }
});

// Prisma delegates expose query methods through a proxy.
function mockQuery(t, delegate, key, implementation) {
  const original = delegate[key];
  delegate[key] = implementation;
  t.after(() => { delegate[key] = original; });
}

let deliverFixtureMail;
async function mockVerificationMail(t, deliver) {
  deliverFixtureMail = deliver;
  const mail = (await import('nodemailer')).default;
  t.mock.method(mail, 'createTransport', () => ({ sendMail: message => deliverFixtureMail(message) }));
}

function sessionHeaders(token) {
  return { cookie: `${env.sessionCookieName}=${token}`, 'x-csrf-token': csrfTokenForSession(token) };
}

function mockSession(t, token, role) {
  const session = {
    id: 'fixture-session', revokedAt: null, expiresAt: new Date(Date.now() + 60_000),
    user: { id: 'requester', role, status: 'ACTIVE' }
  };
  mockQuery(t, prisma.session, 'findUnique', async ({ where }) => where.tokenHash === sha256(token) ? session : null);
  return session;
}

test('staff endpoints reject an authenticated student at the HTTP boundary', async t => {
  const token = 'student-fixture';
  mockSession(t, token, 'STUDENT');
  const app = await buildApp();
  t.after(() => app.close());
  const routes = [
    ['GET', '/exams/exam/questions'], ['POST', '/exams/exam/questions'], ['POST', '/exams/exam/case-questions'],
    ['PATCH', '/exams/exam/question-sections'], ['PATCH', '/questions/question'], ['DELETE', '/questions/question'],
    ['POST', '/exams'], ['PATCH', '/exams/exam'], ['DELETE', '/exams/exam'], ['POST', '/exams/exam/publish'],
    ['PATCH', '/exams/exam/review-settings'], ['GET', '/exams/exam/attempts'],
    ['GET', '/exams/exam/attempts/attempt'], ['GET', '/students/student/exam-results'], ['GET', '/proctor-feed'],
    ['GET', '/exams/exam/proctor-feed'], ['PATCH', '/branding'], ['GET', '/audit-logs'],
    ['GET', '/exam-folders'], ['POST', '/exam-folders'], ['PATCH', '/exam-folders/folder'], ['DELETE', '/exam-folders/folder'],
    ['GET', '/folder-access/folder'], ['POST', '/folder-access'], ['PATCH', '/folder-access/folder'],
    ['PUT', '/folder-access/folder/allowed-students'], ['POST', '/folder-access/folder/enrollments'],
    ['PATCH', '/folder-access/folder/enrollments/enrollment'],
    ['GET', '/users'], ['POST', '/users'], ['PATCH', '/users/user'], ['DELETE', '/users/user'],
    ['POST', '/users/user/reset-password'], ['POST', '/users/user/force-logout'], ['POST', '/users/user/reset-login'],
    ['GET', '/webhooks'], ['POST', '/webhooks'], ['DELETE', '/webhooks/webhook']
  ];
  for (const [method, path] of routes) {
    const response = await app.inject({ method, url: `/api${path}`, headers: sessionHeaders(token) });
    assert.equal(response.statusCode, 403, `${method} ${path}`);
  }
});

test('attempt writes require ownership and teacher exam reads require ownership', async t => {
  const token = 'owner-fixture';
  const session = mockSession(t, token, 'STUDENT');
  mockQuery(t, prisma.examAttempt, 'findUnique', async () => ({ id: 'attempt', userId: 'another-student' }));
  mockQuery(t, prisma.exam, 'findUnique', async () => ({ id: 'exam', createdById: 'another-teacher' }));
  const app = await buildApp();
  t.after(() => app.close());
  const headers = sessionHeaders(token);
  const writes = [
    ['PATCH', 'answers', { answers: [{ questionId: 'question', selected: ['A'] }] }],
    ['POST', 'submit', undefined],
    ['POST', 'proctor-heartbeat', { status: 'active' }],
    ['POST', 'proctor-events', { type: 'FOCUS', reason: 'Test fixture' }]
  ];
  for (const [method, path, payload] of writes) {
    const response = await app.inject({ method, url: `/api/attempts/attempt/${path}`, headers, payload });
    assert.equal(response.statusCode, 404, path);
  }
  session.user.role = 'TEACHER';
  for (const path of ['review', 'attempts', 'attempts/attempt', 'proctor-feed', 'questions']) {
    assert.equal((await app.inject({ url: `/api/exams/exam/${path}`, headers })).statusCode, 403, path);
  }
});

test('logout requires a session-bound CSRF token and revokes the session', async t => {
  const token = 'logout-fixture';
  const session = mockSession(t, token, 'STUDENT');
  let revocations = 0;
  mockQuery(t, prisma.session, 'updateMany', async ({ where, data }) => {
    assert.equal(where.tokenHash, sha256(token));
    session.revokedAt = data.revokedAt;
    revocations++;
    return { count: 1 };
  });
  const app = await buildApp();
  t.after(() => app.close());
  const logout = headers => app.inject({ method: 'POST', url: '/api/auth/logout', headers });
  const { cookie } = sessionHeaders(token);
  assert.equal((await logout({ cookie })).statusCode, 403);
  assert.equal((await logout({ ...sessionHeaders('different-fixture'), cookie })).statusCode, 403);
  assert.equal(revocations, 0);
  const response = await logout(sessionHeaders(token));
  assert.equal(response.statusCode, 200);
  assert.equal(revocations, 1);
  assert.equal((await app.inject({ url: '/api/auth/me', headers: { cookie } })).json().user, null);
  assert.equal((await logout(sessionHeaders(token))).statusCode, 403);
});

test('body size and nesting limits reject invalid JSON before route handling', async t => {
  const previous = env.maxRequestBodyBytes;
  env.maxRequestBodyBytes = 1024;
  t.after(() => { env.maxRequestBodyBytes = previous; });
  const app = await buildApp();
  t.after(() => app.close());
  const post = payload => app.inject({ method: 'POST', url: '/api/auth/login', payload });
  assert.equal((await post({ note: 'a'.repeat(1100) })).statusCode, 413);
  let nested = {};
  for (let i = 0; i < 32; i++) nested = { field: nested };
  const response = await post(nested);
  assert.equal(response.statusCode, 400);
  assert.equal(response.json().error.message, 'Request body is nested too deeply.');
  assert.equal(response.headers['x-content-type-options'], 'nosniff');
  assert.equal(response.headers['x-frame-options'], 'DENY');
  assert.ok(response.headers['permissions-policy']);
});

test('proctor socket rejects messages outside its text heartbeat contract before reading data', async t => {
  let connect, authorize;
  await registerProctorSocket({ get(_path, options, fn) { connect = fn; authorize = options.preHandler; } });
  mockQuery(t, prisma.session, 'findUnique', async () => assert.fail('Invalid socket messages must not read sessions'));
  for (const [payload, binary] of [[Buffer.from('{}'), false], [Buffer.from('{}'), true]]) {
    const socket = new EventEmitter();
    socket.readyState = 1;
    socket.close = t.mock.fn();
    connect(socket, { headers: { origin: env.frontendOrigin }, auth: { user: { role: 'STUDENT' } } });
    await socket.listeners('message')[0](payload, binary);
    assert.equal(socket.close.mock.calls[0].arguments[0], 1008);
  }
  await assert.rejects(authorize({ headers: { origin: env.frontendOrigin }, auth: null }), { statusCode: 403 });
  await assert.rejects(authorize({ headers: {}, auth: { user: {} } }), { statusCode: 403 });
});

test('question bank exam labels are rendered as plain text', () => {
  const common = readFileSync(new URL('../../js/shared/portal-format.js', import.meta.url), 'utf8');
  const list = readFileSync(new URL('../../js/admin/question-bank/list.js', import.meta.url), 'utf8');
  const field = {};
  const name = 'Profit < cost & tax';
  runInNewContext(common + '\n' + list + '\npopulateExamDropdowns()', {
    getExams: () => [{ id: 'exam', title: name }],
    document: { getElementById: id => id === 'gradeExamSelect' ? field : null }
  });
  assert.equal(field.innerHTML, '<option value="exam">Profit &lt; cost &amp; tax</option>');
});

test('audit and profile responses expose only their documented account fields', () => {
  const row = { id: 'fixture', role: 'STUDENT', mfaEnabled: true, mfaSecret: 'dummy', passwordHash: 'dummy' };
  assert.deepEqual(auditSnapshot('User', row), { id: 'fixture', role: 'STUDENT' });
  assert.equal(publicUser(row).mfaEnabled, true);
  for (const key of ['passwordHash', 'mfaSecret']) assert.ok(!(key in publicUser(row)));
  assert.equal(auditSnapshot('BrandSetting', { webhooks: ['fixture'] }).webhooks, '[REDACTED]');
  assert.deepEqual(auditSnapshot('Fixture', { csrf: 'placeholder', mfaCode: 'placeholder' }), {
    csrf: '[REDACTED]', mfaCode: '[REDACTED]'
  });
});

test('audit date ranges page within the teacher scope', async t => {
  let list;
  await registerAuditRoutes({ get(path, options, handler) { list = handler; } });
  const from = '2026-12-10T18:15:00.000Z';
  const before = '2026-12-11T18:15:00.000Z';
  const request = {
    auth: { user: { id: 'teacher', role: 'TEACHER' } },
    query: { from, before, cursor: 'previous-entry', actorId: 'someone-else', limit: '1' }
  };
  mockQuery(t, prisma.auditLog, 'findMany', async args => {
    assert.deepEqual(args.where, { actorId: 'teacher', createdAt: { gte: new Date(from), lt: new Date(before) } });
    assert.deepEqual(args.orderBy, [{ createdAt: 'desc' }, { id: 'desc' }]);
    assert.deepEqual(args.cursor, { id: 'previous-entry' });
    assert.equal(args.skip, 1);
    assert.equal(args.take, 2);
    return [{ id: 'entry' }, { id: 'lookahead' }];
  });
  const result = await list(request);
  assert.deepEqual(result.logs.map(entry => entry.id), ['entry']);
  assert.equal(result.nextCursor, 'entry');
  await assert.rejects(list({ ...request, query: { from: before, before: from } }), /Validation failed/);
});

test('branding serves presentation fields independently of integration configuration', async t => {
  let read;
  mockQuery(t, prisma.brandSetting, 'findUnique', async () => ({ settings: { instituteName: 'Test School', webhooks: [{}] } }));
  await registerBrandingRoutes({ get(path, fn) { read = fn; }, patch() {} });
  const { branding } = await read();
  assert.equal(branding.instituteName, 'Test School');
  assert.ok(!('webhooks' in branding));
});

test('proctor delivery checks current staff sessions against the event owner', async t => {
  let connect;
  const app = { get(path, options, fn) { connect = fn; }, websocketServer: { clients: new Set() } };
  await registerProctorSocket(app);
  const received = [];
  for (const role of ['STUDENT','TEACHER','ADMIN']) {
    const socket = Object.assign(new EventEmitter(), { readyState: 1, send() { received.push(role); } });
    connect(socket, { headers: { origin: env.frontendOrigins[0] }, auth: { user: { role }, session: { id: role } } });
    app.websocketServer.clients.add(socket);
  }
  mockQuery(t, prisma.session, 'findMany', async ({ where }) => {
    assert.deepEqual(where.id.in, ['TEACHER','ADMIN']);
    assert.equal(where.revokedAt, null);
    assert.deepEqual(where.user.OR[1], { role: 'TEACHER', id: 'owner' });
    return [{ id: 'ADMIN' }];
  });
  await publishProctorEvent(app, 'owner', { event: 'fixture' });
  assert.deepEqual(received, ['ADMIN']);
});

test('a revocation notification reaches only sockets for the affected student', async () => {
  let connect;
  const app = { get(_path, _options, handler) { connect = handler; }, websocketServer: { clients: new Set() } };
  await registerProctorSocket(app);
  const delivered = [];
  for (const [id, role] of [['target', 'STUDENT'], ['other', 'STUDENT'], ['staff', 'TEACHER']]) {
    const socket = Object.assign(new EventEmitter(), {
      readyState: 1, bufferedAmount: 0, send(body) { delivered.push({ id, ...JSON.parse(body) }); }
    });
    app.websocketServer.clients.add(socket);
    connect(socket, { auth: { user: { id, role }, session: { id } } });
  }
  publishEnrollmentRevocation(app, 'target', 'folder');
  assert.deepEqual(delivered, [{ id: 'target', event: 'enrollment:revoked', groupId: 'folder' }]);
});

test('email changes bind mailbox proof to the session and destination before updating the profile', async t => {
  let code;
  await mockVerificationMail(t, async message => {
    assert.equal(message.to, 'new@gmail.com');
    code = message.text.match(/\b[a-f0-9]{32}\b/)[0];
  });
  let save, pending;
  const user = { id: 'u', role: 'STUDENT', email: 'old@gmail.com' };
  mockQuery(t, prisma.user, 'update', async ({ data, where }) => {
    if (!data.email) { pending = data.emailChangeHash; return user; }
    assert.equal(where.email, user.email);
    if (where.emailChangeHash !== pending) throw Object.assign(new Error(), { code: 'P2025' });
    assert.ok(where.emailChangeExpiresAt.gt instanceof Date);
    assert.equal(data.emailChangeHash, null);
    return { ...user, email: data.email };
  });
  mockQuery(t, prisma.auditLog, 'create', async () => ({}));
  await registerProfileRoutes({ get() {}, post() {}, patch(path, options, fn) { save = fn; } });
  const request = { body: { name: 'Fixture', email: 'new@gmail.com' }, auth: { user, session: { id: 'session' } } };
  assert.deepEqual(await save(request), { verificationRequired: true });
  request.body.emailCode = code;
  await assert.rejects(save({ ...request, body: { ...request.body, email: 'different@gmail.com' } }));
  await assert.rejects(save({ ...request, auth: { user, session: { id: 'other' } } }));
  assert.equal((await save(request)).user.email, 'new@gmail.com');
});

test('public teacher signup appears in the approval queue only after Gmail verification', async t => {
  const { registerAuthRoutes } = await import('../src/routes/authRoutes.js');
  const handlers = {};
  await registerAuthRoutes({ get() {}, post(path, options, fn) { handlers[path] = fn; } }, { prefix: '/auth' });
  let code;
  await mockVerificationMail(t, async message => { code = message.text.match(/\b\d{6}\b/)[0]; });
  const create = t.mock.fn(async ({ data }) => {
    assert.equal(data.role, 'TEACHER');
    assert.equal(data.status, 'PENDING');
    assert.ok(data.emailVerifiedAt instanceof Date);
    return { ...data, id: 'new-teacher' };
  });
  mockQuery(t, prisma.user, 'findUnique', async () => null);
  mockQuery(t, prisma, '$transaction', async callback => callback({
    user: { findUnique: async () => null, create }, auditLog: { create: async () => ({}) }
  }));
  const email = 'newteacher@gmail.com';
  const result = await handlers['/auth/register']({ body: {
    role: 'TEACHER', name: 'New Teacher', email, password: 'Teacher-Signup-42!'
  } });
  assert.equal(result.emailVerificationRequired, true);
  assert.equal(create.mock.callCount(), 0);
  const verified = await handlers['/auth/verify-email']({ body: { email, code, verificationId: result.verificationId } });
  assert.equal(verified.pending, true);
  assert.equal(verified.user, undefined);
  assert.equal(create.mock.callCount(), 1);
});

test('student review waits for a timed exam to end and stays available for practice exams', async t => {
  const { registerReviewRoutes } = await import('../src/exam/reviewRoutes.js');
  let review;
  await registerReviewRoutes({ get(path, options, fn) { review = fn; }, patch() {} }, { prefix: '/api' });
  const exam = { id: 'q', reviewEnabled: true, timerEnabled: true, endAt: new Date(Date.now() + 60000) };
  mockQuery(t, prisma.exam, 'findUnique', async () => exam);
  mockQuery(t, prisma.examAttempt, 'findMany', async () => []);
  mockQuery(t, prisma.examAttempt, 'findUnique', async () => ({ status: 'SUBMITTED' }));
  mockQuery(t, prisma.question, 'findMany', async () => []);
  const request = { auth: { user: { id: 's', role: 'STUDENT' } }, params: { examId: exam.id } };
  await assert.rejects(review(request), /exam closes/);
  exam.endAt = new Date(0);
  assert.equal((await review(request)).exam.id, exam.id);
  exam.timerEnabled = false;
  exam.endAt = new Date(Date.now() + 60000);
  assert.equal((await review(request)).exam.id, exam.id);
});

test('an attempt that finishes during resume stays locked', async t => {
  const { registerAttemptRoutes } = await import('../src/exam/attemptRoutes.js');
  let resume;
  await registerAttemptRoutes({ get() {}, patch() {}, post(path, options, fn) {
    if (path === '/api/exams/:examId/start') resume = fn;
  } }, { prefix: '/api' });
  mockQuery(t, prisma.exam, 'findUnique', async () => ({
    id: 'e', status: 'PUBLISHED', timerEnabled: true, startAt: new Date(0),
    endAt: new Date(Date.now() + 60000)
  }));
  mockQuery(t, prisma.question, 'findMany', async () => [{ id: 'q' }]);
  mockQuery(t, prisma, '$queryRaw', async () => []);
  mockQuery(t, prisma.examAttempt, 'findUnique', async () => ({
    id: 'a', status: 'IN_PROGRESS', serverEndAt: new Date(Date.now() + 60000)
  }));
  mockQuery(t, prisma.examAttempt, 'update', async ({ where }) => {
    assert.deepEqual(where.status.in, ['STARTED', 'IN_PROGRESS']);
    assert.ok(where.serverEndAt.gt instanceof Date);
    throw Object.assign(new Error(), { code: 'P2025' });
  });
  await assert.rejects(resume({ auth: { user: { id: 's', role: 'STUDENT' } }, params: { examId: 'e' } }), /Attempt is locked/);
});

test('a concurrent start can resume the attempt created by the other request', async t => {
  const { registerAttemptRoutes } = await import('../src/exam/attemptRoutes.js');
  let start;
  await registerAttemptRoutes({ get() {}, patch() {}, post(path, options, handler) {
    if (path === '/api/exams/:examId/start') start = handler;
  } }, { prefix: '/api' });
  const serverEndAt = new Date(Date.now() + 60000);
  const attempt = { id: 'a', status: 'IN_PROGRESS', serverEndAt, answers: [{ questionId: 'q', selected: ['1'] }] };
  mockQuery(t, prisma.exam, 'findUnique', async () => ({
    id: 'resume', status: 'PUBLISHED', timerEnabled: true, startAt: new Date(0),
    endAt: serverEndAt
  }));
  mockQuery(t, prisma.question, 'findMany', async () => [{ id: 'q' }]);
  mockQuery(t, prisma, '$queryRaw', async () => []);
  mockQuery(t, prisma.examAttempt, 'findUnique', async () => attempt);
  mockQuery(t, prisma.examAttempt, 'update', async ({ where }) => {
    assert.equal(where.id, attempt.id);
    return attempt;
  });
  mockQuery(t, prisma.auditLog, 'create', async () => {});
  const reply = { type() { return this; }, send: JSON.parse };
  const result = await start({ auth: { user: { id: 's', role: 'STUDENT' } }, params: { examId: 'resume' } }, reply);
  assert.equal(result.attempt.id, attempt.id);
  assert.deepEqual(result.attempt.answers, attempt.answers);
});

test('concurrent paper loads share one sanitized result and invalidation reloads it', async t => {
  const { loadStudentPaper, invalidateStudentPaper } = await import('../src/exam/studentPaper.js');
  const exam = { id: 'cached-exam', title: 'Cache fixture' };
  t.after(() => invalidateStudentPaper(exam.id));
  let reads = 0;
  mockQuery(t, prisma.question, 'findMany', async () => [{
    id: 'question', type: 'SINGLE', text: `Version ${++reads}`, correctKeys: ['A'],
    remark: 'Private explanation', remarkVideoUrl: 'Private video',
    options: { A: 'Choice A', correctKeys: ['A'], correctOption: 'A', explanation: 'Private explanation' }
  }]);

  const load = loadStudentPaper(exam);
  assert.equal(loadStudentPaper(exam), load);
  const first = await load;
  assert.equal(await loadStudentPaper(exam), first);
  assert.equal(reads, 1);
  assert.doesNotMatch(first.responseTail.toString(), /correctKeys|correctOption|Private explanation|Private video/);
  invalidateStudentPaper(exam.id);
  assert.match((await loadStudentPaper(exam)).responseTail.toString(), /Version 2/);
});

test('exam access changes require an owned folder and confirmation', async t => {
  const { registerExamRoutes } = await import('../src/exam/examRoutes.js');
  let update;
  await registerExamRoutes({ get() {}, post() {}, delete() {}, patch(path, options, fn) { update = fn; } }, { prefix: '/exams' });
  const startAt = new Date();
  const endAt = new Date(startAt.getTime() + 3600000);
  mockQuery(t, prisma.exam, 'findUnique', async () => ({
    id: 'e', createdById: 'teacher', groupId: null, folderId: null, startAt, endAt, timerEnabled: false, totalMarks: 100, passMarks: 40
  }));
  mockQuery(t, prisma.examFolder, 'findUnique', async ({ where }) => ({
    id: where.id, accessGroupId: 'g', createdById: where.id === 'owned' ? 'teacher' : 'other-teacher'
  }));
  mockQuery(t, prisma.exam, 'update', () => { assert.fail('Unconfirmed exam was updated'); });
  const request = { auth: { user: { id: 'teacher', role: 'TEACHER' } }, params: { id: 'e' } };
  await assert.rejects(update({ ...request, body: { groupId: 'g' } }), /through its folder/);
  await assert.rejects(update({ ...request, body: { folderId: 'other', confirmAccessChange: true } }), /folder is unavailable/);
  await assert.rejects(update({ ...request, body: { folderId: 'owned' } }), /Confirm the change/);
});

test('branding keeps public reads available, restricts footer destinations and protects writes', async t => {
  const { csrfTokenForSession, validateCsrf } = await import('../src/middleware/csrf.js');
  let read, save, storedUrl = 'mailto:school@example.com';
  mockQuery(t, prisma.brandSetting, 'findUnique', async () => ({ settings: { login: { footerLinkUrl: storedUrl } } }));
  mockQuery(t, prisma, '$executeRaw', async () => 1);
  mockQuery(t, prisma.auditLog, 'create', async () => ({}));
  await registerBrandingRoutes({ get(path, fn) { read = fn; }, patch(path, options, fn) { save = fn; } });
  assert.equal((await read()).branding.login.footerLinkUrl, '');
  storedUrl = 'https://example.com/school';
  assert.equal((await read()).branding.login.footerLinkUrl, storedUrl);
  const auth = { user: { id: 'staff', role: 'ADMIN' } };
  await assert.rejects(save({ auth, body: { login: { footerLinkUrl: 'mailto:school@example.com' } } }));
  const updated = await save({ auth, body: {
    login: { footerLinkUrl: 'https://example.com/news' }, proctor: { maxViolations: 20 }
  } });
  assert.equal(updated.branding.login.footerLinkUrl, 'https://example.com/news');
  assert.equal(updated.branding.proctor.maxViolations, env.proctorMaxViolations);
  const request = { method: 'PATCH', url: '/api/branding', headers: {}, cookies: { [env.sessionCookieName]: 'fixture-session' } };
  await assert.rejects(validateCsrf(request), /Invalid CSRF token/);
  await validateCsrf({ ...request, headers: { 'x-csrf-token': csrfTokenForSession('fixture-session') } });
  await validateCsrf({ method: 'GET', url: '/api/branding', headers: {} });
});

test('automatic enrollment only activates pending rows and preserves staff decisions', async t => {
  const { registerGroupRoutes } = await import('../src/routes/groupRoutes.js');
  const handlers = {};
  await registerGroupRoutes({
    get() {}, patch() {}, delete() {},
    post(path, options, handler) { handlers[path] = handler; },
    put(path, options, handler) { handlers[path] = handler; }
  }, { prefix: '/api/folder-access' });
  const email = 'fixture@gmail.com';
  const group = { id: 'g', accessMode: 'INVITE_ONLY', createdById: 'teacher', folder: { id: 'f', name: 'Accounting' }, allowedStudents: [{ email }] };
  mockQuery(t, prisma.examGroup, 'findUnique', async () => group);
  mockQuery(t, prisma.groupEnrollment, 'upsert', async ({ update }) => {
    assert.equal(update.status, undefined, 'Enrollment updates require a current-status predicate');
  });
  mockQuery(t, prisma.auditLog, 'create', async () => ({}));
  let storedStatus;
  const transitions = [];
  const tx = {
    $queryRaw: async (sql) => {
      assert.match(sql.join(''), /FOR (SHARE|UPDATE)/);
      return [group];
    },
    examGroup: { findUnique: async () => group },
    groupAllowedStudent: {
      findMany: async () => [], deleteMany() {}, createMany() {},
      updateMany: async ({ where }) => ({ count: Number(where.OR[1].claimedUserId === 'student') })
    },
    user: { findMany: async () => [{ id: 'student', email }] },
    examAttempt: { updateMany: async () => ({ count: 0 }) },
    groupEnrollment: {
      findMany: async () => [{ id: 'stale', user: { id: 'former', email: 'former@gmail.com' } }],
      createMany: async ({ data, skipDuplicates }) => {
        assert.equal(skipDuplicates, true);
        if (storedStatus) return { count: 0 };
        storedStatus = data[0].status;
        return { count: 1 };
      },
      updateMany: async ({ where, data }) => {
        if (data.status === 'REVOKED') {
          assert.deepEqual(where.status, { not: 'REVOKED' });
          return;
        }
        assert.equal(where.status, 'PENDING');
        transitions.push(data.status);
        if (storedStatus === where.status) storedStatus = data.status;
      },
      findUniqueOrThrow: async () => ({ status: storedStatus })
    }
  };
  mockQuery(t, prisma, '$transaction', async callback => callback(tx));
  const join = handlers['/api/folder-access/join'];
  const request = { body: { accessCode: 'CLASS-1' }, auth: { user: { id: 'student', role: 'STUDENT', email } } };
  for (const [mode, expected] of [['INVITE_ONLY', 'ACTIVE'], ['ALLOWLIST_CODE', 'ACTIVE'], ['APPROVAL_REQUIRED', 'PENDING']]) {
    group.accessMode = mode;
    storedStatus = undefined;
    assert.equal((await join(request)).enrollment.status, expected);
  }
  group.accessMode = 'INVITE_ONLY';
  assert.equal((await join(request)).enrollment.status, 'ACTIVE');
  assert.deepEqual(transitions, ['ACTIVE']);
  storedStatus = 'REVOKED';
  await handlers['/api/folder-access/:id/allowed-students']({
    body: { students: [{ email }] }, params: { id: group.id }, auth: { user: { id: 'teacher', role: 'TEACHER' } }
  });
  assert.deepEqual(transitions, ['ACTIVE', 'ACTIVE']);
  assert.equal(storedStatus, 'REVOKED');
  group.accessMode = 'INVITE_ONLY';
  await assert.rejects(join({ ...request, auth: { user: { ...request.auth.user, id: 'other' } } }), /belongs to another account/);
  group.accessMode = 'CODE';
  group.allowedStudents = [];
  storedStatus = undefined;
  assert.equal((await join(request)).enrollment.status, 'ACTIVE');
  group.accessMode = 'ALLOWLIST_CODE';
  await assert.rejects(join(request), /not on the allowed student list/);
});

test('expiration combines an exam owner scope with the timed exam filter', async t => {
  const { autoSubmitExpiredAttempts } = await import('../src/exam/attemptService.js');
  const scope = { exam: { is: { createdById: 'teacher' } } };
  const now = new Date();
  mockQuery(t, prisma.examAttempt, 'findMany', async ({ where }) => {
    assert.deepEqual(where.AND, [scope, {
      status: { in: ['STARTED', 'IN_PROGRESS'] },
      serverEndAt: { lte: now },
      exam: { is: { timerEnabled: true } }
    }]);
    return [];
  });
  assert.deepEqual(await autoSubmitExpiredAttempts(scope, now), []);
});

test('MFA replacement uses fresh proof and consumes a session-bound enrollment once', async t => {
  const { createHmac } = await import('node:crypto');
  const { base32Decode, generateTotpSecret } = await import('../src/utils/totp.js');
  const { hashPassword } = await import('../src/utils/security.js');
  const { registerAuthRoutes } = await import('../src/routes/authRoutes.js');
  const handlers = {};
  await registerAuthRoutes({ get() {}, post(path, options, handler) { handlers[path] = handler; } }, { prefix: '/auth' });

  const codeFor = secret => {
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
    const hash = createHmac('sha1', base32Decode(secret)).update(counter).digest();
    return String((hash.readUInt32BE(hash.at(-1) & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
  };
  const password = 'Fixture-Password42!';
  const user = {
    id: 'staff', email: 'staff@gmail.com', status: 'ACTIVE',
    passwordHash: await hashPassword(password), mfaSecret: generateTotpSecret(), mfaEnabled: true
  };
  const auth = { user, session: { id: 'mfa-session' } };
  mockQuery(t, prisma.user, 'findUnique', async () => user);
  mockQuery(t, prisma.user, 'update', async () => assert.fail('Factor changes must use a conditional update'));
  let writes = 0;
  mockQuery(t, prisma.user, 'updateMany', async ({ where, data }) => {
    assert.equal(where.passwordHash, user.passwordHash);
    assert.equal(where.mfaSecret, user.mfaSecret);
    assert.equal(where.sessions.some.id, auth.session.id);
    assert.equal(data.mfaEnabled, true);
    assert.match(data.mfaSecret, /^v1:/);
    writes++;
    return { count: 1 };
  });
  mockQuery(t, prisma.auditLog, 'create', async () => ({}));

  const setup = handlers['/auth/mfa/setup'];
  const verify = handlers['/auth/mfa/verify'];
  const pending = await setup({ auth, body: { password, mfaCode: codeFor(user.mfaSecret) } });
  const request = { auth, body: { code: codeFor(pending.secret) } };
  mockQuery(t, prisma, '$transaction', async operation => operation(prisma));
  mockQuery(t, prisma.session, 'updateMany', async () => ({}));
  mockQuery(t, prisma.session, 'create', async () => ({}));
  request.headers = {};
  const reply = { setCookie() {} };
  const results = await Promise.allSettled([verify(request, reply), verify(request, reply)]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(writes, 1);
  await assert.rejects(verify(request), /setup expired/);
  await assert.rejects(setup({ auth, body: { password } }), /current MFA/);
  const next = await setup({ auth, body: { password, mfaCode: codeFor(user.mfaSecret) } });
  await assert.rejects(verify({ auth: { ...auth, session: { id: 'different-session' } }, body: { code: codeFor(next.secret) } }), /setup expired/);
  assert.equal(writes, 1);
});

test('MFA sign-in issues one session per authenticator code', async t => {
  const { hashPassword } = await import('../src/utils/security.js');
  // RFC 6238 SHA-1 fixture at 59 seconds, using the final six digits.
  t.mock.method(Date, 'now', () => 59_000);
  const email = 'mfa-login-fixture@gmail.com';
  const password = 'Fixture-Password42!';
  const passwordHash = await hashPassword(password);
  mockQuery(t, prisma.user, 'findUnique', async () => ({
    id: 'mfa-login-fixture', email, role: 'TEACHER', status: 'ACTIVE',
    passwordHash, mfaEnabled: true,
    mfaSecret: 'GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ'
  }));
  mockQuery(t, prisma, '$transaction', async operation => operation(prisma));
  mockQuery(t, prisma.user, 'updateMany', async ({ where }) => {
    assert.equal(where.passwordHash, passwordHash);
    assert.equal(where.status, 'ACTIVE');
    return { count: 1 };
  });
  mockQuery(t, prisma.auditLog, 'create', async () => ({}));
  const create = t.mock.fn(async () => ({}));
  mockQuery(t, prisma.session, 'create', create);
  const app = await buildApp();
  t.after(() => app.close());
  const signIn = () => app.inject({ method: 'POST', url: '/api/auth/login', payload: { email, password, mfaCode: '287082' } });
  const replies = await Promise.all([signIn(), signIn()]);
  assert.deepEqual(replies.map(reply => reply.statusCode).sort(), [200, 403]);
  assert.equal(create.mock.callCount(), 1);
});

test('raster image inputs require a non-empty base64 payload', async () => {
  const { isRasterImageDataUrl } = await import('../src/utils/validation.js');
  assert.ok(isRasterImageDataUrl('data:image/png;base64,YQ=='));
  assert.ok(isRasterImageDataUrl('data:image/webp;base64,YWI'));
  assert.equal(isRasterImageDataUrl('data:image/png;base64,'), false);
  assert.equal(isRasterImageDataUrl('data:image/png;base64,YQ='), false);
  assert.equal(isRasterImageDataUrl('data:image/png;base64,not-base64'), false);
  assert.equal(isRasterImageDataUrl('data:image/svg+xml;base64,YQ=='), false);
});

test('image decoding accepts different dimensions and rejects corrupt or mislabeled bytes', async () => {
  const { verifyRasterImage } = await import('../src/utils/validation.js');
  const { default: sharp } = await import('sharp');
  for (const width of [25, 1500]) {
    const image = await sharp({ create: { width, height: 50, channels: 3, background: '#ffffff' } }).png().toBuffer();
    await verifyRasterImage(`data:image/png;base64,${image.toString('base64')}`);
    await assert.rejects(verifyRasterImage(`data:image/jpeg;base64,${image.toString('base64')}`), /could not be decoded/);
  }
  await assert.rejects(verifyRasterImage('data:image/png;base64,YQ=='), /could not be decoded/);
});

test('webhooks authenticate a fixture payload and reject invalid signature shape before querying settings', async t => {
  const { createHmac } = await import('node:crypto');
  const { registerWebhookRoutes } = await import('../src/routes/webhookRoutes.js');
  let receive, reads = 0;
  await registerWebhookRoutes({ get() {}, delete() {}, post(path, options, handler) {
    if (path === '/api/webhooks/incoming') receive = handler || options;
  } });
  const key = 'fixture-signing-key';
  const event = 'exam.published';
  const body = { event, timestamp: new Date().toISOString(), deliveryId: '32b512ae-1084-4ea1-a6ed-542d6439703b', data: { fixture: true } };
  const signature = createHmac('sha256', key).update(JSON.stringify(body)).digest('hex');
  mockQuery(t, prisma.brandSetting, 'findUnique', async () => {
    reads++;
    return { settings: { webhooks: [{ id: 'fixture', enabled: true, events: [event], secret: key }] } };
  });
  const deliveryIds = new Set();
  mockQuery(t, prisma.auditLog, 'createMany', async ({ data, skipDuplicates }) => {
    assert.equal(skipDuplicates, true);
    deliveryIds.add(data[0].id);
  });
  const request = { body, headers: { 'x-webhook-event': event, 'x-webhook-signature': 'sha256=' + signature } };
  assert.deepEqual(await receive(request), { ok: true });
  assert.deepEqual(await receive(request), { ok: true });
  assert.equal(deliveryIds.size, 1);
  assert.equal(reads, 2);
  await assert.rejects(receive({ ...request, headers: { ...request.headers, 'x-webhook-event': 'exam.created' } }), /Invalid or expired/);
  await assert.rejects(receive({ ...request, headers: { 'x-webhook-event': event } }), error => error.statusCode === 403);
  assert.equal(reads, 2);
});

test('account deletion enforces staff ownership and protects the last active super-admin', async t => {
  const { registerUserRoutes } = await import('../src/routes/userRoutes.js');
  let remove;
  await registerUserRoutes({ get() {}, post() {}, patch() {}, delete(_path, _options, handler) { remove = handler; } }, { prefix: '/users' });
  const target = { id: 'target', role: 'SUPER_ADMIN', status: 'ACTIVE' };
  const tx = {
    user: { findUnique: async () => target, count: async ({ where }) => {
      assert.equal(where.role, 'SUPER_ADMIN');
      return 0;
    }, delete: async () => assert.fail('Unauthorized account deletion') },
    auditLog: { findFirst: async () => ({ actorId: 'another-admin' }) }
  };
  mockQuery(t, prisma, '$transaction', async operation => operation(tx));
  const request = role => ({ auth: { user: { id: 'actor', role } }, params: { id: target.id } });
  await assert.rejects(remove(request('ADMIN')), /Only a super-admin/);
  await assert.rejects(remove(request('SUPER_ADMIN')), /At least one active super-admin/);
  target.role = 'TEACHER';
  await assert.rejects(remove(request('ADMIN')), /created or approved this teacher/);
});

test('unexpected errors retain a diagnostic code without logging raw details', async () => {
  const { errorHandler } = await import('../src/middleware/errorHandler.js');
  const records = [];
  const request = { id: 'fixture', log: { error: (...entry) => records.push(entry) } };
  let status;
  const reply = { status(value) { status = value; return this; }, send: value => value };
  const error = Object.assign(new Error('Private database diagnostic'), { code: 'P2002' });
  assert.equal(errorHandler(error, request, reply).error.code, 'INTERNAL_SERVER_ERROR');
  assert.equal(status, 500);
  assert.match(JSON.stringify(records), /P2002/);
  assert.doesNotMatch(JSON.stringify(records), /Private database diagnostic/);
});

test('student result history restricts teachers to their own exam attempts and absences', async t => {
  const { registerAttemptRoutes } = await import('../src/exam/attemptRoutes.js');
  let handler;
  await registerAttemptRoutes({
    get(path, options, fn) { if (path.endsWith('/exam-results')) handler = fn; },
    post() {},
    patch() {}
  }, { prefix: '/api' });
  mockQuery(t, prisma.user, 'findFirst', async ({ where }) => {
    assert.deepEqual(where, { id: 'student', role: 'STUDENT' });
    return { id: 'student' };
  });
  mockQuery(t, prisma.examAttempt, 'findMany', async ({ where }) => {
    const scope = where.AND?.[0] || where;
    assert.equal(scope.userId, 'student');
    assert.equal(scope.exam.createdById, 'teacher');
    assert.ok(scope.exam.AND?.[0]?.OR?.some(item => item.visibleAt === null));
    assert.ok(scope.exam.AND?.[1]?.OR?.some(item => item.groupId === null));
    return where.AND ? [] : [{ id: 'attempt', score: 0, status: 'SUBMITTED', submittedAt: '2026-12-10', exam: { id: 'taken' } }];
  });
  mockQuery(t, prisma, '$queryRaw', async (_strings, studentFilter, ownerFilter) => {
    assert.deepEqual(studentFilter.values, ['student']);
    assert.deepEqual(ownerFilter.values, ['teacher']);
    return [{ examId: 'missed', userId: 'student' }];
  });
  mockQuery(t, prisma.exam, 'findMany', async ({ where }) => {
    assert.deepEqual(where.id, { in: ['missed'] });
    assert.equal(where.createdById, 'teacher');
    assert.ok(where.AND?.[0]?.OR?.some(item => item.visibleAt === null));
    assert.ok(where.AND?.[1]?.OR?.some(item => item.groupId === null));
    return [{ id: 'missed', endAt: '2026-12-09' }];
  });
  const { results } = await handler({ params: { studentId: 'student' }, auth: { user: { id: 'teacher', role: 'TEACHER' } } });
  assert.deepEqual(results.map(({ exam, status, score }) => [exam.id, status, score]), [
    ['taken', 'SUBMITTED', 0], ['missed', 'MISSED', undefined]
  ]);
});

test('public signup requires section and roll number only for students', async t => {
  const { registerAuthRoutes } = await import('../src/routes/authRoutes.js');
  const handlers = {};
  await registerAuthRoutes({ get() {}, post(path, options, fn) { handlers[path] = fn; } }, { prefix: '/auth' });
  const register = handlers['/auth/register'];
  const verify = handlers['/auth/verify-email'];
  const resend = handlers['/auth/resend-verification'];
  let code;
  await mockVerificationMail(t, async message => {
    code = message.text.match(/\b\d{6}\b/)[0];
  });
  mockQuery(t, prisma.user, 'findUnique', async () => null);
  mockQuery(t, prisma.studentSection, 'findUnique', async () => ({ id: 'section' }));
  let activated = 0;
  mockQuery(t, prisma, '$transaction', async callback => callback({
    user: {
      findUnique: async () => null,
      create: async ({ data }) => {
        assert.equal(data.status, 'ACTIVE');
        assert.equal(data.email, body.email);
        assert.equal(data.studentProfile.create.rollNumber, '12');
        assert.equal(data.studentProfile.create.studentSectionId, 'section');
        activated++;
        return { ...data, id: 'verified-student' };
      }
    },
    auditLog: { create: async () => ({}) }
  }));
  mockQuery(t, prisma.session, 'create', async () => ({}));
  const body = { role: 'STUDENT', name: 'New Student', email: 'newstudent@gmail.com',
    password: 'Student-Signup-42!', profile: { studentSectionId: 'section' } };
  await assert.rejects(register({ body }), /roll number/i);
  const pending = await register({ body: { ...body, profile: { ...body.profile, rollNumber: '12' } } });
  assert.equal(pending.user, undefined);
  assert.equal(activated, 0);
  const reply = { setCookie() {} };
  const request = { headers: {}, body: { email: body.email, code, verificationId: pending.verificationId } };
  await assert.rejects(verify({ ...request, body: { ...request.body, email: 'other@gmail.com' } }, reply), /Invalid or expired/);
  await assert.rejects(verify({ ...request, body: { ...request.body, verificationId: '0'.repeat(64) } }, reply), /Invalid or expired/);
  const resendRequest = { body: { email: body.email, verificationId: pending.verificationId } };
  assert.equal((await resend(resendRequest)).ok, true);
  const outcomes = await Promise.allSettled([verify({ headers: {}, body: { ...request.body, code } }, reply), verify({ headers: {}, body: { ...request.body, code } }, reply)]);
  assert.equal(outcomes.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(activated, 1);
  await assert.rejects(resend(resendRequest), /expired/);
  const otherEmail = 'expiringstudent@gmail.com';
  const expiring = await register({ body: { ...body, email: otherEmail, profile: { studentSectionId: 'section', rollNumber: '12' } } });
  const afterExpiry = Date.now() + 601_000;
  const clock = t.mock.method(Date, 'now', () => afterExpiry);
  try {
    await assert.rejects(verify({ headers: {}, body: { email: otherEmail, code, verificationId: expiring.verificationId } }, reply), /expired/);
    assert.equal(activated, 1);
  } finally {
    clock.mock.restore();
  }
});

test('editing an administrator rejects a role change before updating the user', async t => {
  const { registerUserRoutes } = await import('../src/routes/userRoutes.js');
  let editUser;
  await registerUserRoutes({
    get() {}, post() {}, delete() {},
    patch(path, options, handler) {
      if (path === '/users/:id') editUser = handler;
    }
  }, { prefix: '/users' });
  mockQuery(t, prisma.user, 'findUnique', async () => ({ id: 'admin', role: 'ADMIN', status: 'ACTIVE' }));
  mockQuery(t, prisma, '$transaction', async operation => operation(prisma));
  mockQuery(t, prisma.user, 'update', async () => assert.fail('Administrator role was modified'));
  for (const role of ['STUDENT', 'TEACHER']) {
    await assert.rejects(editUser({ auth: { user: { role: 'SUPER_ADMIN' } }, params: { id: 'admin' }, body: { role } }), /Administrator roles cannot be changed/);
  }
});

test('staff account filtering and teacher request decisions are scoped by role and status', async t => {
  const { registerUserRoutes } = await import('../src/routes/userRoutes.js');
  const handlers = {};
  const guards = {};
  await registerUserRoutes({
    patch() {}, delete() {},
    get(path, options, handler) { handlers['GET ' + path] = handler; },
    post(path, options, handler) {
      handlers[path] = handler;
      guards[path] = options.preHandler;
    }
  }, { prefix: '/users' });
  mockQuery(t, prisma.user, 'findMany', async ({ where }) => {
    assert.deepEqual(where.role, { in: ['TEACHER', 'ADMIN', 'SUPER_ADMIN'] });
    return [];
  });
  await handlers['GET /users']({ query: { role: 'STAFF' } });

  for (const path of ['/users/:id/approve', '/users/:id/decline']) {
    await assert.rejects(guards[path]({ auth: { user: { role: 'TEACHER' } } }), /Insufficient role/);
    await guards[path]({ auth: { user: { role: 'ADMIN' } } });
  }

  let status = 'PENDING';
  mockQuery(t, prisma.user, 'update', async ({ where, data }) => {
    assert.deepEqual(where, { id: 'pending-teacher', role: 'TEACHER', status: 'PENDING', emailVerifiedAt: { not: null } });
    if (status !== 'PENDING') throw Object.assign(new Error(), { code: 'P2025' });
    status = data.status;
    return { id: where.id, status, role: 'TEACHER' };
  });
  const auditActions = [];
  mockQuery(t, prisma.auditLog, 'create', async ({ data }) => auditActions.push(data.action));
  const request = { params: { id: 'pending-teacher' }, auth: { user: { id: 'admin' } }, headers: {} };
  assert.equal((await handlers['/users/:id/approve'](request)).user.status, 'ACTIVE');
  await assert.rejects(handlers['/users/:id/decline'](request), /no longer pending/);
  status = 'PENDING';
  assert.equal((await handlers['/users/:id/decline'](request)).user.status, 'DISABLED');
  assert.deepEqual(auditActions, ['TEACHER_APPROVED', 'TEACHER_DECLINED']);
});
