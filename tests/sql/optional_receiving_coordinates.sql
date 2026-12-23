-- Use the isolated production-shaped procurement fixture with the site-scope function and optional-coordinate migration loaded.
BEGIN;
DO $$
DECLARE
    store uuid := gen_random_uuid(); regional_hub uuid := gen_random_uuid(); other_region uuid := gen_random_uuid();
    other_country uuid := gen_random_uuid(); manager uuid := gen_random_uuid(); regional uuid := gen_random_uuid();
    director uuid := gen_random_uuid(); supplier uuid := gen_random_uuid(); order_id uuid := gen_random_uuid();
    transfer_id uuid := gen_random_uuid(); session_id uuid := gen_random_uuid(); evidence uuid;
    challenge jsonb; captured jsonb; blocked_site uuid; failure boolean;
BEGIN
    IF current_database() <> 'procurement_test' THEN RAISE EXCEPTION 'Isolated procurement_test database required'; END IF;
    INSERT INTO public.sites(id,name,type,code,site_number,country,status,region_code) VALUES
        (store,'Fixture store','Store','ET-GF01',921,'ET','active','et_test_east'),
        (regional_hub,'Fixture regional hub','Administration','ET-GF02',922,'ET','active','et_test_east'),
        (other_region,'Fixture west store','Store','ET-GF03',923,'ET','active','et_test_west'),
        (other_country,'Fixture Kenya store','Store','KE-GF01',924,'KE','active','ke_test');
    INSERT INTO public.employees(id,name,role,email,join_date,job_title,site_id,status,region_code) VALUES
        (manager,'Store manager','store_manager','geofence-store@example.test',current_date,'Manager',store,'active','et_test_east'),
        (regional,'Regional manager','regional_operations_manager','geofence-region@example.test',current_date,'Manager',regional_hub,'active','et_test_east'),
        (director,'Operations director','country_operations_director','geofence-country@example.test',current_date,'Director',regional_hub,'active',NULL);
    INSERT INTO public.suppliers(id,name,type,contact,country_code,verification_status,settlement_channel)
        VALUES(supplier,'Fixture supplier','Local','Fixture contact','ET','verified','Bank_Transfer');
    INSERT INTO public.purchase_orders(id,site_id,country_code,currency,status,sourcing_release_status,supplier_id,supplier_name,po_number,total_amount,items_count)
        VALUES(order_id,store,'ET','ETB','Approved','released',supplier,'Fixture supplier','ET-GF-PO',60,1);
    INSERT INTO public.wms_jobs(id,site_id,source_site_id,dest_site_id,country_code,type,priority,status,transfer_status,items_count,order_ref)
        VALUES(transfer_id,store,other_region,store,'ET','TRANSFER','Normal','In Progress','Delivered',1,'ET-GF-TRANSFER');

    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',manager,'session_id',session_id,'role','authenticated')::text,true);
    failure:=false;
    BEGIN PERFORM public.configure_site_custody_geofence(store,9,38,150);
    EXCEPTION WHEN insufficient_privilege THEN failure:=true; END;
    IF NOT failure THEN RAISE EXCEPTION 'Store manager could change the facility boundary'; END IF;

    challenge:=public.begin_optional_location_custody_capture('warehouse_receiving',order_id);
    INSERT INTO storage.objects(bucket_id,name,owner_id) VALUES('custody-evidence',challenge->>'objectPath',manager::text);
    captured:=public.complete_optional_location_custody_capture((challenge->>'challengeId')::uuid,challenge->>'objectPath',9,38,10,'accepted');
    evidence:=(captured->>'evidenceId')::uuid;
    IF captured->'distanceM' IS DISTINCT FROM 'null'::jsonb OR NOT EXISTS (SELECT 1 FROM public.custody_evidence
        WHERE id=evidence AND distance_m IS NULL AND latitude=9 AND longitude=38 AND accuracy_m=10) THEN
        RAISE EXCEPTION 'Receipt attributes do not distinguish device location from a verified boundary';
    END IF;

    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',regional,'session_id',session_id,'role','authenticated')::text,true);
    FOREACH blocked_site IN ARRAY ARRAY[other_region,other_country] LOOP
        failure:=false;
        BEGIN PERFORM public.configure_site_custody_geofence(blocked_site,9,38,150);
        EXCEPTION WHEN insufficient_privilege THEN failure:=true; END;
        IF NOT failure THEN RAISE EXCEPTION 'Regional manager wrote outside their region or country'; END IF;
    END LOOP;
    PERFORM public.configure_site_custody_geofence(store,9,38,125);
    IF NOT EXISTS (SELECT 1 FROM public.sites WHERE id=store AND custody_latitude=9 AND custody_longitude=38
        AND custody_geofence_tolerance_m=125) THEN RAISE EXCEPTION 'Regional manager could not save a facility boundary'; END IF;
    failure:=false;
    BEGIN PERFORM public.configure_site_custody_geofence(store,9,NULL,125);
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM <> 'Enter valid coordinates and a radius, or clear both coordinates' THEN RAISE; END IF;
        failure:=true;
    END;
    IF NOT failure THEN RAISE EXCEPTION 'A single coordinate was accepted'; END IF;

    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',manager,'session_id',session_id,'role','authenticated')::text,true);
    challenge:=public.begin_optional_location_custody_capture('store_transfer',transfer_id);
    INSERT INTO storage.objects(bucket_id,name,owner_id) VALUES('custody-evidence',challenge->>'objectPath',manager::text);
    failure:=false;
    BEGIN PERFORM public.complete_optional_location_custody_capture((challenge->>'challengeId')::uuid,challenge->>'objectPath',8,38,10,'accepted');
    EXCEPTION WHEN raise_exception THEN
        IF SQLERRM <> 'Capture is outside the configured facility boundary' THEN RAISE; END IF;
        failure:=true;
    END;
    IF NOT failure THEN RAISE EXCEPTION 'Configured boundary was ignored'; END IF;
    captured:=public.complete_custody_capture((challenge->>'challengeId')::uuid,challenge->>'objectPath',9,38,10,'accepted');
    IF captured->>'distanceM' IS DISTINCT FROM '0' THEN RAISE EXCEPTION 'Legacy capture lost the verified distance'; END IF;

    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',regional,'session_id',session_id,'role','authenticated')::text,true);
    PERFORM public.configure_site_custody_geofence(store,NULL,NULL,NULL);
    IF NOT EXISTS (SELECT 1 FROM public.sites WHERE id=store AND custody_latitude IS NULL AND custody_longitude IS NULL
        AND custody_geofence_tolerance_m=125) OR NOT EXISTS(SELECT 1 FROM public.system_logs
        WHERE site_id=store::text AND employee_id::text=regional::text AND action='CUSTODY_GEOFENCE_CLEARED') THEN
        RAISE EXCEPTION 'Regional clear or its audit entry was missing';
    END IF;
    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',manager,'session_id',session_id,'role','authenticated')::text,true);
    challenge:=public.begin_optional_location_custody_capture('store_transfer',transfer_id);
    INSERT INTO storage.objects(bucket_id,name,owner_id) VALUES('custody-evidence',challenge->>'objectPath',manager::text);
    captured:=public.complete_optional_location_custody_capture((challenge->>'challengeId')::uuid,challenge->>'objectPath',9,38,10,'accepted');
    IF captured->>'evidenceId' IS NULL OR captured->'distanceM' IS DISTINCT FROM 'null'::jsonb THEN
        RAISE EXCEPTION 'Transfer without configured coordinates did not record the correct evidence';
    END IF;

    PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',director,'session_id',session_id,'role','authenticated')::text,true);
    PERFORM public.configure_site_custody_geofence(other_region,8,38,125);
END;
$$;
ROLLBACK;
