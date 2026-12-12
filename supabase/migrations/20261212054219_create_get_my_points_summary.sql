-- LOY-02: the signed-in member's points summary.
-- One concern: the public.get_my_points_summary function.
--
-- Returns exactly one row for the caller (auth.uid()), for the Home points card and the
-- Rewards screen:
--   * balance, lifetime_earned, lifetime_redeemed, last_activity_at: from point_balances, or
--     zeros and NULL when the member has never posted (no balance row yet).
--   * next reward: the cheapest live reward that costs more than the balance (ties broken by
--     sort_order, then id), with points_to_next_reward = its cost - balance. NULL when the
--     balance covers every live reward.
--   * eligible_rewards_count: live rewards that cost no more than the balance.
--   * points_expiring / points_expiring_at: only when the loyalty settings in effect now use
--     the 'inactivity' expiry policy with inactivity_months set, and the member has points
--     and a last activity. Then the whole balance expires at last_activity_at plus
--     inactivity_months. NULL otherwise. The months come from loyalty_settings (LOY-06
--     decides the values); nothing is hard-coded here. The date can be in the past when the
--     window has ended but no expiry has been posted yet (expiry jobs are LOY-10/12).
-- A live reward is active, not archived, inside its starts_at/ends_at window and not out of
-- stock (stock NULL or > 0). The filter is explicit, so staff (who can read every reward)
-- get the same answer as a customer.
--
-- SECURITY INVOKER: the caller reads only their own balance row (RLS), the rewards and the
-- settings they may already read. Not authenticated -> 42501. Only authenticated may call it.
--
-- Forward-only: no existing migration is edited.

create or replace function public.get_my_points_summary()
returns table (
  balance integer,
  lifetime_earned integer,
  lifetime_redeemed integer,
  last_activity_at timestamp with time zone,
  next_reward_id uuid,
  next_reward_name text,
  next_reward_point_cost integer,
  points_to_next_reward integer,
  eligible_rewards_count integer,
  points_expiring integer,
  points_expiring_at timestamp with time zone
)
language plpgsql
stable
security invoker
set search_path = ''
as $$
#variable_conflict use_column
declare
  v_uid uuid := auth.uid();
begin
  if v_uid is null then
    raise exception 'Not authenticated' using errcode = '42501';
  end if;

  return query
  with bal as (
    select
      coalesce(b.balance, 0) as balance,
      coalesce(b.lifetime_earned, 0) as lifetime_earned,
      coalesce(b.lifetime_redeemed, 0) as lifetime_redeemed,
      b.last_activity_at as last_activity_at
    from (select v_uid as uid) u
    left join public.point_balances b on b.user_id = u.uid
  ),
  live as (
    select r.id, r.name, r.point_cost, r.sort_order
    from public.rewards r
    where r.is_active
      and r.archived_at is null
      and (r.starts_at is null or r.starts_at <= now())
      and (r.ends_at is null or r.ends_at > now())
      and (r.stock is null or r.stock > 0)
  ),
  nxt as (
    select lv.id, lv.name, lv.point_cost
    from live lv, bal bl
    where lv.point_cost > bl.balance
    order by lv.point_cost, lv.sort_order, lv.id
    limit 1
  ),
  st as (
    select s.expiry_policy, s.inactivity_months
    from public.current_loyalty_settings(now()) s
  ),
  expiring as (
    select bl.last_activity_at + make_interval(months => st.inactivity_months) as expires_at
    from bal bl, st
    where st.expiry_policy = 'inactivity'
      and st.inactivity_months is not null
      and bl.balance > 0
      and bl.last_activity_at is not null
  )
  select
    bl.balance,
    bl.lifetime_earned,
    bl.lifetime_redeemed,
    bl.last_activity_at,
    nx.id,
    nx.name,
    nx.point_cost,
    nx.point_cost - bl.balance,
    (select count(*)::integer from live lv where lv.point_cost <= bl.balance),
    case when ex.expires_at is not null then bl.balance end,
    ex.expires_at
  from bal bl
  left join nxt nx on true
  left join expiring ex on true;
end
$$;

comment on function public.get_my_points_summary() is
  'LOY-02: the caller''s balance, lifetime counters, next reward and points needed, eligible reward count and points expiring (only under an inactivity expiry policy). One row; zeros when the member has no balance row.';

revoke execute on function public.get_my_points_summary() from public, anon, service_role;
grant execute on function public.get_my_points_summary() to authenticated;
