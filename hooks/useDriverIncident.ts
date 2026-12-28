import { useMutation } from '@tanstack/react-query';
import { driverIncidentsService } from '../services/driver-incidents.service';

export function useDriverIncident() {
    return useMutation({ mutationFn: driverIncidentsService.submit });
}
