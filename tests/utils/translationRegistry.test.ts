// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import {
    registerTranslationNamespace,
    resolveRegisteredTranslation,
    subscribeTranslationRegistry
} from '../../utils/translations/registry';

describe('translation namespace registry', () => {
    it('resolves common keys immediately and supports dynamic namespace registration', () => {
        expect(resolveRegisteredTranslation('common.save', 'en')).not.toBe('common.save');

        let notified = 0;
        const unsubscribe = subscribeTranslationRegistry(() => {
            notified += 1;
        });

        registerTranslationNamespace('testNamespace', {
            greeting: { en: 'Hello {name}', am: 'ሰላም {name}', or: 'Akkam {name}' }
        });

        expect(notified).toBe(1);
        expect(resolveRegisteredTranslation('testNamespace.greeting', 'en', { name: 'Ali' })).toBe('Hello Ali');
        expect(resolveRegisteredTranslation('testNamespace.greeting', 'or', { name: 'Ali' })).toBe('Akkam Ali');

        unsubscribe();
    });
});
