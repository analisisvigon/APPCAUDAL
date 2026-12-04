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
declare
  cts_club uuid;
  competition_club uuid;
  author_club uuid;
  author_user uuid;
  author_active boolean;
begin
  if tg_op = 'DELETE' then
    select club_id into cts_club from public.club_team_seasons where id = old.club_team_season_id;
    if auth.uid() is null or cts_club is null
      or not public.can_write_club_team_season(old.club_team_season_id) then
      raise exception 'season_memory_standing: delete not authorized';
    end if;
    if old.storage_path <> '' and exists (
      select 1 from storage.objects where bucket_id = 'season-memory-standings' and name = old.storage_path
    ) then
      raise exception 'season_memory_standing: delete the Storage object first';
    end if;
    return old;
  end if;
  select club_id into cts_club from public.club_team_seasons where id = new.club_team_season_id;
  select club_id into competition_club from public.competitions where id = new.competition_id;
  select club_id, user_id, is_active into author_club, author_user, author_active
    from public.club_memberships where id = new.created_by_membership_id;
  if auth.uid() is null or cts_club is null or (competition_club is not null and competition_club is distinct from cts_club)
    or author_club is null or author_club is distinct from cts_club or author_user is null
    or not public.can_write_club_team_season(new.club_team_season_id) then
    raise exception 'season_memory_standing: CTS, competition or author not authorized';
  end if;
  if tg_op = 'INSERT' and (author_user is distinct from auth.uid() or author_active is distinct from true) then
    raise exception 'season_memory_standing: author must be an active authenticated member';
  end if;
  if not new.not_applicable and (
      split_part(new.storage_path, '/', 1) <> new.club_team_season_id::text
      or split_part(new.storage_path, '/', 2) <> new.competition_id::text
      or split_part(new.storage_path, '/', 3) <> new.id::text
    ) then
    raise exception 'season_memory_standing: path scope mismatch';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := clock_timestamp();
  elsif tg_op = 'UPDATE' then
    if new.id is distinct from old.id
      or new.storage_path is distinct from old.storage_path
      or new.created_by_membership_id is distinct from old.created_by_membership_id
      or new.club_team_season_id is distinct from old.club_team_season_id
      or new.competition_id is distinct from old.competition_id
      or new.created_at is distinct from old.created_at then
      raise exception 'season_memory_standing: identity, scope and created_at are immutable';
    end if;
  end if;
  new.updated_at := clock_timestamp();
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
    and reference_url ~ '^https://[^[:space:]/?#]+(?:[/?#][^[:space:]]*)?$'
    and reference_url !~ '[[:cntrl:]<>"'']'
    and reference_url !~* '^https://[^/@[:space:]]+(?::[^/@[:space:]]*)?@'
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
    and reference_url !~* '(^|[?&])(token|expire|expires|signature|x-amz-[^&=]*|x-goog-[^&=]*)(=|&|$)'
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
    and reference_url ~ '^https://[^[:space:]/?#]+(?:[/?#][^[:space:]]*)?$'
    and reference_url !~ '[[:cntrl:]<>"'']'
    and reference_url !~* '^https://[^/@[:space:]]+(?::[^/@[:space:]]*)?@'
  ),
  add constraint season_memory_match_videos_no_signed_url check (
    reference_url !~* '/storage/v1/object/(sign|authenticated)/'
    and reference_url !~* '(^|[?&])(token|expire|expires|signature|x-amz-[^&=]*|x-goog-[^&=]*)(=|&|$)'
  );

create index if not exists season_memory_match_videos_match_idx
  on public.season_memory_match_videos(club_team_season_id, partido_id, sort_order);

comment on column public.season_memory_match_videos.reference_url is
  'Referencia HTTPS permanente. No admite URLs firmadas ni rutas privadas caducables; los clips privados requieren una referencia estable compatible.';

create or replace function public.guard_season_memory_match_video_mutation()
returns trigger language plpgsql security definer set search_path = pg_catalog, public
as $function$
declare
  cts_club uuid;
  author_club uuid;
  author_user uuid;
  author_active boolean;
  match_cts uuid;
