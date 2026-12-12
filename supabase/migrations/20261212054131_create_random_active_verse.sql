-- DATA-10: random verse for the loading screen.
-- One concern: public.random_active_verse().
--
-- Picks one active verse at random, weighted by verses.weight: each row draws
-- -ln(1 - random()) / weight (an exponential variable with rate = weight) and the smallest
-- draw wins, which picks each row with probability weight / sum(weights). random() is in
-- [0, 1), so ln never sees 0. The is_active filter is explicit so admins (who can read
-- inactive rows through RLS) also only get active verses. Returns a row of NULLs when no
-- verse is active (check id is null). Security invoker: RLS applies.
--
-- Forward-only: no existing migration is edited.

create or replace function public.random_active_verse()
returns public.verses
language sql
volatile
set search_path = ''
as $$
  select v.*
  from public.verses v
  where v.is_active
  order by -ln(1.0 - random()) / v.weight
  limit 1
$$;

comment on function public.random_active_verse() is
  'DATA-10: one active verse, picked at random weighted by weight. Row of NULLs when none is active.';

revoke execute on function public.random_active_verse() from public;
grant execute on function public.random_active_verse() to anon, authenticated, service_role;
