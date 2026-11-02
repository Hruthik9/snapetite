#!/usr/bin/env bash
# Applies the Supabase stub + all migrations to a scratch database and runs SQL tests.
# Requires a reachable Postgres 15+ superuser connection in TEST_DATABASE_ADMIN_URL
# (default postgres://postgres:postgres@localhost:5432/postgres).
set -euo pipefail
ADMIN_URL="${TEST_DATABASE_ADMIN_URL:-postgres://postgres:postgres@localhost:5432/postgres}"
DB="nutrition_test_$$"
psql "$ADMIN_URL" -qc "create database $DB" >/dev/null
trap 'psql "$ADMIN_URL" -qc "drop database if exists $DB" >/dev/null' EXIT
URL="${ADMIN_URL%/*}/$DB"
run() { psql "$URL" -v ON_ERROR_STOP=1 -q -f "$1" >/dev/null; }
run supabase/tests/00_local_supabase_stub.sql
for f in supabase/migrations/*.sql; do
  sed 's/--> statement-breakpoint//' "$f" | psql "$URL" -v ON_ERROR_STOP=1 -q >/dev/null
done
run supabase/tests/01_local_grants.sql
for t in supabase/tests/*.test.sql; do
  echo "▶ $t"
  psql "$URL" -v ON_ERROR_STOP=1 -q -t -f "$t"
done