begin
  select club_id into cts_club from public.club_team_seasons where id = new.club_team_season_id;
  select club_team_season_id into match_cts from public.partidos where id = new.partido_id;
  select club_id, user_id, is_active into author_club, author_user, author_active
    from public.club_memberships where id = new.created_by_membership_id;
  if auth.uid() is null or match_cts is null or match_cts is distinct from new.club_team_season_id or cts_club is null
    or author_club is null or author_club is distinct from cts_club or author_user is null
    or not public.can_write_club_team_season(new.club_team_season_id) then
    raise exception 'season_memory_match_video: match, CTS or author not authorized';
  end if;
  if tg_op = 'INSERT' and (author_user is distinct from auth.uid() or author_active is distinct from true) then
    raise exception 'season_memory_match_video: author must be an active authenticated member';
  end if;
  if tg_op = 'INSERT' then
    new.created_at := clock_timestamp();
  elsif tg_op = 'UPDATE' and (new.id is distinct from old.id
    or new.created_by_membership_id is distinct from old.created_by_membership_id
    or new.club_team_season_id is distinct from old.club_team_season_id or new.partido_id is distinct from old.partido_id
    or new.created_at is distinct from old.created_at
    ) then
    raise exception 'season_memory_match_video: identity, reference and created_at are immutable';
  end if;
  new.updated_at := clock_timestamp();
  return new;
end
$function$;
revoke all on function public.guard_season_memory_match_video_mutation() from public, anon;
grant execute on function public.guard_season_memory_match_video_mutation() to authenticated;
drop trigger if exists season_memory_match_video_guard on public.season_memory_match_videos;
create trigger season_memory_match_video_guard before insert or update on public.season_memory_match_videos
for each row execute function public.guard_season_memory_match_video_mutation();

