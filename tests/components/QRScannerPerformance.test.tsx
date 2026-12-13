// @vitest-environment jsdom
import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, waitFor } from '@testing-library/react';
import { QRScanner } from '../../components/QRScanner';

describe('QRScanner mobile performance behavior', () => {
    const originalBarcodeDetector = (window as any).BarcodeDetector;
    const originalMediaDevices = navigator.mediaDevices;

    beforeEach(() => {
        vi.restoreAllMocks();
    });

    afterEach(() => {
        cleanup();
        if (originalBarcodeDetector === undefined) {
            delete (window as any).BarcodeDetector;
        } else {
            (window as any).BarcodeDetector = originalBarcodeDetector;
        }
        Object.defineProperty(navigator, 'mediaDevices', {
            configurable: true,
            value: originalMediaDevices
        });
    });

    it('uses native BarcodeDetector when available, avoids backdrop-blur over video, and stops camera tracks on unmount', async () => {
        const stopTrack = vi.fn();
        const mockStream = {
            getTracks: () => [{ stop: stopTrack }]
        } as unknown as MediaStream;

        const getUserMedia = vi.fn().mockResolvedValue(mockStream);
        Object.defineProperty(navigator, 'mediaDevices', {
            configurable: true,
            value: { getUserMedia }
        });

        const detectSpy = vi.fn().mockResolvedValue([{ rawValue: 'SKU-12345' }]);
        const detectorCtorSpy = vi.fn().mockImplementation(() => ({ detect: detectSpy }));
        (window as any).BarcodeDetector = detectorCtorSpy;

        const playSpy = vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
        const onScan = vi.fn();
        const onClose = vi.fn();

        const { container, unmount } = render(<QRScanner onScan={onScan} onClose={onClose} />);

        await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(1));
        expect(getUserMedia).toHaveBeenCalledWith({
            video: {
                facingMode: 'environment',
                width: { ideal: 640, max: 960 },
                height: { ideal: 480, max: 720 }
            }
        });
        expect(detectorCtorSpy).toHaveBeenCalledTimes(1);
        expect(container.innerHTML).not.toContain('backdrop-blur');

        const video = container.querySelector('video')!;
        Object.defineProperty(video, 'readyState', { value: 4, configurable: true });
        Object.defineProperty(video, 'videoWidth', { value: 640, configurable: true });
        Object.defineProperty(video, 'videoHeight', { value: 480, configurable: true });

        await waitFor(() => expect(onScan).toHaveBeenCalledWith('SKU-12345'), { timeout: 1500 });
        expect(onClose).toHaveBeenCalledTimes(1);
        expect(stopTrack).toHaveBeenCalled();

        unmount();
        playSpy.mockRestore();
    });
});
