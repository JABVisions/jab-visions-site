#!/usr/bin/env bash
# Apply supabase/sql/anderzone.sql to a throwaway local Postgres database with
# Supabase's roles and auth.uid() stubbed, then run supabase/tests/anderzone.test.sql.
#
#   scripts/anderzone-sql-check.sh            # uses `sudo -u postgres psql`
#   PSQL="psql -h localhost -U postgres" scripts/anderzone-sql-check.sh
#
# It drops and recreates a database named anderzone_check and nothing else.
set -euo pipefail
cd "$(dirname "$0")/.."
PSQL=${PSQL:-sudo -u postgres psql}
DB=anderzone_check

$PSQL -v ON_ERROR_STOP=1 -q -d postgres <<SQL
set client_min_messages = warning;
drop database if exists $DB;
create database $DB;
do \$\$ begin
  if not exists (select from pg_roles where rolname = 'anon') then create role anon nologin; end if;
  if not exists (select from pg_roles where rolname = 'authenticated') then create role authenticated nologin; end if;
end \$\$;
SQL

$PSQL -v ON_ERROR_STOP=1 -q -d "$DB" <<'SQL'
set client_min_messages = warning;
create schema auth;
create table auth.users (id uuid primary key);
create function auth.uid() returns uuid language sql stable
  as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
grant usage on schema auth, public to anon, authenticated;
grant execute on function auth.uid() to anon, authenticated;
insert into auth.users values
  ('00000000-0000-0000-0000-00000000000a'),
  ('00000000-0000-0000-0000-00000000000b');
SQL

# Twice: the file must be safe to re-run.
$PSQL -v ON_ERROR_STOP=1 -q -d "$DB" -c "set client_min_messages = warning" -f supabase/sql/anderzone.sql
$PSQL -v ON_ERROR_STOP=1 -q -d "$DB" -c "set client_min_messages = warning" -f supabase/sql/anderzone.sql
$PSQL -v ON_ERROR_STOP=1 -q -d "$DB" -f supabase/tests/anderzone.test.sql
$PSQL -q -d postgres -c "drop database $DB" >/dev/null
