import { expect, test } from '@playwright/test';

const harness = '/tests/e2e/wms-dashboard-harness.html';

for (const width of [320, 390, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`WMS dashboard fits ${width}px in ${theme} mode`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`${harness}?theme=${theme}`);
      await expect(page.locator('[data-wms-harness]')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Stock movement flow' })).toBeVisible();
      await expect(page.getByText('Extra Long Baby Formula Product Name for Mobile Layout Verification').first()).toBeVisible();
      await expect(page.getByRole('button', { name: /Dispatch/ })).toHaveCount(0);
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
      expect(overflow).toBeLessThanOrEqual(0);
      if (width <= 390) {
        await page.addStyleTag({ content: 'html { font-size: 150%; }' });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      }
    });
  }
}

for (const language of ['am', 'or']) {
  test(`WMS dashboard reflows in ${language} at 320px`, async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 900 });
    await page.goto(`${harness}?lang=${language}&theme=dark`);
    await expect(page.locator('[data-wms-harness]')).toBeVisible();
    await page.addStyleTag({ content: 'html { font-size: 150%; }' });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });
}

test('WMS dashboard shows honest empty states', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`${harness}?state=empty`);
  await expect(page.getByText('No stock movements in the selected period.')).toBeVisible();
  await expect(page.getByText('No storage zones are configured.')).toBeVisible();
  await expect(page.getByText('No outbound products in the selected period.')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
});
