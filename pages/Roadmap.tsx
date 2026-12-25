import React, { useMemo, useState } from 'react';
import {
  Plus, Star, Loader2, Database, Search,
  Calendar, BookOpen, Shield, ChevronRight
} from 'lucide-react';
import { useData } from '../contexts/DataContext';
import { formatDateTime, formatRole } from '../utils/formatting';
import { useStore } from '../contexts/CentralStore';
import { useRoadmapEntries } from '../hooks/useRoadmapEntries';
import {
  DEPARTMENTS,
  ENTRY_TYPES,
  getDepartmentMeta,
  getEntryTypeMeta,
  isPersistedRoadmapId,
  type KnowledgeEntry,
} from '../components/roadmap/RoadmapTypes';
import { RoadmapDetailView } from '../components/roadmap/RoadmapDetailView';
import { RoadmapCreateModal } from '../components/roadmap/RoadmapCreateModal';
import { logger } from '../utils/logger';

export default function Roadmap() {
  const { addNotification } = useData();
  const { user } = useStore();

  const isSuperAdmin = user?.role?.toLowerCase() === 'group_ceo' ||
    user?.role?.toLowerCase().replace('_', ' ') === 'super admin';

  const {
    entries,
    isLoading,
    isUsingFallback,
    createMutation,
    saveEntryMutation,
    toggleStarMutation,
    deleteMutation,
  } = useRoadmapEntries(isSuperAdmin);

  const [searchQuery, setSearchQuery] = useState('');
  const [filterDepartment, setFilterDepartment] = useState<string>('all');
  const [filterType, setFilterType] = useState<string>('all');
  const [selectedEntry, setSelectedEntry] = useState<KnowledgeEntry | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [isEditing, setIsEditing] = useState(false);

  const [newEntry, setNewEntry] = useState<Partial<KnowledgeEntry>>({
    title: '',
    description: '',
    content: '',
    department: 'general',
    type: 'note',
    priority: 'medium',
    status: 'active',
    tags: [],
  });

  const isSaving =
    createMutation.isPending ||
    saveEntryMutation.isPending ||
    toggleStarMutation.isPending ||
    deleteMutation.isPending;

  const handleCreateEntry = async () => {
    if (!newEntry.title?.trim()) {
      addNotification('alert', 'Please enter a title');
      return;
    }
    try {
      await createMutation.mutateAsync({ entry: newEntry, createdBy: user?.name || 'System' });
      setNewEntry({ title: '', description: '', content: '', department: 'general', type: 'note', priority: 'medium', status: 'active', tags: [] });
      setIsCreating(false);
      addNotification('success', 'Entry saved!');
    } catch (error) {
      logger.error('Roadmap', 'Failed to create entry:', error);
      addNotification('alert', 'Failed to save entry');
    }
  };

  const handleSaveEntry = async (draft: KnowledgeEntry) => {
    try {
      const saved = await saveEntryMutation.mutateAsync({ entry: draft, createdBy: user?.name || 'System' });
      const wasBuiltIn = !isPersistedRoadmapId(draft.id);
      setSelectedEntry(saved);
      setIsEditing(false);
      addNotification('success', wasBuiltIn ? 'Custom policy copy saved!' : 'Entry updated!');
    } catch (error) {
      logger.error('Roadmap', 'Failed to save entry:', error);
      addNotification('alert', 'Failed to update entry');
    }
  };

  const handleDeleteEntry = async (id: string) => {
    try {
      await deleteMutation.mutateAsync(id);
      setSelectedEntry(null);
      setIsEditing(false);
      addNotification('info', 'Entry deleted');
    } catch (error) {
      logger.error('Roadmap', 'Failed to delete entry:', error);
      addNotification('alert', error instanceof Error ? error.message : 'Failed to delete entry');
    }
  };

  const handleToggleStar = async (entry: KnowledgeEntry) => {
    try {
      const saved = await toggleStarMutation.mutateAsync({ entry, createdBy: user?.name || 'System' });
      if (selectedEntry?.id === entry.id) {
        setSelectedEntry(saved);
      }
    } catch (error) {
      logger.error('Roadmap', 'Failed to update star status:', error);
      addNotification('alert', 'Failed to update star status');
    }
  };

  const filteredEntries = useMemo(() => entries.filter((e) => {
    if (filterDepartment !== 'all' && e.department !== filterDepartment) return false;
    if (filterType !== 'all' && e.type !== filterType) return false;
    if (searchQuery) {
      const q = searchQuery.toLowerCase();
      return e.title.toLowerCase().includes(q) ||
        e.description.toLowerCase().includes(q) ||
        e.content?.toLowerCase().includes(q);
    }
    return true;
  }).sort((a, b) => {
    if (a.isStarred && !b.isStarred) return -1;
    if (!a.isStarred && b.isStarred) return 1;
    return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
  }), [entries, filterDepartment, filterType, searchQuery]);

  if (!isSuperAdmin) {
    return (
      <div className="h-[calc(100vh-120px)] flex items-center justify-center">
        <div className="text-center max-w-md">
          <div className="w-24 h-24 rounded-full bg-[var(--theme-status-danger-bg)] flex items-center justify-center mx-auto mb-6">
            <Shield size={48} className="text-[var(--theme-status-danger)]" />
          </div>
          <h2 className="text-2xl font-bold text-[var(--theme-text-primary)] mb-3">Access restricted</h2>
          <p className="text-[var(--theme-text-secondary)] mb-6">
            The Knowledge Base is available to CEOs.
          </p>
          <p className="text-sm text-[var(--theme-text-muted)]">
            Current role: <span className="text-[var(--theme-text-primary)]">{formatRole(user?.role) || 'Unknown'}</span>
          </p>
        </div>
      </div>
    );
  }

  if (isLoading) {
    return (
      <div className="h-[calc(100vh-120px)] flex items-center justify-center">
        <div className="text-center">
          <Loader2 size={40} className="text-[var(--theme-accent)] animate-spin mx-auto mb-4" aria-hidden="true" />
          <p className="text-[var(--theme-text-secondary)]" role="status">Loading knowledge base…</p>
        </div>
      </div>
    );
  }

  if (selectedEntry) {
    return (
      <RoadmapDetailView
        selectedEntry={selectedEntry}
        isEditing={isEditing}
        isSaving={isSaving}
        onBack={() => { setSelectedEntry(null); setIsEditing(false); }}
        setIsEditing={setIsEditing}
        onSave={(draft) => void handleSaveEntry(draft)}
        onDelete={(id) => void handleDeleteEntry(id)}
        onToggleStar={(entry) => void handleToggleStar(entry)}
      />
    );
  }

  return (
    <div className="min-h-[calc(100vh-120px)] flex flex-col">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <h2 className="text-2xl font-bold text-[var(--theme-text-primary)] flex items-center gap-3">
            <BookOpen className="text-[var(--theme-accent)]" />
            Knowledge Base
            <span className={`text-xs px-2.5 py-1 rounded-full font-medium flex items-center gap-1 ${isUsingFallback ? 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning)]' : 'bg-[var(--theme-status-success-bg)] text-[var(--theme-status-success)]'}`}>
              <Database size={12} aria-hidden="true" /> {isUsingFallback ? 'Default policies' : 'Connected'}
            </span>
          </h2>
          <p className="text-[var(--theme-text-secondary)] text-sm mt-1">
            {entries.length} {entries.length === 1 ? 'entry' : 'entries'} · Policies, ideas, workflows, and notes
          </p>
          {isUsingFallback && <p className="mt-2 text-sm text-[var(--theme-status-warning)]" role="status">Showing default policies because the knowledge base service could not be reached.</p>}
        </div>
        <button
          type="button"
          onClick={() => setIsCreating(true)}
          className="min-h-11 bg-[var(--theme-primary)] text-[var(--theme-primary-text)] px-5 py-2.5 rounded-xl font-semibold text-sm hover:bg-[var(--theme-primary-hover)] transition-colors flex items-center gap-2 self-start md:self-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--theme-bg-app)]"
        >
          <Plus size={18} />
          New Entry
        </button>
      </div>

      <div className="flex flex-col md:flex-row gap-3 mb-3">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-4 top-1/2 -translate-y-1/2 text-[var(--theme-text-secondary)]" />
          <input
            type="text"
            placeholder="Search entries..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full min-h-11 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl pl-11 pr-4 py-3 text-[var(--theme-text-primary)] placeholder:text-[var(--theme-text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
            aria-label="Search entries"
          />
        </div>
        <select
          value={filterDepartment}
          onChange={(e) => setFilterDepartment(e.target.value)}
          aria-label="Filter by department"
          className="min-h-11 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-4 py-2 text-[var(--theme-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] min-w-[150px]"
        >
          <option value="all">All Areas</option>
          {Object.entries(DEPARTMENTS).map(([key, d]) => (
            <option key={key} value={key}>{d.label}</option>
          ))}
        </select>
        <select
          value={filterType}
          onChange={(e) => setFilterType(e.target.value)}
          aria-label="Filter by type"
          className="min-h-11 bg-[var(--theme-bg-card)] border border-[var(--theme-border)] rounded-xl px-4 py-2 text-[var(--theme-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] min-w-[150px]"
        >
          <option value="all">All Types</option>
          {Object.entries(ENTRY_TYPES).map(([key, t]) => (
            <option key={key} value={key}>{t.label}</option>
          ))}
        </select>
      </div>

      {(searchQuery || filterDepartment !== 'all' || filterType !== 'all') && (
        <div className="flex items-center justify-between gap-3 mb-3 text-sm">
          <p className="text-[var(--theme-text-secondary)]" role="status">Showing {filteredEntries.length} of {entries.length} entries</p>
          <button type="button" onClick={() => { setSearchQuery(''); setFilterDepartment('all'); setFilterType('all'); }} className="min-h-11 px-3 text-[var(--theme-accent)] hover:bg-[var(--theme-accent-muted)] rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]">Clear filters</button>
        </div>
      )}
      <div className="flex-1 overflow-y-auto space-y-3">
        {filteredEntries.length === 0 ? (
          <div className="text-center py-16 px-4 ui-card">
            <BookOpen size={40} className="mx-auto mb-4 text-[var(--theme-text-muted)]" aria-hidden="true" />
            <p className="text-[var(--theme-text-primary)] font-semibold">{entries.length === 0 ? 'No entries yet' : 'No matching entries'}</p>
            <p className="text-[var(--theme-text-secondary)] text-sm mt-1">{entries.length === 0 ? 'Create an entry to capture a policy, idea, workflow, or note.' : 'Try another search or clear your filters.'}</p>
          </div>
        ) : (
          filteredEntries.map((entry) => {
            const dept = getDepartmentMeta(entry.department);
            const entryType = getEntryTypeMeta(entry.type);

            return (
              <button
                key={entry.id}
                type="button"
                onClick={() => setSelectedEntry(entry)}
                className="w-full min-h-11 bg-[var(--theme-bg-card)] hover:bg-[var(--theme-bg-card-hover)] border border-[var(--theme-border)] rounded-2xl p-4 sm:p-5 text-left transition-colors group focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
              >
                <div className="flex items-start gap-4">
                  <div className={`w-12 h-12 rounded-xl ${dept.bgLight} flex items-center justify-center flex-shrink-0`}>
                    <dept.icon size={24} className={dept.text} />
                  </div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 mb-1">
                      {entry.isStarred && <Star size={14} className="text-[var(--theme-status-warning-text)] fill-[var(--theme-status-warning-text)]" />}
                      <h3 className="text-[var(--theme-text-primary)] font-bold truncate">{entry.title}</h3>
                    </div>
                    <p className="text-[var(--theme-text-muted)] text-sm line-clamp-2 mb-3">{entry.description || 'No description'}</p>
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${entryType.bg} ${entryType.color}`}>
                        {entryType.label}
                      </span>
                      <span className="text-[var(--theme-text-secondary)] text-xs">•</span>
                      <span className="text-[var(--theme-text-secondary)] text-xs flex items-center gap-1">
                        <Calendar size={10} />
                        {formatDateTime(entry.createdAt, { showTime: true })}
                      </span>
                    </div>
                  </div>
                  <ChevronRight size={20} className="text-[var(--theme-text-secondary)] group-hover:text-[var(--theme-accent)] transition-colors flex-shrink-0" />
                </div>
              </button>
            );
          })
        )}
      </div>

      {isCreating && (
        <RoadmapCreateModal
          newEntry={newEntry}
          setNewEntry={setNewEntry}
          isSaving={isSaving}
          onSave={() => void handleCreateEntry()}
          onClose={() => setIsCreating(false)}
        />
      )}
    </div>
  );
}
