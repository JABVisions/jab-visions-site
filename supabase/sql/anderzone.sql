-- ANDERZONE pre-alpha — Ander avatars, Home Pods, Dooboos.
-- Run once in the Supabase SQL editor. Safe to re-run.
-- Until it is run, /anderzone still works and saves to the player's device.
--
-- Trust model:
--   * A player can read only their own rows.
--   * Appearance and tutorial progress are cosmetic and written directly, under RLS.
--   * Home Pod layouts and Dooboos are written only through the functions below,
--     which take the owner from auth.uid() and re-check every rule the client
--     applies. The client is never trusted about what it owns or where it fits.

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- Players
-- ---------------------------------------------------------------------------

create table if not exists public.anderzone_players (
  user_id uuid primary key references auth.users(id) on delete cascade,
  appearance jsonb not null default '{}'::jsonb,
  progress jsonb not null default '{"done":[]}'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint anderzone_players_appearance_shape
    check (jsonb_typeof(appearance) = 'object' and octet_length(appearance::text) <= 2000),
  constraint anderzone_players_progress_shape
    check (jsonb_typeof(progress) = 'object' and octet_length(progress::text) <= 2000)
);

alter table public.anderzone_players enable row level security;

drop policy if exists "anderzone players read own" on public.anderzone_players;
create policy "anderzone players read own"
  on public.anderzone_players
  for select
  to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "anderzone players insert own" on public.anderzone_players;
create policy "anderzone players insert own"
  on public.anderzone_players
  for insert
  to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "anderzone players update own" on public.anderzone_players;
create policy "anderzone players update own"
  on public.anderzone_players
  for update
  to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

revoke all on public.anderzone_players from anon, authenticated;
grant select, insert, update on public.anderzone_players to authenticated;

-- ---------------------------------------------------------------------------
-- Furniture catalog (must match lib/anderzone/furniture.ts; furniture.check.ts compares them)
-- ---------------------------------------------------------------------------

create table if not exists public.anderzone_furniture (
  id text primary key,
  name text not null,
  width integer not null check (width between 1 and 8),
  depth integer not null check (depth between 1 and 8),
  layer text not null check (layer in ('floor', 'object'))
);

alter table public.anderzone_furniture enable row level security;

drop policy if exists "anderzone furniture readable" on public.anderzone_furniture;
create policy "anderzone furniture readable"
  on public.anderzone_furniture
  for select
  to anon, authenticated
  using (true);

revoke all on public.anderzone_furniture from anon, authenticated;
grant select on public.anderzone_furniture to anon, authenticated;

-- anderzone-furniture-seed:start
insert into public.anderzone_furniture (id, name, width, depth, layer) values
  ('bed', 'Pod Bed', 1, 2, 'object'),
  ('couch', 'Cloud Couch', 2, 1, 'object'),
  ('armchair', 'Bubble Chair', 1, 1, 'object'),
  ('coffee_table', 'Coffee Table', 1, 1, 'object'),
  ('rug', 'Signal Rug', 2, 2, 'floor'),
  ('terminal', 'Drop Pad Station', 1, 1, 'object'),
  ('tv_stand', 'Wide Screen', 2, 1, 'object'),
  ('arcade_cabinet', 'Arcade Cabinet', 1, 1, 'object'),
  ('speaker', 'Tower Speaker', 1, 1, 'object'),
  ('holo_globe', 'Holo Globe', 1, 1, 'object'),
  ('glow_lamp', 'Glow Lamp', 1, 1, 'object'),
  ('plant', 'Leafy Plant', 1, 1, 'object'),
  ('bookshelf', 'Bookshelf', 2, 1, 'object'),
  ('storage', 'Storage Unit', 1, 1, 'object'),
  ('dooboo_bed', 'Dooboo Bed', 1, 1, 'object'),
  ('dooboo_bowl', 'Snack Bowl', 1, 1, 'object'),
  ('dooboo_toybox', 'Toy Box', 1, 1, 'object'),
  ('dooboo_tower', 'Climbing Tower', 1, 1, 'object')
on conflict (id) do update
  set name = excluded.name,
      width = excluded.width,
      depth = excluded.depth,
      layer = excluded.layer;
-- anderzone-furniture-seed:end

-- ---------------------------------------------------------------------------
-- Home Pods
-- ---------------------------------------------------------------------------

create table if not exists public.anderzone_pods (
  owner_id uuid primary key references auth.users(id) on delete cascade,
  -- Bumped on every save. A save must name the version it was edited from,
  -- so two devices cannot silently overwrite each other.
  layout_version integer not null default 0,
  items jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint anderzone_pods_items_array check (jsonb_typeof(items) = 'array')
);

alter table public.anderzone_pods enable row level security;

drop policy if exists "anderzone pods read own" on public.anderzone_pods;
create policy "anderzone pods read own"
  on public.anderzone_pods
  for select
  to authenticated
  using ((select auth.uid()) = owner_id);

