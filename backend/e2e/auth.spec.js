import { createHmac } from 'node:crypto';
import { test, expect } from '@playwright/test';
import { base32Decode } from '../src/utils/totp.js';
import { csrfToken, routeApiToTestServer, signIn, testState } from './support.js';

test('staff and student portals use the mobile shell without page overflow', async ({ page }) => {
  const { accounts } = await testState();
  const shell = page.locator('#appShell');
  for (const role of ['admin', 'student']) {
    await page.setViewportSize({ width: 375, height: 780 });
    await signIn(page, accounts[role], role);
    await expect(shell).toBeVisible();
    await expect(shell).toHaveCSS('display', 'flex');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(375);
    await page.setViewportSize({ width: 1024, height: 800 });
    await expect(shell).toHaveCSS('display', 'grid');
    await page.getByRole('button', { name: 'Sign Out' }).click();
    await expect(page).toHaveURL(/index\.html/);
  }
});

test('login errors, session persistence, and logout', async ({ page }) => {
  const { accounts } = await testState();
  await routeApiToTestServer(page);
  const loginPage = await page.goto('/index.html?forceLogin=1');
  expect(loginPage.headers()['content-security-policy']).toContain("frame-ancestors 'none'");
  expect(loginPage.headers()['x-frame-options']).toBe('DENY');
  await page.locator('#loginEmail').fill(accounts.student.email);
  await page.locator('#loginPassword').fill('WrongPassword9');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('.toast-area')).toContainText('Invalid email or password');

  await signIn(page, accounts.student, 'student');
  await expect(page.locator('#welcomeLine')).toContainText('E2E student');
  await page.reload({ waitUntil: 'domcontentloaded' });
  await expect(page).toHaveURL(/student\.html/);
  await page.getByRole('button', { name: 'Sign Out' }).click();
  await expect(page).toHaveURL(/index\.html/);
});

test('a teacher can enroll an authenticator and sign in through the browser', async ({ page, playwright }) => {
  const apiBaseURL = process.env.E2E_API_BASE_URL || 'http://127.0.0.1:4000';
  const { accounts: { teacher } } = await testState();
  const api = await playwright.request.newContext();
  let secret, mfaRequest;
  const currentCode = () => {
    const counter = Buffer.alloc(8);
    counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30000)));
    const hash = createHmac('sha1', base32Decode(secret)).update(counter).digest();
    return String((hash.readUInt32BE(hash.at(-1) & 15) & 0x7fffffff) % 1000000).padStart(6, '0');
  };

  try {
    const login = await api.post(`${apiBaseURL}/api/auth/login`, { data: { email: teacher.email, password: teacher.password } });
    expect(login.status()).toBe(200);
    mfaRequest = async (action, data) => api.post(`${apiBaseURL}/api/auth/mfa/${action}`, {
      data, headers: { 'x-csrf-token': await csrfToken(api) }
    });
    const setup = await mfaRequest('setup', { password: teacher.password });
    expect(setup.status()).toBe(200);
    secret = (await setup.json()).secret;
    const oldSession = await playwright.request.newContext({ storageState: await api.storageState() });
    try {
      expect((await mfaRequest('verify', { code: currentCode() })).status()).toBe(200);
      expect((await (await oldSession.get(`${apiBaseURL}/api/auth/me`)).json()).user).toBeNull();
    } finally {
      await oldSession.dispose();
    }

    await page.route(/^https:\/\/fonts\.(?:googleapis|gstatic)\.com\//, route => route.abort());
    await routeApiToTestServer(page);
    await page.goto('/index.html?forceLogin=1', { waitUntil: 'domcontentloaded' });
    await page.locator('[data-role="admin"]').click();
    await page.locator('#loginEmail').fill(teacher.email);
    await page.locator('#loginPassword').fill(teacher.password);
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page.getByLabel('Authenticator code')).toBeVisible();
    await page.getByLabel('Authenticator code').fill(currentCode());
    await page.getByRole('button', { name: 'Sign in' }).click();
    await expect(page).toHaveURL(/admin\.html/);
  } finally {
    if (secret) await mfaRequest('disable', { password: teacher.password, mfaCode: currentCode() });
    await api.dispose();
  }
});
