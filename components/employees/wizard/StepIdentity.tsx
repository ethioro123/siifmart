import { Upload, MapPin, Camera, Mail, AlertTriangle, ShieldCheck } from 'lucide-react';
import { Site } from '../../../types';

interface StepIdentityProps {
    newEmpData: any;
    setNewEmpData: (data: any) => void;
    handlePhotoClick: () => void;
    sites: Site[];
}

export default function StepIdentity({
    newEmpData,
    setNewEmpData,
    handlePhotoClick,
    sites
}: StepIdentityProps) {
    const selectedSite = sites.find(site => site.id === newEmpData.siteId);

    return (
        <div className="space-y-5 animate-in fade-in slide-in-from-right-4">
            <div className="flex flex-col sm:flex-row gap-5 items-start">
                {/* Photo Avatar */}
                <div
                    onClick={handlePhotoClick}
                    className="w-28 h-28 sm:w-32 sm:h-32 bg-[var(--theme-bg-subtle)] bg-[color-mix(in_srgb,var(--theme-overlay)_30%,transparent)] border-2 border-dashed border-[var(--theme-border)] border-[color-mix(in_srgb,var(--theme-border)_10%,transparent)] rounded-2xl flex flex-col items-center justify-center text-[var(--theme-text-muted)] hover:text-[var(--theme-primary)] dark:hover:text-[var(--theme-text-secondary)] hover:border-[var(--theme-border)] cursor-pointer transition-all group overflow-hidden relative flex-shrink-0"
                    title="Upload Profile Picture"
                >
                    {newEmpData.avatar ? (
                        <img src={newEmpData.avatar} alt="Profile" className="w-full h-full object-cover" />
                    ) : (
                        <>
                            <Upload size={22} className="mb-1.5 group-hover:scale-110 transition-transform" />
                            <span className="text-[11px] font-bold text-center px-2">Profile Photo</span>
                        </>
                    )}
                    {newEmpData.avatar && (
                        <div className="absolute inset-0 bg-[color-mix(in_srgb,var(--theme-overlay)_40%,transparent)] flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                            <Camera size={20} className="text-[var(--theme-text-primary)]" />
                        </div>
                    )}
                </div>

                {/* Name & Credentials */}
                <div className="flex-1 w-full space-y-3.5">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        <div>
                            <label className="text-[11px] text-[var(--theme-text-secondary)] text-[var(--theme-text-muted)] uppercase font-bold mb-1 block">
                                First Name <span className="text-[var(--theme-status-danger-text)]">*</span>
                            </label>
                            <input
                                id="candidate_first_name"
                                name="candidate_first_name"
                                type="text"
                                autoComplete="off"
                                autoCorrect="off"
                                autoCapitalize="words"
                                spellCheck={false}
                                data-lpignore="true"
                                data-1p-ignore="true"
                                data-bwignore="true"
                                data-form-type="other"
                                className="w-full bg-[var(--theme-bg-card)] bg-[color-mix(in_srgb,var(--theme-overlay)_30%,transparent)] border border-[var(--theme-border)] border-[color-mix(in_srgb,var(--theme-border)_10%,transparent)] rounded-xl px-3 py-2 text-[var(--theme-text-primary)] text-[var(--theme-text-primary)] focus:border-[var(--theme-border)] border-[var(--theme-status-success-border)] outline-none text-sm font-medium"
                                value={newEmpData.firstName}
                                onChange={e => setNewEmpData({ ...newEmpData, firstName: e.target.value })}
                                placeholder="Given Name"
                                aria-label="First Name"
                            />
                        </div>
                        <div>
                            <label className="text-[11px] text-[var(--theme-text-secondary)] text-[var(--theme-text-muted)] uppercase font-bold mb-1 block">
                                Last Name
                            </label>
                            <input
                                id="candidate_last_name"
                                name="candidate_last_name"
                                type="text"
                                autoComplete="off"
                                autoCorrect="off"
                                autoCapitalize="words"
                                spellCheck={false}
                                data-lpignore="true"
                                data-1p-ignore="true"
                                data-bwignore="true"
                                data-form-type="other"
                                className="w-full bg-[var(--theme-bg-card)] bg-[color-mix(in_srgb,var(--theme-overlay)_30%,transparent)] border border-[var(--theme-border)] border-[color-mix(in_srgb,var(--theme-border)_10%,transparent)] rounded-xl px-3 py-2 text-[var(--theme-text-primary)] text-[var(--theme-text-primary)] focus:border-[var(--theme-border)] border-[var(--theme-status-success-border)] outline-none text-sm font-medium"
                                value={newEmpData.lastName}
                                onChange={e => setNewEmpData({ ...newEmpData, lastName: e.target.value })}
                                placeholder="Surname"
                                aria-label="Last Name"
                            />
                        </div>
                    </div>

                    <div className="bg-[var(--theme-bg-subtle)] bg-[color-mix(in_srgb,var(--theme-bg-card)_2%,transparent)] rounded-xl px-3 py-2 border border-[var(--theme-border)]/60 border-[color-mix(in_srgb,var(--theme-border)_5%,transparent)] flex items-center justify-between">
                        <span className="text-[11px] text-[var(--theme-text-secondary)] text-[var(--theme-text-muted)] font-bold uppercase">System Email</span>
                        <p className="text-xs text-[var(--theme-primary)] dark:text-[var(--theme-text-secondary)] font-semibold flex items-center gap-1.5">
                            <Mail size={13} className="shrink-0" />
                            <span>Auto-assigned from Employee ID</span>
                        </p>
                    </div>

                    <label className="flex items-start gap-2 text-xs text-[var(--theme-text-primary)] text-[var(--theme-text-muted)]">
                        <input
                            type="checkbox"
                            checked={newEmpData.createAppAccount !== false}
                            onChange={e => setNewEmpData({ ...newEmpData, createAppAccount: e.target.checked, password: e.target.checked ? newEmpData.password : '' })}
                            className="mt-0.5 accent-[var(--theme-accent)]"
                        />
                        <span>
                            <span className="block font-semibold">Request app login</span>
                            <span className="block text-[11px] text-[var(--theme-text-secondary)] text-[var(--theme-text-muted)]">Turn this off for employees who need a workforce record but no SIIFMART account.</span>
                        </span>
                    </label>

                    {newEmpData.createAppAccount !== false && <p className="text-xs text-[var(--theme-text-secondary)]">Login access is prepared by an authorized manager during handover after approval. No password is saved with this candidate.</p>}
                </div>
            </div>

            {/* Workplace Location */}
            <div>
                <label className="text-xs text-[var(--theme-primary)] dark:text-[var(--theme-text-secondary)] uppercase font-bold mb-1.5 flex items-center gap-1.5">
                    <MapPin size={14} /> Assigned Workplace Facility ID <span className="text-[var(--theme-status-danger-text)]">*</span>
                </label>
                {sites.length > 1 || (sites.length === 1 && !selectedSite) ? (
                    <div>
                        <select
                            className={`w-full bg-[var(--theme-bg-card)] bg-[color-mix(in_srgb,var(--theme-overlay)_30%,transparent)] border ${
                                !newEmpData.siteId ? 'border-[var(--theme-status-warning-border)] ring-2 ring-[var(--theme-status-warning-border)]' : 'border-[var(--theme-border)] border-[color-mix(in_srgb,var(--theme-border)_10%,transparent)]'
                            } text-[var(--theme-text-primary)] text-[var(--theme-text-primary)] rounded-xl px-3 py-2.5 outline-none focus:border-[var(--theme-border)] border-[var(--theme-status-success-border)] text-sm font-medium`}
                            value={selectedSite?.id || ''}
                            onChange={e => setNewEmpData({ ...newEmpData, siteId: e.target.value })}
                            aria-label="Assign Workplace Facility ID"
                        >
                            <option value="" disabled className="text-[var(--theme-text-muted)]">-- Select Workplace Facility (Mandatory) --</option>
                            {sites.map(s => (
                                <option key={s.id} value={s.id} className="text-[var(--theme-text-primary)]">
                                    {s.name} [{s.code}] ({s.type})
                                </option>
                            ))}
                        </select>
                        {!newEmpData.siteId && (
                            <p className="text-[11px] text-[var(--theme-status-warning-text)] text-[var(--theme-status-warning-text)] mt-1 font-semibold flex items-center gap-1">
                                <AlertTriangle size={12} className="shrink-0" />
                                <span>Facility assignment is mandatory for role-scoping and security control (except CEO).</span>
                            </p>
                        )}
                    </div>
                ) : (
                    <div className="w-full bg-[var(--theme-bg-subtle)] bg-[color-mix(in_srgb,var(--theme-overlay)_30%,transparent)] border border-[var(--theme-border)] border-[color-mix(in_srgb,var(--theme-border)_10%,transparent)] rounded-xl px-3 py-2.5 text-[var(--theme-text-primary)] text-[var(--theme-text-primary)] flex items-center justify-between">
                        <span className="font-semibold text-sm">
                            {selectedSite ? `${selectedSite.name} [${selectedSite.code}]` : 'Unassigned Location'}
                        </span>
                        <span className="text-xs px-2.5 py-0.5 rounded-full bg-[var(--theme-status-success-bg)] bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success-text)] text-[var(--theme-status-success-text)] font-bold border border-[var(--theme-status-success-border)] border-[var(--theme-status-success-border)]">
                            {selectedSite?.type || 'Site'}
                        </span>
                    </div>
                )}
            </div>

            {/* Phone & Address */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                    <label className="text-[11px] text-[var(--theme-text-secondary)] text-[var(--theme-text-muted)] uppercase font-bold mb-1 block">Phone Number</label>
                    <input
                        className="w-full bg-[var(--theme-bg-card)] bg-[color-mix(in_srgb,var(--theme-overlay)_30%,transparent)] border border-[var(--theme-border)] border-[color-mix(in_srgb,var(--theme-border)_10%,transparent)] rounded-xl px-3 py-2 text-[var(--theme-text-primary)] text-[var(--theme-text-primary)] focus:border-[var(--theme-border)] border-[var(--theme-status-success-border)] outline-none text-sm font-medium"
                        value={newEmpData.phone}
                        placeholder={selectedSite?.country === 'KE' ? "e.g. +254 712 345 678" : "e.g. +251 911 000 000"}
                        onChange={e => setNewEmpData({ ...newEmpData, phone: e.target.value })}
                        aria-label="Phone Number"
                    />
                </div>
                <div>
                    <label className="text-[11px] text-[var(--theme-text-secondary)] text-[var(--theme-text-muted)] uppercase font-bold mb-1 block">Residential Address</label>
                    <input
                        className="w-full bg-[var(--theme-bg-card)] bg-[color-mix(in_srgb,var(--theme-overlay)_30%,transparent)] border border-[var(--theme-border)] border-[color-mix(in_srgb,var(--theme-border)_10%,transparent)] rounded-xl px-3 py-2 text-[var(--theme-text-primary)] text-[var(--theme-text-primary)] focus:border-[var(--theme-border)] border-[var(--theme-status-success-border)] outline-none text-sm font-medium"
                        value={newEmpData.address}
                        placeholder="City, Subcity / District"
                        onChange={e => setNewEmpData({ ...newEmpData, address: e.target.value })}
                        aria-label="Address"
                    />
                </div>
            </div>
        </div>
    );
}
