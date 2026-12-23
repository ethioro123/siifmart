-- Phase 3 follow-up: bind Store Manager custody PIN setup and verification to the active session.
CREATE OR REPLACE FUNCTION public.get_custody_pin_status() RETURNS jsonb
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('configured',EXISTS(
  SELECT 1 FROM private.custody_acceptance_pins p
  WHERE p.employee_id=auth.uid() AND p.updated_session_id=private.current_custody_session()
 ))
$$;
REVOKE ALL ON FUNCTION public.get_custody_pin_status() FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.get_custody_pin_status() TO authenticated;

CREATE OR REPLACE FUNCTION public.accept_transfer_with_custody(p_job uuid,p_evidence uuid,p_pin text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE pin_row private.custody_acceptance_pins%ROWTYPE; result jsonb;
BEGIN
 IF private.current_custody_session() IS NULL THEN RAISE EXCEPTION 'An active authenticated session is required' USING ERRCODE='42501'; END IF;
 SELECT * INTO pin_row FROM private.custody_acceptance_pins WHERE employee_id=auth.uid();
 IF pin_row.employee_id IS NULL OR pin_row.updated_session_id<>private.current_custody_session()
 OR p_pin !~ '^[0-9]{4}$' OR extensions.crypt(p_pin,pin_row.pin_hash)<>pin_row.pin_hash THEN
  RAISE EXCEPTION 'Acceptance PIN was not verified' USING ERRCODE='42501'; END IF;
 PERFORM private.consume_custody_evidence('store_transfer',p_job,p_evidence);
 result:=private.accept_verified_transfer(p_job);
 RETURN result||jsonb_build_object('custodyEvidenceId',p_evidence,'acceptanceSessionId',private.current_custody_session());
END $$;
REVOKE ALL ON FUNCTION public.accept_transfer_with_custody(uuid,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.accept_transfer_with_custody(uuid,uuid,text) TO authenticated;
