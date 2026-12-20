import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';

describe('employee access provisioning recovery', () => {
    it('removes a newly created auth account when its audit record fails', () => {
        const source = readFileSync('supabase/functions/employee-access/index.ts', 'utf8');
        const auditFailure = source.slice(source.indexOf('if (auditError)'));

        expect(auditFailure).toContain('admin.auth.admin.deleteUser(target.id, false)');
        expect(auditFailure.indexOf('deleteUser')).toBeLessThan(auditFailure.indexOf("return response({ error: 'Login access was not created"));
    });
});
