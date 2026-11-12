-- Migration: Allow CFO role in guard_sale_financial_mutation() for return settlement
-- Fixes role mismatch where private.settle_fulfillment_return allows 'cfo' to settle
-- return requests and update sales.status, but guard_sale_financial_mutation omitted 'cfo'.

CREATE OR REPLACE FUNCTION public.guard_sale_financial_mutation()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog', 'public', 'auth', 'pg_temp'
AS $function$
BEGIN
  IF auth.role() = 'service_role' THEN
    RETURN NEW;
  END IF;
  IF ROW(NEW.site_id,NEW.customer_id,NEW.sale_date,NEW.subtotal,NEW.tax,NEW.total,
         NEW.payment_method,NEW.amount_tendered,NEW.change,NEW.cashier_name,
         NEW.receipt_number,NEW.country_code,NEW.currency,NEW.discount_code_id,
         NEW.discount_amount,NEW.rounding_adjustment)
     IS DISTINCT FROM
     ROW(OLD.site_id,OLD.customer_id,OLD.sale_date,OLD.subtotal,OLD.tax,OLD.total,
         OLD.payment_method,OLD.amount_tendered,OLD.change,OLD.cashier_name,
         OLD.receipt_number,OLD.country_code,OLD.currency,OLD.discount_code_id,
         OLD.discount_amount,OLD.rounding_adjustment) THEN
    RAISE EXCEPTION 'Sale financial fields are immutable';
  END IF;
  IF NEW.status IS DISTINCT FROM OLD.status
     AND lower(COALESCE(public.get_my_role(),'')) NOT IN
         ('group_ceo','cfo','country_managing_director','country_finance_director','regional_finance_manager','store_manager') THEN
    RAISE EXCEPTION 'Sale status change requires an authorized supervisor';
  END IF;
  RETURN NEW;
END;
$function$;
