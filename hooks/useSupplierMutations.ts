import { useMutation, useQueryClient } from '@tanstack/react-query';
import { suppliersService, type SupplierDraft } from '../services/suppliers.service';

export function useSupplierMutations() {
  const queryClient = useQueryClient();
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['suppliers'] });
  const createSupplier = useMutation({
    mutationFn: (draft: SupplierDraft) => suppliersService.create(draft),
    onSuccess: refresh
  });
  const verifySupplier = useMutation({
    mutationFn: ({ id }: { id: string }) => suppliersService.verifyProcurement(id),
    onSuccess: refresh
  });
  const verifySupplierSettlement = useMutation({
    mutationFn: ({ id, channel, accountName, accountReference }: {
      id: string;
      channel: 'Bank_Transfer' | 'Telebirr' | 'M_Pesa';
      accountName: string;
      accountReference: string;
    }) => suppliersService.verifySettlement(id, { channel, accountName, accountReference }),
    onSuccess: refresh
  });
  return { createSupplier, verifySupplier, verifySupplierSettlement };
}
