-- LOY-02: the signed-in member's points history, one page at a time.
-- One concern: the public.list_my_points_history function.
--
-- Keyset pagination (packages/api/CONVENTIONS.md): newest first, ordered by
-- (created_at desc, id desc). The first page passes both cursor arguments as NULL. The next
-- page passes the last row's created_at and id unchanged. post_points stamps created_at
-- after taking the member's balance lock (clock_timestamp), so a member's entries are
-- stamped in commit order: entries that arrive between page fetches sort before the cursor
-- and never shift, repeat or skip rows on later pages.
-- p_limit must be between 1 and 50 (default 20); a cursor with only one part set, or a
-- limit outside that range, raises 22023. Served by idx_points_ledger_user_id_created_at_id.
--
-- Each row carries a stable copy key (label_key = 'points.history.<source_type>'), the
-- store name, the reward and redemption for reward_redeem rows, and the reversal links:
-- reversal_of on a reversal row, reversed_by on the entry a reversal cancelled.
-- Offer, order and receipt summaries are not returned yet: offers and receipts have no
-- tables, and the ledger has no link to orders. OFFR, DATA-06 and DATA-07 add them by
-- replacing this function.
-- source_id, reason, metadata and created_by are never returned.
--
-- SECURITY DEFINER so a reward's name still shows after the reward is archived (members
-- cannot read archived rewards). It returns only the caller's own rows: the filter on
-- auth.uid() is the access check, for staff too. Not authenticated -> 42501. Only
-- authenticated may call it.
--
-- Forward-only: no existing migration is edited.

create or replace function public.list_my_points_history(
  p_cursor_created_at timestamp with time zone default null,
  p_cursor_id uuid default null,
  p_limit integer default 20
)
returns table (
  id uuid,
  created_at timestamp with time zone,
  delta integer,
  source_type public.points_source_type,
  label_key text,
  location_id uuid,
  location_name text,
  reward_id uuid,
  reward_name text,
  redemption_id uuid,
  reversal_of uuid,
  reversed_by uuid
)
language plpgsql
stable
security definer
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;
  if p_limit is null or p_limit < 1 or p_limit > 50 then
    raise exception 'list_my_points_history: limit must be between 1 and 50' using errcode = '22023';
  end if;
  if (p_cursor_created_at is null) <> (p_cursor_id is null) then
    raise exception 'list_my_points_history: cursor needs both created_at and id' using errcode = '22023';
  end if;

  return query
  select
    l.id,
    l.created_at,
    l.delta,
    l.source_type,
    'points.history.' || l.source_type::text,
    l.location_id,
    loc.name,
    rr.reward_id,
    rw.name,
    rr.id,
    l.reversal_of,
    rev.id
  from public.points_ledger l
  left join public.locations loc on loc.id = l.location_id
  left join lateral (
    select r.id, r.reward_id
    from public.reward_redemptions r
    where r.ledger_entry_id = l.id
    order by r.created_at, r.id
    limit 1
  ) rr on true
  left join public.rewards rw on rw.id = rr.reward_id
  left join public.points_ledger rev on rev.reversal_of = l.id
  where l.user_id = v_uid
    and (p_cursor_created_at is null or (l.created_at, l.id) < (p_cursor_created_at, p_cursor_id))
  order by l.created_at desc, l.id desc
  limit p_limit;
end
$$;

comment on function public.list_my_points_history(timestamp with time zone, uuid, integer) is
  'LOY-02: the caller''s points history, newest first, keyset-paginated on (created_at, id). Limit 1-50 (default 20). Returns label_key, store, reward and reversal links; never source_id, reason, metadata or created_by.';

revoke execute on function public.list_my_points_history(timestamp with time zone, uuid, integer)
  from public, anon, service_role;
grant execute on function public.list_my_points_history(timestamp with time zone, uuid, integer)
  to authenticated;
