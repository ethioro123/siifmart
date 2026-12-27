import React from 'react';
import { Product } from '../../../types';
import UnknownBarcodeModal from '../../UnknownBarcodeModal';

interface ReceiveResolutionModalProps {
    resolvingBarcode: { barcode: string; qty: number };
    setResolvingBarcode: (val: { barcode: string; qty: number } | null) => void;
    products: Product[];
}

export const ReceiveResolutionModal: React.FC<ReceiveResolutionModalProps> = ({
    resolvingBarcode, setResolvingBarcode, products
}) => (
    <UnknownBarcodeModal
        key={resolvingBarcode.barcode}
        isOpen
        barcode={resolvingBarcode.barcode}
        products={products}
        onClose={() => setResolvingBarcode(null)}
        onMapProduct={() => undefined}
    />
);
