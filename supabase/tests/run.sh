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

$PSQL -U "$DB_USER" -d "$DB_NAME" -f security_tests.sql
