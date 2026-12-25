import React, { useEffect, useState } from 'react';
import {
  Save, Trash2, Edit3, Star, ArrowLeft, Loader2, Calendar
} from 'lucide-react';
import {
  DEPARTMENTS,
  ENTRY_TYPES,
  getDepartmentMeta,
  getEntryTypeMeta,
  getStatusMeta,
  isPersistedRoadmapId,
  type KnowledgeEntry,
} from './RoadmapTypes';
import { formatDateTime } from '../../utils/formatting';

interface RoadmapDetailViewProps {
  selectedEntry: KnowledgeEntry;
  isEditing: boolean;
  isSaving: boolean;
  onBack: () => void;
  setIsEditing: (val: boolean) => void;
  onSave: (draft: KnowledgeEntry) => void;
  onDelete: (id: string) => void;
  onToggleStar: (entry: KnowledgeEntry) => void;
}

export const RoadmapDetailView: React.FC<RoadmapDetailViewProps> = ({
  selectedEntry,
  isEditing,
  isSaving,
  onBack,
  setIsEditing,
  onSave,
  onDelete,
  onToggleStar,
}) => {
  const [draft, setDraft] = useState<KnowledgeEntry>(selectedEntry);
  const [tagsInput, setTagsInput] = useState((selectedEntry.tags || []).join(', '));
  const [confirmDelete, setConfirmDelete] = useState(false);

  useEffect(() => {
    setDraft(selectedEntry);
    setTagsInput((selectedEntry.tags || []).join(', '));
    setConfirmDelete(false);
  }, [selectedEntry]);

  const isBuiltIn = !isPersistedRoadmapId(selectedEntry.id);
  const shownEntry = isEditing ? draft : selectedEntry;
  const dept = getDepartmentMeta(shownEntry.department);
  const entryType = getEntryTypeMeta(shownEntry.type);
  const status = getStatusMeta(shownEntry.status);

  const handleStartEdit = () => {
    setDraft(selectedEntry);
    setTagsInput((selectedEntry.tags || []).join(', '));
    setConfirmDelete(false);
    setIsEditing(true);
  };

  const handleCancelEdit = () => {
    setDraft(selectedEntry);
    setTagsInput((selectedEntry.tags || []).join(', '));
    setIsEditing(false);
  };

  const handleSave = () => {
    if (!draft.title.trim()) return;
    const parsedTags = tagsInput
      .split(',')
      .map((tag) => tag.trim())
      .filter(Boolean);
    onSave({ ...draft, title: draft.title.trim(), tags: parsedTags });
  };

  return (
    <div className="min-h-[calc(100vh-120px)] flex flex-col">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <button
          type="button"
          onClick={onBack}
          className="min-h-11 flex items-center gap-2 px-2 -ml-2 rounded-lg text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-subtle)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
        >
          <ArrowLeft size={20} />
          <span className="text-sm font-medium">Back to List</span>
        </button>
        <div className="flex flex-wrap items-center gap-2">
          {isSaving && <Loader2 size={16} className="text-[var(--theme-accent)] animate-spin" aria-label="Saving" />}
          <button
            type="button"
            onClick={() => onToggleStar(selectedEntry)}
            disabled={isSaving}
            className={`min-h-11 min-w-11 flex items-center justify-center rounded-lg transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] disabled:opacity-50 ${selectedEntry.isStarred ? 'bg-[var(--theme-status-warning-bg)] text-[var(--theme-status-warning)]' : 'bg-[var(--theme-bg-subtle)] text-[var(--theme-text-secondary)] hover:text-[var(--theme-status-warning)]'}`}
            aria-label={selectedEntry.isStarred ? 'Remove star' : 'Add star'}
            aria-pressed={Boolean(selectedEntry.isStarred)}
          >
            <Star size={18} className={selectedEntry.isStarred ? 'fill-current' : ''} />
          </button>
          {!isEditing ? (
            <>
              <button
                type="button"
                onClick={handleStartEdit}
                className="min-h-11 min-w-11 flex items-center justify-center bg-[var(--theme-bg-subtle)] rounded-lg text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] hover:bg-[var(--theme-bg-card-hover)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                aria-label="Edit entry"
              >
                <Edit3 size={18} />
              </button>
              {!isBuiltIn && (
                confirmDelete ? (
                  <div className="flex items-center gap-2 rounded-lg border border-[var(--theme-status-danger-border)] bg-[var(--theme-status-danger-bg)] px-2.5 py-1">
                    <span className="text-xs font-medium text-[var(--theme-status-danger-text)]">Delete?</span>
                    <button
                      type="button"
                      disabled={isSaving}
                      onClick={() => onDelete(selectedEntry.id)}
                      className="min-h-9 rounded-md bg-[var(--theme-status-danger)] px-3 text-xs font-semibold text-white disabled:opacity-50"
                    >
                      Confirm
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="min-h-9 rounded-md border border-[var(--theme-border)] px-3 text-xs font-medium text-[var(--theme-text-primary)]"
                    >
                      Cancel
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="min-h-11 min-w-11 flex items-center justify-center bg-[var(--theme-bg-subtle)] rounded-lg text-[var(--theme-text-secondary)] hover:text-[var(--theme-status-danger)] hover:bg-[var(--theme-status-danger-bg)] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-status-danger)]"
                    aria-label="Delete entry"
                  >
                    <Trash2 size={18} />
                  </button>
                )
              )}
            </>
          ) : (
            <>
              <button
                type="button"
                onClick={handleCancelEdit}
                className="min-h-11 px-4 text-[var(--theme-text-secondary)] hover:text-[var(--theme-text-primary)] transition-colors rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleSave}
                disabled={isSaving || !draft.title.trim()}
                className="min-h-11 bg-[var(--theme-primary)] text-[var(--theme-primary-text)] px-4 rounded-xl font-semibold text-sm hover:bg-[var(--theme-primary-hover)] transition-colors flex items-center gap-2 disabled:opacity-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
              >
                <Save size={16} />
                {isBuiltIn ? 'Save custom copy' : 'Save'}
              </button>
            </>
          )}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto">
        <div className="bg-[var(--theme-bg-card)] rounded-2xl border border-[var(--theme-border)] p-4 sm:p-6 md:p-8">
          <div className="flex flex-wrap items-center gap-3 mb-6">
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg ${dept.bgLight}`}>
              <dept.icon size={14} className={dept.text} />
              <span className={`text-xs font-bold ${dept.text}`}>{dept.label}</span>
            </div>
            <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg ${entryType.bg}`}>
              <entryType.icon size={14} className={entryType.color} />
              <span className={`text-xs font-bold ${entryType.color}`}>{entryType.label}</span>
            </div>
            <div className={`px-3 py-1.5 rounded-lg ${status.bg}`}>
              <span className={`text-xs font-bold ${status.color}`}>{status.label}</span>
            </div>
            {isBuiltIn && (
              <span className="px-3 py-1.5 rounded-lg bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] text-xs font-semibold text-[var(--theme-text-secondary)]">
                Built-in policy
              </span>
            )}
          </div>

          {isEditing ? (
            <div className="space-y-4 mb-6">
              <input
                type="text"
                value={draft.title}
                onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                className="w-full min-h-11 bg-[var(--theme-input-bg)] border border-[var(--theme-input-border)] rounded-xl px-4 py-3 text-2xl font-bold text-[var(--theme-input-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                aria-label="Title"
              />
              <textarea
                value={draft.description}
                onChange={(e) => setDraft({ ...draft, description: e.target.value })}
                rows={2}
                placeholder="Short description..."
                className="w-full bg-[var(--theme-input-bg)] border border-[var(--theme-input-border)] rounded-xl px-4 py-3 text-[var(--theme-input-text)] placeholder:text-[var(--theme-text-muted)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] resize-y"
                aria-label="Description"
              />
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <select
                  aria-label="Type"
                  value={draft.type}
                  onChange={(e) => setDraft({ ...draft, type: e.target.value as KnowledgeEntry['type'] })}
                  className="min-h-11 bg-[var(--theme-input-bg)] border border-[var(--theme-input-border)] rounded-xl px-4 py-2 text-[var(--theme-input-text)]"
                >
                  {Object.entries(ENTRY_TYPES).map(([key, t]) => (
                    <option key={key} value={key}>{t.label}</option>
                  ))}
                </select>
                <select
                  aria-label="Department"
                  value={draft.department}
                  onChange={(e) => setDraft({ ...draft, department: e.target.value as KnowledgeEntry['department'] })}
                  className="min-h-11 bg-[var(--theme-input-bg)] border border-[var(--theme-input-border)] rounded-xl px-4 py-2 text-[var(--theme-input-text)]"
                >
                  {Object.entries(DEPARTMENTS).map(([key, d]) => (
                    <option key={key} value={key}>{d.label}</option>
                  ))}
                </select>
              </div>
            </div>
          ) : (
            <>
              <h1 className="text-2xl md:text-3xl font-bold text-[var(--theme-text-primary)] mb-3">{selectedEntry.title}</h1>
              {selectedEntry.description && (
                <p className="text-[var(--theme-text-secondary)] text-lg mb-6">{selectedEntry.description}</p>
              )}
            </>
          )}

          <div className="flex flex-wrap items-center gap-4 mb-8 pb-6 border-b border-[var(--theme-border)]">
            <div className="flex items-center gap-2 text-[var(--theme-text-secondary)]">
              <Calendar size={14} />
              <span className="text-sm">{formatDateTime(selectedEntry.createdAt, { showTime: true })}</span>
            </div>
            {selectedEntry.updatedAt && selectedEntry.updatedAt !== selectedEntry.createdAt && (
              <div className="text-xs text-[var(--theme-text-muted)]">
                Updated: {formatDateTime(selectedEntry.updatedAt, { showTime: true })}
              </div>
            )}
          </div>

          <div className="mb-8">
            <h3 className="text-xs text-[var(--theme-text-secondary)] uppercase font-semibold tracking-widest mb-4">Content</h3>
            {isEditing ? (
              <textarea
                value={draft.content || ''}
                onChange={(e) => setDraft({ ...draft, content: e.target.value })}
                rows={12}
                placeholder="Write your content here..."
                className="w-full bg-[var(--theme-input-bg)] border border-[var(--theme-input-border)] rounded-xl px-4 py-4 text-[var(--theme-input-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)] resize-y font-mono text-sm leading-relaxed"
                aria-label="Content"
              />
            ) : (
              <div className="bg-[var(--theme-bg-subtle)] rounded-xl p-4 sm:p-6 min-h-[160px]">
                <p className="text-[var(--theme-text-primary)] whitespace-pre-wrap leading-relaxed">
                  {selectedEntry.content || selectedEntry.description || 'No content added yet.'}
                </p>
              </div>
            )}
          </div>

          {(selectedEntry.tags?.length > 0 || isEditing) && (
            <div>
              <h3 className="text-xs text-[var(--theme-text-secondary)] uppercase font-semibold tracking-widest mb-3">Tags</h3>
              {isEditing ? (
                <input
                  type="text"
                  aria-label="Tags"
                  value={tagsInput}
                  onChange={(e) => setTagsInput(e.target.value)}
                  placeholder="Comma-separated tags..."
                  className="w-full min-h-11 bg-[var(--theme-input-bg)] border border-[var(--theme-input-border)] rounded-xl px-4 py-2 text-sm text-[var(--theme-input-text)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--theme-accent)]"
                />
              ) : (
                <div className="flex flex-wrap gap-2">
                  {selectedEntry.tags?.map((tag, i) => (
                    <span key={`${tag}-${i}`} className="px-3 py-1 bg-[var(--theme-bg-subtle)] border border-[var(--theme-border)] rounded-lg text-sm text-[var(--theme-text-primary)]">
                      {tag}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

export default RoadmapDetailView;
