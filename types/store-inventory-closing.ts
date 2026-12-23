import { z } from 'zod';

export const closingItem = z.object({
    id: z.string().uuid(), sku: z.string().nullable(), name: z.string(),
    sold: z.number().nullable(), expected: z.number().nullable(), counted: z.number().nullable(), shortage: z.number().nullable(),
    countState: z.enum(['none', 'first', 'recount', 'waiting', 'saved']),
});

export const closingReport = z.discriminatedUnion('status', [
    z.object({ status: z.literal('none'), canManage: z.boolean(), activeDate: z.string().nullable() }),
    z.object({ status: z.literal('restricted'), canManage: z.literal(false) }),
    z.object({ status: z.literal('counting'), id: z.string().uuid(), canManage: z.boolean(), startedAt: z.string(), remaining: z.number(), hasMore: z.boolean(), items: z.array(closingItem).max(25) }),
    z.object({ status: z.literal('completed'), id: z.string().uuid(), canManage: z.boolean(), startedAt: z.string(), remaining: z.number(), hasMore: z.boolean(), items: z.array(closingItem).max(25) }),
]);

export const closingResult = z.enum(['saved', 'todayOnly', 'previousOpen', 'openShifts', 'closed', 'invalidCount', 'countLocked', 'countsPending', 'changed']);
export type ClosingItem = z.infer<typeof closingItem>;
export type ClosingReport = z.infer<typeof closingReport>;
export type ClosingResult = z.infer<typeof closingResult>;
export interface ClosingScope { siteId: string; country: string; date: string }
export type ClosingCommand = { action: 'start' } | { action: 'finish' | 'cancel'; closingId: string }
    | { action: 'count'; closingId: string; itemId: string; quantity: number };
