begin;

create table public.focus_records (
  owner_id uuid not null default auth.uid() references auth.users(id) on delete cascade,
  id uuid not null,
  payload jsonb not null,
  primary key (owner_id, id),
  constraint settled_record_payload check (
    jsonb_typeof(payload) = 'object'
    and payload ?& array['id', 'cycleId', 'number', 'start', 'zone', 'goal', 'ms', 'spans', 'reached', 'end', 'complete']
    and ((payload ->> 'id') is not distinct from id::text)
    and jsonb_typeof(payload -> 'start') = 'number'
    and jsonb_typeof(payload -> 'end') = 'number'
    and jsonb_typeof(payload -> 'spans') = 'array'
    and jsonb_typeof(payload -> 'complete') = 'boolean'
    and pg_column_size(payload) <= 1048576
  )
);

alter table public.focus_records enable row level security;
revoke all on table public.focus_records from public, anon, authenticated;
grant select, insert on table public.focus_records to authenticated;

create policy "Read own focus records" on public.focus_records
  for select to authenticated using ((select auth.uid()) = owner_id);

create policy "Insert own focus records" on public.focus_records
  for insert to authenticated with check ((select auth.uid()) = owner_id);

commit;
