import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.{test,spec}.{js,mjs,cjs,ts,mts,cts,jsx,tsx}'],
    exclude: ['**/node_modules/**', '**/.backups/**', '**/dist/**', 'tests/e2e/**', 'tests/design/**'],
    environment: 'node',
    setupFiles: ['./tests/setup.ts'],
    // Non-secret placeholders so unit tests never depend on (or reach) a real
    // Supabase project, locally or in CI where no .env files exist.
    env: {
      VITE_SUPABASE_URL: 'https://unit-test-placeholder.supabase.co',
      VITE_SUPABASE_ANON_KEY: 'unit-test-placeholder-anon-key',
    },
  },
});
