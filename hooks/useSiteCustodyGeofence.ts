import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { siteCustodyGeofenceService, type CustodyGeofence } from '../services/site-custody-geofence.service';

export function useSiteCustodyGeofence(siteId: string, country: string) {
    const client = useQueryClient();
    const queryKey = ['site-custody-geofence', country, siteId];
    const query = useQuery({
        queryKey,
        queryFn: () => siteCustodyGeofenceService.read(siteId, country)
    });
    const save = useMutation({
        mutationFn: (input: CustodyGeofence) => siteCustodyGeofenceService.save(siteId, input),
        onSuccess: values => client.setQueryData(queryKey, {
            custody_latitude: values.latitude,
            custody_longitude: values.longitude,
            custody_geofence_tolerance_m: values.tolerance
        })
    });
    return { query, save };
}
