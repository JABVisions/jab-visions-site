-- Behaviour test for supabase/sql/anderzone.sql.
--
-- Runs against a scratch Postgres database (never a real project). It needs
-- Supabase's `anon` and `authenticated` roles, an `auth.users` table and an
-- `auth.uid()` that reads the request.jwt.claim.sub setting, then
-- anderzone.sql applied. See the header of scripts/anderzone-sql-check.sh.
--
-- Every statement runs as the `authenticated` role, the way PostgREST would.
-- The script stops at the first failed expectation.

\set ON_ERROR_STOP on
\set QUIET on
\pset tuples_only on
\o /dev/null

create schema if not exists az_check;
grant usage on schema az_check to anon, authenticated;

create or replace function az_check.expect(ok boolean, label text) returns void language plpgsql as $$
begin
  if ok is not true then raise exception 'FAILED: %', label; end if;
end $$;

-- Runs a statement that must be refused; fails if it succeeds.
create or replace function az_check.expect_refused(statement text, label text) returns void language plpgsql as $$
begin
  begin
    execute statement;
  exception when others then
    return;
  end;
  raise exception 'FAILED (was allowed): %', label;
end $$;

set role authenticated;
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);

-- Players: own row only -------------------------------------------------------
insert into public.anderzone_players (user_id, appearance, updated_at)
values (auth.uid(), '{"hair":"mohawk"}', now())
on conflict (user_id) do update
  set user_id = excluded.user_id, appearance = excluded.appearance, updated_at = excluded.updated_at;
insert into public.anderzone_players (user_id, progress, updated_at)
values (auth.uid(), '{"done":["meet_guide"]}', now())
on conflict (user_id) do update
  set user_id = excluded.user_id, progress = excluded.progress, updated_at = excluded.updated_at;
select az_check.expect(
  (select appearance ->> 'hair' = 'mohawk' and progress -> 'done' ->> 0 = 'meet_guide' from public.anderzone_players),
  'a player can upsert their own appearance and progress without losing either');
select az_check.expect_refused(
  $$insert into public.anderzone_players (user_id) values ('00000000-0000-0000-0000-00000000000b')$$,
  'a player cannot create a row for someone else');
select az_check.expect_refused(
  $$update public.anderzone_players set user_id = '00000000-0000-0000-0000-00000000000b'$$,
  'a player cannot hand their row to someone else');
select az_check.expect_refused(
  format($$update public.anderzone_players set appearance = %L$$, jsonb_build_object('x', repeat('a', 3000))),
  'oversized appearance is refused');

-- Pods: only through the functions -------------------------------------------
select az_check.expect((public.anderzone_claim_pod() ->> 'version')::int = 0, 'a new pod is claimed at version 0');
select az_check.expect_refused(
  $$insert into public.anderzone_pods (owner_id) values (auth.uid())$$, 'pods cannot be inserted directly');
select az_check.expect_refused(
  $$update public.anderzone_pods set items = '[{"id":"x"}]'$$, 'pod items cannot be updated directly');
select az_check.expect_refused($$delete from public.anderzone_pods$$, 'pods cannot be deleted directly');

select az_check.expect(
  public.anderzone_save_pod_layout(0, '[
    {"id":"starter-bed","furnitureId":"bed","x":6,"y":0,"rot":0},
    {"id":"starter-terminal","furnitureId":"terminal","x":3,"y":0,"rot":0},
    {"id":"starter-lamp","furnitureId":"glow_lamp","x":7,"y":3,"rot":0},
    {"id":"starter-storage","furnitureId":"storage","x":1,"y":0,"rot":0}
  ]') = '{"ok":true,"version":1}'::jsonb,
  'the starter layout saves and becomes version 1');

select az_check.expect(
  public.anderzone_save_pod_layout(1, '[
    {"id":"rug","furnitureId":"rug","x":0,"y":2,"rot":0},
    {"id":"plant","furnitureId":"plant","x":2,"y":2,"rot":0,"owner":"someone-else","extra":true},
    {"id":"couch","furnitureId":"couch","x":7,"y":6,"rot":1}
  ]') = '{"ok":true,"version":2}'::jsonb,
  'a rug across the doorway, furniture on a rug and a turned couch against the wall are all valid');
