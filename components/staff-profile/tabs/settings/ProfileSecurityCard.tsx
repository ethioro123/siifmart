import { useId } from 'react';
import { KeyRound } from 'lucide-react';

interface ProfileSecurityCardProps {
    newPasswordInput: string;
    setNewPasswordInput: (value: string) => void;
    confirmPasswordInput: string;
    setConfirmPasswordInput: (value: string) => void;
    isChangingPassword: boolean;
    handleUpdatePassword: () => void;
}

export function ProfileSecurityCard({
    newPasswordInput, setNewPasswordInput, confirmPasswordInput, setConfirmPasswordInput,
    isChangingPassword, handleUpdatePassword
}: ProfileSecurityCardProps) {
    const hintId = useId();
    const mismatch = Boolean(confirmPasswordInput && newPasswordInput !== confirmPasswordInput);
    return (
        <section className="ui-panel space-y-4 p-4 sm:p-5">
            <h4 className="flex items-center gap-2 text-base font-semibold text-[var(--theme-text-primary)]"><KeyRound size={17} aria-hidden="true" />Change password</h4>
            <form className="space-y-3" onSubmit={event => { event.preventDefault(); handleUpdatePassword(); }}>
                <div className="grid gap-3 sm:grid-cols-2">
                    <label className="block space-y-1 text-sm">
                        <span>New password</span>
                        <input type="password" className="ui-input w-full min-h-11" autoComplete="new-password" value={newPasswordInput} onChange={event => setNewPasswordInput(event.target.value)} required minLength={6} />
                    </label>
                    <label className="block space-y-1 text-sm">
                        <span>Confirm password</span>
                        <input type="password" className="ui-input w-full min-h-11" autoComplete="new-password" value={confirmPasswordInput} onChange={event => setConfirmPasswordInput(event.target.value)} aria-invalid={mismatch} aria-describedby={mismatch ? hintId : undefined} required minLength={6} />
                    </label>
                </div>
                {mismatch && <p id={hintId} className="text-sm text-[var(--theme-status-danger-text)]">Passwords do not match.</p>}
                <button type="submit" className="ui-action ui-action--primary min-h-11" disabled={isChangingPassword || newPasswordInput.length < 6 || newPasswordInput !== confirmPasswordInput}>
                    {isChangingPassword ? 'Saving…' : 'Update password'}
                </button>
            </form>
        </section>
    );
}
