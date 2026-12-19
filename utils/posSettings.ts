import type { PaymentMethod, SystemConfig } from '../types';
import type { MobilePaymentChannel } from '../components/pos/hooks/usePOSMobilePayment';

export function countrySettings(settings: Partial<SystemConfig>, country: string): Partial<SystemConfig> {
    const { countryConfigs, ...root } = settings;
    return {
        ...(root.country === country ? root : {}),
        ...countryConfigs?.[country],
        country,
    };
}

export function mobileChannels(config: Partial<SystemConfig>, kenya: boolean) {
    const channels: MobilePaymentChannel[] = [];
    if ((config.country && config.country !== (kenya ? 'KE' : 'ET')) || config.payment_mobile_money === false) return channels;
    if (kenya) {
        if (config.mpesaTillEnabled !== false) channels.push('MPESA_TILL');
        if (config.mpesaPaybillEnabled) channels.push('MPESA_PAYBILL');
        if (config.airtelMoneyEnabled !== false) channels.push('AIRTEL_MONEY');
    } else {
        if (config.telebirrEnabled !== false) channels.push('TELEBIRR');
        if (config.cbeBirrEnabled !== false) channels.push('CBE_BIRR');
    }
    return channels;
}

export function tenderMethods(config: Partial<SystemConfig>) {
    const methods: PaymentMethod[] = [];
    if (config.payment_cash !== false) methods.push('Cash');
    if (config.payment_card !== false) methods.push('Card');
    if (mobileChannels(config, config.country === 'KE').length) methods.push('Mobile Money');
    return methods;
}
