-- LOY-01: the points posting engine.
-- One concern: the private.post_points function, the only write path to points_ledger and
-- point_balances.
--
-- Every earn, spend and adjustment goes through this function. It writes one ledger row
-- and updates the member's balance in the same transaction, so they commit or roll back
-- together. Callers are other SECURITY DEFINER functions (redemption LOY-03, counter award
-- LOY-04, receipts LOY-07/08, reversals LOY-09, expiry LOY-10/12, offers OFFR-03) and, later,
-- service-role Edge Functions through a purpose-specific public wrapper that computes the
-- points server-side. No API role can call it: private is not an exposed schema, and
-- EXECUTE is revoked from public, anon, authenticated and service_role. Through PostgREST a
-- call returns PGRST202 (function not found).
--
-- Contract:
--   * Idempotent per (source_type, idempotency_key). A second call with the same key and
--     the same payload (user, delta, source_id, location_id, reversal_of) returns the
--     original row and does not touch the balance (a client retry after a timeout). The
--     same key with a different payload raises IDEMPOTENCY_CONFLICT (SS009).
--   * Sign by source type: earn types (pos_purchase, qr_counter, receipt, offer_bonus,
--     signup_bonus) and redemption_refund are positive; reward_redeem and expiry are
--     negative; admin_adjust and reversal may be either. A mismatch raises 22023.
--   * A posting that would take the balance below 0 raises INSUFFICIENT_POINTS (SS001) and
--     writes nothing. With p_allow_negative it raises NEGATIVE_BALANCE (SS013) instead:
--     whether reversals may push a balance below 0 is an open owner decision (Q-A2-04), and
--     the DATA-04 check point_balances_balance_non_negative stays until it is decided.
--   * Earn rows record the loyalty_settings version in effect at p_event_at (default now())
--     in settings_version_id. This function does not compute points from settings: callers
--     do (LOY-04/06), and never from client-written order fields.
--   * Lifetime counters: earn types add to lifetime_earned; reward_redeem adds to
--     lifetime_redeemed; redemption_refund takes it back (not below 0); admin_adjust,
--     reversal and expiry change only the balance. last_activity_at moves on every posting
--     except expiry, so an expiry does not restart an inactivity clock.
--
-- Lock ordering (to avoid deadlocks): lock the member's point_balances row first (this
-- function does it with SELECT ... FOR UPDATE, creating the row on first use), then any
-- redemption or claim rows. A caller that must lock those rows calls post_points first, or
-- locks the balance row itself before them.
--
-- Concurrency: concurrent postings for one member queue on the balance row lock.
-- created_at is clock_timestamp() taken after that lock, so one member's rows are stamped in
-- commit order and keyset-paginated history (LOY-02) never finds a new row behind its cursor
-- (assuming the server clock does not step backwards; equal timestamps tie-break on id).
-- A concurrent posting with the same key for another member is caught by the unique
-- constraint, and the empty insert raises IDEMPOTENCY_CONFLICT rather than 23505. Do not rely
-- on the error code to detect a reused key, though: while the other member's posting is
-- still in flight, a spend that would overdraw raises INSUFFICIENT_POINTS first.
--
-- Validation (including the actor and member checks) runs before the replay lookup, so a
-- retry after the actor lost their staff role or the member was deleted fails instead of
-- returning the original row. The original posting still stands.
--
-- Authorisation is the caller's job. post_points only checks that p_actor holds a staff,
-- admin or owner role; the calling RPC decides which roles may run which action.
-- A second reversal of the same entry fails with the raw 23505 on
-- points_ledger_reversal_of_key; reversal rules and their errors belong to LOY-09.
--
-- Forward-only: no existing migration is edited.

