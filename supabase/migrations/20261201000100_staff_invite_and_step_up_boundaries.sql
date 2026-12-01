-- Close two administrator-boundary bypasses.
--
-- 1. Staff invitations were written by the application server with the
--    service-role key and an upsert, which skipped every rule enforced by
--    admin_update_platform_staff(): an administrator could demote the owner,
--    reinstate revoked or suspended staff, and grant administrator access
--    without MFA. Invitations now go through admin_grant_platform_staff(),
--    which runs as the caller, requires aal2 and only ever creates new staff
--    records. Existing records are changed through platform_staff.update.
--
-- 2. Multi-factor step-up for sensitive commands was enforced only inside
--    execute_backend_command(). The underlying functions were still granted
--    to authenticated, so an aal1 session could call them directly through
--    PostgREST. They are now reachable only through the command wrapper
--    (SECURITY DEFINER, so it keeps execute rights) and service_role.
begin;

create or replace function public.admin_grant_platform_staff(
  p_email text,
  p_role text,
  p_invited_user_id uuid default null
) returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor uuid := (select auth.uid());
  normalized_email text := lower(trim(coalesce(p_email, '')));
  target_id uuid;
  existing public.platform_staff_members;
  new_status text;
begin
  if actor is null or not public.is_platform_admin() then
    raise exception 'Platform administrator access is required' using errcode = '42501';
  end if;
  if coalesce((select auth.jwt()->>'aal'), 'aal1') <> 'aal2' then
    raise exception 'Additional verification is required before this sensitive action' using errcode = '42501';
  end if;
  if normalized_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' or length(normalized_email) > 320 then
    raise exception 'A valid work email is required' using errcode = '22023';
  end if;
  if p_role is null or p_role not in ('administrator', 'finance', 'editorial', 'support', 'auditor') then
    raise exception 'A valid staff role is required' using errcode = '22023';
  end if;

  select u.id into target_id from auth.users u where lower(u.email) = normalized_email limit 1;

  if p_invited_user_id is not null and target_id is distinct from p_invited_user_id then
    raise exception 'The invited account does not match this email' using errcode = '22023';
  end if;
  if target_id is null then
    -- No account yet: the server sends a Supabase invitation and calls back
    -- with the new account id. Nothing is written until then.
    return jsonb_build_object('needsInvitation', true);
  end if;
  if target_id = actor then
    raise exception 'You cannot change your own staff access' using errcode = '42501';
  end if;

  select * into existing from public.platform_staff_members s
  where s.user_id = target_id or lower(s.email) = normalized_email
  limit 1
  for update;
  if found then
    -- Never overwrite an existing record: role changes, reactivation and
    -- owner protection are handled by admin_update_platform_staff().
    raise exception 'This person already has a staff record (%). Use the staff controls to change it', existing.status
      using errcode = '23505';
  end if;

  new_status := case when p_invited_user_id is not null then 'invited' else 'active' end;
  insert into public.platform_staff_members(user_id, email, role, status, invited_by, invited_at, accepted_at)
  values (target_id, normalized_email, p_role, new_status, actor, now(),
          case when new_status = 'active' then now() else null end);

  insert into public.audit_logs(actor_id, action, entity_type, entity_id, metadata)
  values (actor,
          case when new_status = 'invited' then 'platform_staff.invited' else 'platform_staff.access_granted' end,
          'platform_staff', target_id::text,
          jsonb_build_object('email', normalized_email, 'role', p_role));

  return jsonb_build_object('needsInvitation', false, 'userId', target_id, 'status', new_status);
end;
$$;
revoke all on function public.admin_grant_platform_staff(text, text, uuid) from public, anon;
grant execute on function public.admin_grant_platform_staff(text, text, uuid) to authenticated, service_role;

-- Sensitive command targets: callable only through execute_backend_command().
do $$
declare
  fn regprocedure;
begin
  for fn in
    select p.oid::regprocedure
    from pg_catalog.pg_proc p
    join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = any (array[
        'admin_transition_organization',
        'admin_decide_organization_recovery',
        'admin_purge_subscriber',
        'transition_subscription',
        'admin_approve_organization_verification',
        'record_commercial_payment',
        'issue_commercial_credit',
        'record_commercial_refund',
        'admin_create_commercial_proforma',
        'admin_create_commercial_invoice',
        'admin_transition_commercial_proforma',
        'admin_update_platform_staff',
        'admin_update_platform_intake_control'
      ])
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', fn);
    execute format('grant execute on function %s to service_role', fn);
  end loop;
end;
$$;

commit;
