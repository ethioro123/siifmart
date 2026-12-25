import {
  Store, Warehouse, Building2, ShoppingCart, Truck,
  Users, BarChart3, Lightbulb, Target, Star,
  FileText, BookOpen
} from 'lucide-react';
import type { BrainstormNodeDB } from '../../services/brainstorm.service';

export interface KnowledgeEntry {
  id: string;
  title: string;
  description: string;
  department: 'stores' | 'warehouses' | 'admin' | 'pos' | 'logistics' | 'hr' | 'finance' | 'general' | 'policy' | 'workflow';
  type: 'idea' | 'policy' | 'workflow' | 'note' | 'improvement';
  priority: 'low' | 'medium' | 'high' | 'critical';
  status: 'draft' | 'active' | 'archived' | 'implemented';
  createdAt: string;
  updatedAt?: string;
  content?: string;
  tags: string[];
  isStarred: boolean;
}

export const DEPARTMENTS = {
  stores: { label: 'Stores', icon: Store, color: 'bg-[var(--theme-status-success-bg)]', text: 'text-[var(--theme-status-success-text)]', bgLight: 'bg-[var(--theme-status-success-bg)]' },
  warehouses: { label: 'Warehouses', icon: Warehouse, color: 'bg-[var(--theme-status-info-bg)]', text: 'text-[var(--theme-status-info-text)]', bgLight: 'bg-[var(--theme-status-info-bg)]' },
  admin: { label: 'Administration', icon: Building2, color: 'bg-[var(--theme-accent-muted)]', text: 'text-[var(--theme-accent)]', bgLight: 'bg-[var(--theme-accent-muted)]' },
  pos: { label: 'Point of Sale', icon: ShoppingCart, color: 'bg-[var(--theme-status-warning-bg)]', text: 'text-[var(--theme-status-warning-text)]', bgLight: 'bg-[var(--theme-status-warning-bg)]' },
  logistics: { label: 'Logistics', icon: Truck, color: 'bg-[var(--theme-status-danger-bg)]', text: 'text-[var(--theme-status-danger-text)]', bgLight: 'bg-[var(--theme-status-danger-bg)]' },
  hr: { label: 'Human Resources', icon: Users, color: 'bg-[var(--theme-accent-muted)]', text: 'text-[var(--theme-accent)]', bgLight: 'bg-[var(--theme-accent-muted)]' },
  finance: { label: 'Finance', icon: BarChart3, color: 'bg-[var(--theme-status-warning-bg)]', text: 'text-[var(--theme-status-warning-text)]', bgLight: 'bg-[var(--theme-status-warning-bg)]' },
  general: { label: 'General', icon: Lightbulb, color: 'bg-[var(--theme-bg-card-hover)]', text: 'text-[var(--theme-text-muted)]', bgLight: 'bg-[color-mix(in_srgb,var(--theme-bg-card-hover)_20%,transparent)]' },
  policy: { label: 'Policy', icon: FileText, color: 'bg-[var(--theme-status-info-bg)]', text: 'text-[var(--theme-status-info-text)]', bgLight: 'bg-[var(--theme-status-info-bg)]' },
  workflow: { label: 'Workflow', icon: Target, color: 'bg-[var(--theme-accent-muted)]', text: 'text-[var(--theme-accent)]', bgLight: 'bg-[var(--theme-accent-muted)]' }
};

export const ENTRY_TYPES = {
  idea: { label: 'Idea', icon: Lightbulb, color: 'text-[var(--theme-status-warning-text)]', bg: 'bg-[var(--theme-status-warning-bg)]' },
  policy: { label: 'Policy', icon: FileText, color: 'text-[var(--theme-status-info-text)]', bg: 'bg-[var(--theme-status-info-bg)]' },
  workflow: { label: 'Workflow', icon: Target, color: 'text-[var(--theme-accent)]', bg: 'bg-[var(--theme-accent-muted)]' },
  note: { label: 'Note', icon: BookOpen, color: 'text-[var(--theme-status-info-text)]', bg: 'bg-[var(--theme-status-info-bg)]' },
  improvement: { label: 'Improvement', icon: Star, color: 'text-[var(--theme-status-success-text)]', bg: 'bg-[var(--theme-status-success-bg)]' }
};

export const STATUSES = {
  draft: { label: 'Draft', color: 'text-[var(--theme-text-muted)]', bg: 'bg-[color-mix(in_srgb,var(--theme-bg-card-hover)_20%,transparent)]' },
  active: { label: 'Active', color: 'text-[var(--theme-status-success-text)]', bg: 'bg-[var(--theme-status-success-bg)]' },
  archived: { label: 'Archived', color: 'text-[var(--theme-status-warning-text)]', bg: 'bg-[var(--theme-status-warning-bg)]' },
  implemented: { label: 'Implemented', color: 'text-[var(--theme-status-info-text)]', bg: 'bg-[var(--theme-status-info-bg)]' }
};

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const VALID_PRIORITIES = new Set<KnowledgeEntry['priority']>(['low', 'medium', 'high', 'critical']);
const VALID_ENTRY_TYPES = new Set<KnowledgeEntry['type']>(['idea', 'policy', 'workflow', 'note', 'improvement']);

export function isPersistedRoadmapId(id: string): boolean {
  return UUID_REGEX.test(id);
}

export function getDepartmentMeta(department: string) {
  return DEPARTMENTS[department as keyof typeof DEPARTMENTS] ?? DEPARTMENTS.general;
}

export function getEntryTypeMeta(type: string) {
  return ENTRY_TYPES[type as keyof typeof ENTRY_TYPES] ?? ENTRY_TYPES.note;
}

export function getStatusMeta(status: string) {
  return STATUSES[status as keyof typeof STATUSES] ?? STATUSES.active;
}

export function entryTypeToDbStatus(type: KnowledgeEntry['type']): string {
  return VALID_ENTRY_TYPES.has(type) ? type : 'note';
}

function mapDbStatusToEntryType(dbStatus: string): KnowledgeEntry['type'] {
  if (VALID_ENTRY_TYPES.has(dbStatus as KnowledgeEntry['type'])) {
    return dbStatus as KnowledgeEntry['type'];
  }
  if (dbStatus === 'planning') return 'workflow';
  if (dbStatus === 'completed') return 'improvement';
  return 'note';
}

export const mapDBToLocal = (db: BrainstormNodeDB): KnowledgeEntry => {
  const department = db.department in DEPARTMENTS
    ? (db.department as KnowledgeEntry['department'])
    : 'general';
  const priority = VALID_PRIORITIES.has(db.priority as KnowledgeEntry['priority'])
    ? (db.priority as KnowledgeEntry['priority'])
    : 'medium';
  return {
    id: db.id,
    title: db.title,
    description: db.description || '',
    department,
    type: mapDbStatusToEntryType(db.status),
    priority,
    status: db.status === 'completed' ? 'implemented' : 'active',
    createdAt: db.created_at,
    updatedAt: db.updated_at,
    content: db.notes || db.description || '',
    tags: Array.isArray(db.tags) ? db.tags : [],
    isStarred: Boolean(db.is_starred),
  };
};
