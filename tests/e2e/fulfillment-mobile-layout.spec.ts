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

for (const language of ['en', 'am', 'or']) {
    for (const width of [320, 390]) {
        test(`receive-list keeps supplier and product details in ${width}px at 200% text in ${language}`, async ({ page }) => {
            await page.setViewportSize({ width, height: 844 });
            await page.addInitScript(lang => localStorage.setItem('siifmart_language', lang), language);
            await page.goto('/tests/e2e/fulfillment-mobile-harness.html?view=receive-list');
            const supplier = page.getByText('Regional Fresh Produce Cooperative with Extended Supplier Name');
            await expect(supplier).toBeVisible();
            await supplier.click();
            await expect(page.getByText('Extra Long Baby Formula Product Name for the Narrowest Mobile Replenishment Screen')).toBeVisible();
            await page.addStyleTag({ content: 'html { font-size: 200%; }' });
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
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

for (const width of [320, 390]) {
    for (const language of ['en', 'am', 'or']) {
        for (const view of ['dock-inbound', 'dock-outbound', 'dock-inbound-history', 'dock-outbound-history', 'transfer-header', 'transfer-list', 'waste-header']) {
            test(`${view} fits ${width}px at 200% text in ${language}`, async ({ page }) => {
                await page.setViewportSize({ width, height: 844 });
                await page.addInitScript(lang => localStorage.setItem('siifmart_language', lang), language);
                await page.goto(`/tests/e2e/fulfillment-mobile-harness.html?view=${view}`);
                await expect(page.locator('main')).toBeVisible();
                await page.addStyleTag({ content: 'html { font-size: 200%; }' });
                expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            });
        }
    }
}

test('transfer row opens from the keyboard', async ({ page }) => {
    await page.goto('/tests/e2e/fulfillment-mobile-harness.html?view=transfer-list');
    const row = page.getByRole('button', { name: /PICK-VERY-LONG-REFERENCE-ET-2026-001/ });
    await row.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-opened-transfer]')).toHaveText('transfer-1');
});

for (const view of ['pick-list', 'pack-list', 'putaway-list']) {
    for (const width of [320, 390, 768]) {
        test(`${view} keeps full job identity in ${width}px viewport`, async ({ page }) => {
            await page.setViewportSize({ width, height: 844 });
            await page.goto(`/tests/e2e/fulfillment-mobile-harness.html?view=${view}`);
        await expect(page.getByText('PICK-VERY-LONG-REFERENCE-ET-2026-001')).toBeVisible();
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            await page.addStyleTag({ content: 'html { font-size: 200%; }' });
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        });
    }
    test(`${view} opens from the keyboard`, async ({ page }) => {
        await page.goto(`/tests/e2e/fulfillment-mobile-harness.html?view=${view}`);
        const card = view === 'putaway-list'
            ? page.getByRole('button', { name: /Job Details/i })
            : page.getByRole('button', { name: /PICK-VERY-LONG-REFERENCE-ET-2026-001/ });
        await card.focus();
        await page.keyboard.press('Enter');
        await expect(page.locator('[data-opened-queue-job]')).toHaveText(view === 'pick-list' ? 'pick-list-1' : view === 'pack-list' ? 'pack-list-1' : 'putaway-list-1');
    });
}

for (const language of ['am', 'or']) {
    for (const view of ['pick-list', 'pack-list', 'putaway-list']) {
        test(`${view} reflows in ${language} at 320px with 200% text`, async ({ page }) => {
            await page.setViewportSize({ width: 320, height: 844 });
            await page.addInitScript(lang => localStorage.setItem('siifmart_language', lang), language);
            await page.goto(`/tests/e2e/fulfillment-mobile-harness.html?view=${view}`);
            await expect(page.getByText('PICK-VERY-LONG-REFERENCE-ET-2026-001')).toBeVisible();
            await page.addStyleTag({ content: 'html { font-size: 200%; }' });
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
        });
    }
}

test('replenishment details open from the keyboard without invented storage locations', async ({ page }) => {
    await page.goto('/tests/e2e/fulfillment-mobile-harness.html?view=replenish-list');
    const row = page.getByRole('button', { name: /Extra Long Baby Formula Product Name/ });
    await row.focus();
    await page.keyboard.press('Enter');
    await expect(row).toHaveAttribute('aria-expanded', 'true');
    await expect(page.getByText('ZONE-B-041')).toHaveCount(0);
    await expect(page.getByText('FLOOR-X')).toHaveCount(0);
});

test('replenishment requires a configured stock ceiling to create a task', async ({ page }) => {
    await page.goto('/tests/e2e/fulfillment-mobile-harness.html?view=replenish-missing-ceiling');
    await expect(page.getByRole('button', { name: /Initialize Optimization/i })).toBeDisabled();
    await expect(page.getByText('Set a maximum stock level before creating a task.')).toBeVisible();
});

for (const language of ['en', 'am', 'or']) {
    test(`expanded replenishment details fit 320px at 200% text in ${language}`, async ({ page }) => {
        await page.setViewportSize({ width: 320, height: 844 });
        await page.addInitScript(lang => localStorage.setItem('siifmart_language', lang), language);
        await page.goto('/tests/e2e/fulfillment-mobile-harness.html?view=replenish-list');
        await page.getByRole('button', { name: /Extra Long Baby Formula Product Name/ }).click();
        await page.addStyleTag({ content: 'html { font-size: 200%; }' });
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(320);
    });
}

for (const language of ['en', 'am', 'or']) {
    for (const width of [320, 390]) {
        for (const view of ['waste-log', 'waste-history']) {
            test(`${view} fits ${width}px at 200% text in ${language}`, async ({ page }) => {
                await page.setViewportSize({ width, height: 844 });
                await page.addInitScript(lang => localStorage.setItem('siifmart_language', lang), language);
                await page.goto(`/tests/e2e/fulfillment-mobile-harness.html?view=${view}`);
                await expect(page.locator('main')).toBeVisible();
                await page.addStyleTag({ content: 'html { font-size: 200%; }' });
                expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            });
        }
    }
}

test('waste basket shows a translated reason and country currency', async ({ page }) => {
    await page.goto('/tests/e2e/fulfillment-mobile-harness.html?view=waste-log');
    await page.getByRole('combobox', { name: 'Product' }).selectOption('product-1');
    await page.getByRole('spinbutton').fill('2');
    await page.getByRole('button', { name: 'Add to Basket' }).click();
    await expect(page.getByText('Expired · 2 units')).toBeVisible();
    await expect(page.getByText(/ETB.*2,400/).first()).toBeVisible();
});

test('waste history opens from the keyboard', async ({ page }) => {
    await page.goto('/tests/e2e/fulfillment-mobile-harness.html?view=waste-history');
    const row = page.getByRole('button', { name: /Extra Long Baby Formula Product Name/ });
    await row.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-opened-waste-movement]')).toHaveText('movement-very-long-2026-001');
});

test('assignment queue job selection works from the keyboard', async ({ page }) => {
    await page.goto('/tests/e2e/fulfillment-mobile-harness.html?view=assign-card');
    const row = page.getByRole('button', { name: /Select job PICK-VERY-LONG-REFERENCE-ET-2026-001/ });
    await row.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-opened-assign-job]')).toHaveText('job-long');
});

for (const language of ['en', 'am', 'or']) {
    for (const width of [320, 390]) {
        test(`count history fits ${width}px at 200% text in ${language}`, async ({ page }) => {
            await page.setViewportSize({ width, height: 844 });
            await page.addInitScript(lang => localStorage.setItem('siifmart_language', lang), language);
            await page.goto('/tests/e2e/fulfillment-mobile-harness.html?view=count-history');
            await expect(page.getByText('COUNT-VERY-LONG-MOVEMENT-2026-001')).toBeVisible();
            await expect(page.getByText('98.5%')).toHaveCount(0);
            await page.addStyleTag({ content: 'html { font-size: 200%; }' });
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        });
    }
}

test('count history opens a movement from the keyboard', async ({ page }) => {
    await page.goto('/tests/e2e/fulfillment-mobile-harness.html?view=count-history');
    const row = page.getByRole('button', { name: /COUNT-VERY-LONG-MOVEMENT-2026-001/ });
    await row.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-opened-queue-job]')).toHaveText('COUNT-VERY-LONG-MOVEMENT-2026-001');
});

for (const language of ['en', 'am', 'or']) {
    for (const width of [320, 390]) {
        test(`labels product and bay modes fit ${width}px at 200% text in ${language}`, async ({ page }) => {
            await page.setViewportSize({ width, height: 844 });
            await page.addInitScript(lang => localStorage.setItem('siifmart_language', lang), language);
            await page.goto('/tests/e2e/fulfillment-mobile-harness.html?view=labels');
            const productMode = page.getByRole('button', { name: language === 'en' ? 'Products' : /ምርቶች|Oomishoota/ });
            await expect(productMode).toHaveAttribute('aria-pressed', 'true');
            await page.getByRole('textbox').fill('ET-VERY-LONG-BABY-FORMULA-SKU-2026-001');
            await page.addStyleTag({ content: 'html { font-size: 200%; }' });
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
            const bayMode = page.getByRole('button', { name: language === 'en' ? 'Bays' : /ቦታዎች|Iddoo Kuusaa/ });
            await bayMode.click();
            await expect(bayMode).toHaveAttribute('aria-pressed', 'true');
            expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
        });
    }
}
