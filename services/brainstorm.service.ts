import { supabase } from '../lib/supabase';
import { logger } from '../utils/logger';

export interface BrainstormNodeDB {
    id: string;
    title: string;
    description: string;
    department: string;
    priority: string;
    status: string;
    x: number;
    y: number;
    connections: string[];
    created_at: string;
    updated_at: string;
    created_by: string;
    due_date?: string | null;
    progress?: number;
    tags?: string[];
    is_starred?: boolean;
    completed_at?: string | null;
    notes?: string;
    color?: string;
}

const BRAINSTORM_COLUMNS = 'id, title, description, department, priority, status, x, y, connections, created_at, updated_at, created_by, due_date, progress, tags, is_starred, completed_at, notes, color';

const UPDATABLE_KEYS = [
    'title',
    'description',
    'notes',
    'department',
    'priority',
    'status',
    'tags',
    'is_starred',
    'x',
    'y',
    'connections',
    'due_date',
    'progress',
    'completed_at',
    'color',
] as const;

function buildUpdatePayload(updates: Partial<BrainstormNodeDB>): Record<string, unknown> {
    const payload: Record<string, unknown> = { updated_at: new Date().toISOString() };
    for (const key of UPDATABLE_KEYS) {
        if (updates[key] !== undefined) {
            payload[key] = updates[key];
        }
    }
    return payload;
}

export const brainstormService = {
    async getAll(limit: number = 100): Promise<BrainstormNodeDB[]> {
        const safeLimit = Math.min(Math.max(1, Math.floor(Number.isFinite(limit) ? limit : 100)), 200);
        const { data, error } = await supabase
            .from('brainstorm_nodes')
            .select(BRAINSTORM_COLUMNS)
            .order('created_at', { ascending: false })
            .limit(safeLimit);

        if (error) {
            logger.error('BrainstormService', 'Failed to load brainstorm_nodes', { error: error.message });
            throw error;
        }
        return (data || []) as BrainstormNodeDB[];
    },

    async create(node: Omit<BrainstormNodeDB, 'id' | 'created_at' | 'updated_at'>): Promise<BrainstormNodeDB> {
        const { data, error } = await supabase
            .from('brainstorm_nodes')
            .insert({
                title: node.title,
                description: node.description,
                notes: node.notes,
                department: node.department,
                priority: node.priority,
                status: node.status,
                tags: node.tags,
                is_starred: node.is_starred,
                x: node.x,
                y: node.y,
                connections: node.connections,
                created_by: node.created_by,
                due_date: node.due_date,
                progress: node.progress,
                completed_at: node.completed_at,
                color: node.color,
            })
            .select(BRAINSTORM_COLUMNS)
            .single();

        if (error) {
            logger.error('BrainstormService', 'Failed to create brainstorm node', { error: error.message });
            throw error;
        }
        return data as BrainstormNodeDB;
    },

    async update(id: string, updates: Partial<BrainstormNodeDB>): Promise<BrainstormNodeDB> {
        const { data, error } = await supabase
            .from('brainstorm_nodes')
            .update(buildUpdatePayload(updates))
            .eq('id', id)
            .select(BRAINSTORM_COLUMNS)
            .single();

        if (error) {
            logger.error('BrainstormService', 'Failed to update brainstorm node', { id, error: error.message });
            throw error;
        }
        return data as BrainstormNodeDB;
    },

    async delete(id: string): Promise<void> {
        const { data: referencingNodes, error: refError } = await supabase
            .from('brainstorm_nodes')
            .select('id, connections')
            .contains('connections', [id])
            .limit(100);

        if (refError) {
            logger.warn('BrainstormService', 'Could not inspect referencing connections before delete', { id, error: refError.message });
        } else if (referencingNodes && referencingNodes.length > 0) {
            await Promise.all(
                referencingNodes.map((node) =>
                    supabase
                        .from('brainstorm_nodes')
                        .update({ connections: (node.connections || []).filter((c: string) => c !== id) })
                        .eq('id', node.id)
                )
            );
        }

        const { error } = await supabase
            .from('brainstorm_nodes')
            .delete()
            .eq('id', id);

        if (error) {
            logger.error('BrainstormService', 'Failed to delete brainstorm node', { id, error: error.message });
            throw error;
        }
    },
};
