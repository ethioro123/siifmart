import { supabase } from '../../lib/supabase';
import type { Product } from '../../types';
import { getEffectivePackageSize, getSellUnit } from '../../utils/units';
import { logger } from '../../utils/logger';

interface SourceSiteRow {
    source_site_id: string;
}

interface SiblingProductRow {
    size: string | null;
    unit: string | null;
    custom_attributes?: Product['customAttributes'];
}

interface DraftLineItem {
    productId: string;
    sku: string;
    name: string;
    expectedQty: number;
    requestedMeasureQty?: number;
    pickedQty: number;
    status: string;
}

interface ExistingTransferRow {
    id: string;
    transfer_status?: string | null;
    line_items?: DraftLineItem[] | null;
}

function inferProductCountry(product: Product, siteCountry?: string | null): string {
    if (siteCountry) return siteCountry;
    const productCountry = (product as Product & { countryCode?: string; country_code?: string; country?: string }).countryCode
        || (product as Product & { country_code?: string }).country_code
        || (product as Product & { country?: string }).country;
    if (productCountry) return productCountry;
    if (product.sku?.toUpperCase().startsWith('KE-')) return 'KE';
    return 'ET';
}

export async function handleAutoReplenish(product: Product) {
    // Only run if stock < minStock and minStock is configured > 0
    if (!product.minStock || product.minStock <= 0 || product.stock >= product.minStock) return;

    const destSiteId = product.siteId;
    if (!destSiteId || !product.sku) return;

    // 1. Get all replenishment source IDs for this store from the join table
    const { data: sourceRows, error: sourceError } = await supabase
        .from('site_replenishment_sources')
        .select('source_site_id')
        .eq('site_id', destSiteId)
        .limit(25);

    // Fetch destination site metadata when needed (country sovereignty + legacy replenishment fallback)
    let destSiteCountry: string | null = null;
    let sourceIds: string[] = [];
    if (!sourceError && sourceRows && sourceRows.length > 0) {
        sourceIds = (sourceRows as SourceSiteRow[]).map(r => r.source_site_id).filter(Boolean);
        const { data: siteMeta } = await supabase
            .from('sites')
            .select('country')
            .eq('id', destSiteId)
            .maybeSingle();
        destSiteCountry = (siteMeta as { country?: string } | null)?.country ?? null;
    } else {
        const { data: site, error: siteError } = await supabase
            .from('sites')
            .select('replenishment_source_id, country')
            .eq('id', destSiteId)
            .maybeSingle();
        const typedSite = site as { replenishment_source_id?: string | null; country?: string | null } | null;
        if (siteError || !typedSite || !typedSite.replenishment_source_id) {
            return; // No replenishment source configured
        }
        sourceIds = [typedSite.replenishment_source_id];
        destSiteCountry = typedSite.country ?? null;
    }

    if (!sourceIds.length) return;

    // 2. Find which source has the most stock for this SKU (smart routing)
    let sourceSiteId = sourceIds[0]; // Default to first source
    if (sourceIds.length > 1) {
        const { data: sourceProducts } = await supabase
            .from('products')
            .select('site_id, stock')
            .eq('sku', product.sku)
            .in('site_id', sourceIds)
            .gt('stock', 0)
            .order('stock', { ascending: false })
            .limit(25);

        if (sourceProducts && sourceProducts.length > 0) {
            sourceSiteId = (sourceProducts[0] as { site_id: string }).site_id;
        }
    }

    const minStockVal = product.minStock || 0;
    const maxStockVal = product.maxStock || 0;

    // Target and deficit stay in the product's primary stock unit so package sizes never mask low-stock deficits
    const targetStock = maxStockVal > 0
        ? Math.max(Math.round(maxStockVal * 0.7), minStockVal)
        : (minStockVal * 2);
    const stockDeficit = targetStock - product.stock;
    if (stockDeficit <= 0) return;

    // Resolve package size and unit from active replenishment topology if missing on dest site product
    const scopedSites = Array.from(new Set([destSiteId, ...sourceIds].filter(Boolean)));
    const { data: siblingProducts } = (!product.size || parseFloat(product.size) <= 0)
        ? await supabase
            .from('products')
            .select('size, unit, custom_attributes')
            .eq('sku', product.sku)
            .in('site_id', scopedSites)
            .not('size', 'is', null)
            .limit(25)
        : { data: null };

    const validSibling = (siblingProducts as SiblingProductRow[] | null | undefined)?.find(
        p => p.size && parseFloat(p.size) > 0
    );
    const resolvedSize = (product.size && parseFloat(product.size) > 0)
        ? product.size
        : validSibling?.size;
    const resolvedUnit = (product.size && parseFloat(product.size) > 0)
        ? (product.unit || '')
        : (validSibling?.unit || product.unit || '');
    const resolvedAttrs = (product.size && parseFloat(product.size) > 0)
        ? product.customAttributes
        : (validSibling?.custom_attributes ?? product.customAttributes);

    const unitDef = getSellUnit(resolvedUnit);
    const isWeightOrVolume = unitDef.category === 'weight' || unitDef.category === 'volume';
    const rawSizeStr = resolvedSize ? String(resolvedSize).trim() : '';
    const hasConfiguredSize = rawSizeStr.length > 0 && !Number.isNaN(parseFloat(rawSizeStr)) && parseFloat(rawSizeStr) > 0;
    const isLooseMeasure = isWeightOrVolume && !hasConfiguredSize;

    const sizeType = resolvedAttrs?.physical?.sizeType ? String(resolvedAttrs.physical.sizeType).trim() : '';
    const effectivePackageSize = hasConfiguredSize
        ? getEffectivePackageSize(unitDef.code, rawSizeStr, sizeType)
        : 1;

    const finalExpectedQty = isLooseMeasure
        ? Number(stockDeficit.toFixed(3))
        : Math.max(1, Math.round(stockDeficit));
    const requestedMeasureQty = isWeightOrVolume
        ? (isLooseMeasure
            ? finalExpectedQty
            : Number((finalExpectedQty * effectivePackageSize).toFixed(3)))
        : undefined;

    // 3. Skip auto-draft creation if an active in-flight transfer already covers this SKU for this destination
    const { data: inFlightTransfers, error: inFlightError } = await supabase
        .from('wms_jobs')
        .select('id,transfer_status,line_items')
        .eq('type', 'TRANSFER')
        .in('transfer_status', ['Requested', 'Approved', 'In Transit'])
        .eq('dest_site_id', destSiteId)
        .limit(25);

    if (!inFlightError && Array.isArray(inFlightTransfers)) {
        const alreadyInFlight = (inFlightTransfers as ExistingTransferRow[]).some(job => {
            if (!job.transfer_status || job.transfer_status === 'Draft') return false;
            return (job.line_items || []).some(
                item => item.productId === product.id || item.sku === product.sku
            );
        });
        if (alreadyInFlight) return;
    }

    // 4. Look for existing DRAFT transfer manifest from sourceSiteId to destSiteId
    const { data: existingDrafts, error: draftError } = await supabase
        .from('wms_jobs')
        .select('id,site_id,country_code,type,status,transfer_status,source_site_id,dest_site_id,line_items,items_count,updated_at')
        .eq('type', 'TRANSFER')
        .eq('transfer_status', 'Draft')
        .eq('status', 'Pending')
        .eq('source_site_id', sourceSiteId)
        .eq('dest_site_id', destSiteId)
        .limit(10);

    if (draftError) {
        logger.error('products-replenish', 'Failed to query existing draft transfers', draftError);
        return;
    }

    if (existingDrafts && existingDrafts.length > 0) {
        const draft = existingDrafts[0] as ExistingTransferRow;
        const lineItems: DraftLineItem[] = [...(draft.line_items || [])];

        const existingItemIndex = lineItems.findIndex(
            item => item.productId === product.id || item.sku === product.sku
        );

        if (existingItemIndex > -1) {
            lineItems[existingItemIndex].expectedQty = finalExpectedQty;
            if (requestedMeasureQty !== undefined) {
                lineItems[existingItemIndex].requestedMeasureQty = requestedMeasureQty;
            } else {
                delete lineItems[existingItemIndex].requestedMeasureQty;
            }
        } else {
            const newItem: DraftLineItem = {
                productId: product.id,
                sku: product.sku,
                name: product.name,
                expectedQty: finalExpectedQty,
                pickedQty: 0,
                status: 'Pending',
                ...(requestedMeasureQty !== undefined ? { requestedMeasureQty } : {})
            };
            lineItems.push(newItem);
        }

        const { error: updateError } = await supabase
            .from('wms_jobs')
            .update({
                line_items: lineItems,
                items_count: lineItems.length
            })
            .eq('id', draft.id);

        if (updateError) {
            logger.warn('products-replenish', 'Failed to update existing draft WMS job', { error: updateError.message });
        }
    } else {
        const orderRef = `AUTO-REPL-${product.sku}-${Date.now().toString().slice(-4)}`;
        const inferredCountry = inferProductCountry(product, destSiteCountry);

        const chars = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
        let jobNum = '';
        for (let i = 0; i < 6; i++) {
            jobNum += chars.charAt(Math.floor(Math.random() * chars.length));
        }

        const newDraftJob = {
            country_code: inferredCountry,
            site_id: sourceSiteId, // Warehouse fulfills it
            type: 'TRANSFER',
            priority: 'Normal',
            status: 'Pending',
            transfer_status: 'Draft',
            items_count: 1,
            line_items: [{
                productId: product.id,
                sku: product.sku,
                name: product.name,
                expectedQty: finalExpectedQty,
                ...(requestedMeasureQty !== undefined ? { requestedMeasureQty } : {}),
                pickedQty: 0,
                status: 'Pending'
            }],
            source_site_id: sourceSiteId,
            dest_site_id: destSiteId,
            order_ref: orderRef,
            location: 'Staging',
            job_number: jobNum
        };

        const { error: createError } = await supabase
            .from('wms_jobs')
            .insert(newDraftJob);

        if (createError) {
            logger.warn('products-replenish', 'Failed to create new draft WMS job', { error: createError.message });
        }
    }
}
