ALTER TABLE public.orders ADD COLUMN invoice_client_snapshot jsonb, ADD COLUMN invoice_revision integer NOT NULL DEFAULT 0, ADD COLUMN invoice_sealed boolean NOT NULL DEFAULT false;
UPDATE public.orders o SET invoice_sealed=true, invoice_client_snapshot=jsonb_build_object('name',c.name,'phone',c.phone,'address',c.address,'quartier',c.quartier,'title',c.title,'establishment_type',c.establishment_type,'contact_person',c.contact_person,'contact_phone',c.contact_phone) FROM public.clients c WHERE c.id=o.client_id;
CREATE OR REPLACE FUNCTION public.invoice_identity_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF TG_OP='INSERT' THEN
  SELECT jsonb_build_object('name',c.name,'phone',c.phone,'address',c.address,'quartier',c.quartier,'title',c.title,'establishment_type',c.establishment_type,'contact_person',c.contact_person,'contact_phone',c.contact_phone) INTO NEW.invoice_client_snapshot FROM public.clients c WHERE c.id=NEW.client_id;
  NEW.invoice_revision:=0; NEW.invoice_sealed:=false;
 ELSE
  IF NOT public.is_admin() AND (NEW.invoice_client_snapshot IS DISTINCT FROM OLD.invoice_client_snapshot OR (OLD.invoice_sealed AND NOT NEW.invoice_sealed) OR NEW.invoice_revision IS DISTINCT FROM OLD.invoice_revision OR (OLD.invoice_sealed AND (NEW.client_id IS DISTINCT FROM OLD.client_id OR NEW.pickup_date IS DISTINCT FROM OLD.pickup_date OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.receipt_type IS DISTINCT FROM OLD.receipt_type OR NEW.notes IS DISTINCT FROM OLD.notes OR NEW.delivery_mode IS DISTINCT FROM OLD.delivery_mode))) THEN RAISE EXCEPTION 'Correction réservée aux administrateurs'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_invoice_identity BEFORE INSERT OR UPDATE ON public.orders FOR EACH ROW EXECUTE FUNCTION public.invoice_identity_guard();
CREATE OR REPLACE FUNCTION public.invoice_item_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE o public.orders;
BEGIN
 SELECT * INTO o FROM public.orders WHERE id=COALESCE(NEW.order_id,OLD.order_id);
 IF o.invoice_sealed AND NOT public.is_admin() THEN
  IF TG_OP<>'UPDATE' THEN RAISE EXCEPTION 'Correction réservée aux administrateurs'; END IF;
  IF (to_jsonb(NEW)-'ready') IS DISTINCT FROM (to_jsonb(OLD)-'ready') THEN RAISE EXCEPTION 'Correction réservée aux administrateurs'; END IF;
 END IF;
 IF TG_OP='UPDATE' AND NEW.order_id IS DISTINCT FROM OLD.order_id THEN RAISE EXCEPTION 'La facture de cet article ne peut pas être changée'; END IF;
 RETURN COALESCE(NEW,OLD);
END $$;
CREATE TRIGGER trg_invoice_item BEFORE INSERT OR UPDATE OR DELETE ON public.order_items FOR EACH ROW EXECUTE FUNCTION public.invoice_item_guard();
CREATE OR REPLACE FUNCTION public.invoice_payment_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF NEW.order_id IS DISTINCT FROM OLD.order_id THEN RAISE EXCEPTION 'La facture de ce paiement ne peut pas être changée'; END IF;
 IF NOT public.is_admin() AND (NEW.amount IS DISTINCT FROM OLD.amount OR NEW.method IS DISTINCT FROM OLD.method OR NEW.created_at IS DISTINCT FROM OLD.created_at OR NEW.context IS DISTINCT FROM OLD.context) THEN RAISE EXCEPTION 'Correction réservée aux administrateurs'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER trg_invoice_payment BEFORE UPDATE ON public.payments FOR EACH ROW EXECUTE FUNCTION public.invoice_payment_guard();