-- No insert/update/delete policies: pods change only through the functions below.
revoke all on public.anderzone_pods from anon, authenticated;
grant select on public.anderzone_pods to authenticated;

create or replace function public.anderzone_claim_pod()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_pod public.anderzone_pods;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  insert into public.anderzone_pods (owner_id)
  values (v_user)
  on conflict (owner_id) do nothing;

  select * into v_pod from public.anderzone_pods where owner_id = v_user;
  return jsonb_build_object('version', v_pod.layout_version, 'items', v_pod.items);
end;
$$;

-- Pod rules, mirrored from lib/anderzone/pod.ts:
--   anderzone-pod-rules: width=8 depth=8 max_items=60 reserved=(0,3),(1,3)
create or replace function public.anderzone_save_pod_layout(p_expected_version integer, p_items jsonb)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  c_width constant integer := 8;
  c_depth constant integer := 8;
  c_max_items constant integer := 60;
  v_user uuid := auth.uid();
  v_pod public.anderzone_pods;
  v_elem jsonb;
  v_furniture public.anderzone_furniture;
  v_id text;
  v_xn numeric;
  v_yn numeric;
  v_rn numeric;
  v_x integer;
  v_y integer;
  v_rot integer;
  v_w integer;
  v_d integer;
  v_ids text[] := '{}';
  v_xs integer[] := '{}';
  v_ys integer[] := '{}';
  v_ws integer[] := '{}';
  v_ds integer[] := '{}';
  v_layers text[] := '{}';
  v_clean jsonb := '[]'::jsonb;
  v_version integer;
  i integer;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;
  if p_items is null or jsonb_typeof(p_items) is distinct from 'array' then
    raise exception 'invalid_layout: items must be a list' using errcode = '22023';
  end if;
  if jsonb_array_length(p_items) > c_max_items then
    raise exception 'invalid_layout: too many items' using errcode = '22023';
  end if;

  insert into public.anderzone_pods (owner_id)
  values (v_user)
  on conflict (owner_id) do nothing;

  select * into v_pod from public.anderzone_pods where owner_id = v_user for update;

  if v_pod.layout_version is distinct from p_expected_version then
    return jsonb_build_object(
      'ok', false,
      'reason', 'conflict',
      'version', v_pod.layout_version,
      'items', v_pod.items
    );
  end if;

  for v_elem in select value from jsonb_array_elements(p_items)
  loop
    if jsonb_typeof(v_elem) is distinct from 'object'
      or jsonb_typeof(v_elem -> 'id') is distinct from 'string'
      or jsonb_typeof(v_elem -> 'furnitureId') is distinct from 'string'
      or jsonb_typeof(v_elem -> 'x') is distinct from 'number'
      or jsonb_typeof(v_elem -> 'y') is distinct from 'number'
      or jsonb_typeof(v_elem -> 'rot') is distinct from 'number'
    then
      raise exception 'invalid_layout: malformed item' using errcode = '22023';
    end if;

    v_id := v_elem ->> 'id';
    if char_length(v_id) < 1 or char_length(v_id) > 24 or v_id = any (v_ids) then
      raise exception 'invalid_layout: bad or repeated item id' using errcode = '22023';
    end if;

    select * into v_furniture from public.anderzone_furniture where id = v_elem ->> 'furnitureId';
    if not found then
      raise exception 'invalid_layout: unknown furniture' using errcode = '22023';
    end if;

    v_xn := (v_elem ->> 'x')::numeric;
    v_yn := (v_elem ->> 'y')::numeric;
    v_rn := (v_elem ->> 'rot')::numeric;
    if v_xn <> trunc(v_xn) or v_yn <> trunc(v_yn) or v_rn <> trunc(v_rn)
      or v_xn < 0 or v_xn >= c_width or v_yn < 0 or v_yn >= c_depth
      or v_rn < 0 or v_rn > 3
    then
      raise exception 'invalid_layout: item out of bounds' using errcode = '22023';
    end if;
    v_x := v_xn::integer;
    v_y := v_yn::integer;
    v_rot := v_rn::integer;

    if v_rot % 2 = 1 then
      v_w := v_furniture.depth;
      v_d := v_furniture.width;
    else
      v_w := v_furniture.width;
      v_d := v_furniture.depth;
    end if;

    if v_x + v_w > c_width or v_y + v_d > c_depth then
      raise exception 'invalid_layout: item out of bounds' using errcode = '22023';
    end if;

    -- The doorway cells (0,3) and (1,3) must stay clear of solid furniture.
    if v_furniture.layer = 'object'
      and v_y <= 3 and 3 < v_y + v_d
      and v_x <= 1 and 0 < v_x + v_w
    then
      raise exception 'invalid_layout: item blocks the door' using errcode = '22023';
    end if;

    for i in 1 .. coalesce(array_length(v_ids, 1), 0)
    loop
      if v_layers[i] = v_furniture.layer
        and v_x < v_xs[i] + v_ws[i] and v_xs[i] < v_x + v_w
        and v_y < v_ys[i] + v_ds[i] and v_ys[i] < v_y + v_d
      then
        raise exception 'invalid_layout: items overlap' using errcode = '22023';
      end if;
    end loop;

    v_ids := v_ids || v_id;
    v_xs := v_xs || v_x;
    v_ys := v_ys || v_y;
    v_ws := v_ws || v_w;
    v_ds := v_ds || v_d;
    v_layers := v_layers || v_furniture.layer;
    v_clean := v_clean || jsonb_build_object(
      'id', v_id,
      'furnitureId', v_furniture.id,
      'x', v_x,
      'y', v_y,
      'rot', v_rot
    );
  end loop;

  update public.anderzone_pods
  set items = v_clean,
      layout_version = layout_version + 1,
      updated_at = now()
  where owner_id = v_user
  returning layout_version into v_version;

  return jsonb_build_object('ok', true, 'version', v_version);
