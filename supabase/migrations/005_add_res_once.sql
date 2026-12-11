-- 005: retry-safe resource changes (phones on flaky connections).
-- add_res_once applies a delta at most once per op id, so the client can retry a save whose
-- reply was lost without counting it twice. Additive; the client falls back to add_res until this runs.
-- Run once in the Supabase SQL editor.

create table if not exists kinstead.applied_ops (op_id uuid primary key, at timestamptz not null default now());
alter table kinstead.applied_ops enable row level security; -- only reachable through the function below

create or replace function kinstead.add_res_once(p_code text, delta jsonb, p_op uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare ok boolean;
begin
  insert into kinstead.applied_ops (op_id) values (p_op) on conflict do nothing;
  if not found then return true; end if; -- already applied by an earlier attempt
  ok := kinstead.add_res(p_code, delta);
  if not ok then delete from kinstead.applied_ops where op_id = p_op; end if;
  return ok;
end $$;
grant execute on function kinstead.add_res_once(text, jsonb, uuid) to authenticated;
