import { expect, test } from '@playwright/test';

const harness = '/tests/e2e/fulfillment-mobile-harness.html?view=receiving-workbench';
for (const width of [320, 390]) {
    test(`Receiving chooses the correct PO and displays both receipt workers at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 760 });
        await page.route('**/supabase-proxy/**', route => {
            if (!route.request().url().endsWith('/rpc/receiving_workbench_history')) return route.abort();
            return route.fulfill({ json: [
                { id: '00000000-0000-4000-8000-000000000011', po_number: 'AAAA0002', product_name: 'Coffee', sku: 'ET-COFFEE', employee_name: 'Receiver Hana', created_at: '2026-12-28T08:06:00+00:00' },
                { id: '00000000-0000-4000-8000-000000000012', po_number: 'AAAA0002', product_name: 'Coffee', sku: 'ET-COFFEE', employee_name: 'Receiver Sami', created_at: '2026-12-28T07:05:00+00:00' }
            ] });
        });
        await page.goto(harness);
        const scan = page.getByRole('textbox', { name: 'PO, supplier, or barcode' });
        await scan.fill('ET-COFFEE');
        await scan.press('Enter');
        const picker = page.getByRole('dialog', { name: 'Select the delivery PO' });
        await expect(picker).toBeVisible();
        await expect(page.locator('[data-count-po]')).toBeEmpty();
        await picker.getByRole('button', { name: /AAAA0002/ }).click();
        await expect(page.locator('[data-count-po]')).toHaveText('AAAA0002');
        await scan.fill('AAAA0001');
        await scan.press('Enter');
        await expect(page.locator('[data-selected-po]')).toHaveText('AAAA0001');
        await scan.fill('ET-COFFEE');
        await scan.press('Enter');
        await expect(page.locator('[data-count-po]')).toHaveText('AAAA0001');
        await page.getByRole('button', { name: 'History', exact: true }).click();
        const history = page.getByRole('region', { name: 'Recorded receipts' });
        await expect(history.getByText(/Receiver Hana/)).toBeVisible();
        await expect(history.getByText(/Receiver Sami/)).toBeVisible();
        await expect(history.locator('time').first()).toHaveAttribute('datetime', '2026-12-28T08:06:00+00:00');
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
}
