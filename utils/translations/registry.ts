import { common } from './common';
import type { Language } from './types';

export type TranslationNamespaceKey = 'common' | 'warehouse' | 'pos' | 'posCommand' | 'inventory';

const namespaces: Record<string, Record<string, unknown>> = {
    common: common as Record<string, unknown>,
};

const listeners = new Set<() => void>();
const pendingLoads = new Map<string, Promise<void>>();

const notify = () => {
    listeners.forEach(listener => listener());
};

export function registerTranslationNamespace(name: string, data: Record<string, unknown>): void {
    if (!name || !data) return;
    if (namespaces[name] === data) return;
    namespaces[name] = data;
    notify();
}

export function registerAllTranslationNamespaces(all: Record<string, unknown>): void {
    let changed = false;
    for (const [name, data] of Object.entries(all)) {
        if (data && typeof data === 'object' && namespaces[name] !== data) {
            namespaces[name] = data as Record<string, unknown>;
            changed = true;
        }
    }
    if (changed) notify();
}

export function subscribeTranslationRegistry(listener: () => void): () => void {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
}

export function ensureTranslationNamespace(name: string): Promise<void> {
    if (namespaces[name]) return Promise.resolve();
    const existing = pendingLoads.get(name);
    if (existing) return existing;

    let loader: Promise<void> | null = null;
    if (name === 'warehouse') {
        loader = import('./warehouse').then(m => {
            registerTranslationNamespace('warehouse', m.warehouse as Record<string, unknown>);
        });
    } else if (name === 'pos') {
        loader = import('./pos').then(m => {
            registerTranslationNamespace('pos', m.pos as Record<string, unknown>);
        });
    } else if (name === 'posCommand') {
        loader = import('./posCommand').then(m => {
            registerTranslationNamespace('posCommand', m.posCommand as Record<string, unknown>);
        });
    } else if (name === 'inventory') {
        loader = import('./inventory').then(m => {
            registerTranslationNamespace('inventory', m.inventory as Record<string, unknown>);
        });
    }

    if (!loader) return Promise.resolve();

    const tracked = loader.finally(() => {
        pendingLoads.delete(name);
    });
    pendingLoads.set(name, tracked);
    return tracked;
}

export function resolveRegisteredTranslation(
    path: string,
    language: Language,
    params?: Record<string, string | number>
): string {
    const keys = path.split('.');
    const rootKey = keys[0];

    if (rootKey && !namespaces[rootKey]) {
        if (rootKey === 'warehouse' || rootKey === 'pos' || rootKey === 'posCommand' || rootKey === 'inventory') {
            void ensureTranslationNamespace(rootKey);
        }
        return path;
    }

    let current: any = namespaces;
    for (const key of keys) {
        if (!current || current[key] === undefined) {
            return path;
        }
        current = current[key];
    }

    let result = path;
    if (typeof current === 'object' && current !== null) {
        if (current[language]) {
            result = current[language];
        } else if (current['en']) {
            result = current['en'];
        }
    }

    if (params && typeof result === 'string') {
        for (const [paramKey, paramVal] of Object.entries(params)) {
            result = result.replace(new RegExp(`\\{${paramKey}\\}`, 'g'), String(paramVal));
        }
    }

    return result;
}