CREATE OR REPLACE FUNCTION public.seal_invoice(p_order_id uuid) RETURNS void LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
BEGIN
 IF NOT public.is_staff() THEN RAISE EXCEPTION 'Accès réservé au personnel'; END IF;
 UPDATE public.orders SET invoice_sealed=true WHERE id=p_order_id AND (created_by=(SELECT auth.uid()) OR public.is_admin());
 IF NOT FOUND THEN RAISE EXCEPTION 'Facture inaccessible'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.seal_invoice(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.seal_invoice(uuid) TO authenticated,service_role;
CREATE OR REPLACE FUNCTION public.correct_invoice(p_order_id uuid,p_expected_revision integer,p_changes jsonb) RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path=public AS $$
DECLARE o public.orders; before_data jsonb; x jsonb; iid uuid; total_value bigint:=0; paid_value bigint:=0; discount_value integer; old_payment public.payments; new_revision integer;
BEGIN
 IF NOT public.is_admin() THEN RAISE EXCEPTION 'Correction réservée aux administrateurs'; END IF;
 SELECT * INTO o FROM public.orders WHERE id=p_order_id FOR UPDATE;
 IF NOT FOUND OR o.status='annule' THEN RAISE EXCEPTION 'Facture inaccessible ou annulée'; END IF;
 IF o.invoice_revision<>p_expected_revision THEN RAISE EXCEPTION 'Actualisez la facture avant de la corriger'; END IF;
 IF length(btrim(coalesce(p_changes->>'reason','')))<3 THEN RAISE EXCEPTION 'Motif obligatoire'; END IF;
 IF coalesce(jsonb_array_length(p_changes->'items'),0) NOT BETWEEN 1 AND 100 OR jsonb_typeof(p_changes->'payments')<>'array' OR length(btrim(coalesce(p_changes->'client'->>'name','')))=0 THEN RAISE EXCEPTION 'Informations incomplètes'; END IF;
 discount_value:=(p_changes->>'discount')::integer;
 IF discount_value<0 THEN RAISE EXCEPTION 'Réduction invalide'; END IF;
 FOR x IN SELECT * FROM jsonb_array_elements(p_changes->'items') LOOP
  IF (x->>'quantity')::int<=0 OR (x->>'unit_price')::int<0 THEN RAISE EXCEPTION 'Article invalide'; END IF;
  total_value:=total_value+(x->>'quantity')::bigint*(x->>'unit_price')::bigint;
  IF x->>'id' IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.order_items WHERE id=(x->>'id')::uuid AND order_id=p_order_id) THEN RAISE EXCEPTION 'Article étranger à la facture'; END IF;
 END LOOP;
 IF total_value>2147483647 OR discount_value>total_value THEN RAISE EXCEPTION 'Total ou réduction invalide'; END IF;
 IF (SELECT count(*) FROM public.payments WHERE order_id=p_order_id)<>jsonb_array_length(p_changes->'payments') OR (SELECT count(DISTINCT v->>'id') FROM jsonb_array_elements(p_changes->'payments') v)<>jsonb_array_length(p_changes->'payments') THEN RAISE EXCEPTION 'Tous les paiements doivent être conservés'; END IF;
 IF (SELECT count(v->>'id') FROM jsonb_array_elements(p_changes->'items') v)<>(SELECT count(DISTINCT v->>'id') FROM jsonb_array_elements(p_changes->'items') v) THEN RAISE EXCEPTION 'Article en double'; END IF;
 FOR x IN SELECT * FROM jsonb_array_elements(p_changes->'payments') LOOP
  IF NOT EXISTS(SELECT 1 FROM public.payments WHERE id=(x->>'id')::uuid AND order_id=p_order_id) OR (x->>'amount')::int<=0 THEN RAISE EXCEPTION 'Paiement invalide'; END IF;
  paid_value:=paid_value+(x->>'amount')::bigint;
 END LOOP;
 IF paid_value>total_value-discount_value THEN RAISE EXCEPTION 'Le montant payé dépasse le total corrigé'; END IF;
 before_data:=jsonb_build_object('order',to_jsonb(o),'items',(SELECT jsonb_agg(to_jsonb(i)) FROM public.order_items i WHERE order_id=p_order_id),'payments',(SELECT jsonb_agg(to_jsonb(p)) FROM public.payments p WHERE order_id=p_order_id));
 DELETE FROM public.order_items WHERE order_id=p_order_id AND id NOT IN (SELECT (v->>'id')::uuid FROM jsonb_array_elements(p_changes->'items') v WHERE v->>'id' IS NOT NULL);
 FOR x IN SELECT * FROM jsonb_array_elements(p_changes->'items') LOOP
  iid:=(x->>'id')::uuid;
  IF iid IS NULL THEN
   INSERT INTO public.order_items(order_id,designation,quantity,unit_price,colors,observation,grammatical_gender,singular_name,plural_name) VALUES(p_order_id,x->>'designation',(x->>'quantity')::int,(x->>'unit_price')::int,ARRAY(SELECT jsonb_array_elements_text(x->'colors')),x->>'observation',x->>'grammatical_gender',x->>'singular_name',x->>'plural_name');
  ELSE
   UPDATE public.order_items SET designation=x->>'designation',quantity=(x->>'quantity')::int,unit_price=(x->>'unit_price')::int,colors=ARRAY(SELECT jsonb_array_elements_text(x->'colors')),observation=x->>'observation',grammatical_gender=x->>'grammatical_gender',singular_name=x->>'singular_name',plural_name=x->>'plural_name' WHERE id=iid AND order_id=p_order_id;
  END IF;
 END LOOP;
 FOR x IN SELECT * FROM jsonb_array_elements(p_changes->'payments') LOOP
  SELECT * INTO old_payment FROM public.payments WHERE id=(x->>'id')::uuid AND order_id=p_order_id FOR UPDATE;
  IF old_payment.context IN ('retrait','livraison') AND (old_payment.amount IS DISTINCT FROM (x->>'amount')::int OR old_payment.method IS DISTINCT FROM (x->>'method')::public.pay_method OR old_payment.created_at IS DISTINCT FROM (x->>'created_at')::timestamptz) AND EXISTS(SELECT 1 FROM public.withdrawals WHERE order_id=p_order_id) THEN
   IF (SELECT count(*) FROM public.payments WHERE order_id=p_order_id AND context IN ('retrait','livraison'))<>1 OR (SELECT count(*) FROM public.withdrawals WHERE order_id=p_order_id)<>1 THEN RAISE EXCEPTION 'Retrait complexe : vérifiez le journal avant correction'; END IF;
   UPDATE public.withdrawals SET amount=(x->>'amount')::int,method=(x->>'method')::public.pay_method,date=((x->>'created_at')::timestamptz AT TIME ZONE 'Africa/Abidjan')::date WHERE order_id=p_order_id;
  END IF;
  UPDATE public.payments SET amount=(x->>'amount')::int,method=(x->>'method')::public.pay_method,created_at=(x->>'created_at')::timestamptz WHERE id=old_payment.id;
 END LOOP;
 UPDATE public.orders SET invoice_client_snapshot=jsonb_set(p_changes->'client','{name}',to_jsonb(upper(btrim(p_changes->'client'->>'name')))),created_at=(p_changes->>'created_at')::timestamptz,pickup_date=(p_changes->>'pickup_date')::date,withdrawn_at=(p_changes->>'withdrawn_at')::timestamptz,delivered_at=(p_changes->>'delivered_at')::timestamptz,delivery_mode=p_changes->>'delivery_mode',receipt_type=p_changes->>'receipt_type',notes=p_changes->>'notes',discount=discount_value,invoice_sealed=true,invoice_revision=invoice_revision+1 WHERE id=p_order_id RETURNING invoice_revision INTO new_revision;
 INSERT INTO public.audit_log(table_name,record_id,action,old_data,new_data,user_id) VALUES('orders',p_order_id::text,'correction_facture',before_data,jsonb_build_object('reason',p_changes->>'reason','order',(SELECT to_jsonb(a) FROM public.orders a WHERE id=p_order_id),'items',(SELECT jsonb_agg(to_jsonb(i)) FROM public.order_items i WHERE order_id=p_order_id),'payments',(SELECT jsonb_agg(to_jsonb(p)) FROM public.payments p WHERE order_id=p_order_id)),(SELECT auth.uid()));
 RETURN new_revision;
