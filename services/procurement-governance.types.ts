import type { CustomsDeclaration, FarmerProgram, InboundQCInspection, VendorContract } from '../types/procurement-zero-trust';

export const DEFAULT_PAGE_LIMIT = 25;
export const MAX_PAGE_LIMIT = 100;

export const SCORECARD_COLUMNS = 'id, supplier_id, country_code, evaluation_period, quality_score, delivery_score, pricing_score, compliance_score, overall_score, evaluator_id, evaluator_name, evaluator_role, notes, created_at';
export const CONTRACT_COLUMNS = 'id, supplier_id, country_code, contract_number, title, contract_type, status, start_date, end_date, payment_terms, auto_renew, agreed_margin_pct, notes, created_by, signed_off_by, signed_off_at, signed_off_role, created_at';
export const FARMER_PROGRAM_COLUMNS = 'id, country_code, program_name, cooperative_name, region, primary_crops, member_count, lead_contact, phone, fair_trade_certified, organic_certified, status, manager_name, created_at';
export const CUSTOMS_DECLARATION_COLUMNS = 'id, declaration_number, country_code, port_of_entry, transport_mode, carrier_name, bill_of_lading, letter_of_credit_ref, clearing_agent, customs_status, duty_amount, currency, eta, cleared_at, cleared_by, cleared_by_role, associated_po_numbers, specialist_id, specialist_name, notes, created_at';
export const INBOUND_QC_COLUMNS = 'id, po_id, po_number, site_id, country_code, inspector_id, inspector_name, inspector_role, inspection_date, sample_size, cold_chain_temp_celsius, temp_compliance_status, packaging_integrity, expiry_check, food_safety_passed, discrepancy_found, discrepancy_details, disposition, supervisor_notes, supervisor_waived_by, supervisor_waived_at, supervisor_waived_reason, created_at';

export function clampLimit(limit?: number): number {
  if (!Number.isFinite(limit) || !limit || limit < 1) return DEFAULT_PAGE_LIMIT;
  return Math.min(Math.floor(limit), MAX_PAGE_LIMIT);
}

export function requireCountryCode(countryCode?: string): string {
  const normalized = countryCode?.trim().toUpperCase();
  if (!normalized) {
    throw new Error('Country code is required for procurement governance operations.');
  }
  return normalized;
}

export interface VendorScorecardRow {
  id: string;
  supplier_id: string;
  country_code: string;
  evaluation_period: string;
  quality_score: number | string;
  delivery_score: number | string;
  pricing_score: number | string;
  compliance_score: number | string;
  overall_score: number | string;
  evaluator_id: string;
  evaluator_name: string;
  evaluator_role: string;
  notes?: string | null;
  created_at: string;
}

export interface VendorContractRow {
  id: string;
  supplier_id: string;
  country_code: string;
  contract_number: string;
  title: string;
  contract_type: string;
  status: VendorContract['status'];
  start_date: string;
  end_date: string;
  payment_terms: string;
  auto_renew: boolean;
  agreed_margin_pct?: number | string | null;
  notes?: string | null;
  created_by?: string | null;
  signed_off_by?: string | null;
  signed_off_at?: string | null;
  signed_off_role?: string | null;
  created_at: string;
}

export interface FarmerProgramRow {
  id: string;
  country_code: string;
  program_name: string;
  cooperative_name: string;
  region: string;
  primary_crops?: string[] | null;
  member_count?: number | string | null;
  lead_contact?: string | null;
  phone?: string | null;
  fair_trade_certified: boolean;
  organic_certified: boolean;
  status: FarmerProgram['status'];
  manager_name?: string | null;
  created_at: string;
}

export interface CustomsDeclarationRow {
  id: string;
  declaration_number: string;
  country_code: string;
  port_of_entry: string;
  transport_mode: CustomsDeclaration['transportMode'];
  carrier_name?: string | null;
  bill_of_lading?: string | null;
  letter_of_credit_ref?: string | null;
  clearing_agent?: string | null;
  customs_status: CustomsDeclaration['customsStatus'];
  duty_amount?: number | string | null;
  currency: string;
  eta?: string | null;
  cleared_at?: string | null;
  cleared_by?: string | null;
  cleared_by_role?: string | null;
  associated_po_numbers?: string[] | null;
  specialist_id?: string | null;
  specialist_name?: string | null;
  notes?: string | null;
  created_at: string;
}

export interface InboundQCInspectionRow {
  id: string;
  po_id?: string | null;
  po_number?: string | null;
  site_id?: string | null;
  country_code: string;
  inspector_id: string;
  inspector_name: string;
  inspector_role: string;
  inspection_date: string;
  sample_size: number | string;
  cold_chain_temp_celsius?: number | string | null;
  temp_compliance_status: InboundQCInspection['tempComplianceStatus'];
  packaging_integrity: InboundQCInspection['packagingIntegrity'];
  expiry_check: InboundQCInspection['expiryCheck'];
  food_safety_passed: boolean;
  discrepancy_found: boolean;
  discrepancy_details?: string | null;
  disposition: InboundQCInspection['disposition'];
  supervisor_notes?: string | null;
  supervisor_waived_by?: string | null;
  supervisor_waived_at?: string | null;
  supervisor_waived_reason?: string | null;
  created_at: string;
}