end;
$$;

revoke all on function public.anderzone_claim_pod() from public, anon;
revoke all on function public.anderzone_save_pod_layout(integer, jsonb) from public, anon;
grant execute on function public.anderzone_claim_pod() to authenticated;
grant execute on function public.anderzone_save_pod_layout(integer, jsonb) to authenticated;

-- ---------------------------------------------------------------------------
-- Dooboos (one per player in the first release)
-- ---------------------------------------------------------------------------

create table if not exists public.anderzone_dooboos (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null unique references auth.users(id) on delete cascade,
  name text not null,
  variety text not null,
  ears text not null,
  pattern text not null,
  bond integer not null default 0,
  last_cared_at timestamptz,
  adopted_at timestamptz not null default now(),
  constraint anderzone_dooboos_name_shape
    check (char_length(name) between 1 and 14 and name = btrim(name) and name !~ '[[:cntrl:]<>&"]'),
  constraint anderzone_dooboos_variety
    check (variety in ('bubbleboo', 'zappaboo', 'mossboo', 'frostboo', 'nibbaboo', 'emberboo')),
  constraint anderzone_dooboos_ears
    check (ears in ('bat', 'floppy', 'round', 'tuft')),
  constraint anderzone_dooboos_pattern
    check (pattern in ('plain', 'belly', 'spots', 'stripes', 'mask', 'socks')),
  constraint anderzone_dooboos_bond check (bond >= 0)
);

alter table public.anderzone_dooboos enable row level security;

drop policy if exists "anderzone dooboos read own" on public.anderzone_dooboos;
create policy "anderzone dooboos read own"
  on public.anderzone_dooboos
  for select
  to authenticated
  using ((select auth.uid()) = owner_id);

-- No write policies: adoption and care go through the functions below.
revoke all on public.anderzone_dooboos from anon, authenticated;
grant select on public.anderzone_dooboos to authenticated;

create or replace function public.anderzone_adopt_dooboo(
  p_name text,
  p_variety text,
  p_ears text,
  p_pattern text
)
returns public.anderzone_dooboos
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_dooboo public.anderzone_dooboos;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  select * into v_dooboo from public.anderzone_dooboos where owner_id = v_user;
  if found then
    raise exception 'already_adopted' using errcode = '23505';
  end if;

  insert into public.anderzone_dooboos (owner_id, name, variety, ears, pattern)
  values (v_user, btrim(coalesce(p_name, '')), p_variety, p_ears, p_pattern)
  returning * into v_dooboo;

  return v_dooboo;
end;
$$;

-- Bond rises at most once per five minutes, decided here rather than by the client.
create or replace function public.anderzone_care_dooboo()
returns public.anderzone_dooboos
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user uuid := auth.uid();
  v_dooboo public.anderzone_dooboos;
begin
  if v_user is null then
    raise exception 'not_authenticated' using errcode = '28000';
  end if;

  update public.anderzone_dooboos
  set bond = bond + 1,
      last_cared_at = now()
  where owner_id = v_user
    and (last_cared_at is null or now() - last_cared_at >= interval '5 minutes')
  returning * into v_dooboo;

  if not found then
    select * into v_dooboo from public.anderzone_dooboos where owner_id = v_user;
    if not found then
      raise exception 'no_dooboo' using errcode = 'P0002';
    end if;
  end if;

  return v_dooboo;
end;
$$;

revoke all on function public.anderzone_adopt_dooboo(text, text, text, text) from public, anon;
revoke all on function public.anderzone_care_dooboo() from public, anon;
grant execute on function public.anderzone_adopt_dooboo(text, text, text, text) to authenticated;
grant execute on function public.anderzone_care_dooboo() to authenticated;

notify pgrst, 'reload schema';
