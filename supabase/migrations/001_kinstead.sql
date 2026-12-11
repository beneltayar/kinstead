-- Kinstead schema. Run once in the Supabase SQL editor (shares the project with group_game).
-- Game rules live in the client (shared/game.ts); the database only stores state.
-- Then: Settings → API → Exposed schemas → add `kinstead`.

create schema if not exists kinstead;
grant usage on schema kinstead to anon, authenticated;

create table kinstead.towns (
  code text primary key,
  name text not null,
  created_at timestamptz not null default now(),
  ore bigint not null default 0,
  crops bigint not null default 0,
  iron bigint not null default 0
);

create table kinstead.members (
  town_code text not null references kinstead.towns on delete cascade,
  user_id uuid not null default auth.uid(),
  name text not null,
  xp jsonb not null default '{}',
  tools jsonb not null default '{}',
  joined_at timestamptz not null default now(),
  primary key (town_code, user_id)
);

create table kinstead.buildings (
  town_code text not null references kinstead.towns on delete cascade,
  id text not null,
  level int not null default 0,
  last_collected timestamptz not null default now(),
  primary key (town_code, id)
);

create table kinstead.feed (
  id bigint generated always as identity primary key,
  town_code text not null references kinstead.towns on delete cascade,
  t timestamptz not null default now(),
  text text not null
);
create index feed_town_t on kinstead.feed (town_code, t desc);

-- ---------- Access: members of a town can see and change it ----------

create function kinstead.is_member(code text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from kinstead.members m where m.town_code = code and m.user_id = auth.uid());
$$;

alter table kinstead.towns enable row level security;
alter table kinstead.members enable row level security;
alter table kinstead.buildings enable row level security;
alter table kinstead.feed enable row level security;

create policy towns_read on kinstead.towns for select to authenticated using (kinstead.is_member(code));

create policy members_read on kinstead.members for select to authenticated using (kinstead.is_member(town_code));
-- Joining: anyone signed in who knows the code can add themselves.
create policy members_join on kinstead.members for insert to authenticated with check (user_id = auth.uid());
create policy members_update_self on kinstead.members for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy buildings_read on kinstead.buildings for select to authenticated using (kinstead.is_member(town_code));
create policy buildings_update on kinstead.buildings for update to authenticated using (kinstead.is_member(town_code));

create policy feed_read on kinstead.feed for select to authenticated using (kinstead.is_member(town_code));
create policy feed_add on kinstead.feed for insert to authenticated with check (kinstead.is_member(town_code));

grant select on all tables in schema kinstead to authenticated;
grant insert, update on kinstead.members, kinstead.feed to authenticated;
grant update on kinstead.buildings to authenticated;

-- ---------- Functions ----------

-- Create a town with its starting buildings, and join it.
create function kinstead.create_town(town_name text, player_name text) returns text
language plpgsql security definer set search_path = '' as $$
declare c text;
begin
  if auth.uid() is null then raise exception 'Not signed in'; end if;
  loop
    c := upper(substr(md5(random()::text), 1, 6));
    exit when not exists (select 1 from kinstead.towns where code = c);
  end loop;
  insert into kinstead.towns (code, name) values (c, left(town_name, 40));
  insert into kinstead.buildings (town_code, id, level) values
    (c, 'mine', 1), (c, 'farm', 1), (c, 'forge', 0), (c, 'townhall', 1);
  insert into kinstead.members (town_code, user_id, name) values (c, auth.uid(), left(player_name, 24));
  insert into kinstead.feed (town_code, text) values (c, left(player_name, 24) || ' founded ' || left(town_name, 40) || ' 🏡');
  return c;
end $$;

-- Add (or subtract) shared resources atomically. Returns false if any would go negative.
create function kinstead.add_resources(code text, d_ore bigint default 0, d_crops bigint default 0, d_iron bigint default 0)
returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if not kinstead.is_member(code) then raise exception 'Not a member'; end if;
  update kinstead.towns t
     set ore = t.ore + d_ore, crops = t.crops + d_crops, iron = t.iron + d_iron
   where t.code = add_resources.code
     and t.ore + d_ore >= 0 and t.crops + d_crops >= 0 and t.iron + d_iron >= 0;
  return found;
end $$;

grant execute on function kinstead.create_town(text, text), kinstead.add_resources(text, bigint, bigint, bigint),
  kinstead.is_member(text) to authenticated;

-- ---------- Realtime ----------
alter publication supabase_realtime add table kinstead.towns, kinstead.members, kinstead.buildings, kinstead.feed;
