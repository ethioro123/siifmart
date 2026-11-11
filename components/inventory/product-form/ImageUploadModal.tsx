import React, { useState } from 'react';
import Modal from '../../Modal';
import ImageUpload from '../../ImageUpload';
import { Camera } from 'lucide-react';
import { useLanguage } from '../../../contexts/LanguageContext';

interface ImageUploadModalProps {
    isOpen: boolean;
    onClose: () => void;
    currentImage?: string | null;
    onSaveImage: (imageUrl: string) => void;
}

export const ImageUploadModal: React.FC<ImageUploadModalProps> = ({
    isOpen,
    onClose,
    currentImage,
    onSaveImage
}) => {
    const { t } = useLanguage();
    const [selectedImage, setSelectedImage] = useState<string>(currentImage || '');

    React.useEffect(() => {
        setSelectedImage(currentImage || '');
    }, [currentImage, isOpen]);

    const handleApply = () => {
        onSaveImage(selectedImage);
        onClose();
    };

    return (
        <Modal
            isOpen={isOpen}
            onClose={onClose}
            title={t('inventory.updateProductImage')}
            size="md"
            mobileFullScreen
        >
            <div className="space-y-5 text-[var(--theme-text-primary)]">
                <div className="flex items-center gap-3 p-3 rounded-2xl bg-[var(--theme-bg-subtle)]">
                    <div className="w-10 h-10 rounded-xl bg-[var(--theme-bg-panel)] flex items-center justify-center shrink-0">
                        <Camera size={20} className="text-[var(--theme-accent)]" />
                    </div>
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-[var(--theme-text-primary)]">{t('inventory.productPhoto')}</p>
                        <p className="text-sm text-[var(--theme-text-secondary)]">{t('inventory.productPhotoHint')}</p>
                    </div>
                </div>

                <div className="flex justify-center p-4 rounded-2xl bg-[var(--theme-bg-subtle)]">
                    <ImageUpload
                        value={selectedImage}
                        onChange={(val) => setSelectedImage(val)}
                        placeholder={t('inventory.uploadPhoto')}
                        size="lg"
                    />
                </div>

                <div className="flex items-center justify-end gap-3 pt-3 border-t border-[var(--theme-border)]">
                    <button
                        type="button"
                        onClick={onClose}
                        className="ui-action ui-action--secondary cursor-pointer"
                    >
                        {t('common.cancel')}
                    </button>
                    <button
                        type="button"
                        onClick={handleApply}
                        className="ui-action ui-action--primary cursor-pointer"
                    >
                        {t('inventory.applyPhoto')}
                    </button>
                </div>
            </div>
        </Modal>
    );
};
