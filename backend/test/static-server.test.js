import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

test('the static server resolves only portal pages and public assets', () => {
  const { publicFile } = require('../../server.js');
  assert.equal(publicFile('/'), 'index.html');
  assert.equal(publicFile('/examination-policy.html'), 'examination-policy.html');
  assert.equal(publicFile('/logo%202.png'), 'logo 2.png');
  assert.equal(publicFile('/js/api/client.js?v=1'), 'js/api/client.js');
  assert.equal(publicFile('/css/pages/student.css'), 'css/pages/student.css');
  assert.equal(publicFile('/backend/README.md'), null);
  assert.equal(publicFile('/html-src/login/document.html'), null);
  assert.equal(publicFile('/js/%ZZ.js'), null);
});
