import { supabase } from '../lib/supabase';
import type { SystemConfig } from '../types';
import { getEffectiveCountry, getCountryProfile, COUNTRY_LEGAL_DEFAULTS } from '../utils/localization';
import { logger } from '../utils/logger';
import { LIVE_SYSTEM_CONFIG_COLUMNS, FIELD_TO_DB_MAP } from './config-schema';

interface RawSystemConfigRow extends Record<string, unknown> {
    country?: string;
    currency?: string;
    timezone?: string;
    store_name?: string;
    slogan?: string;
    logo_url?: string;
    brand_color?: string;
    legal_business_name?: string;
    tax_vat_number?: string;
    registered_address?: string;
    support_contact?: string;
    support_phone?: string;
    date_format?: SystemConfig['dateFormat'];
    number_format?: SystemConfig['numberFormat'];
    language?: SystemConfig['language'];
    tax_rate?: number;
    tax_authority?: string;
    compliance_standard?: string;
    e_tims_enabled?: boolean;
    country_configs?: Record<string, Partial<SystemConfig> | null>;
    role_policies?: SystemConfig['rolePolicies'];
    role_permissions?: SystemConfig['rolePermissions'];
    low_stock_threshold?: number;
    fefo_rotation?: boolean;
    bin_scan?: boolean;
    enable_loyalty?: boolean;
    enable_wms?: boolean;
    multi_currency?: boolean;
    require_shift_closure?: boolean;
    pos_terminal_id?: string;
    pos_register_mode?: SystemConfig['posRegisterMode'];
    pos_guest_checkout?: boolean;
    pos_block_negative_stock?: boolean;
    pos_digital_receipts?: boolean;
    pos_auto_print?: boolean;
    payment_cash?: boolean;
    payment_card?: boolean;
    payment_mobile_money?: boolean;
    payment_store_credit?: boolean;
    fiscal_year_start?: string;
    accounting_method?: SystemConfig['accountingMethod'];
    tax_inclusive?: boolean;
    tax_on_selling?: boolean;
    tax_on_purchasing?: boolean;
    default_vat_rate?: number;
    withholding_tax?: number;
    max_petty_cash?: number;
    expense_approval_limit?: number;
    default_credit_limit?: number;
    receiving_logic?: string;
    qc_sampling_rate?: number;
    qc_block_on_failure?: boolean;
    putaway_logic?: SystemConfig['putawayLogic'];
    require_putaway_quantity_entry?: boolean;
    over_receive_tolerance_pct?: number;
    po_price_apply_at?: SystemConfig['poPriceApplyAt'];
    print_price_tag_at?: SystemConfig['printPriceTagAt'];
    rotation_policy?: SystemConfig['rotationPolicy'];
    require_expiry?: boolean;
    cycle_count_strategy?: SystemConfig['cycleCountStrategy'];
    max_cycle_count_recounts?: number;
    require_second_counter_on_variance?: boolean;
    exchange_rates?: SystemConfig['exchangeRates'];
    picking_method?: SystemConfig['pickingMethod'];
    strict_scanning?: boolean;
    require_pick_quantity_entry?: boolean;
    require_pack_security_seal?: boolean;
    require_pack_carton_weight?: boolean;
    pack_weight_tolerance_pct?: number;
    reserve_stock_buffer?: number;
    webhook_order_created?: string;
    webhook_inventory_low?: string;
    webhook_customer_signup?: string;
    scale_ip_address?: string;
    scanner_com_port?: string;
    pos_receipt_logo?: string;
    pos_receipt_show_logo?: boolean;
    pos_receipt_header?: string;
    pos_receipt_footer?: string;
    pos_receipt_address?: string;
    pos_receipt_phone?: string;
    pos_receipt_email?: string;
    pos_receipt_tax_id?: string;
    pos_receipt_policy?: string;
    pos_receipt_social_handle?: string;
    pos_receipt_enable_qr?: boolean;
    pos_receipt_qr_link?: string;
    pos_receipt_width?: SystemConfig['posReceiptWidth'];
    pos_receipt_font?: SystemConfig['posReceiptFont'];
    tax_jurisdictions?: SystemConfig['taxJurisdictions'];
    bonus_enabled?: boolean;
    bonus_tiers?: SystemConfig['bonusTiers'];
    bonus_payout_frequency?: SystemConfig['bonusPayoutFrequency'];
    warehouse_points_eligible_roles?: SystemConfig['warehousePointsEligibleRoles'];
    warehouse_point_rules?: SystemConfig['warehousePointRules'];
    pos_bonus_enabled?: boolean;
    pos_bonus_tiers?: SystemConfig['posBonusTiers'];
    pos_bonus_payout_frequency?: SystemConfig['posBonusPayoutFrequency'];
    pos_role_distribution?: SystemConfig['posRoleDistribution'];
    pos_point_rules?: SystemConfig['posPointRules'];
    enforce_regional_zoning?: boolean;
    mpesa_till_enabled?: boolean;
    mpesa_till_number?: string;
    mpesa_till_name?: string;
    mpesa_stk_enabled?: boolean;
    mpesa_stk_shortcode?: string;
    mpesa_passkey?: string;
    mpesa_consumer_key?: string;
    mpesa_consumer_secret?: string;
    mpesa_environment?: SystemConfig['mpesaEnvironment'];
    mpesa_paybill_enabled?: boolean;
    mpesa_paybill_number?: string;
    mpesa_paybill_account?: string;
    airtel_money_enabled?: boolean;
    airtel_till_number?: string;
    airtel_merchant_name?: string;
    telebirr_enabled?: boolean;
    telebirr_merchant_id?: string;
    cbe_birr_enabled?: boolean;
    cbe_birr_merchant_code?: string;
}

