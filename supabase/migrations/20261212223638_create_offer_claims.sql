-- DATA-05: offer claims.
-- One concern: the public.offer_claims table, its status enum, the claim limits trigger,
-- policies and grants.
--
-- A claim is a member's copy of an offer, with a one-time redemption_code that staff look
-- up at the counter or at pickup. public.claim_offer (next migration) creates claims after
-- checking eligibility; redeeming, voiding and expiring them are OFFR RPCs and the expiry
-- job, not this ticket.
--
-- Limits are enforced by the database, on every insert path, not only by the RPC:
-- private.enforce_offer_claim_limits (BEFORE INSERT) locks the offer row, refuses the claim
-- with OFFER_LIMIT_REACHED (SS006) when the member already holds per_user_limit non-void
-- claims of the offer, or OFFER_CAP_REACHED (SS005) when claimed_count has reached
-- total_cap, then increments offers.claimed_count. Note the difference until voiding exists:
-- the per-member limit ignores void claims, while claimed_count (and so the cap) counts
-- every claim made. Locking the offer row serializes
-- concurrent claims of one offer, so two taps cannot both pass the count. claimed_count only
-- goes up in this ticket; the OFFR ticket that adds voiding decides how a void releases a
-- slot (and keeps the DATA-05 material-field lock in mind).
--
-- (user_id, idempotency_key) is unique so a retried claim request cannot claim twice.
-- redemption_code is unique across all claims, so a code always finds one claim.
-- Deleting a member's profile sets user_id to NULL and keeps the claim, so the offer's
-- claimed_count and history stay correct (AUTH-05).
--
-- API roles get SELECT only: no client or service_role insert, update or delete grants.
-- Writes go through SECURITY DEFINER RPCs (claim_offer here, OFFR redemption later).
--
-- Forward-only: no existing migration is edited.

create type public.offer_claim_status as enum ('claimed', 'redeemed', 'expired', 'void');

create table public.offer_claims (
  id uuid primary key default gen_random_uuid(),
  offer_id uuid not null references public.offers(id) on delete restrict,
  user_id uuid references public.profiles(id) on delete set null,
  status public.offer_claim_status not null default 'claimed',
  claimed_at timestamp with time zone not null default now(),
  expires_at timestamp with time zone,
  redeemed_at timestamp with time zone,
  redeemed_by uuid references public.profiles(id) on delete set null,
  redeemed_channel public.redemption_channel,
  order_id uuid references public.orders(id) on delete set null,
  redemption_code text not null,
  idempotency_key text not null,
  created_at timestamp with time zone not null default now(),
  updated_at timestamp with time zone not null default now(),
  constraint offer_claims_user_id_idempotency_key_key unique (user_id, idempotency_key),
  constraint offer_claims_redemption_code_key unique (redemption_code),
  constraint offer_claims_idempotency_key_length check (char_length(idempotency_key) between 1 and 128),
  constraint offer_claims_expires_after_claimed check (expires_at is null or expires_at > claimed_at),
  constraint offer_claims_redeemed_at_matches_status check ((status = 'redeemed') = (redeemed_at is not null)),
  constraint offer_claims_redeemed_channel_matches_status
    check ((status = 'redeemed') = (redeemed_channel is not null))
);

-- The per-member limit count, and the offer_id foreign key.
create index idx_offer_claims_offer_id_user_id on public.offer_claims (offer_id, user_id);
-- Foreign keys that a profile deletion (AUTH-05) follows: deleting a profile deletes its
-- orders and sets order_id and redeemed_by to NULL here. user_id is covered by the
-- (user_id, idempotency_key) unique index.
create index idx_offer_claims_redeemed_by on public.offer_claims (redeemed_by);
create index idx_offer_claims_order_id on public.offer_claims (order_id);

comment on table public.offer_claims is
  'Members'' claims of offers (DATA-05). Created by public.claim_offer; limits and cap enforced by a trigger; no client writes.';
comment on column public.offer_claims.expires_at is
  'End of redeemability: claimed_at + offers.claim_validity_days, else offers.ends_at, else NULL (no expiry)';
comment on column public.offer_claims.redemption_code is
  'One-time code shown to staff. Random; must not embed member identifiers: the row outlives the member, whose deletion only sets user_id to NULL';
comment on column public.offer_claims.idempotency_key is
  'Unique per member. Must not embed user_id, email, phone or other member identifiers: the row outlives the member, whose deletion only sets user_id to NULL';

-- Limits trigger -----------------------------------------------------------------
create or replace function private.enforce_offer_claim_limits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_offer public.offers%rowtype;
  v_held integer;
begin
  if new.user_id is null then
    raise exception 'offer_claims.user_id is required for a new claim' using errcode = '23502';
  end if;

  -- Serializes concurrent claims of the same offer.
  select * into v_offer from public.offers o where o.id = new.offer_id for update;
  if not found then
    -- The foreign key reports it; this keeps the error explicit before the counts.
    raise exception 'offer % does not exist', new.offer_id using errcode = '23503';
  end if;

  select count(*) into v_held
    from public.offer_claims c
   where c.offer_id = new.offer_id
     and c.user_id = new.user_id
     and c.status <> 'void';

  if v_held >= v_offer.per_user_limit then
    perform private.raise_app_error('OFFER_LIMIT_REACHED',
      jsonb_build_object('limit', v_offer.per_user_limit));
  end if;

  if v_offer.total_cap is not null and v_offer.claimed_count >= v_offer.total_cap then
    perform private.raise_app_error('OFFER_CAP_REACHED', '{}'::jsonb);
  end if;

  update public.offers set claimed_count = claimed_count + 1 where id = new.offer_id;

  -- A new claim always starts unredeemed.
  new.status := 'claimed';
  new.redeemed_at := null;
  new.redeemed_by := null;
  new.redeemed_channel := null;
  return new;
end
$$;

comment on function private.enforce_offer_claim_limits() is
  'DATA-05: offer_claims BEFORE INSERT trigger: per-member limit (OFFER_LIMIT_REACHED), total cap (OFFER_CAP_REACHED) and offers.claimed_count.';

revoke execute on function private.enforce_offer_claim_limits() from public, anon, authenticated, service_role;

create trigger offer_claims_enforce_limits
  before insert on public.offer_claims
  for each row execute function private.enforce_offer_claim_limits();

-- RLS: members read their own claims, staff read all. No write policy.
alter table public.offer_claims enable row level security;

create policy "Members can view their own claims"
  on public.offer_claims
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

create policy "Staff can view all claims"
  on public.offer_claims
  for select
  to authenticated
  using ((select public.is_staff()));

revoke all on public.offer_claims from anon, authenticated, service_role;
grant select on public.offer_claims to authenticated, service_role;
