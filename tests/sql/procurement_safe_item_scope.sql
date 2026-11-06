-- Staging regression for the two Adama purchase documents; all changes roll back.
BEGIN;
SELECT set_config('test.denied_country_site',(SELECT id::text FROM public.sites WHERE country='KE' LIMIT 1),true);
SELECT set_config('test.denied_region_site',(SELECT id::text FROM public.sites WHERE country='ET' AND region_code='ADD' LIMIT 1),true);
SET LOCAL ROLE authenticated;
SELECT set_config('request.jwt.claim.sub','415e921a-1d07-421f-a817-f27dfa6aeb44',true);
DO $$
DECLARE items jsonb;
BEGIN
 items:=public.purchase_order_items_safe(ARRAY['8e07eb76-a326-461b-a8cf-39eb1d112999','5c6aaf55-aa69-4f87-b65a-4ff448d22f4f']::uuid[]);
 IF jsonb_array_length(items)<>5 THEN RAISE EXCEPTION 'Buyer must read all five prepared lines'; END IF;
 IF EXISTS(SELECT FROM jsonb_array_elements(items) i WHERE i->>'quantity' IS NULL) THEN RAISE EXCEPTION 'Buyer quantities unexpectedly hidden'; END IF;
 IF private.procurement_site_scope(current_setting('test.denied_country_site'),'KE') THEN RAISE EXCEPTION 'Buyer crossed the country boundary'; END IF;
 IF private.procurement_site_scope(current_setting('test.denied_region_site'),'ET') THEN RAISE EXCEPTION 'Buyer crossed the regional boundary'; END IF;
 BEGIN
  PERFORM public.purchase_order_items_safe(array_fill('8e07eb76-a326-461b-a8cf-39eb1d112999'::uuid,ARRAY[26]));
  RAISE EXCEPTION 'Unbounded reader accepted';
 EXCEPTION WHEN insufficient_privilege THEN NULL;
 END;
END $$;
SELECT set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000071',true);
DO $$
BEGIN
 IF jsonb_array_length(public.purchase_order_items_safe(ARRAY['8e07eb76-a326-461b-a8cf-39eb1d112999','5c6aaf55-aa69-4f87-b65a-4ff448d22f4f']::uuid[]))<>5 THEN RAISE EXCEPTION 'Adama procurement reviewer cannot read the five lines'; END IF;
END $$;
SELECT set_config('request.jwt.claim.sub','e1000000-0000-4000-8000-000000000088',true);
DO $$
DECLARE items jsonb;
BEGIN
 items:=public.purchase_order_items_safe(ARRAY['8e07eb76-a326-461b-a8cf-39eb1d112999','5c6aaf55-aa69-4f87-b65a-4ff448d22f4f']::uuid[]);
 IF jsonb_array_length(items)<>3 THEN RAISE EXCEPTION 'Receiver must remain in the warehouse'; END IF;
 IF EXISTS(SELECT FROM jsonb_array_elements(items) i WHERE i->>'quantity' IS NOT NULL OR i->>'unit_cost' IS NOT NULL OR i->>'quantity_hidden'<>'true') THEN RAISE EXCEPTION 'Blind receiving leaked expected amounts'; END IF;
END $$;
ROLLBACK;