select az_check.expect(
  (select items -> 1 = '{"id":"plant","furnitureId":"plant","x":2,"y":2,"rot":0}'::jsonb from public.anderzone_pods),
  'unknown fields sent by the client are not stored');

select az_check.expect(
  (public.anderzone_save_pod_layout(1, '[]') ->> 'reason') = 'conflict'
    and (public.anderzone_save_pod_layout(1, '[]') ->> 'version')::int = 2
    and jsonb_array_length(public.anderzone_save_pod_layout(1, '[]') -> 'items') = 3,
  'a save from a stale version is refused and returns the current pod');
select az_check.expect((select layout_version = 2 and jsonb_array_length(items) = 3 from public.anderzone_pods),
  'a refused save changes nothing');

select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, '{"a":1}')$$, 'items must be a list');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, '["x"]')$$, 'items must be objects');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, '[{"id":"a","furnitureId":"golden_throne","x":0,"y":0,"rot":0}]')$$, 'furniture not in the catalog is refused');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, '[{"id":"a","furnitureId":"plant","x":"1","y":0,"rot":0}]')$$, 'coordinates must be numbers');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, '[{"id":"a","furnitureId":"plant","x":1.5,"y":0,"rot":0}]')$$, 'coordinates must be whole cells');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, '[{"id":"a","furnitureId":"plant","x":8,"y":0,"rot":0}]')$$, 'x past the wall is refused');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, '[{"id":"a","furnitureId":"plant","x":0,"y":-1,"rot":0}]')$$, 'negative cells are refused');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, '[{"id":"a","furnitureId":"plant","x":1e30,"y":0,"rot":0}]')$$, 'absurd coordinates are refused');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, '[{"id":"a","furnitureId":"plant","x":0,"y":0,"rot":4}]')$$, 'rotation must be 0-3');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, '[{"id":"a","furnitureId":"couch","x":7,"y":0,"rot":0}]')$$, 'a footprint poking through the wall is refused');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, '[{"id":"a","furnitureId":"bed","x":0,"y":7,"rot":0}]')$$, 'a deep footprint poking through the wall is refused');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, '[{"id":"a","furnitureId":"plant","x":0,"y":3,"rot":0}]')$$, 'solid furniture on the door cell is refused');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, '[{"id":"a","furnitureId":"bed","x":1,"y":2,"rot":0}]')$$, 'a footprint covering the door approach is refused');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, '[{"id":"a","furnitureId":"plant","x":4,"y":4,"rot":0},{"id":"b","furnitureId":"couch","x":3,"y":4,"rot":0}]')$$, 'overlapping furniture is refused');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, '[{"id":"a","furnitureId":"rug","x":4,"y":4,"rot":0},{"id":"b","furnitureId":"rug","x":5,"y":5,"rot":0}]')$$, 'overlapping rugs are refused');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, '[{"id":"a","furnitureId":"plant","x":4,"y":4,"rot":0},{"id":"a","furnitureId":"plant","x":5,"y":5,"rot":0}]')$$, 'repeated item ids are refused');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, '[{"id":"","furnitureId":"plant","x":4,"y":4,"rot":0}]')$$, 'empty item ids are refused');
select az_check.expect_refused(
  format($$select public.anderzone_save_pod_layout(2, %L)$$,
    (select jsonb_agg(jsonb_build_object('id', 'i' || n, 'furnitureId', 'rug', 'x', 0, 'y', 0, 'rot', 0)) from generate_series(1, 61) n)),
  'more than 60 items is refused');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(2, null)$$, 'null items are refused');
select az_check.expect((select layout_version = 2 and jsonb_array_length(items) = 3 from public.anderzone_pods),
  'every refused save left the pod exactly as it was');

-- Dooboos ----------------------------------------------------------------------
select az_check.expect_refused(
  $$insert into public.anderzone_dooboos (owner_id, name, variety, ears, pattern, bond) values (auth.uid(), 'Cheat', 'emberboo', 'bat', 'plain', 9999)$$,
  'Dooboos cannot be inserted directly');
