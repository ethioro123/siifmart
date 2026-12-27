import { z } from 'zod';
import { supabase } from '../lib/supabase';

const recordedReceipt = z.object({
    id: z.string().uuid(),
    po_number: z.string().nullable(),
    product_name: z.string().nullable(),
    sku: z.string().nullable(),
    employee_name: z.string().nullable(),
    created_at: z.string().datetime({ offset: true })
});
const orderReference = z.object({
    id: z.string().uuid(),
    po_number: z.string().nullable(),
    site_id: z.string().uuid(),
    country_code: z.string(),
    supplier_name: z.string().nullable(),
    status: z.enum(['Approved', 'Ordered', 'Partially Received'])
});

export const receivingWorkbenchService = {
    async history(site: string, country: string, before?: Pick<z.infer<typeof recordedReceipt>, 'created_at' | 'id'>) {
        const { data, error } = await supabase.rpc('receiving_workbench_history', {
            p_site: site, p_country: country, p_before: before?.created_at ?? null, p_before_id: before?.id ?? null
        });
        if (error) throw error;
        return z.array(recordedReceipt).parse(data);
    },
    async findOrder(site: string, country: string, reference: string) {
        const { data, error } = await supabase.rpc('receiving_workbench_po', {
            p_site: site, p_country: country, p_reference: reference
        });
        if (error) throw error;
        return z.array(orderReference).parse(data);
    }
};
