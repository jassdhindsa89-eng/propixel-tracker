#!/usr/bin/env bash
# Runs the database tests against a throwaway local Postgres.
# Usage: npm run test:db        (needs Postgres 15+ binaries on PATH or PG_BIN set)
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
PG_BIN="${PG_BIN:-$(dirname "$(command -v initdb || ls /usr/lib/postgresql/*/bin/initdb | tail -1)")}"
WORK="$(mktemp -d)"
PORT="${PGTEST_PORT:-54329}"

cleanup() { "$PG_BIN/pg_ctl" -D "$WORK/data" -m immediate stop >/dev/null 2>&1 || true; rm -rf "$WORK"; }
trap cleanup EXIT

if [ "$(id -u)" = "0" ]; then
  echo "Run this as a normal user (Postgres refuses to start as root)." >&2
  exit 1
fi

"$PG_BIN/initdb" -D "$WORK/data" -U postgres --auth=trust >/dev/null
"$PG_BIN/pg_ctl" -D "$WORK/data" -o "-p $PORT -k $WORK -c listen_addresses=''" -l "$WORK/log" -w start >/dev/null

PSQL=("$PG_BIN/psql" -h "$WORK" -p "$PORT" -U postgres -d postgres -v ON_ERROR_STOP=1 -q -t)
"${PSQL[@]}" -f "$ROOT/tests/db/supabase-shim.sql"
for f in "$ROOT"/supabase/migrations/*.sql; do
  # Rows that must already be there when a migration runs, as in production.
  before="$ROOT/tests/db/before/$(basename "$f")"
  if [ -f "$before" ]; then "${PSQL[@]}" -f "$before"; fi
  "${PSQL[@]}" -f "$f"
done
"${PSQL[@]}" -f "$ROOT/tests/db/isolation.sql"
"${PSQL[@]}" -f "$ROOT/tests/db/admin.sql"
"${PSQL[@]}" -f "$ROOT/tests/db/two-step.sql"

# The two-step undo brings back the previous checks, and the migration can be
# applied again afterwards. It comes before the admin dashboard undo, as in
# docs/two-step-session-checks.md.
TWO_STEP="$ROOT/supabase/migrations/20261226000000_two_step_session_checks.sql"
"${PSQL[@]}" -f "$ROOT/docs/two-step-session-checks-undo.sql"
"${PSQL[@]}" -v phase=undone -f "$ROOT/tests/db/two-step-undo.sql"
"${PSQL[@]}" -f "$TWO_STEP"
"${PSQL[@]}" -v phase=reapplied -f "$ROOT/tests/db/two-step-undo.sql"
"${PSQL[@]}" -f "$ROOT/docs/two-step-session-checks-undo.sql"

# The undo script runs with an admin still in the list, takes everything out,
# and the migration can be applied again afterwards.
"${PSQL[@]}" -f "$ROOT/docs/admin-dashboard-undo.sql"
"${PSQL[@]}" -f "$ROOT/tests/db/admin-undo.sql"
"${PSQL[@]}" -f "$ROOT/supabase/migrations/20261225000000_admin_dashboard.sql"
"${PSQL[@]}" -f "$TWO_STEP"
echo "ALL UNDO TESTS PASSED"
