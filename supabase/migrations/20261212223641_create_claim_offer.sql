-- DATA-05: the claim RPC.
-- One concern: public.claim_offer and its private helpers.
--
-- offer_claims has no client write grants, so claim_offer is the only way a member claims
-- an offer. It trusts nothing from the client except the offer id and the idempotency key:
-- the member is auth.uid(), and every eligibility input is read from the database.
--
--   1. Refuse a caller without a user id (42501) and a blank or over-long key (22023).
--   2. Lock the offer row. The lock serializes a double tap, so the retry sees the first
--      claim (it comes before the idempotency lookup for that reason).
--   3. Idempotency: the member's claim with the same key is returned as is (even after the
--      offer has ended); the same key on a different, visible offer is
--      IDEMPOTENCY_CONFLICT (SS009).
--   4. Eligibility, each refusal OFFER_NOT_ELIGIBLE (SS004) with context {"reason": ...}:
--      not_available (no such offer, or one that was never shown to members: inactive,
--      archived or not started; one reason for all, and checked before the key conflict,
--      so the RPC does not reveal hidden offers), ended (kept apart on purpose: members
--      may have seen the offer while it was live), then audience:
--        - new_members: the profile was created within audience_params.days.
--        - birthday_month: profiles.birthday_month is the current month in the chain's
--          time zone (private.chain_timezone(), America/Edmonton).
--        - inactive: the member has an account older than audience_params.days and no
--          purchase or redemption activity in the ledger (pos_purchase, qr_counter, receipt,
--          reward_redeem) within that many days.
--   5. Insert the claim with a random 8-character code. The offer_claims trigger enforces
--      per_user_limit (OFFER_LIMIT_REACHED) and total_cap (OFFER_CAP_REACHED) and counts it.
--
-- expires_at is claimed_at + claim_validity_days, else the offer's ends_at, else NULL.
-- min_spend_cents and redeemable_channels are checked at redemption (OFFR), not here.
--
-- Forward-only: no existing migration is edited.

create or replace function private.chain_timezone()
returns text
language sql
immutable
set search_path = ''
as $$
  select 'America/Edmonton'::text
$$;

comment on function private.chain_timezone() is
  'DATA-05: the chain''s time zone for calendar rules (birthday month). Matches the locations.timezone default.';

-- 8 characters from an alphabet without 0/O and 1/I/L, so codes read aloud unambiguously.
-- Bytes of 248 or more are skipped (rejection sampling), so every character is equally
-- likely (248 = 8 * 31).
create or replace function private.generate_offer_claim_code()
returns text
language plpgsql
volatile
set search_path = ''
as $$
declare
  v_alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  v_bytes bytea;
  v_byte integer;
  v_code text := '';
begin
  while char_length(v_code) < 8 loop
    v_bytes := extensions.gen_random_bytes(16);
    for i in 0..15 loop
      v_byte := get_byte(v_bytes, i);
      if v_byte < 248 and char_length(v_code) < 8 then
        v_code := v_code || substr(v_alphabet, (v_byte % 31) + 1, 1);
      end if;
    end loop;
  end loop;
  return v_code;
end
$$;

comment on function private.generate_offer_claim_code() is
  'DATA-05: random 8-character offer claim code from an unambiguous alphabet.';

create or replace function public.claim_offer(p_offer_id uuid, p_idempotency_key text)
returns public.offer_claims
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_offer public.offers%rowtype;
  v_profile public.profiles%rowtype;
  v_existing public.offer_claims%rowtype;
  v_claim public.offer_claims%rowtype;
  v_now timestamp with time zone := now();
  v_days integer;
  v_last_activity timestamp with time zone;
  v_eligible boolean;
  v_constraint text;
