#!/usr/bin/env bash
# Runs the RLS/privilege security test suite against a throwaway local
# PostgreSQL database (vanilla Postgres + the Supabase emulation in setup.sql).
# Usage: supabase/tests/run.sh   (env: TEST_DB_NAME, TEST_DB_USER)
set -euo pipefail

cd "$(dirname "$0")"

DB_NAME="${TEST_DB_NAME:-fm_security_test}"
DB_USER="${TEST_DB_USER:-postgres}"

PSQL="psql -v ON_ERROR_STOP=1 -q"

cleanup() {
  $PSQL -U "$DB_USER" -d postgres -c "drop database if exists \"$DB_NAME\";" >/dev/null
}
trap cleanup EXIT

cleanup
$PSQL -U "$DB_USER" -d postgres -c "create database \"$DB_NAME\";" >/dev/null

$PSQL -U "$DB_USER" -d "$DB_NAME" -f setup.sql
$PSQL -U "$DB_USER" -d "$DB_NAME" -f ../migrations/0001_core_schema.sql
$PSQL -U "$DB_USER" -d "$DB_NAME" -f ../migrations/0002_rls_policies.sql
$PSQL -U "$DB_USER" -d "$DB_NAME" -f ../migrations/0003_security_hardening.sql
$PSQL -U "$DB_USER" -d "$DB_NAME" -f ../migrations/0004_schema_completion.sql
$PSQL -U "$DB_USER" -d "$DB_NAME" -f ../migrations/0005_auth_and_profiles.sql
$PSQL -U "$DB_USER" -d "$DB_NAME" -f ../migrations/0006_gig_marketplace.sql
$PSQL -U "$DB_USER" -d "$DB_NAME" -f ../migrations/0007_saved_gig_atomicity.sql
$PSQL -U "$DB_USER" -d "$DB_NAME" -f ../migrations/0008_taxonomy_seed.sql
$PSQL -U "$DB_USER" -d "$DB_NAME" -f ../migrations/0009_project_marketplace.sql
$PSQL -U "$DB_USER" -d "$DB_NAME" -f ../migrations/0010_orders_messaging.sql
$PSQL -U "$DB_USER" -d "$DB_NAME" -f ../migrations/0011_reviews_trust.sql
$PSQL -U "$DB_USER" -d "$DB_NAME" -f ../migrations/0012_admin_analytics.sql
$PSQL -U "$DB_USER" -d "$DB_NAME" -f ../migrations/0013_rls_authorization_hardening.sql
$PSQL -U "$DB_USER" -d "$DB_NAME" -f ../migrations/0014_authorization_edge_hardening.sql

# ───────────────────────── 0011 EXECUTE-grant check ─────────────────────────
$PSQL -U "$DB_USER" -d "$DB_NAME" -q -t -A -c \
  "select has_function_privilege('anon', 'public.create_review(uuid,uuid,integer,text)', 'execute') \
    or has_function_privilege('authenticated', 'public.open_dispute(uuid,uuid,text)', 'execute') \
    or has_function_privilege('authenticated', 'public.create_report(uuid,text,uuid,text,text)', 'execute') \
    or has_function_privilege('authenticated', 'public.moderate_report(uuid,uuid,text)', 'execute') \
    or has_function_privilege('authenticated', 'public.resolve_dispute(uuid,uuid,text,text)', 'execute') \
    or has_function_privilege('authenticated', 'public.remove_review(uuid,uuid,text)', 'execute');" \
  | grep -qx f || { echo 'FAIL: 0011 RPCs must not be executable by anon/authenticated' >&2; exit 1; }
echo 'P11: 0011 EXECUTE grants restricted to service_role — ok'

# ───────────────────────── 0012 EXECUTE-grant check ─────────────────────────
$PSQL -U "$DB_USER" -d "$DB_NAME" -q -t -A -c \
  "select has_function_privilege('anon', 'public.admin_update_user(uuid,uuid,text,text,boolean)', 'execute') \
    or has_function_privilege('authenticated', 'public.admin_update_user(uuid,uuid,text,text,boolean)', 'execute') \
    or has_function_privilege('authenticated', 'public.admin_metrics(uuid)', 'execute');" \
  | grep -qx f || { echo 'FAIL: 0012 RPCs must not be executable by anon/authenticated' >&2; exit 1; }
echo 'P12: 0012 EXECUTE grants restricted to service_role — ok'

