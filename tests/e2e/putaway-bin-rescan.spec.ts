import { expect, test } from '@playwright/test';
import { encodeLocation } from '../../utils/locationEncoder';

for (const width of [320, 390]) {
    test(`Putaway scanner can replace the scanned bin at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 760 });
        await page.route('**/supabase-proxy/**', route => route.abort());
        await page.goto('/tests/e2e/fulfillment-mobile-harness.html?view=putaway-scan');
        const scanner = page.getByRole('dialog', { name: 'Start scanning' });
        const location = scanner.getByRole('textbox', { name: 'Location barcode' });
        await location.fill(encodeLocation('A-01-01')!);
        await scanner.getByRole('button', { name: 'Confirm Location' }).click();
        await expect(scanner.getByRole('textbox', { name: 'Item barcode' })).toBeVisible();
        await expect(scanner.getByText('A-01-01', { exact: true }).first()).toBeVisible();
        await scanner.getByRole('button', { name: 'Scan another bin' }).click();
        await expect(location).toBeFocused();
        await location.fill(encodeLocation('A-01-02')!);
        await scanner.getByRole('button', { name: 'Confirm Location' }).click();
        await expect(scanner.getByText('A-01-02', { exact: true }).first()).toBeVisible();
        await expect(scanner.getByText('A-01-01', { exact: true })).toHaveCount(0);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
    });
}
