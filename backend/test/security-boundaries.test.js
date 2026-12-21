import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { publicUser } from '../src/utils/publicUser.js';

process.env.SESSION_SECRET = 'test-only-configuration-for-fixture';
process.env.DATABASE_URL = 'postgresql://unused:unused@localhost/unused_test';
process.env.GMAIL_USER = 'fixture@gmail.com';
process.env.GMAIL_APP_PASSWORD = 'fixture';
const { prisma } = await import('../src/db/prisma.js');
const { auditSnapshot } = await import('../src/utils/audit.js');
const { registerBrandingRoutes } = await import('../src/routes/brandingRoutes.js');
const { registerProfileRoutes } = await import('../src/routes/profileRoutes.js');
const { registerProctorSocket, publishProctorEvent } = await import('../src/websocket/proctorSocket.js');
const { env } = await import('../src/config/env.js');

// Prisma delegates expose query methods through a proxy.
function mockQuery(t, delegate, key, implementation) {
  const original = delegate[key];
  delegate[key] = implementation;
  t.after(() => { delegate[key] = original; });
}

test('audit and profile responses expose only their documented account fields', () => {
  const row = { id: 'fixture', role: 'STUDENT', mfaEnabled: true, mfaSecret: 'dummy', passwordHash: 'dummy' };
  assert.deepEqual(auditSnapshot('User', row), { id: 'fixture', role: 'STUDENT' });
  assert.equal(publicUser(row).mfaEnabled, true);
  for (const key of ['passwordHash', 'mfaSecret']) assert.ok(!(key in publicUser(row)));
  assert.equal(auditSnapshot('BrandSetting', { webhooks: ['fixture'] }).webhooks, '[REDACTED]');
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

test('email changes bind mailbox proof to the session and destination before updating the profile', async t => {
  const mail = (await import('nodemailer')).default;
  let code;
  t.mock.method(mail, 'createTransport', () => ({ async sendMail(message) {
    assert.equal(message.to, 'new@gmail.com');
    code = message.text.match(/\b[a-f0-9]{32}\b/)[0];
  } }));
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

test('public teacher signup always creates a pending teacher, including on an empty installation', async t => {
  const { registerAuthRoutes } = await import('../src/routes/authRoutes.js');
  let register;
  await registerAuthRoutes({ get() {}, post(path, options, fn) {
    if (path === '/auth/register') register = fn;
  } }, { prefix: '/auth' });
  const create = async ({ data }) => {
    assert.equal(data.role, 'TEACHER');
    assert.equal(data.status, 'PENDING');
    return { ...data, id: 'new-teacher' };
  };
  mockQuery(t, prisma.user, 'findUnique', async () => null);
  mockQuery(t, prisma.user, 'create', create);
  mockQuery(t, prisma, '$transaction', async callback => callback({
    $queryRaw: async () => [],
    user: { count: async () => 0, create }
  }));
  mockQuery(t, prisma.auditLog, 'create', async () => ({}));
  const result = await register({ body: {
    role: 'TEACHER', name: 'New Teacher', email: 'newteacher@gmail.com', password: 'Teacher-Signup-42!'
  } });
  assert.equal(result.pending, true);
  assert.equal(result.user.role, 'TEACHER');
});

test('student review waits for a timed exam to end and stays available for practice exams', async t => {
  const { registerReviewRoutes } = await import('../src/routes/reviewRoutes.js');
  let review;
  await registerReviewRoutes({ get(path, options, fn) { review = fn; }, patch() {} }, { prefix: '/api' });
  const exam = { id: 'q', reviewEnabled: true, timerEnabled: true, endAt: new Date(Date.now() + 60000), questions: [] };
  mockQuery(t, prisma.exam, 'findUnique', async () => exam);
  mockQuery(t, prisma.examAttempt, 'findMany', async () => []);
  mockQuery(t, prisma.examAttempt, 'findUnique', async () => ({ status: 'SUBMITTED' }));
  const request = { auth: { user: { id: 's', role: 'STUDENT' } }, params: { examId: exam.id } };
  await assert.rejects(review(request), /exam closes/);
  exam.endAt = new Date(0);
  assert.equal((await review(request)).exam.id, exam.id);
  exam.timerEnabled = false;
  exam.endAt = new Date(Date.now() + 60000);
  assert.equal((await review(request)).exam.id, exam.id);
});

test('releasing answers on an open mock submits unfinished papers and closes the mock', async t => {
  const { registerReviewRoutes } = await import('../src/routes/reviewRoutes.js');
  const { registerAttemptRoutes } = await import('../src/routes/attemptRoutes.js');
  const routes = {};
  const app = Object.fromEntries(['get', 'patch', 'post'].map(verb => [verb, (path, options, fn) => { routes[`${verb} ${path}`] = fn; }]));
  await registerReviewRoutes(app, { prefix: '/api' });
  await registerAttemptRoutes(app, { prefix: '/api' });
  const exam = { id: 'mock', createdById: 'teacher', status: 'PUBLISHED', timerEnabled: false, reviewEnabled: false, questions: [{ id: 'q' }] };
  const submitted = [];
  mockQuery(t, prisma.exam, 'findUnique', async () => exam);
  mockQuery(t, prisma.exam, 'update', async ({ data }) => Object.assign(exam, data));
  mockQuery(t, prisma.examAttempt, 'findMany', async () => [{ id: 'still-sitting' }]);
  mockQuery(t, prisma.auditLog, 'create', async () => ({}));
  // finalizeAttempt runs in a transaction; record which attempt it claims.
  mockQuery(t, prisma, '$transaction', async fn => fn({ examAttempt: {
    updateMany: async ({ where }) => { submitted.push(where.id); return { count: 0 }; },
    findUnique: async () => null
  } }));

  const teacher = { auth: { user: { id: 'teacher', role: 'TEACHER' } }, params: { examId: 'mock' }, body: { reviewEnabled: true }, headers: {} };
  assert.equal((await routes['patch /api/exams/:examId/review-settings'](teacher)).endedAttempts, 1);
  assert.deepEqual(submitted, ['still-sitting']);

  const student = { auth: { user: { id: 's', role: 'STUDENT' } }, params: { examId: 'mock', attemptId: 'late' }, headers: {},
    body: { answers: [{ questionId: 'q', selected: ['A'] }] } };
  await assert.rejects(routes['post /api/exams/:examId/start'](student), /answers have been released/);

  // A paper that slipped in just before the release cannot save more answers; it is submitted instead.
  mockQuery(t, prisma.examAttempt, 'findUnique', async () => ({
    id: 'late', userId: 's', status: 'IN_PROGRESS', exam: { timerEnabled: false, reviewEnabled: true, questions: [] }
  }));
  await assert.rejects(routes['patch /api/attempts/:attemptId/answers'](student), /answers have been released/);
  assert.deepEqual(submitted, ['still-sitting', 'late']);
});

test('an attempt that finishes during resume stays locked', async t => {
  const { registerAttemptRoutes } = await import('../src/routes/attemptRoutes.js');
  let resume;
  await registerAttemptRoutes({ get() {}, patch() {}, post(path, options, fn) {
    if (path === '/api/exams/:examId/start') resume = fn;
  } }, { prefix: '/api' });
  mockQuery(t, prisma.exam, 'findUnique', async () => ({
    id: 'e', status: 'PUBLISHED', timerEnabled: true, startAt: new Date(0),
    endAt: new Date(Date.now() + 60000), questions: [{ id: 'q' }]
  }));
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

test('exam edits require permission to assign an access group', async t => {
  const { registerExamRoutes } = await import('../src/routes/examRoutes.js');
  let update;
  await registerExamRoutes({ get() {}, post() {}, put() {}, delete() {}, patch(path, options, fn) { if (path === '/exams/:id') update = fn; } }, { prefix: '/exams' });
  const startAt = new Date();
  const endAt = new Date(startAt.getTime() + 3600000);
  mockQuery(t, prisma.exam, 'findUnique', async () => ({
    id: 'e', createdById: 'teacher', startAt, endAt, timerEnabled: false, totalMarks: 100, passMarks: 40
  }));
  mockQuery(t, prisma.examGroup, 'findUnique', async () => ({ id: 'g', createdById: 'other-teacher' }));
  mockQuery(t, prisma.exam, 'update', () => { assert.fail('Unauthorized exam was updated'); });
  await assert.rejects(update({
    auth: { user: { id: 'teacher', role: 'TEACHER' } }, params: { id: 'e' }, body: { groupId: 'g' }
  }), /Insufficient permissions/);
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
  assert.equal((await save({ auth, body: { login: { footerLinkUrl: 'https://example.com/news' } } })).branding.login.footerLinkUrl, 'https://example.com/news');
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
  }, { prefix: '/api/groups' });
  const email = 'fixture@gmail.com';
  const group = { id: 'g', accessMode: 'INVITE_ONLY', createdById: 'teacher', allowedStudents: [{ email }] };
  mockQuery(t, prisma.examGroup, 'findUnique', async () => group);
  mockQuery(t, prisma.groupEnrollment, 'upsert', async ({ update }) => {
    assert.equal(update.status, undefined, 'Enrollment updates require a current-status predicate');
  });
  mockQuery(t, prisma.auditLog, 'create', async () => ({}));
  let storedStatus;
  const transitions = [];
  const tx = {
    groupAllowedStudent: { deleteMany() {}, createMany() {} },
    user: { findMany: async () => [{ id: 'student' }] },
    groupEnrollment: {
      findMany: async () => [{ id: 'stale', user: { email: 'former@gmail.com' } }],
      deleteMany: async ({ where }) => assert.deepEqual(where.status, { not: 'REVOKED' }),
      createMany: async ({ data, skipDuplicates }) => {
        assert.equal(skipDuplicates, true);
        if (storedStatus) return { count: 0 };
        storedStatus = data[0].status;
        return { count: 1 };
      },
      updateMany: async ({ where, data }) => {
        assert.equal(where.status, 'PENDING');
        transitions.push(data.status);
        if (storedStatus === where.status) storedStatus = data.status;
      },
      findUniqueOrThrow: async () => ({ status: storedStatus })
    }
  };
  mockQuery(t, prisma, '$transaction', async callback => callback(tx));
  const join = handlers['/api/groups/join'];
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
  await handlers['/api/groups/:id/allowed-students']({
    body: { students: [{ email }] }, params: { id: group.id }, auth: { user: { id: 'teacher', role: 'TEACHER' } }
  });
  assert.deepEqual(transitions, ['ACTIVE', 'ACTIVE']);
  assert.equal(storedStatus, 'REVOKED');
});

test('expiration combines an exam owner scope with the timed exam filter', async t => {
  const { autoSubmitExpiredAttempts } = await import('../src/services/attemptService.js');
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
    writes++;
    return { count: 1 };
  });
  mockQuery(t, prisma.auditLog, 'create', async () => ({}));

  const setup = handlers['/auth/mfa/setup'];
  const verify = handlers['/auth/mfa/verify'];
  const pending = await setup({ auth, body: { password, mfaCode: codeFor(user.mfaSecret) } });
  const request = { auth, body: { code: codeFor(pending.secret) } };
  const results = await Promise.allSettled([verify(request), verify(request)]);
  assert.equal(results.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal(writes, 1);
  await assert.rejects(verify(request), /setup expired/);
  await assert.rejects(setup({ auth, body: { password } }), /current MFA/);
  const next = await setup({ auth, body: { password, mfaCode: codeFor(user.mfaSecret) } });
  await assert.rejects(verify({ auth: { ...auth, session: { id: 'different-session' } }, body: { code: codeFor(next.secret) } }), /setup expired/);
  assert.equal(writes, 1);
});

test('webhooks authenticate a fixture payload and reject invalid signature shape before querying settings', async t => {
  const { createHmac } = await import('node:crypto');
  const { registerWebhookRoutes } = await import('../src/routes/webhookRoutes.js');
  let receive, reads = 0;
  await registerWebhookRoutes({ get() {}, delete() {}, post(path, options, handler) {
    if (path === '/api/webhooks/incoming') receive = handler || options;
  } });
  const body = { fixture: true };
  const key = 'fixture-signing-key';
  const event = 'exam.published';
  const signature = createHmac('sha256', key).update(JSON.stringify(body)).digest('hex');
  mockQuery(t, prisma.brandSetting, 'findUnique', async () => {
    reads++;
    return { settings: { webhooks: [{ id: 'fixture', enabled: true, events: [event], secret: key }] } };
  });
  mockQuery(t, prisma.auditLog, 'create', async () => ({}));
  const request = { body, headers: { 'x-webhook-event': event, 'x-webhook-signature': 'sha256=' + signature } };
  assert.deepEqual(await receive(request), { ok: true });
  assert.equal(reads, 1);
  await assert.rejects(receive({ ...request, headers: { 'x-webhook-event': event } }), error => error.statusCode === 403);
  assert.equal(reads, 1);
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