# ───────────────────────── 0010 EXECUTE-grant check ─────────────────────────
# The orders/messaging RPCs must not be callable by anon/authenticated; only
# service_role holds EXECUTE (migration 0010 contract).
$PSQL -U "$DB_USER" -d "$DB_NAME" -q -t -A -c \
  "select has_function_privilege('anon', 'public.create_order(uuid,uuid,uuid)', 'execute') \
    or has_function_privilege('authenticated', 'public.transition_order(uuid,uuid,text,timestamptz)', 'execute') \
    or has_function_privilege('authenticated', 'public.send_message(uuid,uuid,text)', 'execute');" \
  | grep -qx f || { echo 'FAIL: 0010 RPCs must not be executable by anon/authenticated' >&2; exit 1; }
echo 'P10: 0010 EXECUTE grants restricted to service_role — ok'

$PSQL -U "$DB_USER" -d "$DB_NAME" -f security_tests.sql

# ───────────────────────── P7 concurrency check ─────────────────────────
# A save_gig call blocked behind an in-flight gig status change (FOR UPDATE
# holder) must re-check the committed status and refuse to save a gig that
# became inactive. Proves the FOR SHARE serialization in save_gig().
$PSQL -U "$DB_USER" -d "$DB_NAME" -q -c \
  "delete from public.saved_gigs where user_id = '11111111-1111-1111-1111-111111111111';"
$PSQL -U "$DB_USER" -d "$DB_NAME" -q -c \
  "begin;
   select status from public.gigs where id = 'aaaaaaaa-0000-0000-0000-000000000001' for update;
   select pg_sleep(2);
   update public.gigs set status = 'paused' where id = 'aaaaaaaa-0000-0000-0000-000000000001';
   commit;" >/dev/null 2>&1 &
HOLDER_PID=$!
sleep 0.5
if $PSQL -U "$DB_USER" -d "$DB_NAME" -v ON_ERROR_STOP=1 -q -c \
  "select public.save_gig('11111111-1111-1111-1111-111111111111', 'aaaaaaaa-0000-0000-0000-000000000001');" >/dev/null 2>&1; then
  echo "FAIL: save_gig succeeded while the gig was concurrently paused"
  exit 1
fi
wait "$HOLDER_PID"
SAVED_COUNT=$($PSQL -U "$DB_USER" -d "$DB_NAME" -Atc \
  "select count(*) from public.saved_gigs where user_id = '11111111-1111-1111-1111-111111111111' and gig_id = 'aaaaaaaa-0000-0000-0000-000000000001';")
if [ "$SAVED_COUNT" != "0" ]; then
  echo "FAIL: save_gig inserted a row for a gig paused by a concurrent transaction"
  exit 1
fi
echo "P7 concurrency: save_gig blocked behind a concurrent pause did not save the gig"

# ───────────────────────── P12 concurrency check ─────────────────────────
# Concurrent admin demotions must serialize so the last active admin cannot be
# removed by two individually valid requests.
$PSQL -U "$DB_USER" -d "$DB_NAME" -q -c \
  "set role service_role;
   select public.admin_update_user(
     '44444444-4444-4444-4444-444444444444',
     '33333333-3333-3333-3333-333333333333',
     'admin', 'active', null
   );" >/dev/null
$PSQL -U "$DB_USER" -d "$DB_NAME" -q -c \
  "begin;
   set role service_role;
   select public.admin_update_user(
     '44444444-4444-4444-4444-444444444444',
     '33333333-3333-3333-3333-333333333333',
     null, 'suspended', null
   );
   select pg_sleep(2);
   commit;" >/dev/null 2>&1 &
ADMIN_HOLDER_PID=$!
sleep 0.5
if $PSQL -U "$DB_USER" -d "$DB_NAME" -q -c \
  "set role service_role;
   select public.admin_update_user(
     '33333333-3333-3333-3333-333333333333',
     '44444444-4444-4444-4444-444444444444',
     null, 'suspended', null
   );" >/dev/null 2>&1; then
  echo "FAIL: concurrent admin demotion removed both active admins"
  wait "$ADMIN_HOLDER_PID"
  exit 1
fi
wait "$ADMIN_HOLDER_PID"
ACTIVE_ADMIN_COUNT=$($PSQL -U "$DB_USER" -d "$DB_NAME" -Atc \
  "select count(*) from public.profiles where role = 'admin' and status = 'active';")
if [ "$ACTIVE_ADMIN_COUNT" != "1" ]; then
  echo "FAIL: expected one active admin after concurrent demotions, got $ACTIVE_ADMIN_COUNT"
  exit 1
fi
echo "P12 concurrency: competing admin demotions preserved an active admin"
