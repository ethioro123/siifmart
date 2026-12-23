import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

const sql = readFileSync(new URL('../../migrations/20261223_phase4_integrity_engine.sql', import.meta.url), 'utf8');

describe('Phase 4 integrity migration', () => {
  it('keeps signals, cases, rewards and evidence packets server-private', () => {
    for (const table of ['integrity_signals', 'integrity_cases', 'integrity_reward_ledger', 'integrity_evidence_packets']) {
      expect(sql).toContain(`REVOKE ALL ON private.${table} FROM PUBLIC,anon,authenticated`);
    }
  });
  it('uses bounded, country-scoped RPC projections', () => {
    expect(sql).toContain("LIMIT least(greatest(p_limit,1),25)");
    expect(sql).toContain("country_code=upper(p_country)");
    expect(sql).not.toContain('SELECT * FROM private.integrity_');
  });
  it('enforces independent verifier and CEO-only vault roles on the server', () => {
    expect(sql).toContain("ARRAY['group_ceo','country_compliance_manager','regional_compliance_manager','auditor','loss_prevention']");
    expect(sql).toContain("private.phase1_actor(ARRAY['group_ceo'],upper(p_country))");
  });
  it('binds evidence snapshots to hashes and keeps automated signals factual', () => {
    expect(sql).toContain("extensions.digest(packet_value::text,'sha256')");
    expect(sql).not.toContain('confirmed misconduct');
    expect(sql).not.toContain('automatic dismissal');
    expect(sql).toContain("'verification_'||p_result");
  });
});
