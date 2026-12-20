import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

describe('employee access hierarchy defense in depth', () => {
    const edge = readFileSync('supabase/functions/employee-access/index.ts', 'utf8');
    const migration = readFileSync('migrations/20261221_enforce_employee_access_hierarchy.sql', 'utf8');

    it('requires the authoritative database hierarchy check before auth lookup or creation', () => {
        const hierarchy = edge.indexOf("admin.rpc('validate_employee_access_hierarchy'");
        const authLookup = edge.indexOf('admin.auth.admin.getUserById');
        const authCreate = edge.indexOf('admin.auth.admin.createUser');

        expect(hierarchy).toBeGreaterThan(-1);
        expect(hierarchy).toBeLessThan(authLookup);
        expect(hierarchy).toBeLessThan(authCreate);
    });

    it('rejects self, inactive, opted-out, equal-rank and superior targets in Postgres', () => {
        expect(migration).toContain('actor.id <> target.id');
        expect(migration).toContain("actor.status = 'Active'");
        expect(migration).toContain("target.status = 'Active'");
        expect(migration).toContain("'[\"No App Account\"]'::jsonb");
        expect(migration).toContain('private.recruitment_role_rank(p_actor_role)');
        expect(migration).toContain('> private.recruitment_role_rank(p_employee_role)');
    });

    it('rechecks hierarchy during final completion', () => {
        expect(migration).toContain('NOT private.employee_access_hierarchy_allowed(actor.role, target.role)');
        expect(migration).toContain("RAISE EXCEPTION 'Access denied by employee hierarchy'");
    });
});
