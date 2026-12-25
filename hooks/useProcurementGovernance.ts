import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { procurementGovernanceService } from '../services/procurement-governance.service';
import type {
  CustomsDeclaration,
  FarmerProgram,
  InboundQCInspection,
  VendorContract,
  VendorScorecard
} from '../types/procurement-zero-trust';

const GOVERNANCE_KEY = 'procurement-governance';

export function useVendorScorecards(countryCode: string, enabled: boolean = true) {
  return useQuery({
    queryKey: [GOVERNANCE_KEY, 'scorecards', countryCode],
    queryFn: () => procurementGovernanceService.getScorecards(countryCode),
    enabled: enabled && Boolean(countryCode),
    staleTime: 30_000,
  });
}

export function useCreateVendorScorecard(countryCode: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (scorecard: Omit<VendorScorecard, 'id' | 'createdAt'>) =>
      procurementGovernanceService.createScorecard(scorecard),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GOVERNANCE_KEY, 'scorecards', countryCode] });
    },
  });
}

export function useVendorContracts(countryCode: string, enabled: boolean = true) {
  return useQuery({
    queryKey: [GOVERNANCE_KEY, 'contracts', countryCode],
    queryFn: () => procurementGovernanceService.getContracts(countryCode),
    enabled: enabled && Boolean(countryCode),
    staleTime: 30_000,
  });
}

export function useCreateVendorContract(countryCode: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (contract: Omit<VendorContract, 'id' | 'createdAt'>) =>
      procurementGovernanceService.createContract(contract),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GOVERNANCE_KEY, 'contracts', countryCode] });
    },
  });
}

export function useAuthorizeVendorContract(countryCode: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: {
      contractId: string;
      signedOffBy: string;
      signedOffRole: string;
      notes?: string;
    }) => procurementGovernanceService.authorizeContract(params),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GOVERNANCE_KEY, 'contracts', countryCode] });
    },
  });
}

export function useFarmerPrograms(countryCode: string, enabled: boolean = true) {
  return useQuery({
    queryKey: [GOVERNANCE_KEY, 'farmers', countryCode],
    queryFn: () => procurementGovernanceService.getFarmerPrograms(countryCode),
    enabled: enabled && Boolean(countryCode),
    staleTime: 30_000,
  });
}

export function useCreateFarmerProgram(countryCode: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (program: Omit<FarmerProgram, 'id' | 'createdAt'>) =>
      procurementGovernanceService.createFarmerProgram(program),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GOVERNANCE_KEY, 'farmers', countryCode] });
    },
  });
}

export function useCustomsDeclarations(countryCode: string, enabled: boolean = true) {
  return useQuery({
    queryKey: [GOVERNANCE_KEY, 'customs', countryCode],
    queryFn: () => procurementGovernanceService.getCustomsDeclarations(countryCode),
    enabled: enabled && Boolean(countryCode),
    staleTime: 30_000,
  });
}

export function useCreateCustomsDeclaration(countryCode: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (declaration: Omit<CustomsDeclaration, 'id' | 'createdAt'>) =>
      procurementGovernanceService.createCustomsDeclaration(declaration),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GOVERNANCE_KEY, 'customs', countryCode] });
    },
  });
}

export function useAuthorizeCustomsRelease(countryCode: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: {
      declarationId: string;
      clearedBy: string;
      clearedByRole: string;
      notes?: string;
    }) => procurementGovernanceService.authorizeCustomsRelease(params),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GOVERNANCE_KEY, 'customs', countryCode] });
    },
  });
}

export function useInboundQCInspections(countryCode: string, enabled: boolean = true) {
  return useQuery({
    queryKey: [GOVERNANCE_KEY, 'inbound-qc', countryCode],
    queryFn: () => procurementGovernanceService.getInboundQCInspections(countryCode),
    enabled: enabled && Boolean(countryCode),
    staleTime: 30_000,
  });
}

export function useCreateInboundQCInspection(countryCode: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (inspection: Omit<InboundQCInspection, 'id' | 'createdAt'>) =>
      procurementGovernanceService.createInboundQCInspection(inspection),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GOVERNANCE_KEY, 'inbound-qc', countryCode] });
    },
  });
}

export function useSignOffQCWaiver(countryCode: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: {
      inspectionId: string;
      supervisorName: string;
      supervisorRole: string;
      waiverReason?: string;
      newDisposition?: InboundQCInspection['disposition'];
    }) => procurementGovernanceService.signOffQCWaiver(params),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: [GOVERNANCE_KEY, 'inbound-qc', countryCode] });
    },
  });
}
