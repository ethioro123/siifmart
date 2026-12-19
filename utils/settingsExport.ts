import type { SystemConfig } from '../types';

export function csvRow(values: (string | number | undefined | null)[]) {
    return values.map(value => {
        if (typeof value === 'number') return String(value);
        const text = String(value ?? '').replaceAll('"', '""');
        return '"' + (/^\s*[=+@-]/.test(text) ? "'" : '') + text + '"';
    }).join(',');
}

export function settingsSnapshot(settings: Partial<SystemConfig>, country: string) {
    const partition = settings.countryConfigs?.[country] ?? {};
    return JSON.parse(JSON.stringify(partition, (key, value) =>
        /password|secret|token|key|credential|^pin|pinHash|countryConfigs|country_configs/i.test(key) ? undefined : value
    )) as Record<string, unknown>;
}
