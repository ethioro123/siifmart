import { useState } from 'react';
import { MapPin, Save } from 'lucide-react';
import { useLanguage } from '../../../contexts/LanguageContext';
import { useSiteCustodyGeofence } from '../../../hooks/useSiteCustodyGeofence';
import { custodyGeofenceSchema } from '../../../services/site-custody-geofence.service';
import { custody } from '../../../utils/translations/warehouse/custody';

interface SiteCustodyGeofenceSectionProps {
    siteId: string;
    country: string;
}

export function SiteCustodyGeofenceSection({ siteId, country }: SiteCustodyGeofenceSectionProps) {
    const { language } = useLanguage();
    const { query, save } = useSiteCustodyGeofence(siteId, country);
    const [draft, setDraft] = useState<{ latitude: string; longitude: string; tolerance: string }>();
    const text = (key: keyof typeof custody) => custody[key][language];
    const current = draft ?? {
        latitude: query.data?.custody_latitude?.toString() ?? '',
        longitude: query.data?.custody_longitude?.toString() ?? '',
        tolerance: query.data?.custody_geofence_tolerance_m.toString() ?? '150'
    };
    const parsed = custodyGeofenceSchema.safeParse({
        latitude: current.latitude.trim() ? Number(current.latitude) : NaN,
        longitude: current.longitude.trim() ? Number(current.longitude) : NaN,
        tolerance: current.tolerance.trim() ? Number(current.tolerance) : NaN
    });
    const configured = query.data?.custody_latitude != null && query.data?.custody_longitude != null;

    return (
        <section className="ui-card p-4 space-y-3" aria-labelledby="site-custody-geofence-title">
            <div className="flex items-center gap-2">
                <MapPin size={18} aria-hidden="true" className="text-[var(--theme-accent)]" />
                <h3 id="site-custody-geofence-title" className="text-sm font-semibold">{text('custodyGeofenceTitle')}</h3>
            </div>
            {query.isPending ? (
                <p role="status" className="text-sm text-[var(--theme-text-secondary)]">{text('custodyGeofenceLoading')}</p>
            ) : query.isError ? (
                <div className="space-y-2">
                    <p role="alert" className="text-sm text-[var(--theme-status-danger-text)]">{text('custodyGeofenceReadFailed')}</p>
                    <button type="button" className="ui-action ui-action--secondary min-h-11" onClick={() => void query.refetch()}>
                        {text('custodyGeofenceRetry')}
                    </button>
                </div>
            ) : (
                <>
                    <p className="text-sm text-[var(--theme-text-secondary)]">
                        {text(configured ? 'custodyGeofenceConfigured' : 'custodyGeofencePending')}
                    </p>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                        {([
                            ['latitude', 'custodyGeofenceLatitude', -90, 90, 'any'],
                            ['longitude', 'custodyGeofenceLongitude', -180, 180, 'any'],
                            ['tolerance', 'custodyGeofenceRadius', 25, 1000, '1']
                        ] as const).map(([field, label, min, max, step]) => (
                            <label key={field} className="space-y-1">
                                <span className="ui-label">{text(label)}</span>
                                <input type="number" min={min} max={max} step={step}
                                    className="ui-input w-full" value={current[field]}
                                    disabled={save.isPending}
                                    onChange={event => {
                                        save.reset();
                                        setDraft({ ...current, [field]: event.target.value });
                                    }} />
                            </label>
                        ))}
                    </div>
                    <button type="button" className="ui-action ui-action--secondary min-h-11 flex gap-2 items-center"
                        disabled={!parsed.success || !draft || save.isPending}
                        onClick={() => {
                            if (parsed.success) save.mutate(parsed.data, { onSuccess: () => setDraft(undefined) });
                        }}>
                        <Save size={16} aria-hidden="true" />
                        {text(save.isPending ? 'custodyGeofenceSaving' : 'custodyGeofenceSave')}
                    </button>
                    {save.isSuccess && <p role="status" className="text-sm text-[var(--theme-status-success-text)]">{text('custodyGeofenceSaved')}</p>}
                    {save.isError && <p role="alert" className="text-sm text-[var(--theme-status-danger-text)]">{text('custodyGeofenceSaveFailed')}</p>}
                </>
            )}
        </section>
    );
}
