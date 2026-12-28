BEGIN;

CREATE OR REPLACE FUNCTION public.putaway_history_summary(
  p_site uuid, p_country text, p_employee text DEFAULT NULL, p_page integer DEFAULT 0, p_limit integer DEFAULT 25
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH page AS (
    SELECT id, site_id, country_code, type, status, items_count, job_number, order_ref, notes,
      completed_by, completed_at, updated_at, line_items
    FROM public.wms_jobs
    WHERE auth.uid() IS NOT NULL
      AND site_id = p_site AND country_code = p_country
      AND public.is_site_in_my_authorized_scope(p_site::text, p_country)
      AND type = 'PUTAWAY' AND status IN ('Completed', 'Cancelled')
      AND (p_employee IS NULL OR (status = 'Completed' AND completed_by = p_employee))
    ORDER BY updated_at DESC, id
    LIMIT greatest(1, least(25, p_limit))
    OFFSET greatest(0, p_page)::bigint * 25
  )
  SELECT coalesce(jsonb_agg(
    (to_jsonb(page) - 'line_items') || jsonb_build_object(
      'placed_count', placement.quantity,
      'placed_bins', placement.bins,
      'product_name', page.line_items->0->>'name',
      'product_search', placement.product_search
    )
    ORDER BY page.updated_at DESC, page.id
  ), '[]'::jsonb)
  FROM page CROSS JOIN LATERAL (
    SELECT CASE WHEN count(*) > 0 AND count(placed) = count(*) THEN sum(placed) END AS quantity,
      coalesce(jsonb_agg(DISTINCT line->>'location') FILTER (
        WHERE placed IS NOT NULL AND line->>'location' ~ '^[A-Z]-[0-9]{2}-[0-9]{2}$'
      ), '[]'::jsonb) AS bins,
      coalesce(string_agg(concat_ws(' ', line->>'name', line->>'productName', line->>'sku'), ' '), '') AS product_search
    FROM (
      SELECT line, CASE
        WHEN line->>'status' IN ('Picked', 'Completed', 'Short')
          AND jsonb_typeof(line->'pickedQty') = 'number'
        THEN CASE WHEN (line->>'pickedQty')::numeric >= 0 THEN (line->>'pickedQty')::numeric END
      END AS placed
      FROM jsonb_array_elements(CASE WHEN jsonb_typeof(page.line_items) = 'array' THEN page.line_items ELSE '[]'::jsonb END) AS line
    ) lines
  ) placement;
$$;

REVOKE ALL ON FUNCTION public.putaway_history_summary(uuid,text,text,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.putaway_history_summary(uuid,text,text,integer,integer) TO authenticated;

COMMIT;
