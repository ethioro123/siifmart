-- Additive activation contract: existing transaction APIs remain compatible.
CREATE OR REPLACE FUNCTION private.authorize_terminal_update(p_terminal_key text,p_site_id uuid,p_version text)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE terminal public.app_terminals%ROWTYPE; policy public.app_release_policies%ROWTYPE;
BEGIN
 IF auth.uid() IS NULL OR NOT private.has_active_operational_employee() THEN
  RAISE EXCEPTION 'Active authenticated employee required' USING ERRCODE='42501';
 END IF;
 SELECT t.* INTO terminal FROM public.app_terminals t
 WHERE t.terminal_key=p_terminal_key AND t.site_id=p_site_id AND t.last_actor_id=auth.uid();
 IF terminal.id IS NULL OR NOT public.is_site_in_my_authorized_scope(terminal.site_id::text,terminal.country_code)
  OR NOT public.is_country_in_my_authorized_scope(terminal.country_code) THEN
  RETURN jsonb_build_object('allowed',false,'reason','unregistered');
 END IF;
 SELECT p.* INTO policy FROM public.app_release_policies p
 WHERE p.country_code=terminal.country_code AND p.release_channel=terminal.release_channel;
 IF policy.id IS NULL OR policy.rollout_paused OR terminal.status='revoked'
  OR terminal.last_heartbeat_at<now()-interval '10 minutes'
  OR terminal.pending_sync_count>0 OR terminal.failed_sync_count>0
  OR p_version IS NULL OR p_version!~'^\d+\.\d+\.\d+$' OR p_version<>policy.target_version THEN
  RETURN jsonb_build_object('allowed',false,'reason','policy');
 END IF;
 RETURN jsonb_build_object('allowed',true,'version',p_version,'channel',terminal.release_channel);
END $$;
REVOKE ALL ON FUNCTION private.authorize_terminal_update(text,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION private.authorize_terminal_update(text,uuid,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.authorize_terminal_update(p_terminal_key text,p_site_id uuid,p_version text)
RETURNS jsonb LANGUAGE sql STABLE SECURITY INVOKER SET search_path='' AS $$
 SELECT private.authorize_terminal_update(p_terminal_key,p_site_id,p_version);
$$;
REVOKE ALL ON FUNCTION public.authorize_terminal_update(text,uuid,text) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.authorize_terminal_update(text,uuid,text) TO authenticated;
-- The existing bounded HQ queries use SELECT; existing country/site RLS stays authoritative.
GRANT SELECT ON public.app_terminals,public.app_release_policies TO authenticated;
