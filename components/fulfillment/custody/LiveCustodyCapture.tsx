import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Loader2, MapPin, RotateCcw } from 'lucide-react';
import { useCustodyEvidence } from '../../../hooks/useCustodyEvidence';
import type { CustodyChallenge, CustodyRejectionReason } from '../../../services/custody-evidence.service';
import { logger } from '../../../utils/logger';

interface Props {
  stage: 'warehouse_receiving' | 'store_transfer'; referenceId: string;
  onCaptured: (evidenceId: string, outcome: 'accepted' | 'rejected') => void;
  t: (key: string) => string;
}

const reasonKeys: Array<{ value: CustodyRejectionReason; key: string }> = [
  { value: 'counterfeit', key: 'warehouse.custodyCounterfeit' },
  { value: 'short_weight', key: 'warehouse.custodyShortWeight' },
  { value: 'near_expiry', key: 'warehouse.custodyNearExpiry' },
  { value: 'seal_broken', key: 'warehouse.custodySealBroken' },
  { value: 'other', key: 'warehouse.custodyOther' }
];

function getPosition(): Promise<GeolocationPosition> {
  return new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, {
    enableHighAccuracy: true, timeout: 15_000, maximumAge: 0
  }));
}

function frameBlob(video: HTMLVideoElement): Promise<Blob> {
  const maxWidth = 1280;
  const scale = Math.min(1, maxWidth / Math.max(video.videoWidth, 1));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
  canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
  canvas.getContext('2d')?.drawImage(video, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Camera frame could not be captured')), 'image/webp', 0.78));
}

export function LiveCustodyCapture({ stage, referenceId, onCaptured, t }: Props) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [challenge, setChallenge] = useState<CustodyChallenge | null>(null);
  const [outcome, setOutcome] = useState<'accepted' | 'rejected'>('accepted');
  const [reason, setReason] = useState<CustodyRejectionReason>('seal_broken');
  const [notes, setNotes] = useState('');
  const [message, setMessage] = useState('');
  const [captureResult, setCaptureResult] = useState<{ distanceM: number | null } | null>(null);
  const custody = useCustodyEvidence(stage, referenceId);
  const busy = custody.begin.isPending || custody.finish.isPending;

  const stop = () => { streamRef.current?.getTracks().forEach(track => track.stop()); streamRef.current = null; };
  useEffect(() => stop, []);

  const open = async () => {
    setMessage(''); setCaptureResult(null); setChallenge(null); stop();
    onCaptured('', 'accepted');
    try {
      const next = await custody.begin.mutateAsync();
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 } }, audio: false });
      streamRef.current = stream; setChallenge(next);
      if (videoRef.current) { videoRef.current.srcObject = stream; await videoRef.current.play(); }
    } catch (error) {
      logger.error('LiveCustodyCapture', 'Could not start protected capture', error as Error);
      setMessage(t('warehouse.custodyCameraFailed'));
    }
  };

  const capture = async () => {
    if (!challenge || !videoRef.current || busy) return;
    setMessage('');
    try {
      const [image, position] = await Promise.all([frameBlob(videoRef.current), getPosition()]);
      const result = await custody.finish.mutateAsync({
        challenge, image, latitude: position.coords.latitude, longitude: position.coords.longitude,
        accuracyM: position.coords.accuracy, outcome,
        rejectionReason: outcome === 'rejected' ? reason : undefined, notes
      });
      stop(); setCaptureResult(result); onCaptured(result.evidenceId, result.outcome);
    } catch (error) {
      logger.error('LiveCustodyCapture', 'Protected capture failed', error as Error);
      stop(); setChallenge(null); onCaptured('', outcome);
      setMessage(t('warehouse.custodyCaptureFailed'));
    }
  };

  return <section className="rounded-2xl border border-[var(--theme-border)] bg-[var(--theme-bg-subtle)] p-4 space-y-3">
    <div className="flex items-start gap-3">
      <Camera size={20} aria-hidden="true" className="mt-0.5 text-[var(--theme-accent)]" />
      <div><h4 className="font-semibold text-[var(--theme-text-primary)]">{t('warehouse.custodyLiveCapture')}</h4>
        <p className="text-sm text-[var(--theme-text-secondary)]">{t('warehouse.custodyLiveCaptureNote')}</p></div>
    </div>
    {!challenge && !captureResult && <button type="button" onClick={() => void open()} disabled={busy}
      className="ui-action ui-action--primary min-h-11 w-full"><Camera size={17} />{t('warehouse.custodyOpenCamera')}</button>}
    <video ref={videoRef} playsInline muted className={challenge && !captureResult ? 'w-full max-h-64 rounded-xl bg-black object-cover' : 'hidden'}
      aria-label={t('warehouse.custodyCameraPreview')} />
    {challenge && !captureResult && <>
      <div className="grid sm:grid-cols-2 gap-3">
        <label className="text-sm space-y-1"><span>{t('warehouse.custodyInspectionOutcome')}</span>
          <select value={outcome} onChange={e => setOutcome(e.target.value as 'accepted' | 'rejected')} className="ui-input w-full min-h-11">
            <option value="accepted">{t('warehouse.custodyAccepted')}</option><option value="rejected">{t('warehouse.custodyRejected')}</option>
          </select></label>
        {outcome === 'rejected' && <label className="text-sm space-y-1"><span>{t('warehouse.custodyRejectionReason')}</span>
          <select value={reason} onChange={e => setReason(e.target.value as CustodyRejectionReason)} className="ui-input w-full min-h-11">
            {reasonKeys.map(item => <option key={item.value} value={item.value}>{t(item.key)}</option>)}
          </select></label>}
      </div>
      <label className="text-sm space-y-1 block"><span>{t('warehouse.custodyNotes')}</span>
        <textarea value={notes} onChange={e => setNotes(e.target.value)} maxLength={1200} rows={2} className="ui-input w-full" /></label>
      <button type="button" onClick={() => void capture()} disabled={busy} className="ui-action ui-action--primary min-h-11 w-full">
        {busy ? <Loader2 size={17} className="animate-spin" /> : <MapPin size={17} />}{t('warehouse.custodyCaptureAndVerify')}
      </button>
    </>}
    {captureResult && <div role="status" className="flex items-center gap-2 text-sm text-[var(--theme-status-success-text)]">
      <CheckCircle2 size={18} />{t(captureResult.distanceM === null ? 'warehouse.custodyCaptureWithoutBoundary' : 'warehouse.custodyVerified')}
      <button type="button" onClick={() => { setChallenge(null); setCaptureResult(null); onCaptured('', 'accepted'); }} className="ui-action ui-action--ghost ml-auto min-h-11"><RotateCcw size={16} />{t('warehouse.custodyRetake')}</button>
    </div>}
    {message && <p role="alert" className="text-sm text-[var(--theme-status-danger-text)]">{message}</p>}
  </section>;
}
