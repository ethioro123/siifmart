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
    for (const view of ['returns-header', 'returns-intake', 'waste-header', 'assign-card', 'dock-modal']) {
        test(`${view} keeps controls and long text inside ${width}px viewport`, async ({ page }) => {
            await page.setViewportSize({ width, height: 844 });
            await page.goto(`/tests/e2e/fulfillment-mobile-harness.html?view=${view}`);
            await expect(view === 'dock-modal' ? page.getByRole('dialog') : page.locator('main')).toBeVisible();
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            await page.addStyleTag({ content: 'html { font-size: 150%; }' });
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            const longText = view === 'returns-intake'
                ? page.getByText('Extra Long Baby Formula Product Name for the Narrowest Mobile Return Screen')
                : view === 'assign-card'
                    ? page.getByText('PICK-VERY-LONG-REFERENCE-ET-2026-001')
                    : view === 'dock-modal'
                        ? page.getByText('To: Adama Regional Warehouse and Distribution Center with Extended Location Name')
                        : null;
            if (longText) {
                await expect(longText).toBeVisible();
                expect(await longText.evaluate(element => {
                    const rect = element.getBoundingClientRect();
                    return rect.left >= 0 && rect.right <= innerWidth && element.scrollWidth <= element.clientWidth + 1 && element.scrollHeight <= element.clientHeight + 1;
                })).toBe(true);
            }
        });
    }
}

for (const language of ['am', 'or']) {
    for (const view of ['returns-header', 'returns-intake', 'waste-header', 'assign-card', 'dock-modal']) {
        test(`${view} reflows in ${language} at 320px`, async ({ page }) => {
            await page.setViewportSize({ width: 320, height: 844 });
            await page.addInitScript(lang => localStorage.setItem('siifmart_language', lang), language);
            await page.goto(`/tests/e2e/fulfillment-mobile-harness.html?view=${view}`);
            await expect(view === 'dock-modal' ? page.getByRole('dialog') : page.locator('main')).toBeVisible();
            await page.addStyleTag({ content: 'html { font-size: 150%; }' });
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
        });
    }
}

for (const width of [320, 390]) {
    for (const view of ['count-header', 'count-operations', 'replenish-header', 'replenish-list', 'driver-header', 'driver-board']) {
        test(`${view} reflows at ${width}px with 200% text`, async ({ page }) => {
            await page.setViewportSize({ width, height: 844 });
            await page.goto(`/tests/e2e/fulfillment-mobile-harness.html?view=${view}`);
            await expect(page.locator('main')).toBeVisible();
            if (view === 'count-operations' || view === 'replenish-list') await expect(page.getByText('Extra Long Baby Formula Product Name for the Narrowest Mobile Replenishment Screen')).toBeVisible();
            if (view === 'driver-board') await expect(page.getByText(/Adama Regional Warehouse and Distribution Center/)).toBeVisible();
            await page.addStyleTag({ content: 'html { font-size: 200%; }' });
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        });
    }
}

for (const language of ['am', 'or']) {
    for (const view of ['count-header', 'replenish-header', 'driver-header', 'driver-board']) {
        test(`${view} reflows in ${language} at 320px`, async ({ page }) => {
            await page.setViewportSize({ width: 320, height: 844 });
            await page.addInitScript(lang => localStorage.setItem('siifmart_language', lang), language);
            await page.goto(`/tests/e2e/fulfillment-mobile-harness.html?view=${view}`);
            await expect(page.locator('main')).toBeVisible();
            await page.addStyleTag({ content: 'html { font-size: 200%; }' });
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
        });
    }
}
