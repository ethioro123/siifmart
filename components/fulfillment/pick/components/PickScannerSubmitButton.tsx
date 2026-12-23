import React from 'react';
import { RotateCcw, CheckCircle } from 'lucide-react';

interface PickScannerSubmitButtonProps {
    step: 'LOCATION' | 'ITEM' | 'QUANTITY';
    inputVal: string;
    qtyVal: string;
    currentItem: any;
    isStrictlyValid: boolean;
    isProcessing: boolean;
    t: (key: string) => string;
}

export const PickScannerSubmitButton: React.FC<PickScannerSubmitButtonProps> = ({
    step,
    inputVal,
    qtyVal,
    currentItem,
    isStrictlyValid,
    isProcessing,
    t,
}) => {
    const hasValue = step === 'QUANTITY' ? qtyVal.trim().length > 0 : inputVal.trim().length > 0;
    const isReady = !currentItem || (hasValue && isStrictlyValid);

    const label = isProcessing ? 'warehouse.picking.validating'
        : !currentItem ? 'warehouse.picking.completePicking'
            : step === 'LOCATION' ? 'warehouse.frontlineCheckLocation'
                : step === 'ITEM' ? 'warehouse.frontlineCheckItem' : 'warehouse.frontlineSavePick';
    return (
        <button type="submit" disabled={!isReady || isProcessing}
            className="ui-action ui-action--primary min-h-14 w-full justify-center whitespace-normal text-center text-base disabled:opacity-50">
            {isProcessing
                ? <RotateCcw size={18} aria-hidden="true" className="animate-spin shrink-0" />
                : <CheckCircle size={20} aria-hidden="true" className="shrink-0" />}
            {t(label)}
        </button>
    );
};
