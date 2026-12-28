export const PICK_AMEND_REASON_CODES = [
    { code: 'DAMAGED_IN_BIN', label: 'Damaged / Spoiled in Picking Bin' },
    { code: 'BIN_SHORTAGE', label: 'Physical Shortage in Bin (Stock Missing)' },
    { code: 'WRONG_SKU_SCANNED', label: 'Wrong SKU / Barcode Mismatch' },
    { code: 'CUSTOMER_CANCELLATION', label: 'Customer / Order Item Reduction' },
    { code: 'QUALITY_REJECT', label: 'Substandard / Expired Item Discarded' },
    { code: 'OTHER', label: 'Other Operational Discrepancy' },
] as const;

export type PickAmendReasonCode = typeof PICK_AMEND_REASON_CODES[number]['code'];

export const AUTHORIZED_PICK_AMENDMENT_ROLES = ['group_ceo', 'country_managing_director', 'regional_operations_manager', 'country_operations_director', 'warehouse_manager', 'store_manager', 'inventory_manager', 'regional_supply_chain_manager', 'assistant_store_manager', 'shift_supervisor', 'dispatch_supervisor', 'country_commercial_director', 'country_supply_chain_director'];
