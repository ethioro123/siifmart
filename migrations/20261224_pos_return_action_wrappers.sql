-- Keep the private return routines hidden. The existing public entry points
-- delegate to them under their owner while auth.uid() remains the original actor.
ALTER FUNCTION public.return_sale_lookup(text,uuid,text) SECURITY DEFINER;
ALTER FUNCTION public.submit_fulfillment_return(uuid,uuid,uuid,text,jsonb) SECURITY DEFINER;
ALTER FUNCTION public.submit_fulfillment_return(uuid,uuid,uuid,text,jsonb,text,text,jsonb) SECURITY DEFINER;
ALTER FUNCTION public.decide_fulfillment_return(uuid,boolean,text) SECURITY DEFINER;
ALTER FUNCTION public.settle_fulfillment_return(uuid,text,text,text,text) SECURITY DEFINER;

REVOKE ALL ON FUNCTION public.return_sale_lookup(text,uuid,text),
    public.submit_fulfillment_return(uuid,uuid,uuid,text,jsonb),
    public.submit_fulfillment_return(uuid,uuid,uuid,text,jsonb,text,text,jsonb),
    public.decide_fulfillment_return(uuid,boolean,text),
    public.settle_fulfillment_return(uuid,text,text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.return_sale_lookup(text,uuid,text),
    public.submit_fulfillment_return(uuid,uuid,uuid,text,jsonb),
    public.submit_fulfillment_return(uuid,uuid,uuid,text,jsonb,text,text,jsonb),
    public.decide_fulfillment_return(uuid,boolean,text),
    public.settle_fulfillment_return(uuid,text,text,text,text) TO authenticated;