create or replace function private.post_points(
  p_user_id uuid,
  p_delta integer,
  p_source_type public.points_source_type,
  p_source_id text,
  p_idempotency_key text,
  p_reason text default null,
  p_metadata jsonb default '{}'::jsonb,
  p_actor uuid default null,
  p_allow_negative boolean default false,
  p_location_id uuid default null,
  p_reversal_of uuid default null,
  p_event_at timestamp with time zone default null
)
returns public.points_ledger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_is_earn boolean;
  v_user_text text;
  v_reversed_user uuid;
  v_settings_id uuid;
  v_balance public.point_balances;
  v_existing public.points_ledger;
  v_row public.points_ledger;
begin
  -- Validation. Programming errors from server callers raise 22023 (invalid_parameter_value).
  if p_user_id is null then
    raise exception 'post_points: user id is required' using errcode = '22023';
  end if;
  if p_source_type is null then
    raise exception 'post_points: source type is required' using errcode = '22023';
  end if;
  if p_delta is null or p_delta = 0 then
    raise exception 'post_points: delta must be non-zero' using errcode = '22023';
  end if;
  -- Same bound as the points_ledger_delta_bounded check, raised here as a clean 22023.
  if p_delta not between -1000000 and 1000000 then
    raise exception 'post_points: delta is out of range' using errcode = '22023';
  end if;

  v_is_earn := p_source_type in ('pos_purchase', 'qr_counter', 'receipt', 'offer_bonus', 'signup_bonus');

  if (v_is_earn or p_source_type = 'redemption_refund') and p_delta < 0 then
    raise exception 'post_points: % requires a positive delta', p_source_type using errcode = '22023';
  end if;
  if p_source_type in ('reward_redeem', 'expiry') and p_delta > 0 then
    raise exception 'post_points: % requires a negative delta', p_source_type using errcode = '22023';
  end if;

  if p_idempotency_key is null or btrim(p_idempotency_key) = '' then
    raise exception 'post_points: idempotency key is required' using errcode = '22023';
  end if;

  -- Anonymisation clears only user_id, so no other column may carry it.
  v_user_text := p_user_id::text;
  if position(v_user_text in lower(p_idempotency_key)) > 0
    or position(v_user_text in lower(coalesce(p_source_id, ''))) > 0
    or position(v_user_text in lower(coalesce(p_reason, ''))) > 0
    or position(v_user_text in lower(coalesce(p_metadata, '{}'::jsonb)::text)) > 0
  then
    raise exception 'post_points: key, source id, reason and metadata must not contain the user id'
      using errcode = '22023';
  end if;

  if p_source_type in ('pos_purchase', 'qr_counter', 'receipt') and p_location_id is null then
    raise exception 'post_points: % requires a location', p_source_type using errcode = '22023';
  end if;
  if (p_source_type = 'reversal') <> (p_reversal_of is not null) then
    raise exception 'post_points: reversal_of is required for reversal and only for reversal'
      using errcode = '22023';
  end if;

  -- Staff and admin actions: re-check the role in user_roles, not the JWT claim.
  if p_source_type = 'admin_adjust' and p_actor is null then
    raise exception 'post_points: admin_adjust requires an actor' using errcode = '22023';
  end if;
  if p_actor is not null and not exists (
    select 1 from public.user_roles r
    where r.user_id = p_actor and r.role in ('staff', 'admin', 'owner')
  ) then
    raise exception 'post_points: actor is not staff' using errcode = '42501';
  end if;

  if not exists (select 1 from public.profiles p where p.id = p_user_id) then
    raise exception 'post_points: user not found' using errcode = 'P0002';
  end if;

  if p_reversal_of is not null then
    select l.user_id into v_reversed_user from public.points_ledger l where l.id = p_reversal_of;
    if v_reversed_user is null or v_reversed_user <> p_user_id then
      raise exception 'post_points: ledger entry to reverse not found' using errcode = 'P0002';
    end if;
  end if;

  -- Lock the member's balance row first (created on first use). Concurrent postings for
  -- this member wait here.
  insert into public.point_balances (user_id) values (p_user_id)
  on conflict (user_id) do nothing;

  select b.* into v_balance
  from public.point_balances b
  where b.user_id = p_user_id
  for update;

  -- Replay or conflict: the key was already posted.
  select l.* into v_existing
  from public.points_ledger l
  where l.source_type = p_source_type and l.idempotency_key = p_idempotency_key;

  if found then
    if v_existing.user_id is not distinct from p_user_id
      and v_existing.delta = p_delta
      and v_existing.source_id is not distinct from p_source_id
      and v_existing.location_id is not distinct from p_location_id
      and v_existing.reversal_of is not distinct from p_reversal_of
    then
      return v_existing; -- replay: same row, balance unchanged
    end if;
    perform private.raise_app_error('IDEMPOTENCY_CONFLICT', jsonb_build_object('source_type', p_source_type));
  end if;

  if v_balance.balance + p_delta < 0 then
    if p_allow_negative then
      -- Q-A2-04 is open: negative balances stay blocked by the DATA-04 check.
      perform private.raise_app_error(
        'NEGATIVE_BALANCE',
        jsonb_build_object('balance', v_balance.balance, 'delta', p_delta)
      );
    end if;
    perform private.raise_app_error(
      'INSUFFICIENT_POINTS',
      jsonb_build_object('required', -p_delta, 'balance', v_balance.balance)
    );
  end if;

  if v_is_earn then
    select s.id into v_settings_id
    from public.current_loyalty_settings(coalesce(p_event_at, now())) s;
    -- Defensive: the -infinity baseline version means a version is always in effect.
    if v_settings_id is null then
      raise exception 'post_points: no loyalty settings version in effect' using errcode = 'P0002';
    end if;
  end if;

  insert into public.points_ledger (
    user_id, location_id, delta, source_type, source_id, idempotency_key, reversal_of,
    reason, settings_version_id, metadata, created_by, created_at
  ) values (
    p_user_id, p_location_id, p_delta, p_source_type, p_source_id, p_idempotency_key,
    p_reversal_of, p_reason, v_settings_id, coalesce(p_metadata, '{}'::jsonb), p_actor,
    clock_timestamp()
  )
  on conflict on constraint points_ledger_source_type_idempotency_key_key do nothing
  returning * into v_row;

  if v_row.id is null then
    -- Another member's posting took this key while we waited on the unique index. It is
    -- committed now, so it is a conflict (a same-member duplicate would have queued on the
    -- balance lock and been found above).
    perform private.raise_app_error('IDEMPOTENCY_CONFLICT', jsonb_build_object('source_type', p_source_type));
  end if;

  update public.point_balances b
  set
    balance = b.balance + p_delta,
    lifetime_earned = b.lifetime_earned + case when v_is_earn then p_delta else 0 end,
    lifetime_redeemed = case p_source_type
      when 'reward_redeem' then b.lifetime_redeemed - p_delta
      when 'redemption_refund' then greatest(b.lifetime_redeemed - p_delta, 0)
      else b.lifetime_redeemed
    end,
    last_activity_at = case when p_source_type = 'expiry' then b.last_activity_at else clock_timestamp() end,
    updated_at = now()
  where b.user_id = p_user_id;

  return v_row;
end
$$;

comment on function private.post_points(
  uuid, integer, public.points_source_type, text, text, text, jsonb, uuid, boolean, uuid, uuid,
  timestamp with time zone
) is
  'LOY-01: the only write path to points_ledger and point_balances. Idempotent per (source_type, idempotency_key); raises IDEMPOTENCY_CONFLICT, INSUFFICIENT_POINTS or NEGATIVE_BALANCE (Q-A2-04 open). Locks the balance row first: callers lock redemption or claim rows after it. Call with named arguments.';

-- Internal only. New functions are executable by PUBLIC by default, and Supabase default
-- privileges also grant the API roles.
revoke execute on function private.post_points(
  uuid, integer, public.points_source_type, text, text, text, jsonb, uuid, boolean, uuid, uuid,
  timestamp with time zone
) from public, anon, authenticated, service_role;
