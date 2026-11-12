-- Fix ambiguous PL/pgSQL variable name ("country") in private.assign_pos_receipt_number()
-- which shadowed public.regions.country during POS sale INSERTs on production.

CREATE OR REPLACE FUNCTION private.assign_pos_receipt_number()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog', 'public', 'private'
AS $function$
DECLARE
    site_row public.sites%ROWTYPE;
    v_country text;
    v_region text;
    highest_existing_number bigint;
    next_number bigint;
BEGIN
    IF NEW.site_id IS NULL THEN
        RAISE EXCEPTION 'A site is required to number a POS receipt';
    END IF;

    SELECT * INTO site_row
    FROM public.sites
    WHERE id = NEW.site_id
    FOR SHARE;

    IF NOT FOUND OR site_row.site_number IS NULL THEN
        RAISE EXCEPTION 'The sale site has no receipt site number';
    END IF;

    v_country := upper(COALESCE(NULLIF(site_row.country, ''), NEW.country_code, 'ET'));
    NEW.country_code := v_country;

    SELECT upper(reg.code) INTO v_region
    FROM public.regions AS reg
    WHERE upper(reg.code) = upper(COALESCE(site_row.region_code, ''))
      AND upper(reg.country) = v_country
      AND reg.code ~ '^[A-Za-z]{3}$'
    FOR SHARE;

    IF v_region IS NULL THEN
        RAISE EXCEPTION 'The sale site must be assigned to a valid three-letter region code';
    END IF;

    IF COALESCE(NEW.receipt_number, '') LIKE 'OFF-%' THEN
        NEW.offline_receipt_number := COALESCE(NEW.offline_receipt_number, NEW.receipt_number);
    END IF;

    SELECT COALESCE(MAX((regexp_match(
        s.receipt_number,
        '^' || v_region || '-' || site_row.site_number::text || '([0-9]{6,})$'
    ))[1]::bigint), 0)
    INTO highest_existing_number
    FROM public.sales AS s
    WHERE s.site_id = site_row.id
      AND upper(s.country_code) = v_country;

    INSERT INTO private.pos_receipt_sequences (country_code, site_id, last_number)
    VALUES (v_country, site_row.id, highest_existing_number + 1)
    ON CONFLICT (country_code, site_id)
    DO UPDATE SET last_number = GREATEST(
        private.pos_receipt_sequences.last_number + 1,
        EXCLUDED.last_number
    )
    RETURNING last_number INTO next_number;

    NEW.receipt_number := v_region || '-' || site_row.site_number::text || lpad(next_number::text, 6, '0');
    RETURN NEW;
END;
$function$;

REVOKE ALL ON FUNCTION private.assign_pos_receipt_number() FROM PUBLIC, anon, authenticated;
