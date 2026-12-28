BEGIN;

CREATE FUNCTION public.pick_history_summary(
  p_site uuid, p_country text, p_employee text DEFAULT NULL, p_page integer DEFAULT 0, p_limit integer DEFAULT 25
) RETURNS jsonb
LANGUAGE sql STABLE SECURITY INVOKER SET search_path = '' AS $$
  WITH page AS (
    SELECT id, site_id, country_code, type, status, items_count, job_number, order_ref, notes,
      completed_by, completed_at, updated_at, dest_site_id, line_items
    FROM public.wms_jobs
    WHERE auth.uid() IS NOT NULL
      AND site_id = p_site AND country_code = p_country
      AND public.is_site_in_my_authorized_scope(p_site::text, p_country)
      AND type = 'PICK' AND status IN ('Completed', 'Cancelled')
      AND (p_employee IS NULL OR (status = 'Completed' AND completed_by = p_employee))
    ORDER BY updated_at DESC, id
    LIMIT greatest(1, least(25, p_limit))
    OFFSET greatest(0, p_page)::bigint * 25
  )
  SELECT coalesce(jsonb_agg(
    (to_jsonb(page) - 'line_items') || jsonb_build_object(
      'product_name', coalesce(page.line_items->0->>'name', page.line_items->0->>'productName', page.line_items->0->>'sku'),
      'product_search', products.product_search
    ) ORDER BY page.updated_at DESC, page.id
  ), '[]'::jsonb)
  FROM page CROSS JOIN LATERAL (
    SELECT coalesce(string_agg(concat_ws(' ', line->>'name', line->>'productName', line->>'sku'), ' '), '') AS product_search
    FROM jsonb_array_elements(CASE WHEN jsonb_typeof(page.line_items) = 'array' THEN page.line_items ELSE '[]'::jsonb END) AS line
  ) products;
$$;

REVOKE ALL ON FUNCTION public.pick_history_summary(uuid,text,text,integer,integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.pick_history_summary(uuid,text,text,integer,integer) TO authenticated;

COMMIT;
