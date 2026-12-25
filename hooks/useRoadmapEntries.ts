import { useMemo } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { brainstormService, type BrainstormNodeDB } from '../services/brainstorm.service';
import { DEFAULT_ROADMAP_POLICIES } from '../components/roadmap/defaultRoadmapPolicies';
import {
  entryTypeToDbStatus,
  isPersistedRoadmapId,
  mapDBToLocal,
  type KnowledgeEntry,
} from '../components/roadmap/RoadmapTypes';

const ROADMAP_QUERY_KEY = ['roadmap-entries'] as const;

function normalizeTitle(title: string): string {
  return (title || '').toLowerCase().replace(/\s*\(sop-[a-z0-9-]+\)\s*/i, '').replace(/[^a-z0-9]/g, '');
}

export function mergeRoadmapEntries(dbNodes: BrainstormNodeDB[]): KnowledgeEntry[] {
  const combined = dbNodes.map(mapDBToLocal);
  for (const dp of DEFAULT_ROADMAP_POLICIES) {
    const dpNorm = normalizeTitle(dp.title);
    const existingIdx = combined.findIndex((e) =>
      e.id === dp.id ||
      normalizeTitle(e.title) === dpNorm ||
      (e.title && dp.title && (e.title.toLowerCase().includes(dp.title.toLowerCase()) || dp.title.toLowerCase().includes(e.title.toLowerCase())))
    );
    if (existingIdx !== -1) {
      const existing = combined[existingIdx];
      const needsEnrichment = !existing.description ||
        existing.description.trim() === 'No description' ||
        !existing.content ||
        existing.content.length < 50;
      if (needsEnrichment) {
        combined[existingIdx] = {
          ...existing,
          description: existing.description && existing.description !== 'No description' ? existing.description : dp.description,
          content: existing.content && existing.content.length >= 50 ? existing.content : dp.content,
          department: dp.department || existing.department,
          type: dp.type || existing.type,
          priority: dp.priority || existing.priority,
          tags: Array.from(new Set([...(existing.tags || []), ...(dp.tags || [])])),
        };
      }
    } else {
      combined.push(dp);
    }
  }
  return combined;
}

export function useRoadmapEntries(enabled: boolean) {
  const queryClient = useQueryClient();

  const query = useQuery({
    queryKey: ROADMAP_QUERY_KEY,
    queryFn: () => brainstormService.getAll(100),
    enabled,
    staleTime: 60_000,
    retry: 1,
  });

  const entries = useMemo(() => {
    if (query.isError) return DEFAULT_ROADMAP_POLICIES;
    return mergeRoadmapEntries(query.data || []);
  }, [query.data, query.isError]);

  const invalidate = () => queryClient.invalidateQueries({ queryKey: ROADMAP_QUERY_KEY });

  const createMutation = useMutation({
    mutationFn: async (input: { entry: Partial<KnowledgeEntry>; createdBy: string }): Promise<KnowledgeEntry> => {
      const { entry, createdBy } = input;
      const created = await brainstormService.create({
        title: (entry.title || '').trim(),
        description: entry.description || '',
        department: entry.department || 'general',
        priority: entry.priority || 'medium',
        status: entryTypeToDbStatus(entry.type || 'note'),
        notes: entry.content || '',
        tags: entry.tags || [],
        is_starred: Boolean(entry.isStarred),
        x: 0,
        y: 0,
        connections: [],
        created_by: createdBy,
      });
      return mapDBToLocal(created);
    },
    onSuccess: invalidate,
  });

  const saveEntryMutation = useMutation({
    mutationFn: async (input: { entry: KnowledgeEntry; createdBy: string }): Promise<KnowledgeEntry> => {
      const { entry, createdBy } = input;
      if (isPersistedRoadmapId(entry.id)) {
        const updated = await brainstormService.update(entry.id, {
          title: entry.title.trim(),
          description: entry.description,
          department: entry.department,
          priority: entry.priority,
          status: entryTypeToDbStatus(entry.type),
          notes: entry.content,
          tags: entry.tags,
          is_starred: entry.isStarred,
        });
        return mapDBToLocal(updated);
      }
      // Built-in default policy: persist a customized copy with a valid UUID row.
      const created = await brainstormService.create({
        title: entry.title.trim(),
        description: entry.description,
        department: entry.department,
        priority: entry.priority,
        status: entryTypeToDbStatus(entry.type),
        notes: entry.content || '',
        tags: entry.tags || [],
        is_starred: entry.isStarred,
        x: 0,
        y: 0,
        connections: [],
        created_by: createdBy,
      });
      return mapDBToLocal(created);
    },
    onSuccess: invalidate,
  });

  const toggleStarMutation = useMutation({
    mutationFn: async (input: { entry: KnowledgeEntry; createdBy: string }): Promise<KnowledgeEntry> => {
      const nextStarred = !input.entry.isStarred;
      if (isPersistedRoadmapId(input.entry.id)) {
        const updated = await brainstormService.update(input.entry.id, { is_starred: nextStarred });
        return mapDBToLocal(updated);
      }
      const created = await brainstormService.create({
        title: input.entry.title,
        description: input.entry.description,
        department: input.entry.department,
        priority: input.entry.priority,
        status: entryTypeToDbStatus(input.entry.type),
        notes: input.entry.content || '',
        tags: input.entry.tags || [],
        is_starred: nextStarred,
        x: 0,
        y: 0,
        connections: [],
        created_by: input.createdBy,
      });
      return mapDBToLocal(created);
    },
    onSuccess: invalidate,
  });

  const deleteMutation = useMutation({
    mutationFn: async (id: string): Promise<void> => {
      if (!isPersistedRoadmapId(id)) {
        throw new Error('Built-in policies cannot be deleted.');
      }
      await brainstormService.delete(id);
    },
    onSuccess: invalidate,
  });

  return {
    entries,
    isLoading: query.isLoading,
    isUsingFallback: query.isError,
    error: query.error,
    createMutation,
    saveEntryMutation,
    toggleStarMutation,
    deleteMutation,
    refetch: query.refetch,
  };
}
