const readers = [
    'store_manager', 'assistant_store_manager', 'area_operations_manager', 'regional_operations_manager',
    'country_operations_director', 'country_managing_director', 'group_ceo', 'group_cfo',
    'country_finance_director', 'regional_finance_manager', 'accountant', 'auditor',
    'store_operations_auditor', 'country_compliance_manager', 'group_cae',
];

export function canViewStoreFinancials(role?: string) {
    return Boolean(role && readers.includes(role));
}
