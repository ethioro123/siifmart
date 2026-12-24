import { useQuery } from '@tanstack/react-query';
import { CircleAlert, UserRound } from 'lucide-react';
import { useStore } from '../contexts/CentralStore';
import { useData } from '../contexts/DataContext';
import StaffProfileView from '../components/StaffProfileView';
import { employeesService } from '../services/employees.service';
import { sitesService } from '../services/sites.service';

export default function Profile() {
    const { user, originalUser, loading, stopImpersonation } = useStore();
    const { sites } = useData();
    const profile = useQuery({
        queryKey: ['my-profile', user?.id],
        queryFn: () => employeesService.getById(user!.id),
        enabled: Boolean(user?.id && !originalUser && !loading),
        retry: false
    });

    const siteId = profile.data?.siteId || profile.data?.site_id;
    const workplaceInScope = sites.some(site => site.id === siteId);
    const workplace = useQuery({
        queryKey: ['my-profile-workplace', user?.id, siteId],
        queryFn: () => sitesService.getProfileWorkplace(siteId!),
        enabled: Boolean(user?.id && siteId && !workplaceInScope && !originalUser),
        retry: false
    });

    return (
        <div className="mx-auto w-full max-w-6xl space-y-5 sm:space-y-6">
            <header>
                <h1 className="text-2xl font-semibold tracking-tight text-[var(--theme-text-primary)]">My profile</h1>
            </header>
            {originalUser ? (
                <section className="ui-panel space-y-3 p-5">
                    <h2 className="font-semibold text-[var(--theme-text-primary)]">Account preview is active</h2>
                    <button type="button" className="ui-action ui-action--secondary min-h-11" onClick={stopImpersonation}>Return to my account</button>
                </section>
            ) : loading || (user && profile.isPending) ? (
                <div className="ui-panel p-5 text-sm text-[var(--theme-text-secondary)]" role="status">Loading your profile…</div>
            ) : !user || profile.isError ? (
                <section className="ui-panel space-y-3 p-5 sm:p-6">
                    {user ? <CircleAlert size={22} aria-hidden="true" /> : <UserRound size={22} aria-hidden="true" />}
                    <h2 className="font-semibold text-[var(--theme-text-primary)]">
                        {user ? 'Your profile could not be loaded' : 'Sign in to see your profile'}
                    </h2>
                    {user && (
                        <button type="button" className="ui-action ui-action--secondary min-h-11" disabled={profile.isFetching} onClick={() => void profile.refetch()}>
                            {profile.isFetching ? 'Retrying…' : 'Try again'}
                        </button>
                    )}
                </section>
            ) : profile.data && (
                <StaffProfileView
                    key={profile.data.id}
                    employee={profile.data}
                    isOwnProfile
                    assignedSite={workplaceInScope ? undefined : workplace.data ?? undefined}
                    onProfileChanged={() => { void profile.refetch(); }}
                />
            )}
        </div>
    );
}
