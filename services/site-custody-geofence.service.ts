import { z } from 'zod';
import { supabase } from '../lib/supabase';

export const custodyGeofenceSchema = z.union([z.object({
    latitude: z.number().finite().min(-90).max(90),
    longitude: z.number().finite().min(-180).max(180),
    tolerance: z.number().int().min(25).max(1000)
}), z.object({ latitude: z.null(), longitude: z.null(), tolerance: z.null() })]);

export type CustodyGeofence = z.infer<typeof custodyGeofenceSchema>;
const storedGeofence = z.object({
    custody_latitude: z.number().nullable(),
    custody_longitude: z.number().nullable(),
    custody_geofence_tolerance_m: z.number()
});

export const siteCustodyGeofenceService = {
    async read(siteId: string, country: string) {
        const { data, error } = await supabase.from('sites')
            .select('custody_latitude,custody_longitude,custody_geofence_tolerance_m')
            .eq('id', siteId)
            .eq('country', country)
            .single();
        if (error) throw error;
        return storedGeofence.parse(data);
    },
    async save(siteId: string, input: CustodyGeofence) {
        const values = custodyGeofenceSchema.parse(input);
        const { data, error } = await supabase.rpc('configure_site_custody_geofence', {
            p_site: siteId,
            p_latitude: values.latitude,
            p_longitude: values.longitude,
            p_tolerance_m: values.tolerance
        });
        if (error) throw error;
        const confirmation = z.object({ saved: z.literal(true), siteId: z.string() }).parse(data);
        if (confirmation.siteId !== siteId) throw new Error('Facility geofence save could not be confirmed');
        return values;
    }
};
