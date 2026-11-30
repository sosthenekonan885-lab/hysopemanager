CREATE OR REPLACE FUNCTION public.is_finance() RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  select public.is_staff() and exists(select 1 from public.user_roles where user_id=auth.uid() and role in ('admin','comptable'))
$$;
REVOKE EXECUTE ON FUNCTION public.is_finance() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_finance() TO authenticated, service_role;
DROP POLICY IF EXISTS "admin expenses" ON public.expenses;
CREATE POLICY "finance expenses" ON public.expenses FOR ALL TO authenticated USING (public.is_finance()) WITH CHECK (public.is_finance());
DROP POLICY IF EXISTS "admin ec" ON public.expense_categories;
CREATE POLICY "finance ec" ON public.expense_categories FOR ALL TO authenticated USING (public.is_finance()) WITH CHECK (public.is_finance());
DROP POLICY IF EXISTS "admin closings" ON public.cash_closings;
CREATE POLICY "finance closings" ON public.cash_closings FOR ALL TO authenticated USING (public.is_finance()) WITH CHECK (public.is_finance());