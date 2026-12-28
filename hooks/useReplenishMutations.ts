import { useCallback } from 'react';
import type { Product, Site, WMSJob } from '../types';
import {
    buildReplenishJob,
    getReplenishThresholds,
    hasOpenReplenishJob
} from '../utils/replenishLogic';
import { logger } from '../utils/logger';

export interface ReplenishJobsServiceLike {
    create?: (job: WMSJob) => Promise<unknown>;
}

export interface CreateReplenishTasksInput {
    items: Product[];
    activeSite: Partial<Site> | null | undefined;
    countryCode?: string;
    activeJobs?: WMSJob[];
    wmsJobsService: ReplenishJobsServiceLike;
    onCreated?: () => void;
}

export interface CreateReplenishTasksResult {
    createdCount: number;
    skippedDuplicateCount: number;
    skippedNoCeilingCount: number;
    failedCount: number;
    missingActiveSite: boolean;
}

export function useReplenishMutations() {
    const createReplenishTasks = useCallback(async ({
        items,
        activeSite,
        countryCode,
        activeJobs,
        wmsJobsService,
        onCreated
    }: CreateReplenishTasksInput): Promise<CreateReplenishTasksResult> => {
        if (!activeSite?.id) {
            return {
                createdCount: 0,
                skippedDuplicateCount: 0,
                skippedNoCeilingCount: 0,
                failedCount: 0,
                missingActiveSite: true
            };
        }

        let createdCount = 0;
        let skippedDuplicateCount = 0;
        let skippedNoCeilingCount = 0;
        let failedCount = 0;
        const queuedSkus = new Set<string>();

        for (const product of items) {
            if (!product.sku) {
                failedCount++;
                continue;
            }

            const skuKey = product.sku.trim().toUpperCase();
            if (queuedSkus.has(skuKey) || hasOpenReplenishJob(activeJobs, activeSite.id, product.sku)) {
                skippedDuplicateCount++;
                continue;
            }

            const { restockQty, priority } = getReplenishThresholds(product);
            if (restockQty <= 0) {
                skippedNoCeilingCount++;
                continue;
            }

            const job = buildReplenishJob(
                product,
                activeSite,
                countryCode || '',
                restockQty,
                priority,
                createdCount
            );

            try {
                if (!wmsJobsService.create) {
                    failedCount++;
                    continue;
                }
                await wmsJobsService.create(job);
                queuedSkus.add(skuKey);
                createdCount++;
            } catch (err) {
                failedCount++;
                logger.error('useReplenishMutations', `Failed to create replenish job for ${product.sku}`, err);
            }
        }

        if (createdCount > 0 && onCreated) {
            onCreated();
        }

        return {
            createdCount,
            skippedDuplicateCount,
            skippedNoCeilingCount,
            failedCount,
            missingActiveSite: false
        };
    }, []);

    return { createReplenishTasks };
}
