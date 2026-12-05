create table public.wall_cards (
  user_id uuid not null default auth.uid() references auth.users on delete cascade,
  id text not null,
  data jsonb not null,
  updated bigint not null,
  seen timestamptz not null default now(),
  primary key (user_id, id)
);
alter table public.wall_cards enable row level security;
create policy "own rows" on public.wall_cards for all to authenticated
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update, delete on public.wall_cards to authenticated;

-- last write wins, enforced on the server: an older edit cannot overwrite a newer one
create function public.wall_keep_newest() returns trigger language plpgsql as $$
begin
  if new.updated <= old.updated then return null; end if;
  new.seen := now();
  return new;
end $$;
create trigger wall_keep_newest before update on public.wall_cards
  for each row execute function public.wall_keep_newest();
