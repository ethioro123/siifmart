import { z } from 'zod';
import { supabase } from '../lib/supabase';
import { logger } from '../utils/logger';
import { getCountryProfile } from '../utils/localization';

export const SECURITY_POLICY_COLUMNS =
    'country_code, enforce_mfa_admin, enforce_mfa_all, strong_passwords, session_timeout, ip_list, retention_drawer, retention_barcode, updated_at, updated_by';

export const NOTIFICATION_CONFIG_COLUMNS =
    'country_code, email_enabled, sms_enabled, smtp_host, smtp_port, smtp_security, smtp_from_email, sms_provider, sms_sender_id, templates, updated_at, updated_by';

export const WEBHOOK_COLUMNS =
    'id, country_code, event_type, endpoint_url, is_active, description, created_by, created_at, updated_at';

export const WEBHOOK_EVENT_TYPES = [
    'order.created',
    'inventory.low',
    'customer.signup',
    'po.approved',
    'shift.closed',
] as const;

export type WebhookEventType = (typeof WEBHOOK_EVENT_TYPES)[number];

export interface CountrySecurityPolicy {
    country_code: string;
    enforce_mfa_admin: boolean;
    enforce_mfa_all: boolean;
    strong_passwords: boolean;
    session_timeout: boolean;
    ip_list: string[];
    retention_drawer: string;
    retention_barcode: string;
    updated_at?: string;
    updated_by?: string | null;
}

export interface NotificationTemplate {
    id: string;
    name: string;
    subject: string;
    body: string;
    channel: 'email' | 'sms';
}

export interface CountryNotificationConfig {
    country_code: string;
    email_enabled: boolean;
    sms_enabled: boolean;
    smtp_host: string;
    smtp_port: number;
    smtp_security: string;
    smtp_from_email: string;
    sms_provider: string;
    sms_sender_id: string;
    templates: NotificationTemplate[];
    updated_at?: string;
    updated_by?: string | null;
}

export interface WebhookSubscription {
    id: string;
    country_code: string;
    event_type: WebhookEventType;
    endpoint_url: string;
    is_active: boolean;
    description: string | null;
    created_by: string | null;
    created_at: string;
    updated_at: string;
}

const IpOrCidrSchema = z.union([z.ipv4(), z.cidrv4(), z.ipv6(), z.cidrv6()]);

export const SecurityPolicySaveSchema = z.object({
    enforce_mfa_admin: z.boolean(),
    enforce_mfa_all: z.boolean(),
    strong_passwords: z.boolean(),
    session_timeout: z.boolean(),
    ip_list: z.array(IpOrCidrSchema),
    retention_drawer: z.string().trim().min(1).max(120),
    retention_barcode: z.string().trim().min(1).max(120),
});

export const NotificationTemplateSchema = z.object({
    id: z.string().min(1).max(60),
    name: z.string().trim().min(1).max(120),
    channel: z.enum(['email', 'sms']),
    subject: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(4000),
});

export const NotificationConfigSaveSchema = z.object({
    email_enabled: z.boolean(),
    sms_enabled: z.boolean(),
    smtp_host: z.string().trim().min(1).max(200),
    smtp_port: z.number().int().min(1).max(65535),
    smtp_security: z.string().trim().min(1).max(60),
    smtp_from_email: z.string().trim().email(),
    sms_provider: z.string().trim().min(1).max(120),
    sms_sender_id: z.string().trim().min(1).max(120),
    templates: z.array(NotificationTemplateSchema).min(1).max(20),
});

export const CreateWebhookSchema = z.object({
    country_code: z.string().trim().min(2).max(2),
    event_type: z.enum(WEBHOOK_EVENT_TYPES),
    endpoint_url: z.string().trim().url().refine(val => val.startsWith('https://'), {
        message: 'Webhook endpoint must use https://',
    }),
    description: z.string().trim().max(240).optional(),
});

export function getDefaultNotificationTemplates(countryCode: string): NotificationTemplate[] {
    const currency = getCountryProfile(countryCode).currencyCode;
    return [
        {
            id: 'order_conf',
            name: 'Order Confirmation',
            subject: 'Your SIIFMART Order #{{order_number}} is confirmed!',
            body: `Dear {{customer_name}}, thank you for shopping at SIIFMART. Your order of {{total_amount}} ${currency} has been received and is being prepared.`,
            channel: 'email',
        },
        {
            id: 'ship_status',
            name: 'Shipment Out for Delivery',
            subject: 'Your package is on its way!',
            body: 'Hello {{customer_name}}, driver {{driver_name}} has picked up your package. Track real-time delivery: {{tracking_link}}',
            channel: 'sms',
        },
        {
            id: 'low_stock',
            name: 'Low Stock Alert (Operations)',
            subject: 'URGENT: Stock Threshold Alert for {{product_name}}',
            body: 'Alert: SKU {{sku}} has fallen below {{min_stock}} units in warehouse {{site_name}}. Immediate replenishment required.',
            channel: 'email',
        },
        {
            id: 'welcome_email',
            name: 'Customer Welcome Email',
            subject: 'Welcome to the SIIFMART Family!',
            body: 'Hi {{customer_name}}, welcome to SIIFMART. Enjoy exclusive member promotions and rewards points on your next purchase.',
            channel: 'email',
        },
    ];
}

