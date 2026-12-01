-- Repair public advert measurement and require step-up for payment approvals.
--
-- 1. public.track_advert_event was a SECURITY INVOKER wrapper that calls
--    private.maybe_prune_public_measurements(). Migration 35 revoked EXECUTE
--    on that helper from anon and authenticated, so every accepted visitor
--    event failed with "permission denied" and the whole insert rolled back:
--    no impressions, views or clicks have been recorded since. The wrapper now
--    runs as its owner (search_path pinned to pg_catalog; every reference
--    is schema-qualified), so it keeps calling both private helpers while
--    visitors still cannot call them directly. Grants are unchanged.
--
-- 2. review_subscription_payment() and confirm_advert_order() activate paid
--    access and post receipts to the ledger, but accepted an aal1 session,
--    unlike billing.payment.record and the other money commands. Both now
--    require a multi-factor (aal2) session, matching migration 99.
--
-- Bodies are otherwise identical to the definitions they replace
-- (migrations 34, 53 and 70). Idempotent.
begin;

CREATE OR REPLACE FUNCTION public.track_advert_event(p_advert_id uuid, p_event_type text, p_visitor_token_hash text DEFAULT NULL::text, p_action text DEFAULT NULL::text, p_source text DEFAULT NULL::text, p_channel text DEFAULT NULL::text, p_referrer_host text DEFAULT NULL::text, p_device_class text DEFAULT NULL::text, p_country_code text DEFAULT NULL::text, p_district text DEFAULT NULL::text, p_dedupe_key text DEFAULT NULL::text, p_metadata jsonb DEFAULT '{}'::jsonb)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'pg_catalog'
AS $function$
declare
  accepted boolean;
begin
  accepted := private.track_advert_event_internal(
    p_advert_id,
    p_event_type,
    p_visitor_token_hash,
    p_action,
    p_source,
    p_channel,
    p_referrer_host,
    p_device_class,
    p_country_code,
    p_district,
    p_dedupe_key,
    p_metadata
  );
  if accepted then
    perform private.maybe_prune_public_measurements();
  end if;
  return accepted;
end;
$function$;

CREATE OR REPLACE FUNCTION public.review_subscription_payment(p_proof_id uuid, p_decision text, p_review_note text DEFAULT NULL::text)
 RETURNS subscriptions
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_proof public.subscription_payment_proofs;
  v_subscription public.subscriptions;
  v_note text := nullif(trim(coalesce(p_review_note, '')), '');
begin
  if (select auth.uid()) is null or not public.is_platform_admin() then
    raise exception 'Platform administrator access is required';
  end if;
  if coalesce((select auth.jwt()->>'aal'), 'aal1') <> 'aal2' then
    raise exception 'Additional verification is required before this sensitive action' using errcode = '42501';
  end if;
  if p_decision not in ('verified', 'rejected') then raise exception 'Decision must be verified or rejected'; end if;
  if p_decision = 'rejected' and v_note is null then raise exception 'A rejection reason is required'; end if;
  if length(coalesce(v_note, '')) > 1000 then raise exception 'Review note must not exceed 1000 characters'; end if;

  select * into v_proof from public.subscription_payment_proofs where id = p_proof_id for update;
  if not found then raise exception 'Payment evidence not found'; end if;
  if v_proof.status <> 'pending' then raise exception 'Payment evidence has already been reviewed'; end if;

  update public.subscription_payment_proofs set
    status = p_decision,
    reviewed_by = (select auth.uid()),
    reviewed_at = now(),
    review_note = v_note,
    updated_at = now()
  where id = v_proof.id;

  select * into v_subscription
  from public.transition_subscription(
    v_proof.subscription_id,
    case when p_decision = 'verified' then 'activate' else 'cancel' end,
    coalesce(v_note, 'Payment evidence verified'),
    current_date
  );

  return v_subscription;
end;
$function$;

