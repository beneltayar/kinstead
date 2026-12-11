-- 002: flexible resources, construction timers, shared farm.
-- Run once in the Supabase SQL editor.

-- ---------- Resources as jsonb (more resource types over time) ----------
alter table kinstead.towns add column res jsonb not null default '{}';
update kinstead.towns set res = jsonb_build_object('ore', ore, 'wheat', crops, 'bars', iron, 'stone', 0);

create function kinstead.add_res(p_code text, delta jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare cur jsonb; k text; v numeric;
begin
  if not kinstead.is_member(p_code) then raise exception 'Not a member'; end if;
  select res into cur from kinstead.towns where code = p_code for update;
  if not found then return false; end if;
  for k, v in select key, value::numeric from jsonb_each_text(delta) loop
    cur := jsonb_set(cur, array[k], to_jsonb(coalesce((cur->>k)::numeric, 0) + v));
    if (cur->>k)::numeric < 0 then return false; end if;
  end loop;
  update kinstead.towns set res = cur where code = p_code;
  return true;
end $$;
grant execute on function kinstead.add_res(text, jsonb) to authenticated;

-- ---------- Construction timers; clients add new building rows on demand ----------
alter table kinstead.buildings add column ready_at timestamptz not null default now();
create policy buildings_add on kinstead.buildings for insert to authenticated with check (kinstead.is_member(town_code));
grant insert on kinstead.buildings to authenticated;

-- ---------- Shared farm: one row per tile, compare-and-set on rev ----------
create table kinstead.farm_tiles (
  town_code text not null references kinstead.towns on delete cascade,
  idx int not null,
  state jsonb not null default '{"s":"wild"}',
  rev int not null default 0,
  primary key (town_code, idx)
);
alter table kinstead.farm_tiles enable row level security;
create policy farm_read on kinstead.farm_tiles for select to authenticated using (kinstead.is_member(town_code));
create policy farm_add on kinstead.farm_tiles for insert to authenticated with check (kinstead.is_member(town_code));
create policy farm_update on kinstead.farm_tiles for update to authenticated using (kinstead.is_member(town_code));
grant select, insert, update on kinstead.farm_tiles to authenticated;

alter publication supabase_realtime add table kinstead.farm_tiles;
