import { expect, test } from '@playwright/test';

for (const width of [320, 390]) {
    test(`frontline receive, pick and putaway surface one scan field at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 760 });
        await page.route('**/supabase-proxy/**', route => route.abort());
        const harness = '/tests/e2e/fulfillment-mobile-harness.html';
        await page.goto(`${harness}?view=receive-scan`);
        const delivery = page.getByRole('textbox', { name: 'PO, supplier, or barcode' });
        await expect(delivery).toBeVisible();
        await delivery.fill('ET-PO-100');
        await page.getByRole('button', { name: 'Find delivery' }).click();
        await expect(page.locator('[data-opened-queue-job]')).toHaveText('ET-PO-100');
        for (const [view, next] of [['pick-scan', 'Check location'], ['putaway-scan', 'Confirm location']]) {
            await page.goto(`${harness}?view=${view}`);
            const field = page.getByRole('textbox', { name: 'Location barcode', exact: true });
            await expect(field).toBeVisible();
            await expect(page.locator('input[aria-label="Location barcode"]')).toHaveCount(1);
            await expect(page.getByRole('button', { name: new RegExp(next, 'i') })).toBeVisible();
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        }
    });
}

test('store closing shows all four quantities without sideways scrolling at 320px', async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 760 });
    await page.route('**/supabase-proxy/**', async route => {
        if (!route.request().url().endsWith('/rpc/get_store_inventory_closing')) return route.abort();
        return route.fulfill({ json: {
            status: 'completed', canManage: true, id: '00000000-0000-4000-8000-000000000001',
            startedAt: '2026-12-24T12:00:00+03:00', remaining: 0, hasMore: false,
            items: [{ id: '00000000-0000-4000-8000-000000000002', name: 'Coffee', sku: 'ET-COFFEE', sold: 8,
                expected: 22, counted: 20, shortage: 2, countState: 'none' }],
        } });
    });
    await page.goto('/tests/e2e/fulfillment-mobile-harness.html?view=closing-report');
    const report = page.getByRole('table');
    await expect(report).toBeVisible();
    await expect(report.getByRole('cell')).toHaveText(['Sold8', 'Expected22', 'Counted20', 'Unexplained shortage2']);
    expect(await report.evaluate(table => table.scrollWidth)).toBeLessThan(320);
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
});