CREATE OR REPLACE FUNCTION public.confirm_advert_order(p_order_id uuid, p_payment_reference text DEFAULT NULL::text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_order       public.advert_orders;
  v_reference   text;
  v_receipt     text;
  v_invoice_id  uuid;
  v_payment_id  uuid;
  v_method      text;
begin
  -- Only platform administrators verify money in. Enforced in the function so
  -- the EXECUTE grant can stay broad, matching record_commercial_payment.
  if auth.uid() is null or not public.is_platform_admin() then
    raise exception 'Platform administrator access is required';
  end if;
  if coalesce((select auth.jwt()->>'aal'), 'aal1') <> 'aal2' then
    raise exception 'Additional verification is required before this sensitive action' using errcode = '42501';
  end if;

  -- Lock the order so two concurrent confirmations cannot both post.
  select * into v_order
  from public.advert_orders
  where id = p_order_id
  for update;

  if not found then
    raise exception 'Advert order not found';
  end if;

  if v_order.status = 'paid' then
    raise exception 'Order % has already been confirmed', v_order.order_number;
  end if;

  if v_order.status not in ('pending_payment', 'payment_review') then
    raise exception 'Order % cannot be confirmed while it is %',
      v_order.order_number, v_order.status;
  end if;

  -- A paid order must carry a payment reference. Accept one supplied at
  -- confirmation time, otherwise require the buyer to have already provided it.
  v_reference := coalesce(nullif(trim(p_payment_reference), ''), v_order.payment_reference);
  if v_order.total_amount > 0 and v_reference is null then
    raise exception 'A payment reference is required to confirm order %', v_order.order_number;
  end if;

  -- commercial_invoices.currency_code is a foreign key to currencies;
  -- advert_orders.currency_code is not. Fail with something readable rather
  -- than a raw constraint violation.
  if not exists (select 1 from public.currencies where code = v_order.currency_code) then
    raise exception 'Order % uses currency %, which is not registered in public.currencies',
      v_order.order_number, v_order.currency_code;
  end if;

  -- The two tables use different payment-method vocabularies, and they do not
  -- overlap: advert_orders allows orange_money/afrimoney/mobile_money/card/
  -- agency_credit, while commercial_payments.method only allows bank_transfer/
  -- mobile_money/card/cash/credit. Passing the order's value straight through
  -- would violate the check constraint for three of the five methods.
  v_method := case v_order.payment_method
    when 'orange_money'  then 'mobile_money'
    when 'afrimoney'     then 'mobile_money'
    when 'mobile_money'  then 'mobile_money'
    when 'card'          then 'card'
    when 'agency_credit' then 'credit'
  end;
  if v_method is null then
    raise exception 'Payment method % on order % has no ledger equivalent',
      v_order.payment_method, v_order.order_number;
  end if;

  -- commercial_payments enforces unique(org_id, payment_reference). Fail with a
  -- readable message rather than a raw unique violation.
  if v_order.total_amount > 0 and exists (
    select 1 from public.commercial_payments
    where org_id = v_order.org_id and payment_reference = v_reference
  ) then
    raise exception 'Payment reference % has already been recorded for this organisation', v_reference;
  end if;

  -- Server-issued receipt number. Previously generated in the browser, which
  -- made a financial identifier client-controlled.
  v_receipt := 'RCT-' || to_char(now(), 'YYYY') || '-' ||
               upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 10));

  update public.advert_orders
  set status          = 'paid',
      payment_reference = v_reference,
      receipt_number  = v_receipt,
      paid_at         = now(),
      verified_by     = auth.uid(),
      updated_at      = now()
  where id = v_order.id;

  -- 1. Issue the invoice. total_amount on commercial_invoices is generated from
  --    subtotal + tax_amount, so only subtotal is supplied. The order's own
  --    invoice_number is reused so the two systems share one human reference.
  insert into public.commercial_invoices (
    org_id, invoice_number, source_type, source_id, currency_code,
    status, subtotal, tax_amount, issued_at, created_by
  ) values (
    v_order.org_id, v_order.invoice_number, 'advertising', v_order.id,
    v_order.currency_code, 'issued', v_order.total_amount, 0, now(), auth.uid()
  )
  returning id into v_invoice_id;

  insert into public.commercial_invoice_lines (
    invoice_id, description, quantity, unit_amount
  )
  select
    v_invoice_id,
    coalesce(p.name, 'Advertising package') || ' (' || v_order.billing_period || ')',
    v_order.quantity,
    case when v_order.quantity > 0
      then round(v_order.total_amount / v_order.quantity, 2)
      else v_order.total_amount
    end
  from public.advert_packages p
  where p.id = v_order.package_id;

  insert into public.commercial_ledger_entries (
    org_id, entry_type, direction, amount, currency_code,
    reference_type, reference_id, description, actor_id, metadata
  ) values (
    v_order.org_id, 'invoice', 'debit', v_order.total_amount, v_order.currency_code,
    'commercial_invoice', v_invoice_id,
    'Advertising invoice ' || v_order.invoice_number, auth.uid(),
    jsonb_build_object('advert_order_id', v_order.id, 'order_number', v_order.order_number)
  );

  -- 2. Settle it. A zero-value order (fully discounted or a comped package) is
  --    invoiced and marked paid without a payment row.
  if v_order.total_amount > 0 then
    insert into public.commercial_payments (
      org_id, payment_reference, method, currency_code, amount, verified_by
    ) values (
      v_order.org_id, v_reference, v_method,
      v_order.currency_code, v_order.total_amount, auth.uid()
    )
    returning id into v_payment_id;

    insert into public.commercial_payment_allocations (
      payment_id, invoice_id, amount, created_at
    ) values (
      v_payment_id, v_invoice_id, v_order.total_amount, now()
    );

    insert into public.commercial_ledger_entries (
      org_id, entry_type, direction, amount, currency_code,
      reference_type, reference_id, description, actor_id, metadata
    ) values (
      v_order.org_id, 'payment', 'credit', v_order.total_amount, v_order.currency_code,
      'commercial_payment', v_payment_id,
      'Advertising payment ' || v_reference, auth.uid(),
      jsonb_build_object('advert_order_id', v_order.id, 'receipt_number', v_receipt)
    );
  end if;

  update public.commercial_invoices
  set amount_paid = v_order.total_amount,
      status      = 'paid'
  where id = v_invoice_id;

  return v_invoice_id;
end;
$function$;

commit;
