import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const script = fileURLToPath(new URL('../scripts/postgres-client-url.js', import.meta.url));
const convert = databaseUrl => spawnSync(process.execPath, [script], {
  encoding: 'utf8',
  env: { ...process.env, DATABASE_URL: databaseUrl }
});

test('database scripts accept the deployment template URL and retain client options', () => {
  const database = 'postgresql://fixture:encoded%2Bpassword@localhost/portal_test';
  const result = convert(`${database}?schema=public&sslmode=require&connection_limit=20&application_name=backup+fixture&pool_timeout=10`);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout.trim(), `${database}?sslmode=require&application_name=backup+fixture`);
  assert.equal(convert(`${database}?schema=public`).stdout.trim(), database);
});

test('database scripts report malformed URLs without echoing credentials', () => {
  const result = convert('not-a-url-with-fixture-secret');
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.equal(result.stderr.trim(), 'DATABASE_URL must be a PostgreSQL URL.');
});
