interface PersonalProfileSectionStateProps {
    loading: boolean;
    error: boolean;
    retry: () => void;
    resource: string;
    empty?: string;
}

export default function PersonalProfileSectionState({ loading, error, retry, resource, empty }: PersonalProfileSectionStateProps) {
    if (loading) return <p className="ui-panel p-4 text-sm text-[var(--theme-text-secondary)]" role="status">Loading {resource}…</p>;
    if (error) return (
        <div className="ui-panel flex flex-wrap items-center justify-between gap-2 p-4 text-sm text-[var(--theme-text-primary)]">
            <p role="alert">Could not load {resource}.</p>
            <button type="button" className="ui-action ui-action--secondary min-h-11" onClick={retry}>Try again</button>
        </div>
    );
    if (empty) return <p className="ui-panel p-4 text-sm text-[var(--theme-text-secondary)]">{empty}</p>;
    return null;
}