END $$;
REVOKE ALL ON FUNCTION public.correct_invoice(uuid,integer,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.correct_invoice(uuid,integer,jsonb) TO authenticated,service_role;
CREATE VIEW public.active_invoice_payments WITH (security_invoker=true) AS SELECT p.* FROM public.payments p JOIN public.orders o ON o.id=p.order_id WHERE o.status<>'annule';
GRANT SELECT ON public.active_invoice_payments TO authenticated,service_role;
CREATE VIEW public.active_invoice_withdrawals WITH (security_invoker=true) AS SELECT w.* FROM public.withdrawals w WHERE NOT EXISTS(SELECT 1 FROM public.orders o WHERE o.id=w.order_id AND o.status='annule');
GRANT SELECT ON public.active_invoice_withdrawals TO authenticated,service_role;
CREATE OR REPLACE VIEW public.order_summary WITH (security_invoker=true) AS SELECT o.id,o.number,o.client_id,o.status,o.delivery_mode,o.pickup_date,o.total,o.discount,o.locker_code,o.bag_code,o.deliverer,o.receipt_presented,o.ready_at,o.withdrawn_at,o.withdrawn_by,o.delivered_at,o.cancel_reason,o.agency_id,o.created_by,o.created_at,coalesce(o.invoice_client_snapshot->>'name',c.name) AS client_name,coalesce(o.invoice_client_snapshot->>'phone',c.phone) AS client_phone,coalesce(o.invoice_client_snapshot->>'address',c.address) AS client_address,coalesce(o.invoice_client_snapshot->>'quartier',c.quartier) AS client_quartier,(o.total-o.discount) AS final_total,coalesce((SELECT sum(amount) FROM public.payments p WHERE p.order_id=o.id),0)::int AS paid,greatest((o.total-o.discount)-coalesce((SELECT sum(amount) FROM public.payments p WHERE p.order_id=o.id),0),0)::int AS balance FROM public.orders o JOIN public.clients c ON c.id=o.client_id WHERE o.status<>'annule';
CREATE OR REPLACE FUNCTION public.monthly_client_ranking(p_year integer,p_month integer) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY INVOKER SET search_path=public AS $$
DECLARE result jsonb; start_date date; end_date date;
BEGIN
 IF NOT public.is_staff() THEN RAISE EXCEPTION 'Accès réservé au personnel'; END IF;
 IF p_year<2000 OR p_year>9998 OR p_month<1 OR p_month>12 THEN RAISE EXCEPTION 'Mois ou année invalide'; END IF;
 start_date:=make_date(p_year,p_month,1); end_date:=(start_date+interval '1 month')::date;
 WITH names AS (SELECT lower(btrim(name)) normalized_name,(array_agg(id))[1] client_id,count(*) matches FROM public.clients GROUP BY lower(btrim(name))), paid AS (
 SELECT o.client_id,p.order_id,p.amount FROM public.payments p JOIN public.orders o ON o.id=p.order_id WHERE p.created_at >= (start_date::timestamp AT TIME ZONE 'Africa/Abidjan') AND p.created_at < (end_date::timestamp AT TIME ZONE 'Africa/Abidjan') AND o.status<>'annule' AND p.context<>'ancien' AND p.amount>0 AND (p.method<>'especes' OR p.context<>'livraison' OR p.cash_confirmed_at IS NOT NULL)), journal AS (
 SELECT coalesce(o.client_id,CASE WHEN w.order_id IS NULL AND n.matches=1 THEN n.client_id END) client_id,w.order_id,w.amount FROM public.withdrawals w LEFT JOIN public.orders o ON o.id=w.order_id LEFT JOIN names n ON n.normalized_name=lower(btrim(w.client_name)) WHERE w.date>=start_date AND w.date<end_date AND w.amount>0 AND (o.id IS NULL OR o.status<>'annule') AND NOT EXISTS(SELECT 1 FROM public.payments p WHERE p.order_id=w.order_id AND p.context IN ('retrait','livraison'))), receipts AS (SELECT * FROM paid UNION ALL SELECT * FROM journal), totals AS (
 SELECT c.id client_id,c.name,c.phone,count(DISTINCT r.order_id) orders_count,sum(r.amount) total_spent FROM receipts r JOIN public.clients c ON c.id=r.client_id GROUP BY c.id,c.name,c.phone), ranked AS (SELECT row_number() OVER(ORDER BY total_spent DESC,name ASC,client_id ASC) rank,* FROM totals)
 SELECT jsonb_build_object('rows',coalesce((SELECT jsonb_agg(to_jsonb(r) ORDER BY r.rank) FROM ranked r),'[]'::jsonb),'unassigned',coalesce((SELECT sum(amount) FROM journal WHERE client_id IS NULL),0)) INTO result; RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.monthly_client_ranking(integer,integer) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.monthly_client_ranking(integer,integer) TO authenticated;