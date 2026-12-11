-- 004: remove storage replaced by 003 (entities + members.state). Run once in the SQL editor.

-- New towns: starting buildings now come from the client (entity defaults).
create or replace function kinstead.create_town(town_name text, player_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  loop
    c := upper(substr(md5(random()::text), 1, 6));
    exit when not exists (select 1 from kinstead.towns where code = c);
  end loop;
  insert into kinstead.towns (code, name) values (c, left(town_name, 40));
  insert into kinstead.members (town_code, user_id, name) values (c, auth.uid(), left(player_name, 24));
  insert into kinstead.feed (town_code, text) values (c, left(player_name, 24) || ' founded ' || left(town_name, 40) || ' 🏡');
  return c;
end $$;

-- Repair towns created between 003 and this fix (their starting buildings defaulted to level 0).
update kinstead.entities set state = jsonb_set(state, '{level}', '1')
where kind = 'building' and key in ('townhall', 'mine', 'farm')
  and (state->>'level')::int = 0 and (state->>'readyAt')::bigint = 0;

drop function if exists kinstead.add_resources(text, bigint, bigint, bigint);
drop table if exists kinstead.buildings;
drop table if exists kinstead.farm_tiles;
alter table kinstead.towns drop column if exists ore, drop column if exists crops, drop column if exists iron;

-- Crops planted before watering existed: make them ripe (the client no longer handles them).
update kinstead.entities
set state = state || jsonb_build_object('need', 1, 'grown', 1, 'since', (extract(epoch from now()) * 1000)::bigint, 'planted', coalesce(state->'planted', '0'::jsonb))
where kind = 'farm' and state->>'s' = 'growing' and state->'need' is null;