export const securityPolicyService = {
    async getByCountry(country: string): Promise<CountrySecurityPolicy> {
        const code = country.trim().toUpperCase();
        const { data, error } = await supabase
            .from('country_security_policies')
            .select(SECURITY_POLICY_COLUMNS)
            .eq('country_code', code)
            .maybeSingle();

        if (error) {
            logger.error('securityPolicyService', 'Failed to load security policy', error);
            throw error;
        }
        if (!data) {
            return {
                country_code: code,
                enforce_mfa_admin: true,
                enforce_mfa_all: false,
                strong_passwords: true,
                session_timeout: true,
                ip_list: [],
                retention_drawer: 'Keep Indefinitely (Recommended)',
                retention_barcode: 'Keep for 7 years (Audit Trail)',
            };
        }
        return data as CountrySecurityPolicy;
    },

    async save(country: string, policy: Omit<CountrySecurityPolicy, 'country_code'>, updatedBy: string): Promise<CountrySecurityPolicy> {
        const code = country.trim().toUpperCase();
        const validated = SecurityPolicySaveSchema.parse(policy);
        const { data, error } = await supabase
            .from('country_security_policies')
            .upsert(
                {
                    country_code: code,
                    ...validated,
                    updated_at: new Date().toISOString(),
                    updated_by: updatedBy,
                },
                { onConflict: 'country_code' }
            )
            .select(SECURITY_POLICY_COLUMNS)
            .single();

        if (error) {
            logger.error('securityPolicyService', 'Failed to save security policy', error);
            throw error;
        }
        return data as CountrySecurityPolicy;
    },
};

export const notificationConfigService = {
    async getByCountry(country: string): Promise<CountryNotificationConfig> {
        const code = country.trim().toUpperCase();
        const { data, error } = await supabase
            .from('country_notification_configs')
            .select(NOTIFICATION_CONFIG_COLUMNS)
            .eq('country_code', code)
            .maybeSingle();

        if (error) {
            logger.error('notificationConfigService', 'Failed to load notification config', error);
            throw error;
        }
        const defaults = getDefaultNotificationTemplates(code);
        if (!data) {
            return {
                country_code: code,
                email_enabled: true,
                sms_enabled: false,
                smtp_host: 'smtp.postmarkapp.com',
                smtp_port: 587,
                smtp_security: 'TLS Encrypted',
                smtp_from_email: 'notifications@siifmart.com',
                sms_provider: code === 'ET' ? 'Ethio Telecom Enterprise SMS' : "Safaricom SMS / Africa's Talking",
                sms_sender_id: code === 'ET' ? 'SIIFMART (+251 911 000 000)' : 'SIIFMART (+254 700 000 000)',
                templates: defaults,
            };
        }
        const row = data as CountryNotificationConfig;
        const templates = Array.isArray(row.templates) && row.templates.length > 0 ? row.templates : defaults;
        return { ...row, templates };
    },

    async save(
        country: string,
        config: Omit<CountryNotificationConfig, 'country_code' | 'updated_at' | 'updated_by'>,
        updatedBy: string
    ): Promise<CountryNotificationConfig> {
        const code = country.trim().toUpperCase();
        const validated = NotificationConfigSaveSchema.parse(config);
        const { data, error } = await supabase
            .from('country_notification_configs')
            .upsert(
                {
                    country_code: code,
                    ...validated,
                    updated_at: new Date().toISOString(),
                    updated_by: updatedBy,
                },
                { onConflict: 'country_code' }
            )
            .select(NOTIFICATION_CONFIG_COLUMNS)
            .single();

        if (error) {
            logger.error('notificationConfigService', 'Failed to save notification config', error);
            throw error;
        }
        return data as CountryNotificationConfig;
    },
};

export const webhookSubscriptionsService = {
    async listByCountry(country: string): Promise<WebhookSubscription[]> {
        const code = country.trim().toUpperCase();
        const { data, error } = await supabase
            .from('country_webhook_subscriptions')
            .select(WEBHOOK_COLUMNS)
            .eq('country_code', code)
            .order('created_at', { ascending: false })
            .limit(100);

        if (error) {
            logger.error('webhookSubscriptionsService', 'Failed to list webhooks', error);
            throw error;
        }
        return (data || []) as WebhookSubscription[];
    },

    async create(input: {
        country_code: string;
        event_type: WebhookEventType;
        endpoint_url: string;
        description?: string;
        created_by: string;
    }): Promise<WebhookSubscription> {
        const validated = CreateWebhookSchema.parse({
            country_code: input.country_code.toUpperCase(),
            event_type: input.event_type,
            endpoint_url: input.endpoint_url,
            description: input.description,
        });
        const { data, error } = await supabase
            .from('country_webhook_subscriptions')
            .insert({
                ...validated,
                country_code: validated.country_code.toUpperCase(),
                description: validated.description || null,
                created_by: input.created_by,
                is_active: true,
            })
            .select(WEBHOOK_COLUMNS)
            .single();

        if (error) {
            logger.error('webhookSubscriptionsService', 'Failed to create webhook', error);
            throw error;
        }
        return data as WebhookSubscription;
    },

    async toggleActive(id: string, country: string, isActive: boolean): Promise<WebhookSubscription> {
        const code = country.trim().toUpperCase();
        const { data, error } = await supabase
            .from('country_webhook_subscriptions')
            .update({ is_active: isActive, updated_at: new Date().toISOString() })
            .eq('id', id)
            .eq('country_code', code)
            .select(WEBHOOK_COLUMNS)
            .single();

        if (error) {
            logger.error('webhookSubscriptionsService', 'Failed to toggle webhook', error);
            throw error;
        }
        return data as WebhookSubscription;
    },

    async remove(id: string, country: string): Promise<void> {
        const code = country.trim().toUpperCase();
        const { error } = await supabase
            .from('country_webhook_subscriptions')
            .delete()
            .eq('id', id)
            .eq('country_code', code);

        if (error) {
            logger.error('webhookSubscriptionsService', 'Failed to remove webhook', error);
            throw error;
        }
    },
};
