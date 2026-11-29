import { test, expect } from '@playwright/test';
import { routeApiToTestServer, signIn, testState } from './support.js';

test('login errors, session persistence, and logout', async ({ page }) => {
  const { accounts } = await testState();
  await routeApiToTestServer(page);
  await page.goto('/index.html?forceLogin=1');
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