begin
  if v_user is null then
    raise exception 'claim_offer requires a signed-in member' using errcode = '42501';
  end if;

  if p_idempotency_key is null or char_length(btrim(p_idempotency_key)) = 0
     or char_length(p_idempotency_key) > 128 then
    raise exception 'p_idempotency_key must be 1 to 128 characters' using errcode = '22023';
  end if;

  select * into v_offer from public.offers o where o.id = p_offer_id for update;
  if not found then
    perform private.raise_app_error('OFFER_NOT_ELIGIBLE', jsonb_build_object('reason', 'not_available'));
  end if;

  select * into v_existing
    from public.offer_claims c
   where c.user_id = v_user and c.idempotency_key = p_idempotency_key;
  if v_existing.offer_id = p_offer_id then
    return v_existing;
  end if;

  -- Hidden offers (inactive, archived, not started) share one reason with a missing offer.
  -- Checked before the key conflict below, so a reused key cannot probe for hidden offers.
  if not v_offer.is_active
     or v_offer.archived_at is not null
     or (v_offer.starts_at is not null and v_offer.starts_at > v_now) then
    perform private.raise_app_error('OFFER_NOT_ELIGIBLE', jsonb_build_object('reason', 'not_available'));
  end if;

  if v_existing.offer_id is not null then
    perform private.raise_app_error('IDEMPOTENCY_CONFLICT', '{}'::jsonb);
  end if;

  -- An ended offer keeps its own reason: members may have seen it while it was live.
  if v_offer.ends_at is not null and v_offer.ends_at <= v_now then
    perform private.raise_app_error('OFFER_NOT_ELIGIBLE', jsonb_build_object('reason', 'ended'));
  end if;

  select * into v_profile from public.profiles p where p.id = v_user;
  if not found then
    perform private.raise_app_error('OFFER_NOT_ELIGIBLE', jsonb_build_object('reason', 'audience'));
  end if;

  -- Through numeric: the validator accepts 30.0, which is not valid integer text.
  v_days := (v_offer.audience_params -> 'days')::numeric::integer;
  v_eligible := case v_offer.audience
    when 'all' then true
    when 'new_members' then v_profile.created_at >= v_now - make_interval(days => v_days)
    when 'birthday_month' then
      v_profile.birthday_month is not null
      and v_profile.birthday_month = extract(month from v_now at time zone private.chain_timezone())::integer
    when 'inactive' then false
  end;

  if v_offer.audience = 'inactive' then
    select max(l.created_at) into v_last_activity
      from public.points_ledger l
     where l.user_id = v_user
       and l.source_type in ('pos_purchase', 'qr_counter', 'receipt', 'reward_redeem');
    -- greatest() ignores NULL: a member with no activity is judged by account age alone.
    v_eligible := greatest(v_profile.created_at, v_last_activity) < v_now - make_interval(days => v_days);
  end if;

  if not coalesce(v_eligible, false) then
    perform private.raise_app_error('OFFER_NOT_ELIGIBLE', jsonb_build_object('reason', 'audience'));
  end if;

  -- A code collision is astronomically rare; retry a few times with a new code.
  for v_attempt in 1..5 loop
    begin
      insert into public.offer_claims (offer_id, user_id, claimed_at, expires_at, redemption_code, idempotency_key)
      values (
        v_offer.id,
        v_user,
        v_now,
        coalesce(v_now + make_interval(days => v_offer.claim_validity_days), v_offer.ends_at),
        private.generate_offer_claim_code(),
        p_idempotency_key
      )
      returning * into v_claim;
      return v_claim;
    exception when unique_violation then
      get stacked diagnostics v_constraint = constraint_name;
      -- The same key sent for two different offers at once: each call locked a different
      -- offer, so the second one lands here instead of in the idempotency lookup.
      if v_constraint = 'offer_claims_user_id_idempotency_key_key' then
        perform private.raise_app_error('IDEMPOTENCY_CONFLICT', '{}'::jsonb);
      end if;
      if v_constraint <> 'offer_claims_redemption_code_key' or v_attempt = 5 then
        raise;
      end if;
    end;
  end loop;
  -- Unreachable: the fifth collision re-raises above.
  raise exception 'could not generate a unique claim code' using errcode = '23505';
end
$$;

comment on function public.claim_offer(uuid, text) is
  'DATA-05: claim an offer for the signed-in member after server-side eligibility checks; idempotent per (member, key). Limits and cap are enforced by the offer_claims trigger.';

revoke execute on function private.chain_timezone() from public, anon, authenticated, service_role;
revoke execute on function private.generate_offer_claim_code() from public, anon, authenticated, service_role;
revoke execute on function public.claim_offer(uuid, text) from public, anon, service_role;
grant execute on function public.claim_offer(uuid, text) to authenticated;
