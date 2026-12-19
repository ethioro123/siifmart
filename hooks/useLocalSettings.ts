import { useState } from 'react';
import type { ZodType } from 'zod';

// The settings page remounts editors when account, site or country changes.
export function useLocalSettings<T>(key: string, schema: ZodType<T>, defaults: T) {
    const [value, setValue] = useState<T>(() => {
        try {
            const stored = localStorage.getItem(key);
            return stored ? schema.parse(JSON.parse(stored)) : defaults;
        } catch {
            return defaults;
        }
    });
    function save(next: T) {
        try {
            const valid = schema.parse(next);
            localStorage.setItem(key, JSON.stringify(valid));
            setValue(valid);
            return true;
        } catch {
            return false;
        }
    }
    return { value, save };
}
