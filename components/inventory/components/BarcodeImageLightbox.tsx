import React from 'react';
import Modal from '../../Modal';

interface BarcodeImageLightboxProps {
    image: { url: string; title: string; subtitle?: string } | null;
    onClose: () => void;
}

export const BarcodeImageLightbox: React.FC<BarcodeImageLightboxProps> = ({ image, onClose }) => {
    if (!image) return null;

    return (
        <Modal isOpen onClose={onClose} title={image.title} size="xl" mobileFullScreen>
            <div className="flex flex-col items-center gap-3">
                <div className="flex w-full items-center justify-center rounded-2xl bg-[var(--theme-bg-subtle)] p-3">
                    <img src={image.url} alt={image.title} className="max-h-[68dvh] max-w-full rounded-xl object-contain" />
                </div>
                {image.subtitle && <p className="text-center text-sm text-[var(--theme-text-secondary)]">{image.subtitle}</p>}
            </div>
        </Modal>
    );
};

export default BarcodeImageLightbox;
