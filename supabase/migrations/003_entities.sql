-- 003: generic storage so new features rarely need a migration.
--   members.state  per-player blob (equipment, boosts, inventory…), only that player writes it
--   entities       shared objects (buildings, farm tiles, future raid bosses…), compare-and-set on rev
-- Run once in the Supabase SQL editor. Old buildings/farm_tiles tables are copied, then left unused.

alter table kinstead.members add column if not exists state jsonb not null default '{}';

create table if not exists kinstead.entities (
  town_code text not null references kinstead.towns on delete cascade,
  kind text not null,
  key text not null,
  state jsonb not null default '{}',
  rev int not null default 0,
  primary key (town_code, kind, key)
);
alter table kinstead.entities enable row level security;
create policy entities_read on kinstead.entities for select to authenticated using (kinstead.is_member(town_code));
create policy entities_add on kinstead.entities for insert to authenticated with check (kinstead.is_member(town_code));
create policy entities_update on kinstead.entities for update to authenticated using (kinstead.is_member(town_code));
grant select, insert, update on kinstead.entities to authenticated;
alter publication supabase_realtime add table kinstead.entities;

insert into kinstead.entities (town_code, kind, key, state)
select town_code, 'building', id, jsonb_build_object(
  'level', level,
  'readyAt', (extract(epoch from ready_at) * 1000)::bigint,
  'lastCollected', (extract(epoch from last_collected) * 1000)::bigint)
from kinstead.buildings
on conflict do nothing;

insert into kinstead.entities (town_code, kind, key, state, rev)
select town_code, 'farm', idx::text, state, rev from kinstead.farm_tiles
on conflict do nothing;
