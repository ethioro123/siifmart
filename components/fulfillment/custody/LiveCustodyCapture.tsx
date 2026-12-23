import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertTriangle, Camera, CheckCircle2, Loader2, RotateCcw } from 'lucide-react';
import { useCustodyEvidence } from '../../../hooks/useCustodyEvidence';
import type { CustodyChallenge, CustodyEvidenceResult, CustodyOutcome, CustodyRejectionReason } from '../../../services/custody-evidence.service';
import { logger } from '../../../utils/logger';

interface Props {
  stage: 'warehouse_receiving' | 'store_transfer'; referenceId: string;
  onCaptured: (evidenceId: string, outcome: CustodyOutcome) => void;
  t: (key: string) => string;
}

const reasonKeys: Record<CustodyRejectionReason, string> = {
  counterfeit: 'warehouse.custodyCounterfeit',
  short_weight: 'warehouse.custodyShortWeight',
  near_expiry: 'warehouse.custodyNearExpiry',
  seal_broken: 'warehouse.custodySealBroken',
  other: 'warehouse.custodyOther'
};

function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, {
    enableHighAccuracy: true, timeout: 15_000, maximumAge: 0
  }));
}

function frameBlob(video: HTMLVideoElement): Promise<Blob> {
  if (!video.videoWidth || !video.videoHeight) return Promise.reject(new Error('Camera frame is not ready'));
  const scale = Math.min(1, 1280 / video.videoWidth);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  const context = canvas.getContext('2d');
  if (!context) return Promise.reject(new Error('Camera frame could not be drawn'));
  context.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Camera frame could not be captured')), 'image/webp', 0.78));
}

