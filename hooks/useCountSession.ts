import { useCallback, useEffect, useState } from 'react';
import type { Site, User } from '../types';
import { wmsCountsService, type WMSCountSession } from '../services/wms-counts.service';
import { logger } from '../utils/logger';

interface UseCountSessionParams {
    user: User | null;
    activeSite?: Site | null;
    setIsSubmitting: (v: boolean) => void;
    addNotification: (type: 'alert' | 'success' | 'info', message: string) => void;
    t: (key: string, params?: Record<string, string | number>) => string;
}

export function useCountSession({
    user,
    activeSite,
    setIsSubmitting,
    addNotification,
    t,
}: UseCountSessionParams) {
    const targetSiteId = activeSite?.id || user?.siteId || '';
    const [session, setSession] = useState<WMSCountSession | null>(null);
    const [sessionLoading, setSessionLoading] = useState(true);
    const [loadError, setLoadError] = useState(false);

    const refreshSession = useCallback(async (sessionId?: string) => {
        const active = sessionId
            ? await wmsCountsService.getSession(sessionId)
            : await wmsCountsService.getActiveSession(targetSiteId || null);
        setSession(active?.status === 'Active' ? active : null);
        return active;
    }, [targetSiteId]);

    useEffect(() => {
        let active = true;
        setSessionLoading(true);
        setLoadError(false);
        setSession(null);

        wmsCountsService.getActiveSession(targetSiteId || null)
            .then((current) => {
                if (active) setSession(current?.status === 'Active' ? current : null);
            })
            .catch((error) => {
                logger.error('useCountSession', 'Failed to restore count session', error);
                if (active) setLoadError(true);
            })
            .finally(() => {
                if (active) setSessionLoading(false);
            });

        return () => { active = false; };
    }, [user?.id, targetSiteId]);

    const startSession = useCallback(async (type: WMSCountSession['countType']) => {
        if (!targetSiteId) {
            throw new Error(t('warehouse.selectActiveSiteForCount'));
        }
        setIsSubmitting(true);
        setSessionLoading(true);
        try {
            const next = await wmsCountsService.startSession(targetSiteId, type);
            setSession(next);
            setLoadError(false);
        } finally {
            setIsSubmitting(false);
            setSessionLoading(false);
        }
    }, [targetSiteId, setIsSubmitting, t]);

    const recordCount = useCallback(async (productId: string, quantity: number) => {
        if (!session) throw new Error(t('warehouse.noActiveCountSession'));
        await wmsCountsService.recordCount(session.id, productId, quantity);
        await refreshSession(session.id);
    }, [session, refreshSession, t]);

    const completeSession = useCallback(async () => {
        if (!session) return;
        setIsSubmitting(true);
        try {
            const result = await wmsCountsService.finishSession(session.id);
            setSession(null);
            addNotification('success', result.varianceCount
                ? t('warehouse.varianceRequestsSentHQ', { count: result.varianceCount })
                : t('warehouse.blindCountCompletedNoVariance'));
        } finally {
            setIsSubmitting(false);
        }
    }, [session, setIsSubmitting, addNotification, t]);

    const cancelSession = useCallback(async () => {
        if (!session) return;
        setIsSubmitting(true);
        try {
            await wmsCountsService.cancelSession(session.id);
            setSession(null);
            addNotification('info', t('warehouse.sessionCancelledAuditHistory'));
        } catch (error) {
            addNotification('alert', error instanceof Error ? error.message : t('warehouse.unableToCancelCountSession'));
        } finally {
            setIsSubmitting(false);
        }
    }, [session, setIsSubmitting, addNotification, t]);

    return {
        session,
        sessionLoading,
        loadError,
        targetSiteId,
        startSession,
        recordCount,
        completeSession,
        cancelSession,
    };
}