function redactConfigSecrets(config: Partial<SystemConfig>): Partial<SystemConfig> {
    const {
        managerSecurityPin: _pin,
        centralHqCashRefundOtp: _otp,
        mpesaPasskey: _passkey,
        mpesaConsumerKey: _key,
        mpesaConsumerSecret: _secret,
        ...safe
    } = config;
    return safe;
}

export const systemConfigService = {
    async getSettings(): Promise<SystemConfig> {
        // Zero-Trust Security: Purge any legacy unencrypted configuration/secrets from browser storage
        if (typeof localStorage !== 'undefined') {
            try {
                localStorage.removeItem('siifmart_system_config');
            } catch {
                // Safe ignore
            }
        }

        const { data, error } = await supabase.rpc('get_sanitized_system_config');
        if (error) throw error;
        if (!data || typeof data !== 'object' || Array.isArray(data)) {
            throw new Error('The secure settings endpoint returned an invalid response.');
        }
        return this._mapSettings(data);
    },

    async updateSettings(updates: Partial<SystemConfig>, userName: string): Promise<Partial<SystemConfig>> {
        // Enforce explicit column allowlist: only send columns confirmed to exist in system_config
        const finalUpdates: Record<string, unknown> = {
            id: '00000000-0000-0000-0000-000000000001',
            updated_at: new Date().toISOString(),
            updated_by: userName
        };

        for (const [key, value] of Object.entries(updates)) {
            if (value === undefined) continue;
            const dbKey = FIELD_TO_DB_MAP[key] || key;
            if (LIVE_SYSTEM_CONFIG_COLUMNS.has(dbKey)) {
                finalUpdates[dbKey] = value;
            }
        }
        if (Object.keys(finalUpdates).length === 3) {
            throw new Error('None of the requested settings have a supported persistence field.');
        }

        try {
            const { data, error } = await supabase
                .from('system_config')
                .update(finalUpdates)
                .eq('id', '00000000-0000-0000-0000-000000000001')
                .select('id')
                .maybeSingle();

            if (error) {
                logger.error('systemConfigService', 'Failed to update system_config in Supabase', error);
                throw error;
            }
            if (!data) throw new Error('System settings could not be updated for this account.');
            const safeUpdates = redactConfigSecrets(updates);
            if (!updates.countryConfigs) return safeUpdates;
            const countryConfigs = Object.fromEntries(Object.entries(updates.countryConfigs).map(([code, config]) => {
                return [code, redactConfigSecrets(config)];
            }));
            return { ...safeUpdates, countryConfigs };
        } catch (err) {
            logger.error('systemConfigService', 'Failed to update system_config', err);
            throw err;
        }
    },

    async uploadFile(file: File, path: string): Promise<string> {
        const fileExt = file.name.split('.').pop();
        const fileName = `${Math.random().toString(36).substring(2)}.${fileExt}`;
        const filePath = `${path}/${fileName}`;

        const { error: uploadError } = await supabase.storage
            .from('system-assets')
            .upload(filePath, file);

        if (uploadError) throw uploadError;

        const { data } = supabase.storage
            .from('system-assets')
            .getPublicUrl(filePath);

        return data.publicUrl;
    },

    async initializeStorage(): Promise<void> {
        try {
            const BUCKET_NAME = 'system-assets';
            const { data: buckets, error: listError } = await supabase.storage.listBuckets();

            if (listError) {
                // If we can't list buckets, it's likely an RLS/Permission issue on the Storage API
                if (listError.message.toLowerCase().includes('row-level security') || listError.message.toLowerCase().includes('permission')) {
                } else {
                    logger.warn('systemConfigService', `[Storage] Could not list buckets: ${listError.message}`);
                }
                return;
            }

            const exists = buckets?.some(b => b.name === BUCKET_NAME);

            if (!exists) {
                const { error: createError } = await supabase.storage.createBucket(BUCKET_NAME, {
                    public: true,
                    fileSizeLimit: 10 * 1024 * 1024 // 10MB
                });

                if (createError) {
                    if (createError.message.toLowerCase().includes('row-level security')) {
                        logger.warn('systemConfigService', `[Storage] RLS Restriction: Cannot create '${BUCKET_NAME}' bucket from client. Please run the SQL migration or create it manually.`);
                    } else {
                        logger.warn('systemConfigService', `[Storage] Could not create '${BUCKET_NAME}' bucket: ${createError.message}`);
                    }
                } else {
                }
            }
        } catch (err) {
            logger.warn('systemConfigService', '[Storage] Error in initializeStorage', { error: err instanceof Error ? err.message : String(err) });
        }
    },

    _mapSettings(raw: RawSystemConfigRow, overrides?: Partial<SystemConfig>): SystemConfig {
        const data = raw;
        const country = getEffectiveCountry({
            country: overrides?.country || data.country,
            currency: overrides?.currency || data.currency,
            timezone: overrides?.timezone || data.timezone
        });
        const profile = getCountryProfile(country);
        const isKe = country === 'KE';
        const configuredCountryConfigs = overrides?.countryConfigs ?? data.country_configs ?? {};
        const countryConfigs = Object.fromEntries(
            Object.entries(configuredCountryConfigs as Record<string, Partial<SystemConfig> | null>).map(([code, config]) => {
                const safeConfig = config || {};
                return [code, {
                    ...safeConfig,
                    receivingLogic: safeConfig.receivingLogic === 'verified' ? 'verified' : 'blind',
                }];
            })
        ) as Record<string, Partial<SystemConfig>>;
        const configuredReceivingLogic = overrides?.receivingLogic ?? data.receiving_logic;

        return {
            storeName: overrides?.storeName ?? data.store_name ?? 'SIIFMART',
            slogan: overrides?.slogan ?? data.slogan ?? 'Little Grocery • Big Care',
            logoUrl: overrides?.logoUrl ?? data.logo_url,
            brandColor: overrides?.brandColor ?? data.brand_color,
            legalBusinessName: overrides?.legalBusinessName ?? data.legal_business_name ?? COUNTRY_LEGAL_DEFAULTS[country]?.legalBusinessName,
            taxVatNumber: overrides?.taxVatNumber ?? data.tax_vat_number ?? COUNTRY_LEGAL_DEFAULTS[country]?.taxVatNumber,
            registeredAddress: overrides?.registeredAddress ?? data.registered_address ?? COUNTRY_LEGAL_DEFAULTS[country]?.registeredAddress,
            supportContact: overrides?.supportContact ?? data.support_contact,
            supportPhone: overrides?.supportPhone ?? data.support_phone,
            country,
            currency: overrides?.currency ?? (data.currency === 'KES' ? 'KSh' : (data.currency || profile.currency)),
            timezone: overrides?.timezone ?? (data.timezone || profile.timezone),
            dateFormat: overrides?.dateFormat ?? data.date_format ?? profile.dateFormat ?? 'DD/MM/YYYY',
            numberFormat: overrides?.numberFormat ?? data.number_format ?? profile.numberFormat ?? '1,000.00',
            language: overrides?.language ?? (country !== 'ET' && (data.language === 'am' || data.language === 'or')
                ? 'en'
                : (data.language || 'en')),
            taxRate: overrides?.taxRate ?? data.tax_rate ?? profile.taxRate,
            taxAuthority: overrides?.taxAuthority ?? data.tax_authority ?? profile.taxAuthority,
            complianceStandard: overrides?.complianceStandard ?? data.compliance_standard ?? profile.complianceStandard,
            eTimsEnabled: overrides?.eTimsEnabled ?? data.e_tims_enabled ?? isKe,
            countryConfigs,
            rolePolicies: overrides?.rolePolicies ?? data.role_policies,
            rolePermissions: overrides?.rolePermissions ?? data.role_permissions,
            lowStockThreshold: overrides?.lowStockThreshold ?? data.low_stock_threshold ?? 10,
            fefoRotation: overrides?.fefoRotation ?? data.fefo_rotation ?? true,
            binScan: overrides?.binScan ?? data.bin_scan ?? false,
            enableLoyalty: overrides?.enableLoyalty ?? data.enable_loyalty ?? false,
            enableWMS: overrides?.enableWMS ?? data.enable_wms ?? false,
            multiCurrency: overrides?.multiCurrency ?? data.multi_currency ?? false,
            requireShiftClosure: overrides?.requireShiftClosure ?? data.require_shift_closure ?? true,
            posTerminalId: overrides?.posTerminalId ?? data.pos_terminal_id ?? 'TERM-001',
            posRegisterMode: overrides?.posRegisterMode ?? data.pos_register_mode ?? 'cashier',
            posGuestCheckout: overrides?.posGuestCheckout ?? data.pos_guest_checkout ?? false,
            posBlockNegativeStock: overrides?.posBlockNegativeStock ?? data.pos_block_negative_stock ?? false,
            posDigitalReceipts: overrides?.posDigitalReceipts ?? data.pos_digital_receipts ?? true,
            posAutoPrint: overrides?.posAutoPrint ?? data.pos_auto_print ?? false,
            payment_cash: overrides?.payment_cash ?? data.payment_cash ?? true,
            payment_card: overrides?.payment_card ?? data.payment_card ?? true,
            payment_mobile_money: overrides?.payment_mobile_money ?? data.payment_mobile_money ?? true,
            payment_store_credit: overrides?.payment_store_credit ?? data.payment_store_credit ?? false,
            fiscalYearStart: overrides?.fiscalYearStart ?? data.fiscal_year_start ?? (isKe ? '2026-07' : '2026-01'),
            accountingMethod: overrides?.accountingMethod ?? data.accounting_method ?? 'accrual',
            taxInclusive: overrides?.taxInclusive ?? data.tax_inclusive ?? true,
            compoundTax: overrides?.compoundTax ?? false,
            taxExemptions: overrides?.taxExemptions ?? true,
            taxOnSelling: overrides?.taxOnSelling ?? data.tax_on_selling ?? false,
            taxOnPurchasing: overrides?.taxOnPurchasing ?? data.tax_on_purchasing ?? false,
            defaultVatRate: overrides?.defaultVatRate ?? data.default_vat_rate ?? (isKe ? 16 : 15),
            withholdingTax: overrides?.withholdingTax ?? data.withholding_tax ?? 2,
            maxPettyCash: overrides?.maxPettyCash ?? data.max_petty_cash ?? 5000,
            expenseApprovalLimit: overrides?.expenseApprovalLimit ?? data.expense_approval_limit ?? 20000000,
            defaultCreditLimit: overrides?.defaultCreditLimit ?? data.default_credit_limit ?? 50000,
            receivingLogic: configuredReceivingLogic === 'verified' ? 'verified' : 'blind',
            qcSamplingRate: overrides?.qcSamplingRate ?? data.qc_sampling_rate ?? 10,
            qcBlockOnFailure: overrides?.qcBlockOnFailure ?? data.qc_block_on_failure ?? true,
            putawayLogic: overrides?.putawayLogic ?? data.putaway_logic ?? 'system',
            requirePutawayQuantityEntry: overrides?.requirePutawayQuantityEntry ?? data.require_putaway_quantity_entry ?? true,
            overReceiveTolerancePct: overrides?.overReceiveTolerancePct ?? data.over_receive_tolerance_pct ?? 0,
            poPriceApplyAt: overrides?.poPriceApplyAt ?? data.po_price_apply_at ?? 'putaway',
            printPriceTagAt: overrides?.printPriceTagAt ?? data.print_price_tag_at ?? 'store',
            rotationPolicy: overrides?.rotationPolicy ?? data.rotation_policy ?? 'fefo',
            requireExpiry: overrides?.requireExpiry ?? data.require_expiry ?? true,
            cycleCountStrategy: overrides?.cycleCountStrategy ?? data.cycle_count_strategy ?? 'abc',
            maxCycleCountRecounts: overrides?.maxCycleCountRecounts ?? data.max_cycle_count_recounts ?? 1,
            requireSecondCounterOnVariance: overrides?.requireSecondCounterOnVariance ?? data.require_second_counter_on_variance ?? true,
            exchangeRates: overrides?.exchangeRates ?? data.exchange_rates ?? [],
            pickingMethod: overrides?.pickingMethod ?? data.picking_method ?? 'zone',
            strictScanning: overrides?.strictScanning ?? data.strict_scanning ?? true,
            requirePickQuantityEntry: overrides?.requirePickQuantityEntry ?? data.require_pick_quantity_entry ?? true,
            requirePackSecuritySeal: overrides?.requirePackSecuritySeal ?? data.require_pack_security_seal ?? true,
            requirePackCartonWeight: overrides?.requirePackCartonWeight ?? data.require_pack_carton_weight ?? false,
            packWeightTolerancePct: overrides?.packWeightTolerancePct ?? data.pack_weight_tolerance_pct ?? 5,
            reserveStockBuffer: overrides?.reserveStockBuffer ?? data.reserve_stock_buffer ?? 5,
            webhookOrderCreated: overrides?.webhookOrderCreated ?? data.webhook_order_created,
            webhookInventoryLow: overrides?.webhookInventoryLow ?? data.webhook_inventory_low,
            webhookCustomerSignup: overrides?.webhookCustomerSignup ?? data.webhook_customer_signup,
            scaleIpAddress: overrides?.scaleIpAddress ?? data.scale_ip_address,
            scannerComPort: overrides?.scannerComPort ?? data.scanner_com_port,
            posReceiptLogo: overrides?.posReceiptLogo ?? data.pos_receipt_logo,
            posReceiptShowLogo: overrides?.posReceiptShowLogo ?? data.pos_receipt_show_logo ?? true,
            posReceiptHeader: overrides?.posReceiptHeader ?? data.pos_receipt_header ?? 'SIIFMART Retail',
            posReceiptFooter: overrides?.posReceiptFooter ?? data.pos_receipt_footer ?? 'Thank you for shopping with us!',
            posReceiptAddress: overrides?.posReceiptAddress ?? data.pos_receipt_address,
            posReceiptPhone: overrides?.posReceiptPhone ?? data.pos_receipt_phone,
            posReceiptEmail: overrides?.posReceiptEmail ?? data.pos_receipt_email,
            posReceiptTaxId: overrides?.posReceiptTaxId ?? data.pos_receipt_tax_id,
            posReceiptPolicy: overrides?.posReceiptPolicy ?? data.pos_receipt_policy ?? 'Items may be returned within 7 days with valid receipt.',
            posReceiptSocialHandle: overrides?.posReceiptSocialHandle ?? data.pos_receipt_social_handle,
            posReceiptEnableQR: overrides?.posReceiptEnableQR ?? data.pos_receipt_enable_qr ?? true,
            posReceiptQRLink: overrides?.posReceiptQRLink ?? data.pos_receipt_qr_link,
            posReceiptWidth: overrides?.posReceiptWidth ?? data.pos_receipt_width ?? '80mm',
            posReceiptFont: overrides?.posReceiptFont ?? data.pos_receipt_font ?? 'sans-serif',
            taxJurisdictions: overrides?.taxJurisdictions ?? data.tax_jurisdictions ?? [],
            // Gamification fields
            bonusEnabled: overrides?.bonusEnabled ?? data.bonus_enabled ?? true,
            bonusTiers: overrides?.bonusTiers ?? data.bonus_tiers ?? [],
            bonusPayoutFrequency: overrides?.bonusPayoutFrequency ?? data.bonus_payout_frequency ?? 'monthly',
            warehousePointsEligibleRoles: overrides?.warehousePointsEligibleRoles ?? data.warehouse_points_eligible_roles ?? [],
            warehousePointRules: overrides?.warehousePointRules ?? data.warehouse_point_rules ?? [],
            posBonusEnabled: overrides?.posBonusEnabled ?? data.pos_bonus_enabled ?? true,
            posBonusTiers: overrides?.posBonusTiers ?? data.pos_bonus_tiers ?? [],
            posBonusPayoutFrequency: overrides?.posBonusPayoutFrequency ?? data.pos_bonus_payout_frequency ?? 'monthly',
            posRoleDistribution: overrides?.posRoleDistribution ?? data.pos_role_distribution ?? [],
            posPointRules: overrides?.posPointRules ?? data.pos_point_rules ?? [],
            enforceRegionalZoning: overrides?.enforceRegionalZoning ?? data.enforce_regional_zoning ?? false,
            // Mobile payment gateways
            mpesaTillEnabled: overrides?.mpesaTillEnabled ?? data.mpesa_till_enabled ?? true,
            mpesaTillNumber: overrides?.mpesaTillNumber ?? data.mpesa_till_number ?? '882910',
            mpesaTillName: overrides?.mpesaTillName ?? data.mpesa_till_name ?? 'SIIFMART Main Store',
            mpesaStkEnabled: overrides?.mpesaStkEnabled ?? data.mpesa_stk_enabled ?? true,
            mpesaStkShortcode: overrides?.mpesaStkShortcode ?? data.mpesa_stk_shortcode ?? '174379',
            mpesaPasskey: overrides?.mpesaPasskey ?? data.mpesa_passkey ?? '',
            mpesaConsumerKey: overrides?.mpesaConsumerKey ?? data.mpesa_consumer_key ?? '',
            mpesaConsumerSecret: overrides?.mpesaConsumerSecret ?? data.mpesa_consumer_secret ?? '',
            mpesaEnvironment: overrides?.mpesaEnvironment ?? data.mpesa_environment ?? 'sandbox',
            mpesaPaybillEnabled: overrides?.mpesaPaybillEnabled ?? data.mpesa_paybill_enabled ?? false,
            mpesaPaybillNumber: overrides?.mpesaPaybillNumber ?? data.mpesa_paybill_number ?? '400200',
            mpesaPaybillAccount: overrides?.mpesaPaybillAccount ?? data.mpesa_paybill_account ?? 'SIIFMART',
            airtelMoneyEnabled: overrides?.airtelMoneyEnabled ?? data.airtel_money_enabled ?? true,
            airtelTillNumber: overrides?.airtelTillNumber ?? data.airtel_till_number ?? '554433',
            airtelMerchantName: overrides?.airtelMerchantName ?? data.airtel_merchant_name ?? 'SIIFMART Airtel',
            telebirrEnabled: overrides?.telebirrEnabled ?? data.telebirr_enabled ?? true,
            telebirrMerchantId: overrides?.telebirrMerchantId ?? data.telebirr_merchant_id ?? 'TB-998811',
            cbeBirrEnabled: overrides?.cbeBirrEnabled ?? data.cbe_birr_enabled ?? true,
            cbeBirrMerchantCode: overrides?.cbeBirrMerchantCode ?? data.cbe_birr_merchant_code ?? 'CBE-445566'
        };
    }
};