export function LiveCustodyCapture({ stage, referenceId, onCaptured, t }: Props) {
  const sectionId = useId();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const alive = useRef(false);
  const acting = useRef(false);
  const [activity, setActivity] = useState<'opening' | 'saving' | null>(null);
  const [challenge, setChallenge] = useState<CustodyChallenge | null>(null);
  const [outcome, setOutcome] = useState<CustodyOutcome>('accepted');
  const [reason, setReason] = useState<CustodyRejectionReason | ''>('');
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState('');
  const [result, setResult] = useState<CustodyEvidenceResult | null>(null);
  const custody = useCustodyEvidence(stage, referenceId);
  const busy = activity !== null;

  const stop = () => {
    streamRef.current?.getTracks().forEach(track => track.stop());
    streamRef.current = null;
    if (videoRef.current) videoRef.current.srcObject = null;
  };
  useEffect(() => {
    alive.current = true;
    return () => { alive.current = false; stop(); };
  }, []);

  const open = async () => {
    if (acting.current) return;
    acting.current = true;
    setActivity('opening');
    setMessage('');
    setResult(null);
    onCaptured('', 'accepted');
    let started = false;
    try {
      const next = await custody.begin.mutateAsync();
      if (!alive.current) return;
      started = true;
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
      if (!alive.current || !videoRef.current) { stream.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = stream;
      videoRef.current.srcObject = stream;
      setChallenge(next);
      await videoRef.current.play();
    } catch (error) {
      logger.error('LiveCustodyCapture', 'Could not start protected capture', error as Error);
      stop();
      if (alive.current) {
        setChallenge(null);
        setMessage(t(started ? 'warehouse.custodyCameraFailed' : 'warehouse.custodyStartFailed'));
      }
    } finally {
      acting.current = false;
      if (alive.current) setActivity(null);
    }
  };

  const capture = async () => {
    if (!challenge || !videoRef.current || acting.current || (outcome === 'rejected' && !reason)) return;
    acting.current = true;
    setActivity('saving');
    setMessage('');
    try {
      const [image, position] = await Promise.all([frameBlob(videoRef.current), getPosition()]);
      if (!alive.current) return;
      const saved = await custody.finish.mutateAsync({
        challenge, image, latitude: position.coords.latitude, longitude: position.coords.longitude,
        accuracyM: position.coords.accuracy, outcome,
        rejectionReason: outcome === 'rejected' && reason ? reason : undefined, notes
      });
      if (!alive.current) return;
      setResult(saved);
      onCaptured(saved.evidenceId, saved.outcome);
    } catch (error) {
      logger.error('LiveCustodyCapture', 'Protected capture failed', error as Error);
      if (alive.current) setMessage(t('warehouse.custodyCaptureFailed'));
    } finally {
      stop();
      acting.current = false;
      if (alive.current) { setChallenge(null); setActivity(null); }
    }
  };

  const rejected = result?.outcome === 'rejected';
  const buttonClass = 'ui-action ui-action--primary min-h-12 w-full justify-center whitespace-normal';
  return <section aria-labelledby={`${sectionId}-heading`} className="ui-card min-w-0 space-y-4 p-4">
    <div className="flex items-center gap-2">
      <Camera size={19} aria-hidden="true" className="shrink-0 text-[var(--theme-accent)]" />
      <h4 id={`${sectionId}-heading`} className="font-semibold text-[var(--theme-text-primary)]">{t('warehouse.custodyLiveCapture')}</h4>
    </div>
    {!challenge && !result && <>
      <p className="text-sm text-[var(--theme-text-secondary)]">{t('warehouse.custodyLiveCaptureNote')}</p>
      <button type="button" onClick={() => void open()} disabled={busy} className={buttonClass}>
        {activity === 'opening' && <Loader2 aria-hidden="true" size={17} className="animate-spin" />}
        {t(activity === 'opening' ? 'warehouse.custodyOpeningCamera' : message ? 'warehouse.custodyRetryCamera' : 'warehouse.custodyOpenCamera')}
      </button>
    </>}
    <video ref={videoRef} playsInline muted hidden={!challenge} className={challenge ? 'aspect-video max-h-56 w-full rounded-xl bg-black object-contain' : 'hidden'}
      aria-label={t('warehouse.custodyCameraPreview')} />
    {challenge && <fieldset disabled={busy} className="min-w-0 space-y-3">
      <legend className="mb-2 text-sm font-semibold">{t('warehouse.custodyInspectionOutcome')}</legend>
      <div className="grid grid-cols-1 gap-2 min-[370px]:grid-cols-2">
        {(['accepted', 'rejected'] as const).map(value => <label key={value}
          className={`flex min-h-12 min-w-0 cursor-pointer items-center gap-2 rounded-lg border px-3 py-2 text-sm font-medium ${outcome === value ? 'border-[var(--theme-accent)] bg-[var(--theme-accent-muted)]' : 'border-[var(--theme-border)]'}`}>
          <input type="radio" name={`${sectionId}-outcome`} checked={outcome === value} onChange={() => setOutcome(value)}
            className="size-4 shrink-0 accent-[var(--theme-accent)]" />
          {t(value === 'accepted' ? 'warehouse.custodyAcceptDelivery' : 'warehouse.custodyRejectDelivery')}
        </label>)}
      </div>
      {outcome === 'rejected' && <label className="block space-y-1 text-sm">
        <span>{t('warehouse.custodyRejectionReason')}</span>
        <select value={reason} onChange={event => setReason(event.target.value as CustodyRejectionReason | '')} className="ui-input min-h-12 w-full">
          <option value="" disabled>{t('warehouse.custodyChooseReason')}</option>
          {Object.entries(reasonKeys).map(([value, key]) => <option key={value} value={value}>{t(key)}</option>)}
        </select>
      </label>}
      <details className="text-sm">
        <summary className="min-h-11 cursor-pointer py-3 text-[var(--theme-text-secondary)]">{t('warehouse.custodyNotes')}</summary>
        <textarea aria-label={t('warehouse.custodyNotes')} value={notes} onChange={event => setNotes(event.target.value)}
          maxLength={1200} rows={2} className="ui-input w-full" />
      </details>
      <button type="button" onClick={() => void capture()} disabled={outcome === 'rejected' && !reason} className={buttonClass}>
        {activity === 'saving' ? <Loader2 aria-hidden="true" size={17} className="animate-spin" /> : <Camera aria-hidden="true" size={17} />}
        {t(activity === 'saving' ? 'warehouse.custodySavingPhoto' : outcome === 'rejected' ? 'warehouse.custodySaveRejectionPhoto' : 'warehouse.custodyTakePhoto')}
      </button>
    </fieldset>}
    {result && <div className="space-y-2">
      <div role="status" className={`flex items-start gap-2 text-sm ${rejected ? 'text-[var(--theme-status-warning-text)]' : 'text-[var(--theme-status-success-text)]'}`}>
        {rejected ? <AlertTriangle size={18} aria-hidden="true" className="shrink-0" /> : <CheckCircle2 size={18} aria-hidden="true" className="shrink-0" />}
        <div className="space-y-1">
          <p className="font-semibold">{t(rejected ? 'warehouse.custodyRejectionSaved' : 'warehouse.custodyPhotoSaved')}</p>
          {!rejected && stage === 'warehouse_receiving' && <p>{t('warehouse.custodySaveReceiptNext')}</p>}
          {!rejected && result.distanceM === null && <p className="text-[var(--theme-text-secondary)]">{t('warehouse.custodyCaptureWithoutBoundary')}</p>}
        </div>
      </div>
      {!rejected && <button type="button" onClick={() => void open()} className="ui-action ui-action--secondary min-h-11">
        <RotateCcw size={16} aria-hidden="true" />{t('warehouse.custodyRetake')}
      </button>}
    </div>}
    {message && <p role="alert" className="text-sm text-[var(--theme-status-danger-text)]">{message}</p>}
  </section>;
}
