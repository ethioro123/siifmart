import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { cleanup } from '@testing-library/react';
import { TRANSLATIONS } from '../utils/translations';
import { registerAllTranslationNamespaces } from '../utils/translations/registry';

registerAllTranslationNamespaces(TRANSLATIONS);

// Cleanup after each test case
afterEach(() => {
    if (typeof document !== 'undefined') {
        cleanup();
    }
});
