import Modal from '../../Modal';
import type { PurchaseOrder } from '../../../types';

interface Props {
    orders: PurchaseOrder[];
    busy: boolean;
    choose: (po: PurchaseOrder) => void;
    close: () => void;
    t: (key: string) => string;
}

export function ReceivingScanOrderPicker({ orders, busy, choose, close, t }: Props) {
    return <Modal isOpen title={t('warehouse.receivingChooseOrder')} onClose={() => { if (!busy) close(); }} closeOnEscape={!busy} closeOnClickOutside={!busy}>
        <p className="mb-3 text-sm text-[var(--theme-text-secondary)]">{t('warehouse.receivingChooseOrderHint')}</p>
        {busy && <p role="status">{t('warehouse.frontlineFindingDelivery')}</p>}
        <ul className="space-y-2">
            {orders.map(po => <li key={po.id}>
                <button type="button" disabled={busy} onClick={() => choose(po)} className="ui-btn ui-btn-secondary min-h-11 w-full justify-start whitespace-normal text-start">
                    {po.poNumber || po.po_number || po.id.slice(0, 8)} · {po.supplierName}
                </button>
            </li>)}
        </ul>
    </Modal>;
}
