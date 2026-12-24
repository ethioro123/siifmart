import React, { useState, useCallback } from 'react';
import Cropper from 'react-easy-crop';
import { Sliders, RefreshCw, ZoomIn, Sun, Contrast, Check } from 'lucide-react';
import { getCroppedImg } from '../utils/imageCropHelper';
import Modal from './Modal';
import { useLanguage } from '../contexts/LanguageContext';
import { logger } from '../utils/logger';

interface ImageEditorModalProps {
  isOpen: boolean;
  imageSrc: string;
  onClose: () => void;
  onSave: (croppedImage: string) => void | Promise<void>;
}

export default function ImageEditorModal({
  isOpen,
  imageSrc,
  onClose,
  onSave
}: ImageEditorModalProps) {
  const { t } = useLanguage();
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [brightness, setBrightness] = useState(100);
  const [contrast, setContrast] = useState(100);
  const [croppedAreaPixels, setCroppedAreaPixels] = useState<any>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [activeTab, setActiveTab] = useState<'crop' | 'adjust'>('crop');

  const onCropComplete = useCallback((_croppedArea: any, croppedAreaPixels: any) => {
    setCroppedAreaPixels(croppedAreaPixels);
  }, []);

  const handleSave = async () => {
    if (!croppedAreaPixels || isSaving) return;
    try {
      setIsSaving(true);
      const croppedImage = await getCroppedImg(
        imageSrc,
        croppedAreaPixels,
        rotation,
        brightness,
        contrast
      );
      await onSave(croppedImage);
      onClose();
    } catch (e) {
      logger.error('ImageEditorModal', 'Error cropping image', { error: String(e) });
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} title={t('posCommand.adjustPhoto')} size="md" mobileFullScreen closeOnEscape={!isSaving} closeOnClickOutside={!isSaving}>
      <div className="space-y-5">
        <p className="text-sm text-[var(--theme-text-secondary)]">{t('posCommand.adjustPhotoDesc')}</p>

        {/* Navigation Tabs */}
        <div role="group" aria-label={t('posCommand.adjustPhoto')} className="ui-segmented">
          <button
            type="button"
            onClick={() => setActiveTab('crop')}
            aria-pressed={activeTab === 'crop'}
            className="ui-segment flex-1 cursor-pointer"
          >
            <ZoomIn size={14} /> {t('posCommand.resizeCrop')}
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('adjust')}
            aria-pressed={activeTab === 'adjust'}
            className="ui-segment flex-1 cursor-pointer"
          >
            <Sliders size={14} /> {t('posCommand.adjustments')}
          </button>
        </div>

        {/* Content */}
        <div className="space-y-5">
          {/* Crop Container */}
          <div className="relative w-full h-72 bg-[var(--theme-bg-subtle)] rounded-2xl overflow-hidden">
            <Cropper
              image={imageSrc}
              crop={crop}
              zoom={zoom}
              rotation={rotation}
              aspect={1}
              onCropChange={setCrop}
              onZoomChange={setZoom}
              onRotationChange={setRotation}
              onCropComplete={onCropComplete}
              style={{
                containerStyle: { background: 'var(--theme-bg-app)' },
                mediaStyle: {
                  filter: `brightness(${brightness}%) contrast(${contrast}%)`
                }
              }}
            />
          </div>

          {/* Controls */}
          <div className="space-y-4">
            {activeTab === 'crop' ? (
              <>
                {/* Zoom Control */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-sm font-medium text-[var(--theme-text-secondary)]">
                    <span className="flex items-center gap-1.5"><ZoomIn size={12} /> {t('posCommand.zoom')}</span>
                    <span>{Math.round(zoom * 100)}%</span>
                  </div>
                  <input
                    type="range"
                    min={1}
                    max={3}
                    step={0.05}
                    value={zoom}
                    title={t('posCommand.zoom')}
                    placeholder="1.0"
                    onChange={(e) => setZoom(parseFloat(e.target.value))}
                    className="w-full accent-[var(--theme-accent)] h-1.5 bg-[var(--theme-bg-subtle)] rounded-lg appearance-none cursor-pointer"
                  />
                </div>

                {/* Rotation Control */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-sm font-medium text-[var(--theme-text-secondary)]">
                    <span className="flex items-center gap-1.5"><RefreshCw size={12} /> {t('posCommand.rotation')}</span>
                    <span>{rotation}°</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={360}
                    step={1}
                    value={rotation}
                    title={t('posCommand.rotation')}
                    placeholder="0"
                    onChange={(e) => setRotation(parseInt(e.target.value))}
                    className="w-full accent-[var(--theme-accent)] h-1.5 bg-[var(--theme-bg-subtle)] rounded-lg appearance-none cursor-pointer"
                  />
                </div>
              </>
            ) : (
              <>
                {/* Brightness Control */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-sm font-medium text-[var(--theme-text-secondary)]">
                    <span className="flex items-center gap-1.5"><Sun size={12} /> {t('posCommand.brightness')}</span>
                    <span>{brightness}%</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={150}
                    step={1}
                    value={brightness}
                    title={t('posCommand.brightness')}
                    placeholder="100"
                    onChange={(e) => setBrightness(parseInt(e.target.value))}
                    className="w-full accent-[var(--theme-accent)] h-1.5 bg-[var(--theme-bg-subtle)] rounded-lg appearance-none cursor-pointer"
                  />
                </div>

                {/* Contrast Control */}
                <div className="space-y-1.5">
                  <div className="flex justify-between text-sm font-medium text-[var(--theme-text-secondary)]">
                    <span className="flex items-center gap-1.5"><Contrast size={12} /> {t('posCommand.contrast')}</span>
                    <span>{contrast}%</span>
                  </div>
                  <input
                    type="range"
                    min={50}
                    max={150}
                    step={1}
                    value={contrast}
                    title={t('posCommand.contrast')}
                    placeholder="100"
                    onChange={(e) => setContrast(parseInt(e.target.value))}
                    className="w-full accent-[var(--theme-accent)] h-1.5 bg-[var(--theme-bg-subtle)] rounded-lg appearance-none cursor-pointer"
                  />
                </div>
              </>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="pt-4 border-t border-[var(--theme-border-subtle)] flex items-center justify-end gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="ui-action ui-action--secondary cursor-pointer"
          >
            {t('common.cancel')}
          </button>
          <button
            type="button"
            onClick={handleSave}
            disabled={isSaving}
            className="ui-action ui-action--primary cursor-pointer"
          >
            {isSaving ? (
              <>
                <div className="w-3.5 h-3.5 border-2 border-current border-t-transparent rounded-full animate-spin" />
                {t('common.processing')}
              </>
            ) : (
              <>
                <Check size={14} /> {t('posCommand.saveApply')}
              </>
            )}
          </button>
        </div>

      </div>
    </Modal>
  );
}
