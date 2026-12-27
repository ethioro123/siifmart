import { useState, type FormEvent } from 'react';
import { useLanguage } from '../../contexts/LanguageContext';
import { useStoreExpenseRequest } from '../../hooks/useStoreExpenseRequest';

const categories = [
    ['Rent', 'storeRent'],
    ['Utilities', 'storeUtilities'],
    ['Maintenance', 'storeMaintenance'],
    ['Other', 'storeOtherExpenses'],
] as const;

export function StoreExpenseRequestForm({ siteId, country }: { siteId: string; country: string }) {
    const { t } = useLanguage();
    const save = useStoreExpenseRequest();
    const [category, setCategory] = useState('Rent');
    const [requestId, setRequestId] = useState(() => crypto.randomUUID());

    async function submit(event: FormEvent<HTMLFormElement>) {
        event.preventDefault();
        const form = event.currentTarget;
        const fields = new FormData(form);
        try {
            await save.mutateAsync({
                requestId, siteId, country, category: category === 'petty_cash' ? 'Other' : category,
                pettyCategory: category === 'petty_cash' ? 'Other' : undefined,
                payee: category === 'petty_cash' ? String(fields.get('payee')) : undefined,
                description: String(fields.get('description')), amount: Number(fields.get('amount')),
            });
            form.reset();
            setCategory('Rent');
            setRequestId(crypto.randomUUID());
        } catch {
            // Keep the form and request reference so a network retry cannot duplicate the request.
        }
    }

    return <details className="ui-card p-4">
        <summary className="min-h-11 cursor-pointer py-2 font-semibold">{t('posCommand.storeRequestExpense')}</summary>
        <form className="max-w-xl space-y-3" onSubmit={submit} onChange={() => {
            if (save.isError || save.isSuccess) save.reset();
        }}>
            <fieldset disabled={save.isPending} className="space-y-3">
                <label className="block text-sm">
                    {t('posCommand.storeExpenseCategory')}
                    <select className="ui-input block min-h-11 w-full" name="category" value={category} onChange={event => setCategory(event.target.value)}>
                        {categories.map(([value, label]) => <option key={value} value={value}>{t(`posCommand.${label}`)}</option>)}
                        <option value="petty_cash">{t('posCommand.storePettyCash')}</option>
                    </select>
                </label>
                {category === 'petty_cash' && <label className="block text-sm">
                    {t('posCommand.storePettyPayee')}
                    <input className="ui-input block min-h-11 w-full" name="payee" required maxLength={120} />
                </label>}
                <label className="block text-sm">
                    {t('posCommand.storeExpenseAmount', { currency: country === 'KE' ? 'KES' : 'ETB' })}
                    <input className="ui-input block min-h-11 w-full" type="number" name="amount" required min="0.01" max="999999999999" step="0.01" />
                </label>
                <label className="block text-sm">
                    {t('posCommand.storeExpenseDescription')}
                    <textarea className="ui-input block min-h-20 w-full" name="description" required minLength={5} maxLength={750} />
                </label>
                <button className="ui-action ui-action--secondary min-h-11" type="submit">
                    {t(save.isPending ? 'posCommand.storeExpenseSubmitting' : 'posCommand.storeExpenseSubmit')}
                </button>
            </fieldset>
            {save.isSuccess && <p role="status">{t('posCommand.storeExpenseSubmitted')}</p>}
            {save.isError && <p role="alert">{t('posCommand.storeExpenseFailed')}</p>}
        </form>
    </details>;
}
