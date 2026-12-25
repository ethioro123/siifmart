import { supabase } from '../lib/supabase';
import { logger } from '../utils/logger';
import { getCountryProfile } from '../utils/localization';
import { systemLogsService } from './system-logs.service';
import type {
  VendorScorecard,
  VendorContract,
  FarmerProgram,
  CustomsDeclaration,
  InboundQCInspection
} from '../types/procurement-zero-trust';

const DEFAULT_PAGE_LIMIT = 25;
const MAX_PAGE_LIMIT = 100;

const SCORECARD_COLUMNS = 'id, supplier_id, country_code, evaluation_period, quality_score, delivery_score, pricing_score, compliance_score, overall_score, evaluator_id, evaluator_name, evaluator_role, notes, created_at';
const CONTRACT_COLUMNS = 'id, supplier_id, country_code, contract_number, title, contract_type, status, start_date, end_date, payment_terms, auto_renew, agreed_margin_pct, notes, created_by, signed_off_by, signed_off_at, signed_off_role, created_at';
const FARMER_PROGRAM_COLUMNS = 'id, country_code, program_name, cooperative_name, region, primary_crops, member_count, lead_contact, phone, fair_trade_certified, organic_certified, status, manager_name, created_at';
const CUSTOMS_DECLARATION_COLUMNS = 'id, declaration_number, country_code, port_of_entry, transport_mode, carrier_name, bill_of_lading, letter_of_credit_ref, clearing_agent, customs_status, duty_amount, currency, eta, cleared_at, cleared_by, cleared_by_role, associated_po_numbers, specialist_id, specialist_name, notes, created_at';
const INBOUND_QC_COLUMNS = 'id, po_id, po_number, site_id, country_code, inspector_id, inspector_name, inspector_role, inspection_date, sample_size, cold_chain_temp_celsius, temp_compliance_status, packaging_integrity, expiry_check, food_safety_passed, discrepancy_found, discrepancy_details, disposition, supervisor_notes, supervisor_waived_by, supervisor_waived_at, supervisor_waived_reason, created_at';

function clampLimit(limit?: number): number {
  if (!Number.isFinite(limit) || !limit || limit < 1) return DEFAULT_PAGE_LIMIT;
  return Math.min(Math.floor(limit), MAX_PAGE_LIMIT);
}

function requireCountryCode(countryCode?: string): string {
  const normalized = countryCode?.trim().toUpperCase();
  if (!normalized) {
    throw new Error('Country code is required for procurement governance operations.');
  }
  return normalized;
}