create or replace function public.save_season_memory_match_videos_v1(
  p_cts_id uuid,
  p_partido_id uuid,
  p_expected_count integer,
  p_expected_updated_at timestamptz,
  p_rows jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_change jsonb;
  v_actor uuid;
  v_role text;
  v_club uuid;
  v_status text;
  v_match_cts uuid;
  v_current_count integer;
  v_current_updated_at timestamptz;
  v_id uuid;
  v_sort_order integer;
  v_source_id uuid;
  v_video_seconds integer;
  v_result jsonb;
begin
  if auth.uid() is null or p_cts_id is null or p_partido_id is null
     or p_expected_count is null or p_expected_count < 0 or p_expected_count > 100
     or p_expected_updated_at is not null and p_expected_count = 0
     or p_expected_updated_at is null and p_expected_count > 0
     then
    raise exception 'Invalid video contract' using errcode = '22023';
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' then
    raise exception 'Video list must be an array' using errcode = '22023';
  end if;
  if jsonb_array_length(p_rows) > 100 then
    raise exception 'Video selection exceeds the maximum allowed' using errcode = '22023';
  end if;

  if public.can_write_club_team_season(p_cts_id) is not true then
    raise exception 'Edit not authorized' using errcode = '42501';
  end if;
  select s.status, c.club_id into v_status, v_club
  from public.club_seasons s
  join public.club_team_seasons c on c.season_id = s.id and c.club_id = s.club_id
  where c.id = p_cts_id
  for update of s;
  if not found or v_status is distinct from 'open' then
    raise exception 'Permiso revocado o temporada cerrada' using errcode = '42501';
  end if;
  select p.club_team_season_id into v_match_cts
  from public.partidos p
  where p.id = p_partido_id
  for update;
  if not found or v_match_cts is distinct from p_cts_id then
    raise exception 'El partido no pertenece al CTS seleccionado' using errcode = '42501';
  end if;
  select m.id, m.role into v_actor, v_role
  from public.club_memberships m
  where m.club_id = v_club and m.user_id = auth.uid() and m.is_active
    and m.role in ('owner','admin','staff')
  order by m.id limit 1
  for share of m;
  if not found then raise exception 'Membership revoked' using errcode = '42501'; end if;
  if v_role = 'staff' then
    perform 1 from public.club_team_season_permissions p
    where p.membership_id = v_actor and p.club_id = v_club and p.club_team_season_id = p_cts_id
    for share of p;
    if not found then raise exception 'CTS assignment revoked' using errcode = '42501'; end if;
  end if;
  if public.can_write_club_team_season(p_cts_id) is not true then
    raise exception 'Permiso revocado' using errcode = '42501';
  end if;

  -- Validate the complete payload before changing any row.
  for v_change in select value from jsonb_array_elements(p_rows) loop
    if jsonb_typeof(v_change) is distinct from 'object'
       or (v_change - array['id','reference_url','title','source_kind','source_id','event_minute','video_seconds','included','sort_order']::text[]) <> '{}'::jsonb
       or not (v_change ? 'reference_url') or not (v_change ? 'title')
       or not (v_change ? 'source_kind') or not (v_change ? 'included')
       or not (v_change ? 'sort_order') then
      raise exception 'Invalid video row' using errcode = '22023';
    end if;
    if v_change ? 'id' and (jsonb_typeof(v_change->'id') is distinct from 'string'
       or v_change->>'id' !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$') then
      raise exception 'Invalid video identifier' using errcode = '22023';
    end if;
    if jsonb_typeof(v_change->'reference_url') is distinct from 'string'
       or length(v_change->>'reference_url') not between 12 and 2048
       or v_change->>'reference_url' !~ '^https://[^[:space:]/?#]+(?:[/?#][^[:space:]]*)?$'
       or v_change->>'reference_url' ~ '[[:cntrl:]<>"'']'
       or v_change->>'reference_url' ~* '^https://[^/@[:space:]]+(?::[^/@[:space:]]*)?@'
       or v_change->>'reference_url' ~* '/storage/v1/object/(sign|authenticated)/'
       or v_change->>'reference_url' ~* '(^|[?&])(token|expire|expires|signature|x-amz-[^&=]*|x-goog-[^&=]*)(=|&|$)' then
      raise exception 'Video URL must be a valid permanent HTTPS URL' using errcode = '23514';
    end if;
    if jsonb_typeof(v_change->'title') is distinct from 'string'
       or length(btrim(v_change->>'title')) not between 1 and 200 then
      raise exception 'Video title is invalid' using errcode = '23514';
    end if;
    if jsonb_typeof(v_change->'source_kind') is distinct from 'string'
       or v_change->>'source_kind' not in ('goal','post','quick_event','manual') then
      raise exception 'Video source is invalid' using errcode = '23514';
    end if;
    if v_change ? 'source_id' and jsonb_typeof(v_change->'source_id') not in ('string','null') then
      raise exception 'Source identifier is invalid' using errcode = '22023';
    end if;
    if v_change ? 'event_minute' and (jsonb_typeof(v_change->'event_minute') not in ('string','null')
       or length(coalesce(v_change->>'event_minute','')) > 100) then
      raise exception 'Video minute is invalid' using errcode = '22023';
    end if;
    if jsonb_typeof(v_change->'video_seconds') not in ('number','null')
       or (v_change->>'video_seconds') is not null and (v_change->>'video_seconds')::numeric < 0
       or (v_change->>'video_seconds') is not null and (v_change->>'video_seconds')::numeric <> trunc((v_change->>'video_seconds')::numeric) then
      raise exception 'Video duration is invalid' using errcode = '22023';
    end if;
    if jsonb_typeof(v_change->'included') is distinct from 'boolean'
       or jsonb_typeof(v_change->'sort_order') is distinct from 'number'
       or (v_change->>'sort_order')::numeric <> trunc((v_change->>'sort_order')::numeric)
       or (v_change->>'sort_order')::integer < 0 then
      raise exception 'Video order or inclusion flag is invalid' using errcode = '22023';
    end if;
  end loop;
  if exists (
    select 1 from jsonb_array_elements(p_rows) x
    group by x->>'reference_url' having count(*) > 1
  ) then raise exception 'Duplicate video references are not allowed' using errcode = '23514'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_rows) x
    where x ? 'id' group by x->>'id' having count(*) > 1
  ) then raise exception 'No se permiten identificadores duplicados' using errcode = '23514'; end if;
  if exists (
    select 1 from jsonb_array_elements(p_rows) with ordinality x(value, ord)
    where (x.value->>'sort_order')::integer <> x.ord - 1
  ) then raise exception 'Video order must be contiguous' using errcode = '23514'; end if;

  select count(*)::integer, max(updated_at) into v_current_count, v_current_updated_at
  from public.season_memory_match_videos
  where club_team_season_id = p_cts_id and partido_id = p_partido_id;
  if v_current_count <> p_expected_count or v_current_updated_at is distinct from p_expected_updated_at then
    raise exception 'Selection changed by another user; reload before retrying' using errcode = '40001';
  end if;

  -- The expected count/timestamp is checked while the match row is locked.
  delete from public.season_memory_match_videos v
  where v.club_team_season_id = p_cts_id and v.partido_id = p_partido_id
    and not exists (
      select 1 from jsonb_array_elements(p_rows) x
      where x ? 'id' and (x->>'id')::uuid = v.id
    );
  for v_change in select value from jsonb_array_elements(p_rows) loop
    v_id := case when v_change ? 'id' then (v_change->>'id')::uuid else null end;
    v_source_id := case when v_change->>'source_id' is null then null else (v_change->>'source_id')::uuid end;
    v_video_seconds := case when v_change->>'video_seconds' is null then null else (v_change->>'video_seconds')::numeric::integer end;
    v_sort_order := (v_change->>'sort_order')::numeric::integer;
    if v_id is null then
      insert into public.season_memory_match_videos
        (club_team_season_id, partido_id, reference_url, title, source_kind, source_id, event_minute, video_seconds, included, sort_order, created_by_membership_id)
      values
        (p_cts_id, p_partido_id, v_change->>'reference_url', btrim(v_change->>'title'), v_change->>'source_kind', v_source_id, nullif(v_change->>'event_minute',''), v_video_seconds, (v_change->>'included')::boolean, v_sort_order, v_actor);
    else
      update public.season_memory_match_videos
      set reference_url = v_change->>'reference_url', title = btrim(v_change->>'title'), source_kind = v_change->>'source_kind', source_id = v_source_id,
          event_minute = nullif(v_change->>'event_minute',''), video_seconds = v_video_seconds, included = (v_change->>'included')::boolean, sort_order = v_sort_order
      where id = v_id and club_team_season_id = p_cts_id and partido_id = p_partido_id;
      if not found then raise exception 'Video does not belong to the selected CTS or match' using errcode = '42501'; end if;
    end if;
  end loop;
  select coalesce(jsonb_agg(to_jsonb(v) order by v.sort_order, v.id), '[]'::jsonb)
    into v_result
  from public.season_memory_match_videos v
  where v.club_team_season_id = p_cts_id and v.partido_id = p_partido_id;
  return jsonb_build_object('rows', v_result, 'count', jsonb_array_length(v_result), 'updated_at', (select max(updated_at) from public.season_memory_match_videos where club_team_season_id = p_cts_id and partido_id = p_partido_id));
