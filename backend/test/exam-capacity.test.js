import assert from 'node:assert/strict';
import test from 'node:test';
import { Prisma } from '@prisma/client';

process.env.NODE_ENV = 'test';
process.env.SESSION_SECRET = 'capacity-fixture-secret-for-tests';
process.env.DATABASE_URL = 'postgresql://unused:unused@localhost/unused_test';
process.env.TRUSTED_PROXIES = '127.0.0.1';
process.env.MAX_LOGIN_ATTEMPTS_PER_15_MIN = '2';
process.env.PROCTOR_HEARTBEAT_RATE_LIMIT_PER_MINUTE = '1';

const { buildApp } = await import('../src/app.js');
const { prisma } = await import('../src/db/prisma.js');
const { redis } = await import('../src/db/redis.js');
const { env } = await import('../src/config/env.js');
const { csrfTokenForSession } = await import('../src/middleware/csrf.js');
const { sha256 } = await import('../src/utils/security.js');

function mockQuery(t, delegate, method, mock) {
  const original = delegate[method];
  delegate[method] = mock;
  t.after(() => { delegate[method] = original; });
}

test('students on one address have independent authenticated limits and Redis-only heartbeats', async t => {
  const app = await buildApp();
  t.after(() => app.close());
  const tokens = ['first', 'second'];
  mockQuery(t, prisma.session, 'findUnique', async ({ where: { tokenHash } }) => {
    const id = tokens.find(token => sha256(token) === tokenHash);
    return id && { id, expiresAt: new Date(Date.now() + 60000), user: { id, role: 'STUDENT', status: 'ACTIVE' } };
  });
  mockQuery(t, prisma.examAttempt, 'findUnique', async ({ where: { id } }) => ({
    id, userId: id, status: 'IN_PROGRESS', serverEndAt: new Date(Date.now() + 60000), exam: { timerEnabled: true }
  }));
  mockQuery(t, prisma.examAttempt, 'update', async () => assert.fail('Heartbeat attempted a PostgreSQL write.'));

  const ping = (token, ip = '192.0.2.1', csrf = csrfTokenForSession(token)) => app.inject({
    method: 'POST', url: `/api/attempts/${token}/proctor-heartbeat`,
    headers: { cookie: `${env.sessionCookieName}=${token}`, 'x-csrf-token': csrf, 'x-forwarded-for': ip },
    payload: { status: 'active', metadata: { currentQuestion: 4 } }
  });
  assert.equal((await ping('first', '192.0.2.1', 'wrong')).statusCode, 403);
  assert.equal((await ping('first')).statusCode, 200);
  assert.equal((await ping('second')).statusCode, 200);
  assert.equal((await ping('first', '192.0.2.2')).statusCode, 429);
  assert.equal(JSON.parse(await redis.get('proctor:alive:first')).currentQuestion, 4);
});

test('failed sign-ins use an account limit across addresses without blocking other accounts', async t => {
  const app = await buildApp();
  t.after(() => app.close());
  mockQuery(t, prisma.user, 'findUnique', async () => null);
  const login = (email, ip) => app.inject({
    method: 'POST', url: '/api/auth/login', headers: { 'x-forwarded-for': ip },
    payload: { email, password: 'Invalid-password' }
  });
  assert.equal((await login('fixture@gmail.com', '192.0.2.3')).statusCode, 403);
  assert.equal((await login('FIXTURE@gmail.com', '192.0.2.4')).statusCode, 403);
  assert.equal((await login('fixture@gmail.com', '192.0.2.5')).statusCode, 429);
  assert.equal((await login('other@gmail.com', '192.0.2.5')).statusCode, 403);
});

test('production health probes do not need a browser origin', async t => {
  const app = await buildApp();
  t.after(() => app.close());
  mockQuery(t, prisma, '$queryRaw', async () => []);
  // Exercise production CORS without connecting this test to Redis.
  const previousMode = env.nodeEnv;
  t.after(() => { env.nodeEnv = previousMode; });
  env.nodeEnv = 'production';

  const probe = await app.inject('/health');
  assert.equal(probe.statusCode, 200);
  assert.equal(probe.json().db, true);
  assert.equal(probe.json().redis, false);
  assert.equal(probe.json().ok, false);
  mockQuery(t, redis, 'ping', async () => true);
  assert.equal((await app.inject('/health')).json().ok, true);
  const browser = await app.inject({ url: '/health', headers: { origin: env.frontendOrigin } });
  assert.equal(browser.headers['access-control-allow-origin'], env.frontendOrigin);
});

test('dependency timeouts return a retryable response without leaking error details', async () => {
  const app = await buildApp();
  try {
    app.get('/fixture/dependency-timeout', async () => { throw new Error('Command timed out'); });
    const response = await app.inject('/fixture/dependency-timeout');
    assert.equal(response.statusCode, 503);
    assert.equal(response.headers['retry-after'], '1');
    assert.equal(response.json().error.code, 'SERVICE_UNAVAILABLE');
    assert.doesNotMatch(response.body, /Command timed out/);
  } finally {
    await app.close();
  }
});

test('a database connection failure while loading a session returns a retryable 503', async t => {
  const app = await buildApp();
  t.after(() => app.close());
  mockQuery(t, prisma.session, 'findUnique', async () => {
    throw new Prisma.PrismaClientInitializationError('Internal database address', Prisma.prismaVersion.client, 'P1001');
  });
  const response = await app.inject({ url: '/api/auth/me', headers: { cookie: `${env.sessionCookieName}=fixture` } });
  assert.equal(response.statusCode, 503);
  assert.equal(response.headers['retry-after'], '1');
  assert.equal(response.json().error.code, 'SERVICE_UNAVAILABLE');
  assert.doesNotMatch(response.body, /Internal database address/);
});

test('a refused browser origin returns 403 without cross-origin permission', async t => {
  const app = await buildApp();
  t.after(() => app.close());
  const response = await app.inject({ url: '/api/auth/me', headers: { origin: 'https://other.invalid' } });
  assert.equal(response.statusCode, 403);
  assert.equal(response.headers['access-control-allow-origin'], undefined);
  assert.equal(response.json().error.code, 'FORBIDDEN');
});
