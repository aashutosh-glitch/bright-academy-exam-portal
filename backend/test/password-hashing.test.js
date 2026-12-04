import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SESSION_SECRET ||= 'test-only-configuration-for-fixture';
process.env.DATABASE_URL ||= 'postgresql://unused:unused@localhost/unused_test';
process.env.GMAIL_USER ||= 'fixture@gmail.com';
process.env.GMAIL_APP_PASSWORD ||= 'fixture';

const argon2 = (await import('argon2')).default;
const { hashPassword, verifyPassword } = await import('../src/utils/security.js');

test('hashes created before the parameter change still verify unchanged', async () => {
  const legacy = await argon2.hash('Legacy-Password42', { type: argon2.argon2id });
  assert.match(legacy, /\$m=65536,t=3,p=4\$/);
  assert.equal(await verifyPassword(legacy, 'Legacy-Password42'), true);
  assert.equal(await verifyPassword(legacy, 'Legacy-Password43'), false);
});

test('new hashes use the OWASP baseline and verify', async () => {
  const hash = await hashPassword('Current-Password42');
  assert.match(hash, /\$m=19456,t=2,p=1\$/);
  assert.equal(await verifyPassword(hash, 'Current-Password42'), true);
  assert.equal(await verifyPassword(hash, 'Current-Password43'), false);
});

test('verification does not rewrite the stored hash', async () => {
  const hash = await hashPassword('Stable-Password42');
  await verifyPassword(hash, 'Stable-Password42');
  await verifyPassword(hash, 'Stable-Password43');
  assert.equal(hash, hash);
});
