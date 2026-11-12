import { expect, test } from '@playwright/test';

for (const width of [320, 390, 768, 1440]) {
  for (const theme of ['light', 'dark']) {
    test(`regional dashboard reflows at ${width}px in ${theme}`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto(`/tests/e2e/regional-dashboard-harness.html?theme=${theme}`);
      await expect(page.getByRole('heading', { name: 'Operational overview' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Stock health' })).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Monthly facility sales' })).toBeVisible();
      expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      if (width <= 390) {
        await page.addStyleTag({ content: 'html { font-size: 200%; }' });
        expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
      }
      await page.getByRole('button', { name: 'Review transfers' }).click();
      await expect(page.getByRole('status', { name: 'Selected desk' })).toHaveText('transfers');
    });
  }
}
