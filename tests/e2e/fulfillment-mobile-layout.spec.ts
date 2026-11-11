import { expect, test } from '@playwright/test';

for (const width of [320, 390]) {
    for (const view of ['pick', 'pack', 'putaway', 'jobs']) {
        test(`${view} keeps long labels inside ${width}px viewport`, async ({ page }) => {
            await page.setViewportSize({ width, height: 844 });
            await page.goto(`/tests/e2e/fulfillment-mobile-harness.html?view=${view}`);
            await expect(page.locator('main')).toBeVisible();
            if (view === 'jobs') await expect(page.getByText(/Adama Regional Warehouse/)).toBeVisible();
            else await expect(page.locator('.ui-panel')).toBeVisible();
            const dimensions = await page.evaluate(() => ({ viewport: innerWidth, page: document.documentElement.scrollWidth }));
            expect(dimensions.page).toBeLessThanOrEqual(dimensions.viewport);
            await page.addStyleTag({ content: 'html { font-size: 150%; }' });
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        });
    }
}
