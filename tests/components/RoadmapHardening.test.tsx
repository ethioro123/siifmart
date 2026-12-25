// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { brainstormService, type BrainstormNodeDB } from '../../services/brainstorm.service';
import { supabase } from '../../lib/supabase';
import {
  entryTypeToDbStatus,
  getDepartmentMeta,
  getEntryTypeMeta,
  getStatusMeta,
  isPersistedRoadmapId,
  mapDBToLocal,
  type KnowledgeEntry,
} from '../../components/roadmap/RoadmapTypes';
import { RoadmapDetailView } from '../../components/roadmap/RoadmapDetailView';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const baseNode = (overrides: Partial<BrainstormNodeDB> = {}): BrainstormNodeDB => ({
  id: '11111111-1111-4111-8111-111111111111',
  title: 'Test node',
  description: 'Summary',
  department: 'general',
  priority: 'medium',
  status: 'policy',
  x: 0,
  y: 0,
  connections: [],
  created_at: '2026-12-26T08:00:00Z',
  updated_at: '2026-12-26T08:00:00Z',
  created_by: 'CEO',
  tags: ['SOP'],
  is_starred: false,
  notes: 'Full body',
  ...overrides,
});

describe('brainstormService hardening', () => {
  it('uses explicit projections, bounded limit, and throws on Supabase error', async () => {
    const limitSpy = vi.fn().mockResolvedValue({ data: null, error: { message: 'DB offline' } });
    const orderSpy = vi.fn().mockReturnValue({ limit: limitSpy });
    const selectSpy = vi.fn().mockReturnValue({ order: orderSpy });
    vi.spyOn(supabase, 'from').mockReturnValue({ select: selectSpy } as never);

    await expect(brainstormService.getAll(50)).rejects.toMatchObject({ message: 'DB offline' });
    expect(selectSpy.mock.calls[0]?.[0]).not.toBe('*');
    expect(String(selectSpy.mock.calls[0]?.[0])).toContain('title');
    expect(limitSpy).toHaveBeenCalledWith(50);
  });

  it('scopes connection cleanup on delete with contains() instead of full-table scan', async () => {
    const limitSpy = vi.fn().mockResolvedValue({ data: [], error: null });
    const containsSpy = vi.fn().mockReturnValue({ limit: limitSpy });
    const selectSpy = vi.fn().mockReturnValue({ contains: containsSpy });
    const deleteEqSpy = vi.fn().mockResolvedValue({ error: null });
    const deleteSpy = vi.fn().mockReturnValue({ eq: deleteEqSpy });

    vi.spyOn(supabase, 'from').mockReturnValue({
      select: selectSpy,
      delete: deleteSpy,
    } as never);

    await brainstormService.delete('11111111-1111-4111-8111-111111111111');
    expect(containsSpy).toHaveBeenCalledWith('connections', ['11111111-1111-4111-8111-111111111111']);
    expect(deleteEqSpy).toHaveBeenCalledWith('id', '11111111-1111-4111-8111-111111111111');
  });
});

describe('RoadmapTypes round-trip and safe fallbacks', () => {
  it('round-trips all 5 entry types without losing policy, workflow, or improvement', () => {
    const types: KnowledgeEntry['type'][] = ['idea', 'policy', 'workflow', 'note', 'improvement'];
    for (const type of types) {
      const mapped = mapDBToLocal(baseNode({ status: entryTypeToDbStatus(type) }));
      expect(mapped.type).toBe(type);
    }
  });

  it('safely falls back for unknown department, type, status, and detects UUID ids', () => {
    expect(getDepartmentMeta('unknown_dept').label).toBe('General');
    expect(getEntryTypeMeta('unknown_type').label).toBe('Note');
    expect(getStatusMeta('unknown_status').label).toBe('Active');
    expect(isPersistedRoadmapId('policy-weekly-cycle-count-sop-017')).toBe(false);
    expect(isPersistedRoadmapId('11111111-1111-4111-8111-111111111111')).toBe(true);
  });
});

describe('RoadmapDetailView behavior', () => {
  const Harness = ({ entry, onDelete = vi.fn() }: { entry: KnowledgeEntry; onDelete?: (id: string) => void }) => {
    const [isEditing, setIsEditing] = useState(false);
    return (
      <RoadmapDetailView
        selectedEntry={entry}
        isEditing={isEditing}
        isSaving={false}
        onBack={vi.fn()}
        setIsEditing={setIsEditing}
        onSave={vi.fn()}
        onDelete={onDelete}
        onToggleStar={vi.fn()}
      />
    );
  };

  it('hides delete on built-in default policies and shows Built-in policy badge', () => {
    const builtIn: KnowledgeEntry = {
      id: 'policy-default-1',
      title: 'Default Policy',
      description: 'Original description',
      department: 'policy',
      type: 'policy',
      priority: 'high',
      status: 'active',
      createdAt: '2026-12-26T08:00:00Z',
      content: 'Content body',
      tags: ['SOP'],
      isStarred: false,
    };
    render(<Harness entry={builtIn} />);
    expect(screen.getByText('Built-in policy')).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Delete entry' })).toBeNull();
  });

  it('reverts unsaved edits on Cancel and uses in-app confirmation for Delete', () => {
    const onDelete = vi.fn();
    const persisted: KnowledgeEntry = {
      id: '11111111-1111-4111-8111-111111111111',
      title: 'Persisted Entry',
      description: 'Original summary',
      department: 'general',
      type: 'idea',
      priority: 'medium',
      status: 'active',
      createdAt: '2026-12-26T08:00:00Z',
      content: 'Body',
      tags: ['TagA'],
      isStarred: false,
    };
    render(<Harness entry={persisted} onDelete={onDelete} />);

    fireEvent.click(screen.getByRole('button', { name: 'Edit entry' }));
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Unsaved Title' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.getByRole('heading', { name: 'Persisted Entry' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Delete entry' }));
    expect(screen.getByText('Delete?')).toBeTruthy();
    expect(onDelete).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(onDelete).toHaveBeenCalledWith('11111111-1111-4111-8111-111111111111');
  });
});
