import React, { useEffect, useRef, useState } from 'react';
import { Camera, X, AlertCircle } from 'lucide-react';
import { logger } from '../utils/logger';

interface QRScannerProps {
    onScan: (data: string) => void;
    onClose: () => void;
    title?: string;
    description?: string;
}

const SCAN_INTERVAL_MS = 150;
const MAX_SCAN_WIDTH = 480;
const BARCODE_FORMATS = [
    'qr_code', 'ean_13', 'ean_8', 'code_128', 'code_39', 'upc_a', 'upc_e', 'itf', 'codabar'
];

type JsQRDecoder = (
    data: Uint8ClampedArray,
    width: number,
    height: number,
    options?: { inversionAttempts?: string }
) => { data?: string } | null;

export const QRScanner: React.FC<QRScannerProps> = ({
    onScan,
    onClose,
    title = "Scan QR Code or Barcode",
    description = "Position the code within the frame"
}) => {
    const videoRef = useRef<HTMLVideoElement>(null);
    const canvasRef = useRef<HTMLCanvasElement>(null);
    const [error, setError] = useState<string>('');
    const [, setIsScanning] = useState(false);
    const scanTimerRef = useRef<number | null>(null);

    const onScanRef = useRef(onScan);
    const onCloseRef = useRef(onClose);

    useEffect(() => {
        onScanRef.current = onScan;
        onCloseRef.current = onClose;
    }, [onScan, onClose]);

    useEffect(() => {
        let mounted = true;
        let stream: MediaStream | null = null;
        let ctx: CanvasRenderingContext2D | null = null;
        let nativeDetector: { detect: (source: HTMLVideoElement) => Promise<Array<{ rawValue?: string }>> } | null = null;
        let jsQRDecoder: JsQRDecoder | null = null;

        const initDecoder = async () => {
            if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
                try {
                    const DetectorCtor = (window as any).BarcodeDetector;
                    nativeDetector = new DetectorCtor({ formats: BARCODE_FORMATS });
                    return;
                } catch {
                    nativeDetector = null;
                }
            }
            const mod = await import('jsqr');
            jsQRDecoder = (mod.default || mod) as JsQRDecoder;
        };

        const stopCamera = () => {
            if (scanTimerRef.current !== null) {
                window.clearTimeout(scanTimerRef.current);
                scanTimerRef.current = null;
            }
            if (stream) {
                stream.getTracks().forEach(track => track.stop());
                stream = null;
            }
        };

        const scheduleNextScan = () => {
            if (!mounted) return;
            scanTimerRef.current = window.setTimeout(() => {
                void scanFrame();
            }, SCAN_INTERVAL_MS);
        };

        const handleDetected = (value: string) => {
            onScanRef.current(value);
            if (mounted) {
                stopCamera();
                onCloseRef.current();
            }
        };

        const scanFrame = async () => {
            if (!mounted) return;
            if (typeof document !== 'undefined' && document.hidden) {
                scheduleNextScan();
                return;
            }

            const video = videoRef.current;
            if (!video || video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
                scheduleNextScan();
                return;
            }

            try {
                if (nativeDetector) {
                    const barcodes = await nativeDetector.detect(video);
                    if (!mounted) return;
                    const hit = barcodes.find(b => typeof b?.rawValue === 'string' && b.rawValue.length > 0);
                    if (hit?.rawValue) {
                        handleDetected(hit.rawValue);
                        return;
                    }
                } else if (jsQRDecoder && canvasRef.current) {
                    const canvas = canvasRef.current;
                    if (!ctx) {
                        ctx = canvas.getContext('2d', { willReadFrequently: true });
                    }
                    if (ctx) {
                        const scale = video.videoWidth > MAX_SCAN_WIDTH ? MAX_SCAN_WIDTH / video.videoWidth : 1;
                        const targetW = Math.max(1, Math.round(video.videoWidth * scale));
                        const targetH = Math.max(1, Math.round(video.videoHeight * scale));
                        if (canvas.width !== targetW || canvas.height !== targetH) {
                            canvas.width = targetW;
                            canvas.height = targetH;
                        }
                        ctx.drawImage(video, 0, 0, targetW, targetH);
                        const imageData = ctx.getImageData(0, 0, targetW, targetH);
                        const code = jsQRDecoder(imageData.data, imageData.width, imageData.height, {
                            inversionAttempts: 'dontInvert',
                        });
                        if (code && code.data) {
                            handleDetected(code.data);
                            return;
                        }
                    }
                }
            } catch (err) {
                logger.debug('QRScanner', 'Frame scan skipped', { err });
            }

            scheduleNextScan();
        };

        const startCamera = async () => {
            try {
                const [mediaStream] = await Promise.all([
                    navigator.mediaDevices.getUserMedia({
                        video: {
                            facingMode: 'environment',
                            width: { ideal: 640, max: 960 },
                            height: { ideal: 480, max: 720 }
                        }
                    }),
                    initDecoder()
                ]);

                if (!mounted) {
                    mediaStream.getTracks().forEach(track => track.stop());
                    return;
                }

                stream = mediaStream;

                if (videoRef.current) {
                    videoRef.current.srcObject = stream;
                    try {
                        await videoRef.current.play();
                        if (mounted) {
                            setIsScanning(true);
                            scheduleNextScan();
                        }
                    } catch (playErr: any) {
                        if (playErr?.name !== 'AbortError') {
                            logger.error('QRScanner', 'Video play error:', playErr);
                        }
                    }
                }
            } catch (err) {
                if (mounted) {
                    logger.error('QRScanner', 'Camera access error:', err);
                    setError('Unable to access camera. Please check permissions.');
                }
            }
        };

        void startCamera();

        return () => {
            mounted = false;
            stopCamera();
        };
    }, []);

    return (
        <div className="fixed inset-0 z-50 flex flex-col sm:items-center sm:justify-center bg-[var(--theme-bg-app)] sm:bg-[color-mix(in_srgb,var(--theme-overlay)_90%,transparent)] h-[100dvh] max-h-[100dvh]">
            <div className="relative w-full h-full sm:h-auto sm:max-w-lg flex flex-col sm:block bg-[var(--theme-bg-app)] sm:bg-transparent">
                {/* Header */}
                <div className="bg-[var(--theme-bg-panel)] border-b sm:border border-[var(--theme-border)] sm:rounded-t-2xl p-4 flex items-center justify-between shrink-0 z-10">
                    <div className="flex items-center gap-3">
                        <div className="w-10 h-10 rounded-lg bg-[var(--theme-accent)]/10 flex items-center justify-center">
                            <Camera className="text-[var(--theme-accent)]" size={20} />
                        </div>
                        <div>
                            <h3 className="text-[var(--theme-text-primary)] font-bold">{title}</h3>
                            <p className="text-xs text-[var(--theme-text-secondary)]">{description}</p>
                        </div>
                    </div>
                    <button
                        onClick={onClose}
                        className="w-11 h-11 rounded-xl bg-[var(--theme-bg-subtle)] hover:bg-[var(--theme-bg-card-hover)] flex items-center justify-center text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                        aria-label="Close Scanner"
                        title="Close Scanner"
                    >
                        <X size={20} />
                    </button>
                </div>

                {/* Camera View */}
                <div className="bg-[var(--theme-bg-app)] border-x border-[var(--theme-border)] relative flex-1 sm:flex-none sm:aspect-video overflow-hidden">
                    {error ? (
                        <div className="absolute inset-0 flex flex-col items-center justify-center p-6 text-center">
                            <AlertCircle className="text-[var(--theme-status-danger-text)] mb-4" size={48} />
                            <p className="text-[var(--theme-text-primary)] font-bold mb-2">Camera Error</p>
                            <p className="text-[var(--theme-text-secondary)] text-sm">{error}</p>
                        </div>
                    ) : (
                        <>
                            <video
                                ref={videoRef}
                                className="w-full h-full object-cover"
                                playsInline
                                muted
                            />
                            <canvas
                                ref={canvasRef}
                                className="hidden"
                            />

                            {/* Scanning Frame Overlay */}
                            <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                                <div className="relative w-64 h-64 sm:w-64 sm:h-64 border border-[var(--theme-border)] rounded-xl bg-[color-mix(in_srgb,var(--theme-overlay)_10%,transparent)]">
                                    {/* Corner brackets */}
                                    <div className="absolute top-0 left-0 w-12 h-12 border-t-2 border-l-2 border-[var(--theme-accent)] rounded-tl-xl"></div>
                                    <div className="absolute top-0 right-0 w-12 h-12 border-t-2 border-r-2 border-[var(--theme-accent)] rounded-tr-xl"></div>
                                    <div className="absolute bottom-0 left-0 w-12 h-12 border-b-2 border-l-2 border-[var(--theme-accent)] rounded-bl-xl"></div>
                                    <div className="absolute bottom-0 right-0 w-12 h-12 border-b-2 border-r-2 border-[var(--theme-accent)] rounded-br-xl"></div>

                                    {/* Scanning line animation */}
                                    <div className="absolute inset-0 overflow-hidden rounded-xl">
                                        <div className="absolute top-0 left-0 w-full h-0.5 bg-[var(--theme-accent)]/70 motion-safe:animate-scan-line"></div>
                                    </div>

                                    {/* Crosshair guides */}
                                    <div className="absolute top-1/2 left-0 w-4 h-[1px] bg-[color-mix(in_srgb,var(--theme-bg-card)_30%,transparent)]"></div>
                                    <div className="absolute top-1/2 right-0 w-4 h-[1px] bg-[color-mix(in_srgb,var(--theme-bg-card)_30%,transparent)]"></div>
                                    <div className="absolute top-0 left-1/2 w-[1px] h-4 bg-[color-mix(in_srgb,var(--theme-bg-card)_30%,transparent)]"></div>
                                    <div className="absolute bottom-0 left-1/2 w-[1px] h-4 bg-[color-mix(in_srgb,var(--theme-bg-card)_30%,transparent)]"></div>
                                </div>
                            </div>

                            {/* Status indicator */}
                            <div className="absolute bottom-8 left-1/2 transform -translate-x-1/2 w-full px-6 flex justify-center">
                                <div className="bg-[var(--theme-bg-panel)] border border-[var(--theme-border)] rounded-full px-5 py-3 flex items-center gap-3 shadow-[var(--shadow-sm)]">
                                    <div className="w-2.5 h-2.5 rounded-full bg-[var(--theme-accent)] motion-safe:animate-pulse"></div>
                                    <span className="text-[var(--theme-text-primary)] text-sm font-semibold">Searching for code...</span>
                                </div>
                            </div>
                        </>
                    )}
                </div>

                {/* Footer */}
                <div className="bg-[var(--theme-bg-panel)] border-t sm:border border-[var(--theme-border)] sm:rounded-b-2xl p-4 shrink-0 pb-safe z-10">
                    <p className="text-xs text-[var(--theme-text-secondary)] text-center">
                        Align the QR code or Barcode within the frame to scan
                    </p>
                </div>
            </div>

            <style>{`
                @keyframes scan-line {
                    0% {
                        transform: translateY(0);
                    }
                    100% {
                        transform: translateY(256px);
                    }
                }
                .animate-scan-line {
                    animation: scan-line 2s ease-in-out infinite;
                }
            `}</style>
        </div>
    );
};
