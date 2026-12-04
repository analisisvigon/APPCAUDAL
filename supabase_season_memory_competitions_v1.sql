-- NEXO CLUB · Memoria de temporada V2 · Competiciones 4B
-- Preparada para revisión. NO ejecutar automáticamente.
begin;

create table if not exists public.season_memory_standings (
  id uuid primary key default gen_random_uuid(),
  club_team_season_id uuid not null references public.club_team_seasons(id) on delete restrict,
  competition_id uuid not null references public.competitions(id) on delete restrict,
  standing_date date not null,
  round_label text,
  not_applicable boolean not null default false,
  storage_path text not null default '',
  original_name text,
  content_type text check (content_type is null or content_type in ('image/jpeg','image/png','image/webp')),
  byte_size integer check (byte_size is null or (byte_size > 0 and byte_size <= 10485760)),
  created_by_membership_id uuid not null references public.club_memberships(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint season_memory_standings_path_check check (
    (not_applicable and storage_path = '' and content_type is null and byte_size is null)
    or (not_applicable = false and storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+$'
      and content_type is not null and byte_size is not null)
  )
);

alter table public.season_memory_standings
  alter column storage_path set default '',
  alter column content_type drop not null,
  alter column byte_size drop not null;
alter table public.season_memory_standings
  drop constraint if exists season_memory_standings_path_check;
alter table public.season_memory_standings
  add constraint season_memory_standings_path_check check (
    (not_applicable and storage_path = '' and content_type is null and byte_size is null)
    or (not_applicable = false and storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+$'
      and content_type is not null and byte_size is not null)
  );

alter table public.season_memory_standings
  drop constraint if exists season_memory_standings_path_unique;
alter table public.season_memory_standings
  drop constraint if exists season_memory_standings_na_check;
drop index if exists public.season_memory_standings_path_unique;
create unique index if not exists season_memory_standings_path_unique
  on public.season_memory_standings(storage_path)
  where storage_path <> '';

create index if not exists season_memory_standings_cts_date_idx
  on public.season_memory_standings(club_team_season_id, competition_id, standing_date desc);

create or replace function public.guard_season_memory_standing_mutation()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $function$
declare cts_club uuid; competition_club uuid; author_club uuid; author_user uuid;
begin
  if tg_op = 'DELETE' then
    select club_id into cts_club from public.club_team_seasons where id = old.club_team_season_id;
    if auth.uid() is null or cts_club is null
      or not public.can_write_club_team_season(old.club_team_season_id) then
      raise exception 'season_memory_standing: borrado no autorizado';
    end if;
    if old.storage_path <> '' and exists (
      select 1 from storage.objects where bucket_id = 'season-memory-standings' and name = old.storage_path
    ) then
      raise exception 'season_memory_standing: elimina primero el objeto de Storage';
    end if;
    return old;
  end if;
  select club_id into cts_club from public.club_team_seasons where id = new.club_team_season_id;
  select club_id into competition_club from public.competitions where id = new.competition_id;
  select club_id, user_id into author_club, author_user from public.club_memberships where id = new.created_by_membership_id;
  if auth.uid() is null or cts_club is null or (competition_club is not null and competition_club <> cts_club)
    or author_club <> cts_club
    or not public.can_write_club_team_season(new.club_team_season_id) then
    raise exception 'season_memory_standing: CTS, competición o autor no autorizado';
  end if;
  if tg_op = 'INSERT' and author_user <> auth.uid() then
    raise exception 'season_memory_standing: author must be the authenticated user';
  end if;
  if not new.not_applicable and (
      split_part(new.storage_path, '/', 1) <> new.club_team_season_id::text
      or split_part(new.storage_path, '/', 2) <> new.competition_id::text
      or split_part(new.storage_path, '/', 3) <> new.id::text
    ) then
    raise exception 'season_memory_standing: path scope mismatch';
  end if;
  if tg_op = 'UPDATE' then
    if new.id <> old.id
      or new.storage_path <> old.storage_path
      or new.created_by_membership_id <> old.created_by_membership_id
      or new.club_team_season_id <> old.club_team_season_id
      or new.competition_id <> old.competition_id then
      raise exception 'season_memory_standing: identidad y ámbito son inmutables';
    end if;
  end if;
  new.updated_at := now();
  return new;
end
$function$;
revoke all on function public.guard_season_memory_standing_mutation() from public, anon;
grant execute on function public.guard_season_memory_standing_mutation() to authenticated;
drop trigger if exists season_memory_standing_guard on public.season_memory_standings;
create trigger season_memory_standing_guard before insert or update or delete on public.season_memory_standings
for each row execute function public.guard_season_memory_standing_mutation();

alter table public.season_memory_standings enable row level security;
revoke all on public.season_memory_standings from public, anon;
grant select, insert, update, delete on public.season_memory_standings to authenticated;
drop policy if exists season_memory_standings_read on public.season_memory_standings;
drop policy if exists season_memory_standings_write on public.season_memory_standings;
drop policy if exists season_memory_standings_insert on public.season_memory_standings;
drop policy if exists season_memory_standings_update on public.season_memory_standings;
drop policy if exists season_memory_standings_delete on public.season_memory_standings;
create policy season_memory_standings_read on public.season_memory_standings
  for select to authenticated using (public.can_read_club_team_season(club_team_season_id));
create policy season_memory_standings_insert on public.season_memory_standings
  for insert to authenticated with check (public.can_write_club_team_season(club_team_season_id));
create policy season_memory_standings_update on public.season_memory_standings
  for update to authenticated using (public.can_write_club_team_season(club_team_season_id))
  with check (public.can_write_club_team_season(club_team_season_id));
create policy season_memory_standings_delete on public.season_memory_standings
  for delete to authenticated using (public.can_write_club_team_season(club_team_season_id));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('season-memory-standings', 'season-memory-standings', false, 10485760,
        array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists season_memory_standings_storage_read on storage.objects;
drop policy if exists season_memory_standings_storage_write on storage.objects;
drop policy if exists season_memory_standings_storage_insert on storage.objects;
drop policy if exists season_memory_standings_storage_update on storage.objects;
drop policy if exists season_memory_standings_storage_delete on storage.objects;
create policy season_memory_standings_storage_read on storage.objects
  for select to authenticated using (
    bucket_id = 'season-memory-standings'
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+$'
    and exists (
      select 1 from public.season_memory_standings s
      where s.storage_path = name and public.can_read_club_team_season(s.club_team_season_id)
    )
  );
create policy season_memory_standings_storage_insert on storage.objects
  for insert to authenticated with check (
    bucket_id = 'season-memory-standings'
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+$'
    and exists (
      select 1 from public.season_memory_standings s
      where s.storage_path = name and s.not_applicable = false
        and public.can_write_club_team_season(s.club_team_season_id)
    )
  );
-- No se permite UPDATE/rename en storage.objects. Una sustitución segura es
-- eliminar el objeto mediante Storage API y crear una nueva fila/ruta.
create policy season_memory_standings_storage_delete on storage.objects
  for delete to authenticated using (
    bucket_id = 'season-memory-standings'
    and name ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/[^/]+$'
    and exists (select 1 from public.season_memory_standings s where s.storage_path = name and public.can_write_club_team_season(s.club_team_season_id))
  );

create table if not exists public.season_memory_match_videos (
  id uuid primary key default gen_random_uuid(),
  club_team_season_id uuid not null references public.club_team_seasons(id) on delete restrict,
  partido_id uuid not null references public.partidos(id) on delete restrict,
  reference_url text not null check (
    length(reference_url) between 12 and 2048
    and reference_url ~ '^https://[^[:space:]]+$'
    and reference_url !~ '[[:cntrl:]]'
  ),
  title text not null check (length(btrim(title)) between 1 and 200),
  source_kind text not null default 'manual' check (source_kind in ('goal','post','quick_event','manual')),
  source_id uuid,
  event_minute text,
  video_seconds integer check (video_seconds is null or video_seconds >= 0),
  included boolean not null default true,
  sort_order integer not null default 0 check (sort_order >= 0),
  created_by_membership_id uuid not null references public.club_memberships(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (club_team_season_id, partido_id, reference_url),
  constraint season_memory_match_videos_no_signed_url check (
    reference_url !~* '/storage/v1/object/(sign|authenticated)/'
    and reference_url !~* '(^|[?&])(token|expires?|signature|x-amz-[^=]*|x-goog-[^=]*)='
  )
);

alter table public.season_memory_match_videos
  alter column reference_url set not null;
alter table public.season_memory_match_videos
  drop constraint if exists season_memory_match_videos_reference_url_check,
  drop constraint if exists season_memory_match_videos_no_signed_url;
alter table public.season_memory_match_videos
  add constraint season_memory_match_videos_reference_url_check check (
    length(reference_url) between 12 and 2048
    and reference_url ~ '^https://[^[:space:]]+$'
    and reference_url !~ '[[:cntrl:]]'
  ),
  add constraint season_memory_match_videos_no_signed_url check (
    reference_url !~* '/storage/v1/object/(sign|authenticated)/'
    and reference_url !~* '(^|[?&])(token|expires?|signature|x-amz-[^=]*|x-goog-[^=]*)='
  );

create index if not exists season_memory_match_videos_match_idx
  on public.season_memory_match_videos(club_team_season_id, partido_id, sort_order);

comment on column public.season_memory_match_videos.reference_url is
  'Referencia HTTPS permanente. No admite URLs firmadas ni rutas privadas caducables; los clips privados requieren una referencia estable compatible.';

create or replace function public.guard_season_memory_match_video_mutation()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $function$
declare cts_club uuid; author_club uuid; author_user uuid; match_cts uuid;
begin
  select club_id into cts_club from public.club_team_seasons where id = new.club_team_season_id;
  select club_team_season_id into match_cts from public.partidos where id = new.partido_id;
  select club_id, user_id into author_club, author_user from public.club_memberships where id = new.created_by_membership_id;
  if auth.uid() is null or match_cts is null or match_cts <> new.club_team_season_id or cts_club is null
    or author_club <> cts_club
    or not public.can_write_club_team_season(new.club_team_season_id) then
    raise exception 'season_memory_match_video: partido, CTS o autor no autorizado';
  end if;
  if tg_op = 'INSERT' and author_user <> auth.uid() then
    raise exception 'season_memory_match_video: author must be the authenticated user';
  end if;
  if tg_op = 'UPDATE' and (new.id <> old.id
    or new.created_by_membership_id <> old.created_by_membership_id
    or new.club_team_season_id <> old.club_team_season_id or new.partido_id <> old.partido_id
    ) then
    raise exception 'season_memory_match_video: identidad y referencia son inmutables';
  end if;
  new.updated_at := now();
  return new;
end
$function$;
revoke all on function public.guard_season_memory_match_video_mutation() from public, anon;
grant execute on function public.guard_season_memory_match_video_mutation() to authenticated;
drop trigger if exists season_memory_match_video_guard on public.season_memory_match_videos;
create trigger season_memory_match_video_guard before insert or update on public.season_memory_match_videos
for each row execute function public.guard_season_memory_match_video_mutation();
alter table public.season_memory_match_videos enable row level security;
revoke all on public.season_memory_match_videos from public, anon;
grant select, insert, update, delete on public.season_memory_match_videos to authenticated;
drop policy if exists season_memory_match_videos_read on public.season_memory_match_videos;
drop policy if exists season_memory_match_videos_write on public.season_memory_match_videos;
drop policy if exists season_memory_match_videos_insert on public.season_memory_match_videos;
drop policy if exists season_memory_match_videos_update on public.season_memory_match_videos;
drop policy if exists season_memory_match_videos_delete on public.season_memory_match_videos;
create policy season_memory_match_videos_read on public.season_memory_match_videos
  for select to authenticated using (public.can_read_club_team_season(club_team_season_id));
create policy season_memory_match_videos_insert on public.season_memory_match_videos
  for insert to authenticated with check (
    public.can_write_club_team_season(club_team_season_id)
    and exists (select 1 from public.partidos p
      where p.id = partido_id and p.club_team_season_id = season_memory_match_videos.club_team_season_id)
  );
create policy season_memory_match_videos_update on public.season_memory_match_videos
  for update to authenticated using (public.can_write_club_team_season(club_team_season_id))
  with check (public.can_write_club_team_season(club_team_season_id));
create policy season_memory_match_videos_delete on public.season_memory_match_videos
  for delete to authenticated using (public.can_write_club_team_season(club_team_season_id));

commit;
