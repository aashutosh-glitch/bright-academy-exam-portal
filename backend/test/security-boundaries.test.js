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
  await registerExamRoutes({ get() {}, post() {}, delete() {}, patch(path, options, fn) { update = fn; } }, { prefix: '/exams' });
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
