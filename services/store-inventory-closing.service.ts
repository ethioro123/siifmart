import { supabase } from '../lib/supabase';
import { closingReport, closingResult, type ClosingCommand, type ClosingScope } from '../types/store-inventory-closing';

export const storeInventoryClosingService = {
    async read(scope: ClosingScope, page: number, shortages: boolean) {
        const { data, error } = await supabase.rpc('get_store_inventory_closing', {
            p_site: scope.siteId, p_country: scope.country, p_date: scope.date, p_page: page, p_shortages: shortages,
        });
        if (error) throw error;
        return closingReport.parse(data);
    },
    async write(scope: ClosingScope, command: ClosingCommand) {
        const { data, error } = await supabase.rpc('write_store_inventory_closing', {
            p_site: scope.siteId, p_country: scope.country, p_date: scope.date, p_action: command.action,
            p_closing: 'closingId' in command ? command.closingId : null,
            p_item: command.action === 'count' ? command.itemId : null,
            p_quantity: command.action === 'count' ? command.quantity : null,
        });
        if (error) throw error;
        return closingResult.parse(data);
    },
};
