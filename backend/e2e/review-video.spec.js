import { fileURLToPath } from 'node:url';
import { expect, test } from '@playwright/test';

const share = 'https://drive.google.com/open?id=Example-Drive_FileId';
const preview = 'https://drive.google.com/file/d/Example-Drive_FileId/preview';

async function loadReviewScripts(page, ...paths) {
  await page.route('https://drive.google.com/**', route => route.fulfill({ body: 'Test video frame' }));
  for (const path of ['shared/portal-format.js', 'shared/review-video.js', ...paths]) {
    await page.addScriptTag({ path: fileURLToPath(new URL(`../../js/${path}`, import.meta.url)) });
  }
}

test('student and staff mount Drive frames only when a viewer expands the video', async ({ page }) => {
  await page.setContent('<main></main>');
  await loadReviewScripts(page, 'student/review.js', 'admin/attempt-review.js');
  await page.evaluate(url => {
    document.querySelector('main').innerHTML = reviewVideoHTML(url) + adminReviewVideoHTML(url);
  }, share);
  await expect(page.locator('iframe')).toHaveCount(0);
  for (const video of await page.locator('details').all()) {
    await video.getByText('Watch Review Video').click();
    const frame = video.locator('iframe');
    await expect(frame).toHaveAttribute('src', preview);
    await expect(frame).toHaveAttribute('loading', 'lazy');
    await expect(frame).toHaveAttribute('referrerpolicy', 'no-referrer');
    await expect(frame).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin');
    await expect(page.locator('iframe')).toHaveCount(1);
    await video.getByText('Watch Review Video').click();
    await expect(frame).toHaveCount(0);
  }
});

test('the question editor validates a pasted URL and previews a normalized Drive link', async ({ page }) => {
  await page.setContent('<main></main>');
  await loadReviewScripts(page, 'admin/question-bank/editor-controls.js');
  await page.evaluate(() => {
    document.querySelector('main').innerHTML = questionReviewMediaTemplate('draft');
  });
  const link = page.getByLabel('Google Drive Video URL');
  await link.fill('https://example.com/file');
  await expect(link).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByRole('status')).toContainText('valid HTTPS Google Drive');
  await expect(page.locator('iframe')).toHaveCount(0);
  await link.fill(share);
  await expect(link).toHaveAttribute('aria-invalid', 'false');
  await expect(page.locator('iframe')).toHaveAttribute('src', preview);
  await expect(page.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin');
  await link.clear();
  await expect(page.locator('iframe')).toHaveCount(0);
  await page.evaluate(url => {
    document.querySelector('main').innerHTML = questionReviewMediaTemplate('draft', '', url, true);
  }, share);
  await expect(page.locator('iframe')).toHaveAttribute('sandbox', 'allow-scripts allow-same-origin');
});
