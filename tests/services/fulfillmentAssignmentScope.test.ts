import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { jobAssignmentMatchesSite } from '../../services/realtime.service';

const sql = readFileSync(new URL('../../migrations/20261224_fulfillment_assignment_scope.sql', import.meta.url), 'utf8');

describe('Fulfillment assignment facility scope', () => {
    it('removes the legacy permissive read policy and installs a scoped replacement', () => {
        expect(sql).toContain('DROP POLICY IF EXISTS job_assignments_select');
        expect(sql).toContain('CREATE POLICY job_assignments_read_scoped');
        expect(sql).toContain('private.job_assignment_in_scope(job_id)');
    });

    it('persists the warehouse-job facility on assignment rows for realtime filtering', () => {
        expect(sql).toContain('ADD COLUMN IF NOT EXISTS site_id');
        expect(sql).toContain('CREATE TRIGGER set_job_assignment_site');
        expect(sql).toContain('NEW.site_id := resolved_site');
    });

    it('accepts only assignment events for the active facility', () => {
        expect(jobAssignmentMatchesSite({ site_id: 'site-a' }, 'site-a')).toBe(true);
        expect(jobAssignmentMatchesSite({ siteId: 'site-a' }, 'site-a')).toBe(true);
        expect(jobAssignmentMatchesSite({ site_id: 'site-b' }, 'site-a')).toBe(false);
        expect(jobAssignmentMatchesSite({ job_id: 'job-1' }, 'site-a')).toBe(false);
    });
});