select az_check.expect_refused($$select public.anderzone_care_dooboo()$$, 'caring needs a Dooboo');
select az_check.expect_refused($$select public.anderzone_adopt_dooboo('Rex', 'dragon', 'bat', 'plain')$$, 'unknown varieties are refused');
select az_check.expect_refused($$select public.anderzone_adopt_dooboo('Rex', 'emberboo', 'horns', 'plain')$$, 'unknown ears are refused');
select az_check.expect_refused($$select public.anderzone_adopt_dooboo('   ', 'emberboo', 'bat', 'plain')$$, 'blank names are refused');
select az_check.expect_refused($$select public.anderzone_adopt_dooboo('<img src=x>', 'emberboo', 'bat', 'plain')$$, 'markup in names is refused');
select az_check.expect_refused($$select public.anderzone_adopt_dooboo('Fifteen letters', 'emberboo', 'bat', 'plain')$$, 'names over 14 characters are refused');

select az_check.expect(
  (select d.name = 'Biscuit' and d.bond = 0 and d.owner_id = auth.uid() and d.last_cared_at is null
   from public.anderzone_adopt_dooboo('  Biscuit ', 'emberboo', 'tuft', 'socks') d),
  'adoption creates a Dooboo owned by the caller with a trimmed name');
select az_check.expect_refused($$select public.anderzone_adopt_dooboo('Second', 'mossboo', 'bat', 'plain')$$, 'one Dooboo per player');
select az_check.expect_refused($$update public.anderzone_dooboos set bond = 9999$$, 'bond cannot be edited directly');
select az_check.expect_refused($$delete from public.anderzone_dooboos$$, 'Dooboos cannot be deleted directly');

select az_check.expect((select d.bond = 1 and d.last_cared_at is not null from public.anderzone_care_dooboo() d), 'caring raises bond');
select az_check.expect((select d.bond = 1 from public.anderzone_care_dooboo() d), 'caring again inside five minutes does not raise bond');

-- A second player sees none of it ---------------------------------------------
select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000b', false);
select az_check.expect((select count(*) = 0 from public.anderzone_players), 'another player cannot read my player row');
select az_check.expect((select count(*) = 0 from public.anderzone_pods), 'another player cannot read my pod');
select az_check.expect((select count(*) = 0 from public.anderzone_dooboos), 'another player cannot read my Dooboo');
update public.anderzone_players set appearance = '{"hair":"none"}';
select az_check.expect((public.anderzone_claim_pod() ->> 'version')::int = 0, 'another player claims their own empty pod');
select az_check.expect(
  (select d.name = 'Second' from public.anderzone_adopt_dooboo('Second', 'mossboo', 'bat', 'plain') d),
  'another player can adopt their own Dooboo');
select az_check.expect((select count(*) = 18 from public.anderzone_furniture), 'the furniture catalog is readable');
select az_check.expect_refused($$insert into public.anderzone_furniture values ('golden_throne', 'Throne', 1, 1, 'object')$$, 'players cannot add to the catalog');

select set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-00000000000a', false);
select az_check.expect((select appearance ->> 'hair' = 'mohawk' from public.anderzone_players), 'the other player''s update did not touch my row');
select az_check.expect((select count(*) = 1 and bool_and(name = 'Biscuit') from public.anderzone_dooboos), 'I still see only my own Dooboo');

-- Signed-out callers -----------------------------------------------------------
select set_config('request.jwt.claim.sub', '', false);
select az_check.expect_refused($$select public.anderzone_claim_pod()$$, 'claiming a pod needs a session');
select az_check.expect_refused($$select public.anderzone_save_pod_layout(0, '[]')$$, 'saving a pod needs a session');
select az_check.expect_refused($$select public.anderzone_adopt_dooboo('Rex', 'emberboo', 'bat', 'plain')$$, 'adopting needs a session');

reset role;
set role anon;
select az_check.expect_refused($$select public.anderzone_claim_pod()$$, 'anon cannot call pod functions');
select az_check.expect_refused($$select public.anderzone_adopt_dooboo('Rex', 'emberboo', 'bat', 'plain')$$, 'anon cannot adopt');
select az_check.expect_refused($$select * from public.anderzone_players$$, 'anon cannot read players');
select az_check.expect_refused($$select * from public.anderzone_pods$$, 'anon cannot read pods');
select az_check.expect_refused($$select * from public.anderzone_dooboos$$, 'anon cannot read Dooboos');
reset role;

\echo anderzone.sql behaviour test passed
