-- Phase 0 production safety: make exposed views honor the caller's RLS and
-- remove inherited RPC execution from functions that are not anonymous APIs.
BEGIN;

ALTER VIEW public.blind_receiving_wms
  SET (security_invoker = true, security_barrier = true);
ALTER VIEW public.blind_receiving_transfers
  SET (security_invoker = true, security_barrier = true);
ALTER VIEW public.role_hierarchy
  SET (security_invoker = true);

REVOKE ALL ON public.blind_receiving_wms FROM PUBLIC, anon;
REVOKE ALL ON public.blind_receiving_transfers FROM PUBLIC, anon;
REVOKE ALL ON public.role_hierarchy FROM PUBLIC, anon;
GRANT SELECT ON public.blind_receiving_wms TO authenticated;
GRANT SELECT ON public.blind_receiving_transfers TO authenticated;
GRANT SELECT ON public.role_hierarchy TO authenticated;

-- Trigger functions execute through their triggers and are not public RPCs.
REVOKE ALL ON FUNCTION public.enforce_open_shift_assignment()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_hq_directorate_site_scope()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_procurement_order_decision()
  FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.guard_purchase_order_approval_policy()
  FROM PUBLIC, anon, authenticated;

-- Zone seeding is an internal trigger/administrative operation.
REVOKE ALL ON FUNCTION public.seed_standard_facility_zones(uuid)
  FROM PUBLIC, anon, authenticated;

-- Terminal management remains available only to authenticated callers; each
-- function also enforces employee role and country/site scope internally.
REVOKE ALL ON FUNCTION public.report_terminal_heartbeat(
  text, uuid, text, text, integer, integer, integer, text, timestamptz, text
) FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.set_terminal_status_and_channel(uuid, text, text)
  FROM PUBLIC, anon;
REVOKE ALL ON FUNCTION public.update_release_policy(
  text, text, text, text, boolean, text, numeric, jsonb
) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.report_terminal_heartbeat(
  text, uuid, text, text, integer, integer, integer, text, timestamptz, text
) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_terminal_status_and_channel(uuid, text, text)
  TO authenticated;
GRANT EXECUTE ON FUNCTION public.update_release_policy(
  text, text, text, text, boolean, text, numeric, jsonb
) TO authenticated;

COMMIT;
