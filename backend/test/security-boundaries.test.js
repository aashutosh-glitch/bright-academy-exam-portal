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