interface VendorScorecardRow {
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

interface VendorContractRow {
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

interface FarmerProgramRow {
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

interface CustomsDeclarationRow {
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

interface InboundQCInspectionRow {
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

export const procurementGovernanceService = {
  // ==========================================
  // VENDOR RELATIONS: SCORECARDS
  // ==========================================
  async getScorecards(countryCode: string, limit: number = DEFAULT_PAGE_LIMIT): Promise<VendorScorecard[]> {
    const cc = requireCountryCode(countryCode);
    const { data, error } = await supabase
      .from('vendor_scorecards')
      .select(SCORECARD_COLUMNS)
      .eq('country_code', cc)
      .order('created_at', { ascending: false })
      .limit(clampLimit(limit));

    if (error) {
      logger.error('ProcurementGovernance', 'Failed to load vendor_scorecards', { countryCode: cc, error: error.message });
      throw error;
    }

    return ((data || []) as VendorScorecardRow[]).map((s) => ({
      id: s.id,
      supplierId: s.supplier_id,
      countryCode: s.country_code,
      evaluationPeriod: s.evaluation_period,
      qualityScore: Number(s.quality_score),
      deliveryScore: Number(s.delivery_score),
      pricingScore: Number(s.pricing_score),
      complianceScore: Number(s.compliance_score),
      overallScore: Number(s.overall_score),
      evaluatorId: s.evaluator_id,
      evaluatorName: s.evaluator_name,
      evaluatorRole: s.evaluator_role,
      notes: s.notes ?? undefined,
      createdAt: s.created_at
    }));
  },

  async createScorecard(scorecard: Omit<VendorScorecard, 'id' | 'createdAt'>) {
    const db = {
      supplier_id: scorecard.supplierId,
      country_code: requireCountryCode(scorecard.countryCode),
      evaluation_period: scorecard.evaluationPeriod,
      quality_score: scorecard.qualityScore,
      delivery_score: scorecard.deliveryScore,
      pricing_score: scorecard.pricingScore,
      compliance_score: scorecard.complianceScore,
      overall_score: scorecard.overallScore,
      evaluator_id: scorecard.evaluatorId,
      evaluator_name: scorecard.evaluatorName,
      evaluator_role: scorecard.evaluatorRole,
      notes: scorecard.notes || null
    };

    const { data, error } = await supabase
      .from('vendor_scorecards')
      .insert(db)
      .select(SCORECARD_COLUMNS)
      .single();
    if (error) throw error;
    return data;
  },

  // ==========================================
  // VENDOR RELATIONS: CONTRACTS
  // ==========================================
  async getContracts(countryCode: string, limit: number = DEFAULT_PAGE_LIMIT): Promise<VendorContract[]> {
    const cc = requireCountryCode(countryCode);
    const { data, error } = await supabase
      .from('vendor_contracts')
      .select(CONTRACT_COLUMNS)
      .eq('country_code', cc)
      .order('created_at', { ascending: false })
      .limit(clampLimit(limit));

    if (error) {
      logger.error('ProcurementGovernance', 'Failed to load vendor_contracts', { countryCode: cc, error: error.message });
      throw error;
    }

    return ((data || []) as VendorContractRow[]).map((c) => ({
      id: c.id,
      supplierId: c.supplier_id,
      countryCode: c.country_code,
      contractNumber: c.contract_number,
      title: c.title,
      contractType: c.contract_type,
      status: c.status,
      startDate: c.start_date,
      endDate: c.end_date,
      paymentTerms: c.payment_terms,
      autoRenew: Boolean(c.auto_renew),
      agreedMarginPct: c.agreed_margin_pct != null ? Number(c.agreed_margin_pct) : undefined,
      notes: c.notes ?? undefined,
      createdBy: c.created_by ?? undefined,
      signedOffBy: c.signed_off_by ?? undefined,
      signedOffAt: c.signed_off_at ?? undefined,
      signedOffRole: c.signed_off_role ?? undefined,
      createdAt: c.created_at
    }));
  },

  async createContract(contract: Omit<VendorContract, 'id' | 'createdAt'>) {
    const db = {
      supplier_id: contract.supplierId,
      country_code: requireCountryCode(contract.countryCode),
      contract_number: contract.contractNumber,
      title: contract.title,
      contract_type: contract.contractType,
      status: contract.status || 'Active',
      start_date: contract.startDate,
      end_date: contract.endDate,
      payment_terms: contract.paymentTerms,
      auto_renew: contract.autoRenew || false,
      agreed_margin_pct: contract.agreedMarginPct ?? null,
      notes: contract.notes || null,
      created_by: contract.createdBy || 'Authorized Manager',
      signed_off_by: contract.signedOffBy || null,
      signed_off_at: contract.signedOffAt || null,
      signed_off_role: contract.signedOffRole || null
    };

    const { data, error } = await supabase
      .from('vendor_contracts')
      .insert(db)
      .select(CONTRACT_COLUMNS)
      .single();
    if (error) throw error;
    return data;
  },

  async authorizeContract(params: {
    contractId: string;
    signedOffBy: string;
    signedOffRole: string;
    notes?: string;
  }) {
    const { contractId, signedOffBy, signedOffRole, notes } = params;
    const now = new Date().toISOString();
    const updateData: {
      status: VendorContract['status'];
      signed_off_by: string;
      signed_off_at: string;
      signed_off_role: string;
      notes?: string;
    } = {
      status: 'Active',
      signed_off_by: signedOffBy,
      signed_off_at: now,
      signed_off_role: signedOffRole
    };
    if (notes) updateData.notes = notes;

    const { data, error } = await supabase
      .from('vendor_contracts')
      .update(updateData)
      .eq('id', contractId)
      .select(CONTRACT_COLUMNS)
      .single();

    if (error) throw error;

    try {
      await systemLogsService.create({
        action: 'VENDOR_CONTRACT_AUTHORIZED',
        module: 'Procurement',
        user_name: signedOffBy,
        details: `Vendor contract ${data.contract_number} (${data.title}) signed off & authorized by ${signedOffBy} (${signedOffRole})`
      });
    } catch (logErr) {
      logger.warn('ProcurementGovernance', 'Audit log for contract authorization failed', { error: String(logErr) });
    }

    return data;
  },

  // ==========================================
  // VENDOR RELATIONS: FARMER PROGRAMS
  // ==========================================
  async getFarmerPrograms(countryCode: string, limit: number = DEFAULT_PAGE_LIMIT): Promise<FarmerProgram[]> {
    const cc = requireCountryCode(countryCode);
    const { data, error } = await supabase
      .from('farmer_programs')
      .select(FARMER_PROGRAM_COLUMNS)
      .eq('country_code', cc)
      .order('created_at', { ascending: false })
      .limit(clampLimit(limit));

    if (error) {
      logger.error('ProcurementGovernance', 'Failed to load farmer_programs', { countryCode: cc, error: error.message });
      throw error;
    }

    return ((data || []) as FarmerProgramRow[]).map((f) => ({
      id: f.id,
      countryCode: f.country_code,
      programName: f.program_name,
      cooperativeName: f.cooperative_name,
      region: f.region,
      primaryCrops: f.primary_crops || [],
      memberCount: Number(f.member_count || 0),
      leadContact: f.lead_contact ?? undefined,
      phone: f.phone ?? undefined,
      fairTradeCertified: Boolean(f.fair_trade_certified),
      organicCertified: Boolean(f.organic_certified),
      status: f.status,
      managerName: f.manager_name ?? undefined,
      createdAt: f.created_at
    }));
  },

  async createFarmerProgram(program: Omit<FarmerProgram, 'id' | 'createdAt'>) {
    const db = {
      country_code: requireCountryCode(program.countryCode),
      program_name: program.programName,
      cooperative_name: program.cooperativeName,
      region: program.region,
      primary_crops: program.primaryCrops,
      member_count: program.memberCount,
      lead_contact: program.leadContact || null,
      phone: program.phone || null,
      fair_trade_certified: program.fairTradeCertified,
      organic_certified: program.organicCertified,
      status: program.status || 'Active',
      manager_name: program.managerName || 'Vendor Relations Manager'
    };

    const { data, error } = await supabase
      .from('farmer_programs')
      .insert(db)
      .select(FARMER_PROGRAM_COLUMNS)
      .single();
    if (error) throw error;
    return data;
  },

  // ==========================================
  // CUSTOMS & IMPORT DECLARATIONS
  // ==========================================
  async getCustomsDeclarations(countryCode: string, limit: number = DEFAULT_PAGE_LIMIT): Promise<CustomsDeclaration[]> {
    const cc = requireCountryCode(countryCode);
    const { data, error } = await supabase
      .from('customs_declarations')
      .select(CUSTOMS_DECLARATION_COLUMNS)
      .eq('country_code', cc)
      .order('created_at', { ascending: false })
      .limit(clampLimit(limit));

    if (error) {
      logger.error('ProcurementGovernance', 'Failed to load customs_declarations', { countryCode: cc, error: error.message });
      throw error;
    }

    return ((data || []) as CustomsDeclarationRow[]).map((c) => ({
      id: c.id,
      declarationNumber: c.declaration_number,
      countryCode: c.country_code,
      portOfEntry: c.port_of_entry,
      transportMode: c.transport_mode,
      carrierName: c.carrier_name ?? undefined,
      billOfLading: c.bill_of_lading ?? undefined,
      letterOfCreditRef: c.letter_of_credit_ref ?? undefined,
      clearingAgent: c.clearing_agent ?? undefined,
      customsStatus: c.customs_status,
      dutyAmount: Number(c.duty_amount || 0),
      currency: c.currency,
      eta: c.eta ?? undefined,
      clearedAt: c.cleared_at ?? undefined,
      clearedBy: c.cleared_by ?? undefined,
      clearedByRole: c.cleared_by_role ?? undefined,
      associatedPoNumbers: c.associated_po_numbers || [],
      specialistId: c.specialist_id ?? undefined,
      specialistName: c.specialist_name ?? undefined,
      notes: c.notes ?? undefined,
      createdAt: c.created_at
    }));
  },

  async createCustomsDeclaration(declaration: Omit<CustomsDeclaration, 'id' | 'createdAt'>) {
    const cc = requireCountryCode(declaration.countryCode);
    const defaultCurrency = getCountryProfile(cc).currency;
    const db = {
      declaration_number: declaration.declarationNumber,
      country_code: cc,
      port_of_entry: declaration.portOfEntry,
      transport_mode: declaration.transportMode,
      carrier_name: declaration.carrierName || null,
      bill_of_lading: declaration.billOfLading || null,
      letter_of_credit_ref: declaration.letterOfCreditRef || null,
      clearing_agent: declaration.clearingAgent || null,
      customs_status: declaration.customsStatus || 'Submitted',
      duty_amount: declaration.dutyAmount || 0,
      currency: declaration.currency || defaultCurrency,
      eta: declaration.eta || null,
      associated_po_numbers: declaration.associatedPoNumbers || [],
      specialist_id: declaration.specialistId || 'USR',
      specialist_name: declaration.specialistName || 'Customs Specialist',
      notes: declaration.notes || null
    };

    const { data, error } = await supabase
      .from('customs_declarations')
      .insert(db)
      .select(CUSTOMS_DECLARATION_COLUMNS)
      .single();
    if (error) throw error;
    return data;
  },

  async authorizeCustomsRelease(params: {
    declarationId: string;
    clearedBy: string;
    clearedByRole: string;
    notes?: string;
  }) {
    const { declarationId, clearedBy, clearedByRole, notes } = params;
    const now = new Date().toISOString();
    const updateData: {
      customs_status: CustomsDeclaration['customsStatus'];
      cleared_at: string;
      cleared_by: string;
      cleared_by_role: string;
      notes?: string;
    } = {
      customs_status: 'Cleared',
      cleared_at: now,
      cleared_by: clearedBy,
      cleared_by_role: clearedByRole
    };
    if (notes) updateData.notes = notes;

    const { data, error } = await supabase
      .from('customs_declarations')
      .update(updateData)
      .eq('id', declarationId)
      .select(CUSTOMS_DECLARATION_COLUMNS)
      .single();

    if (error) throw error;

    try {
      await systemLogsService.create({
        action: 'CUSTOMS_RELEASE_AUTHORIZED',
        module: 'Procurement',
        user_name: clearedBy,
        details: `Customs declaration ${data.declaration_number} (${data.port_of_entry}) authorized & cleared by ${clearedBy} (${clearedByRole})`
      });
    } catch (logErr) {
      logger.warn('ProcurementGovernance', 'Audit log for customs release failed', { error: String(logErr) });
    }

    return data;
  },

  // ==========================================
  // INBOUND DOCK QC INSPECTIONS
  // ==========================================
  async getInboundQCInspections(countryCode: string, limit: number = DEFAULT_PAGE_LIMIT): Promise<InboundQCInspection[]> {
    const cc = requireCountryCode(countryCode);
    const { data, error } = await supabase
      .from('inbound_qc_inspections')
      .select(INBOUND_QC_COLUMNS)
      .eq('country_code', cc)
      .order('created_at', { ascending: false })
      .limit(clampLimit(limit));

    if (error) {
      logger.error('ProcurementGovernance', 'Failed to load inbound_qc_inspections', { countryCode: cc, error: error.message });
      throw error;
    }

    return ((data || []) as InboundQCInspectionRow[]).map((q) => ({
      id: q.id,
      poId: q.po_id ?? undefined,
      poNumber: q.po_number ?? undefined,
      siteId: q.site_id ?? undefined,
      countryCode: q.country_code,
      inspectorId: q.inspector_id,
      inspectorName: q.inspector_name,
      inspectorRole: q.inspector_role,
      inspectionDate: q.inspection_date,
      sampleSize: Number(q.sample_size),
      coldChainTempCelsius: q.cold_chain_temp_celsius != null ? Number(q.cold_chain_temp_celsius) : undefined,
      tempComplianceStatus: q.temp_compliance_status,
      packagingIntegrity: q.packaging_integrity,
      expiryCheck: q.expiry_check,
      foodSafetyPassed: Boolean(q.food_safety_passed),
      discrepancyFound: Boolean(q.discrepancy_found),
      discrepancyDetails: q.discrepancy_details ?? undefined,
      disposition: q.disposition,
      supervisorNotes: q.supervisor_notes ?? undefined,
      supervisorWaivedBy: q.supervisor_waived_by ?? undefined,
      supervisorWaivedAt: q.supervisor_waived_at ?? undefined,
      supervisorWaivedReason: q.supervisor_waived_reason ?? undefined,
      createdAt: q.created_at
    }));
  },

  async createInboundQCInspection(inspection: Omit<InboundQCInspection, 'id' | 'createdAt'>) {
    const db = {
      po_id: inspection.poId || null,
      po_number: inspection.poNumber || null,
      site_id: inspection.siteId || null,
      country_code: requireCountryCode(inspection.countryCode),
      inspector_id: inspection.inspectorId,
      inspector_name: inspection.inspectorName,
      inspector_role: inspection.inspectorRole || 'inbound_qc_inspector',
      inspection_date: inspection.inspectionDate || new Date().toISOString(),
      sample_size: inspection.sampleSize || 10,
      cold_chain_temp_celsius: inspection.coldChainTempCelsius ?? null,
      temp_compliance_status: inspection.tempComplianceStatus || 'Compliant',
      packaging_integrity: inspection.packagingIntegrity || 'Passed',
      expiry_check: inspection.expiryCheck || 'Passed',
      food_safety_passed: inspection.foodSafetyPassed,
      discrepancy_found: inspection.discrepancyFound,
      discrepancy_details: inspection.discrepancyDetails || null,
      disposition: inspection.disposition || 'Accepted',
      supervisor_notes: inspection.supervisorNotes || null
    };

    const { data, error } = await supabase
      .from('inbound_qc_inspections')
      .insert(db)
      .select(INBOUND_QC_COLUMNS)
      .single();
    if (error) throw error;
    return data;
  },

  async signOffQCWaiver(params: {
    inspectionId: string;
    supervisorName: string;
    supervisorRole: string;
    waiverReason?: string;
    newDisposition?: InboundQCInspection['disposition'];
  }) {
    const { inspectionId, supervisorName, supervisorRole, waiverReason, newDisposition = 'Conditionally Accepted' } = params;
    const now = new Date().toISOString();
    const updateData: {
      disposition: InboundQCInspection['disposition'];
      supervisor_waived_by: string;
      supervisor_waived_at: string;
      supervisor_waived_reason: string;
      supervisor_notes?: string;
    } = {
      disposition: newDisposition,
      supervisor_waived_by: supervisorName,
      supervisor_waived_at: now,
      supervisor_waived_reason: waiverReason || 'Supervisor conditional acceptance sign-off'
    };
    if (waiverReason) {
      updateData.supervisor_notes = `[WAIVER BY ${supervisorName} (${supervisorRole}) on ${now}]: ${waiverReason}`;
    }

    const { data, error } = await supabase
      .from('inbound_qc_inspections')
      .update(updateData)
      .eq('id', inspectionId)
      .select(INBOUND_QC_COLUMNS)
      .single();

    if (error) throw error;

    try {
      await systemLogsService.create({
        action: 'INBOUND_QC_WAIVER_SIGNED',
        module: 'Procurement',
        user_name: supervisorName,
        details: `Dock QC inspection for PO ${data.po_number || data.id} signed off with waiver (${newDisposition}) by ${supervisorName} (${supervisorRole})`
      });
    } catch (logErr) {
      logger.warn('ProcurementGovernance', 'Audit log for QC waiver sign-off failed', { error: String(logErr) });
    }

    return data;
  }
};