end
$function$;
alter function public.save_season_memory_match_videos_v1(uuid,uuid,integer,timestamptz,jsonb) owner to postgres;
revoke all on function public.save_season_memory_match_videos_v1(uuid,uuid,integer,timestamptz,jsonb) from public, anon, authenticated;
grant execute on function public.save_season_memory_match_videos_v1(uuid,uuid,integer,timestamptz,jsonb) to authenticated;

alter table public.season_memory_match_videos enable row level security;
revoke all on public.season_memory_match_videos from public, anon;
revoke insert, update, delete on public.season_memory_match_videos from authenticated;
grant select on public.season_memory_match_videos to authenticated;
drop policy if exists season_memory_match_videos_read on public.season_memory_match_videos;
drop policy if exists season_memory_match_videos_write on public.season_memory_match_videos;
drop policy if exists season_memory_match_videos_insert on public.season_memory_match_videos;
drop policy if exists season_memory_match_videos_update on public.season_memory_match_videos;
drop policy if exists season_memory_match_videos_delete on public.season_memory_match_videos;
create policy season_memory_match_videos_read on public.season_memory_match_videos
  for select to authenticated using (
    public.can_read_club_team_season(club_team_season_id)
    and exists (
      select 1
      from public.partidos p
      where p.id = season_memory_match_videos.partido_id
        and p.club_team_season_id is not distinct from season_memory_match_videos.club_team_season_id
    )
  );

commit;
