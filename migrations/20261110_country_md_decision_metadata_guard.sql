-- Ordinary workflow transitions cannot be used to alter approval attribution.
BEGIN;
DO $patch$
DECLARE definition text; needle text := 'AND NEW.rejected_by IS NOT DISTINCT FROM OLD.rejected_by THEN RETURN NEW; END IF;';
BEGIN
 definition:=pg_get_functiondef('private.guard_country_md_po_decision()'::regprocedure);
 IF position(needle IN definition)=0 THEN RAISE EXCEPTION 'Unexpected Country MD decision guard'; END IF;
 definition:=replace(definition,needle,$replacement$AND NEW.rejected_by IS NOT DISTINCT FROM OLD.rejected_by
    AND (NEW.approver_employee_id,NEW.approver_role,NEW.hq_approved_by,NEW.hq_approved_at)
       IS NOT DISTINCT FROM (OLD.approver_employee_id,OLD.approver_role,OLD.hq_approved_by,OLD.hq_approved_at)
    THEN RETURN NEW; END IF;$replacement$);
 EXECUTE definition;
END;
$patch$;
COMMIT;
