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
  storage_path text not null,
  original_name text,
  content_type text not null check (content_type in ('image/jpeg','image/png','image/webp')),
  byte_size integer not null check (byte_size > 0 and byte_size <= 10485760),
  created_by_membership_id uuid not null references public.club_memberships(id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint season_memory_standings_path_check check (
    (not_applicable and storage_path = '')
    or storage_path ~ '^[0-9a-f-]{36}/[0-9a-f-]{36}/[0-9a-f-]{36}/'
  ),
  constraint season_memory_standings_na_check check (not_applicable = false or storage_path = '')
);

create index if not exists season_memory_standings_cts_date_idx
  on public.season_memory_standings(club_team_season_id, competition_id, standing_date desc);

alter table public.season_memory_standings enable row level security;
revoke all on public.season_memory_standings from public, anon;
grant select, insert, update, delete on public.season_memory_standings to authenticated;
drop policy if exists season_memory_standings_read on public.season_memory_standings;
drop policy if exists season_memory_standings_write on public.season_memory_standings;
create policy season_memory_standings_read on public.season_memory_standings
  for select to authenticated using (public.can_read_club_team_season(club_team_season_id));
create policy season_memory_standings_write on public.season_memory_standings
  for all to authenticated using (public.can_write_club_team_season(club_team_season_id))
  with check (public.can_write_club_team_season(club_team_season_id));

insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
values ('season-memory-standings', 'season-memory-standings', false, 10485760,
        array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 10485760,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists season_memory_standings_storage_read on storage.objects;
drop policy if exists season_memory_standings_storage_write on storage.objects;
create policy season_memory_standings_storage_read on storage.objects
  for select to authenticated using (
    bucket_id = 'season-memory-standings'
    and exists (
      select 1 from public.season_memory_standings s
      where s.storage_path = name and public.can_read_club_team_season(s.club_team_season_id)
    )
  );
create policy season_memory_standings_storage_write on storage.objects
  for all to authenticated using (
    bucket_id = 'season-memory-standings'
    and exists (
      select 1 from public.season_memory_standings s
      where s.storage_path = name and public.can_write_club_team_season(s.club_team_season_id)
    )
  ) with check (
    bucket_id = 'season-memory-standings'
    and split_part(name, '/', 1) ~* '^[0-9a-f-]{36}$'
    and public.can_write_club_team_season(split_part(name, '/', 1)::uuid)
  );

create table if not exists public.season_memory_match_videos (
  id uuid primary key default gen_random_uuid(),
  club_team_season_id uuid not null references public.club_team_seasons(id) on delete restrict,
  partido_id uuid not null references public.partidos(id) on delete restrict,
  reference_url text not null check (reference_url ~ '^https://'),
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
    and reference_url !~* '(^|[?&])(token|expires?|signature|x-amz-|x-goog-)='
  )
);

create index if not exists season_memory_match_videos_match_idx
  on public.season_memory_match_videos(club_team_season_id, partido_id, sort_order);
alter table public.season_memory_match_videos enable row level security;
revoke all on public.season_memory_match_videos from public, anon;
grant select, insert, update, delete on public.season_memory_match_videos to authenticated;
drop policy if exists season_memory_match_videos_read on public.season_memory_match_videos;
drop policy if exists season_memory_match_videos_write on public.season_memory_match_videos;
create policy season_memory_match_videos_read on public.season_memory_match_videos
  for select to authenticated using (public.can_read_club_team_season(club_team_season_id));
create policy season_memory_match_videos_write on public.season_memory_match_videos
  for all to authenticated using (public.can_write_club_team_season(club_team_season_id))
  with check (
    public.can_write_club_team_season(club_team_season_id)
    and exists (select 1 from public.partidos p
      where p.id = partido_id and p.club_team_season_id = season_memory_match_videos.club_team_season_id)
  );

commit;
