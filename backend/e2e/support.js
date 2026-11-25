import { readFile } from 'node:fs/promises';
import { stateFile } from './global-setup.js';

export async function testState() {
  return JSON.parse(await readFile(stateFile, 'utf8'));
}

export async function signIn(page, user, role) {
  await page.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, route => route.abort());
  await page.goto('/index.html?forceLogin=1', { waitUntil: 'domcontentloaded' });
  if (role === 'admin') await page.locator('[data-role="admin"]').click();
  await page.locator('#loginEmail').fill(user.email);
  await page.locator('#loginPassword').fill(user.password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.waitForURL(new RegExp(role === 'admin' ? 'admin\\.html' : 'student\\.html'), { waitUntil: 'commit' });
}

export async function csrfToken(api) {
  const response = await api.get('http://127.0.0.1:4000/api/auth/csrf');
  return (await response.json()).csrfToken;
}

export async function resetStudentLogin(api, studentId) {
  const token = await csrfToken(api);
  return api.post(`http://127.0.0.1:4000/api/users/${studentId}/reset-login`, {
    headers: { 'x-csrf-token': token },
    data: {}
  });
}
