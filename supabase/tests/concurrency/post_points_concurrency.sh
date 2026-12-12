#!/usr/bin/env bash
# LOY-01 AC2: parallel postings for one member leave the balance equal to the sum of the
# ledger deltas, and no spend overdraws it.
#
# pgTAP runs in one transaction, so it cannot post in parallel. This script opens one psql
# session per posting against the local stack and runs PARALLEL of them at a time.
# It commits real rows: a throwaway member is created and deleted at the end. Their ledger
# rows stay, anonymised (user_id NULL), because the ledger is append-only.
#
# Usage: pnpm db:test:concurrency   (needs the local stack: pnpm db:start)
set -euo pipefail

# Local stack only: it writes rows that can never be removed (the ledger is append-only).
DB_URL="${SISIG_LOCAL_DB_URL:-postgresql://postgres:postgres@127.0.0.1:54322/postgres}"
DB_HOST="${DB_URL#*@}"; DB_HOST="${DB_HOST%%[:/]*}"
case "$DB_HOST" in
  127.0.0.1|localhost) ;;
  *) echo "Refusing to run against a non-local database: $DB_URL" >&2; exit 1 ;;
esac
PARALLEL="${PARALLEL:-50}"
RUN="cc-$(date +%s)-$$"
WORK="$(mktemp -d)"

q() { psql "$DB_URL" -X -q -tA -v ON_ERROR_STOP=1 -c "$1"; }
fail() { echo "not ok - $*"; exit 1; }
pass() { echo "ok - $*"; }

USER_ID="$(q "select gen_random_uuid()")"
OTHER_ID="$(q "select gen_random_uuid()")"
cleanup() {
  q "delete from auth.users where id in ('$USER_ID', '$OTHER_ID')" >/dev/null 2>&1 || true
  rm -rf "$WORK"
}
trap cleanup EXIT

q "insert into auth.users (id, email) values ('$USER_ID', '$RUN@example.test'), ('$OTHER_ID', '$RUN-other@example.test')"

# One posting in its own session. Prints "ok <key> <ledger id>" or "err <key> <message>".
# The optional fourth argument posts for another member.
post() {
  local key="$1" delta="$2" source="$3" member="${4:-$USER_ID}" out
  if out=$(psql "$DB_URL" -X -q -tA -v ON_ERROR_STOP=1 -c \
    "select id from private.post_points(p_user_id => '$member', p_delta => $delta,
       p_source_type => '$source', p_source_id => null, p_idempotency_key => '$RUN-$key')" 2>&1); then
    echo "ok $key $out"
  else
    echo "err $key $(echo "$out" | head -1)"
  fi
}
export -f post
export DB_URL USER_ID RUN

run_parallel() { xargs -P "$PARALLEL" -L 1 bash -c 'post "$@"' _; }

balance() { q "select coalesce((select balance from public.point_balances where user_id = '$USER_ID'), 0)"; }
ledger_sum() { q "select coalesce(sum(delta), 0) from public.points_ledger where user_id = '$USER_ID'"; }
ledger_rows() { q "select count(*) from public.points_ledger where user_id = '$USER_ID'"; }

check_invariant() {
  local b s
  b="$(balance)"; s="$(ledger_sum)"
  [ "$b" = "$s" ] || fail "$1: balance $b differs from ledger sum $s"
  pass "$1: balance $b equals the ledger sum"
}

# Phase 1: 50 parallel earns for a member with no balance row yet (first-use race):
# 45 distinct keys of +10, with keys 1-5 each sent twice side by side (replays in flight).
{ for i in $(seq 1 45); do
    echo "p1-$i 10 offer_bonus"
    if [ "$i" -le 5 ]; then echo "p1-$i 10 offer_bonus"; fi
  done; } | run_parallel > "$WORK/p1"
[ "$(grep -c '^ok ' "$WORK/p1")" = 50 ] || { cat "$WORK/p1"; fail "phase 1: every earn and replay succeeds"; }
pass "phase 1: 50 parallel postings succeed"
[ "$(grep '^ok ' "$WORK/p1" | awk '{print $3}' | sort -u | wc -l | tr -d ' ')" = 45 ] \
  || fail "phase 1: replays return the original rows"
pass "phase 1: replays return the original rows (45 distinct ids)"
[ "$(ledger_rows)" = 45 ] || fail "phase 1: 45 ledger rows"
[ "$(balance)" = 450 ] || fail "phase 1: balance is 450, got $(balance)"
pass "phase 1: 45 ledger rows and a balance of 450"
check_invariant "phase 1"

# Phase 2: 20 parallel spends of 10.
for i in $(seq 1 20); do echo "p2-$i -10 reward_redeem"; done | run_parallel > "$WORK/p2"
[ "$(grep -c '^ok ' "$WORK/p2")" = 20 ] || { cat "$WORK/p2"; fail "phase 2: every spend succeeds"; }
[ "$(balance)" = 250 ] || fail "phase 2: balance is 250, got $(balance)"
pass "phase 2: 20 parallel spends leave 250"
check_invariant "phase 2"

# Phase 3: 30 parallel spends of 10 against 250: exactly 25 succeed, 5 are refused.
for i in $(seq 1 30); do echo "p3-$i -10 reward_redeem"; done | run_parallel > "$WORK/p3"
[ "$(grep -c '^ok ' "$WORK/p3")" = 25 ] || { cat "$WORK/p3"; fail "phase 3: exactly 25 spends succeed"; }
[ "$(grep -c 'INSUFFICIENT_POINTS' "$WORK/p3")" = 5 ] || { cat "$WORK/p3"; fail "phase 3: 5 spends raise INSUFFICIENT_POINTS"; }
[ "$(balance)" = 0 ] || fail "phase 3: balance is 0, got $(balance)"
pass "phase 3: 25 spends succeed, 5 raise INSUFFICIENT_POINTS, balance 0"
check_invariant "phase 3"

# Phase 4: two members post the same 10 keys at the same time. For each key exactly one
# posting wins and the other gets IDEMPOTENCY_CONFLICT, never a raw unique violation.
{ for i in $(seq 1 10); do
    echo "p4-$i 10 offer_bonus $USER_ID"
    echo "p4-$i 10 offer_bonus $OTHER_ID"
  done; } | run_parallel > "$WORK/p4"
[ "$(grep -c '^ok ' "$WORK/p4")" = 10 ] || { cat "$WORK/p4"; fail "phase 4: one posting per key wins"; }
[ "$(grep -c 'IDEMPOTENCY_CONFLICT' "$WORK/p4")" = 10 ] || { cat "$WORK/p4"; fail "phase 4: the other raises IDEMPOTENCY_CONFLICT"; }
[ "$(grep '^ok ' "$WORK/p4" | awk '{print $2}' | sort -u | wc -l | tr -d ' ')" = 10 ] \
  || fail "phase 4: every key has exactly one winner"
pass "phase 4: a key raced by two members has one winner and one IDEMPOTENCY_CONFLICT"
check_invariant "phase 4"
b="$(q "select coalesce((select balance from public.point_balances where user_id = '$OTHER_ID'), 0)")"
s="$(q "select coalesce(sum(delta), 0) from public.points_ledger where user_id = '$OTHER_ID'")"
[ "$b" = "$s" ] || fail "phase 4: other member's balance $b differs from ledger sum $s"
pass "phase 4: other member's balance $b equals the ledger sum"

echo "All post_points concurrency checks passed"
