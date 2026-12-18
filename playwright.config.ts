import { defineConfig, devices } from '@playwright/test';

const port = 3000;

export default defineConfig({
    testDir: './tests/e2e',
    testMatch: '**/*.spec.ts',
    fullyParallel: true,
    reporter: 'list',
    use: {
        baseURL: `http://127.0.0.1:${port}`,
        ...devices['Desktop Chrome'],
    },
    webServer: {
        command: `npm run dev -- --host 127.0.0.1 --port ${port}`,
        url: `http://127.0.0.1:${port}/tests/e2e/pack-flow-harness.html`,
        reuseExistingServer: !process.env.CI,
        timeout: 30_000,
    },
});
