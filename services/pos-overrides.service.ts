/**
 * Supervisory Overrides & Velocity Monitoring Service
 * Implements Rule 18 ("Captain Owns the Ship" doctrine) & Independent approval Governance.
 * Tracks and audits all cashier overrides, voids, returns, and drawer kicks.
 * Triggers automated alerts when supervisory override velocity exceeds 3.0%.
 * Traceability: .agent/RULES.md (Rule 1, Rule 3, Rule 5, Rule 18)
 */

import { createIsolatedAuthClient, supabase } from '../lib/supabase';
import type { SupervisoryOverrideRecord, OverrideReasonCode } from '../types/pos-zero-trust';

export interface OverrideVelocityStats {
    totalOverrides: number;
    totalTransactions: number;
    overrideVelocityRate: number; // percentage (e.g. 2.4%)
    isExcessive: boolean; // true if > 3.0%
    voidCount: number;
    refundCount: number;
    drawerKickCount: number;
    priceOverrideCount: number;
}

class POSOverridesService {
    async authorize(params: {
        siteId: string;
        type: 'cart_void' | 'no_sale_drawer_kick';
        reason: OverrideReasonCode;
        details?: string;
        value?: number;
        email: string;
        password: string;
    }): Promise<string> {
        const { data: request, error } = await supabase.rpc('request_pos_supervisor_approval', {
            p_site: params.siteId, p_type: params.type, p_reason: params.reason,
            p_details: params.details ?? null, p_value: params.value ?? 0
        });
        if (error || typeof request !== 'string') throw new Error('POS approval request failed');
        const supervisor = createIsolatedAuthClient();
        try {
            const result = await supervisor.auth.signInWithPassword({ email: params.email, password: params.password });
            if (result.error || !result.data.session) throw new Error('Supervisor authentication failed');
            const approval = await supervisor.rpc('approve_pos_supervisor_request', { p_request: request });
            if (approval.error || approval.data !== request) throw new Error('POS approval failed');
            return request;
        } finally {
            await supervisor.auth.signOut({ scope: 'local' }).catch(() => {});
        }
    }

    async consumeVoid(id: string): Promise<void> {
        const { data, error } = await supabase.rpc('consume_pos_drawer_or_void', { p_id: id, p_type: 'cart_void' });
        if (error || data !== true) throw new Error('POS approval was not redeemed');
    }

    async getRecentOverrides(siteId: string, limit: number = 25): Promise<SupervisoryOverrideRecord[]> {
        let query = supabase.from('pos_supervisory_overrides').select(
            'id,country_code,site_id,shift_id,cashier_id,cashier_name,supervisor_id,supervisor_name,supervisor_role,override_type,reason_code,reason_details,item_sku,item_name,original_value,override_value,device_id,gps_coordinates,created_at'
        );
        if (siteId && siteId !== 'All') query = query.eq('site_id', siteId);
        const { data, error } = await query.order('created_at', { ascending: false }).limit(Math.min(500, limit));
        if (error) throw error;
        return (data ?? []) as SupervisoryOverrideRecord[];
    }

    /**
     * Computes the Supervisory Override Velocity Rate and evaluates against the 3.0% threshold (Rule 18).
     */
    async computeVelocityStats(siteId: string, totalTransactionsToday: number = 100): Promise<OverrideVelocityStats> {
        const overrides = await this.getRecentOverrides(siteId, 500);
        
        // Count today's overrides
        const todayStr = new Date().toISOString().split('T')[0];
        const todaysOverrides = overrides.filter(o => o.created_at.startsWith(todayStr));
        const totalOverrides = todaysOverrides.length;

        const effectiveTransactions = Math.max(totalTransactionsToday, totalOverrides, 1);
        const velocityRate = (totalOverrides / effectiveTransactions) * 100;
        const roundedRate = Math.round(velocityRate * 10) / 10;

        return {
            totalOverrides,
            totalTransactions: effectiveTransactions,
            overrideVelocityRate: roundedRate,
            isExcessive: roundedRate > 3.0,
            voidCount: todaysOverrides.filter(o => o.override_type === 'cart_void' || o.override_type === 'line_void').length,
            refundCount: todaysOverrides.filter(o => o.override_type === 'return_refund').length,
            drawerKickCount: todaysOverrides.filter(o => o.override_type === 'no_sale_drawer_kick').length,
            priceOverrideCount: todaysOverrides.filter(o => o.override_type === 'price_override').length
        };
    }
}

export const posOverridesService = new POSOverridesService();
