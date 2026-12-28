import { useMutation, useQueryClient } from '@tanstack/react-query';
import { packingExecutionService } from '../services/packing-execution.service';

export function useStartPackJob() {
    const client = useQueryClient();
    return useMutation({
        mutationFn: packingExecutionService.start,
        onSuccess: () => { void client.invalidateQueries({ queryKey: ['jobs'] }); }
    });
}
