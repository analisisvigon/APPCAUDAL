-- Instalación incremental, no destructiva. Ejecutar solo después de revisar V2.
begin;

alter table public.planned_session_items
  add column if not exists library_video_edits jsonb;

create table if not exists public.planned_session_free_video_links (
  item_id uuid not null references public.planned_session_items(id) on delete cascade,
  session_id uuid not null references public.planned_training_sessions(id) on delete cascade,
  url text not null check (char_length(url) <= 2048 and url ~ '^https://[^[:space:]<>"'']+$'),
  sort_order integer not null check (sort_order >= 0 and sort_order < 100),
  created_at timestamptz not null default clock_timestamp(),
  updated_at timestamptz not null default clock_timestamp(),
  primary key (item_id, url),
  unique (item_id, sort_order)
);
alter table public.planned_session_free_video_links enable row level security;
revoke all on public.planned_session_free_video_links from public, anon, authenticated;

create or replace function public.planned_session_library_video_links_ready_v3()
returns boolean language sql stable security definer set search_path=pg_catalog as $$
select to_regclass('public.planned_session_free_video_links') is not null
$$;
create or replace function public.planned_session_free_video_links_ready_v1()
returns boolean language sql stable security definer set search_path=pg_catalog as $$
select to_regclass('public.planned_session_free_video_links') is not null
$$;

create or replace function public.save_planned_session_library_video_links_v3(
  p_cts_id uuid, p_session_id uuid, p_expected_revision integer, p_changes jsonb)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare c jsonb; item_row public.planned_session_items%rowtype; latest jsonb;
  current_urls jsonb; expected_urls jsonb; next_urls jsonb; actor uuid; role text; club uuid; status text; rev integer;
begin
  if auth.uid() is null or p_cts_id is null or p_session_id is null or p_expected_revision < 1
     or jsonb_typeof(p_changes) is distinct from 'array' or jsonb_array_length(p_changes) > 100 then
    raise exception 'Contrato de enlaces de sesión inválido' using errcode='22023';
  end if;
  if public.can_write_club_team_season(p_cts_id) is not true then raise insufficient_privilege; end if;
  select s.status,c.club_id into status,club from public.club_seasons s
    join public.club_team_seasons c on c.season_id=s.id and c.club_id=s.club_id
    where c.id=p_cts_id for update of s;
  if status is distinct from 'open' then raise insufficient_privilege; end if;
  select revision into rev from public.planned_training_sessions
    where id=p_session_id and club_team_season_id=p_cts_id
      and to_jsonb(planned_training_sessions)->>'cancelled_at' is null
      and to_jsonb(planned_training_sessions)->>'retired_at' is null for update;
  if not found then raise insufficient_privilege; end if;
  if rev is distinct from p_expected_revision then raise exception 'Revisión obsoleta' using errcode='40001'; end if;
  select m.id,m.role into actor,role from public.club_memberships m
    where m.club_id=club and m.user_id=auth.uid() and m.is_active and m.role in ('owner','admin','staff')
    order by m.id limit 1 for share of m;
  if not found then raise insufficient_privilege; end if;
  if role='staff' and not exists(select 1 from public.club_team_season_permissions p
    where p.membership_id=actor and p.club_id=club and p.club_team_season_id=p_cts_id for share) then raise insufficient_privilege; end if;
  for c in select value from jsonb_array_elements(p_changes) loop
    if jsonb_typeof(c) is distinct from 'object' or not (c ?& array['item_id','expected_urls','urls'])
       or jsonb_object_length(c) <> 3 or jsonb_typeof(c->'expected_urls') <> 'array' or jsonb_typeof(c->'urls') <> 'array' then
      raise exception 'Cambio de vídeos inválido' using errcode='22023';
    end if;
    expected_urls := c->'expected_urls'; next_urls := c->'urls';
    if jsonb_array_length(next_urls)>50 or exists(select 1 from jsonb_array_elements_text(next_urls) u
      where char_length(u)>2048 or u !~ '^https://[^[:space:]<>"'']+$') or
      (select count(*) from jsonb_array_elements_text(next_urls)) <>
      (select count(distinct value) from jsonb_array_elements_text(next_urls)) then
      raise exception 'Enlace de vídeo no válido o repetido' using errcode='23514';
    end if;
    select * into item_row from public.planned_session_items where id=(c->>'item_id')::uuid
      and session_id=p_session_id for update;
    if item_row.kind is distinct from 'library_task' then raise exception 'Actividad no válida' using errcode='23514'; end if;
    latest := item_row.library_video_edits->-1;
    if latest ? 'video_urls' then current_urls := latest->'video_urls';
    elsif latest ? 'video_url' then current_urls := case when latest->>'video_url' is null then '[]'::jsonb else jsonb_build_array(latest->>'video_url') end;
    else select coalesce(jsonb_agg(m->>'original_url' order by (m->>'sort_order')::int), '[]'::jsonb) into current_urls
      from jsonb_array_elements(coalesce(item_row.task_snapshot->'media','[]'::jsonb)) m
      where m->>'source'='url' and m->>'kind'='video' and m->>'original_url' ~ '^https://[^[:space:]<>"'']+$'; end if;
    if current_urls is distinct from expected_urls then raise exception 'Vídeos modificados; recarga antes de reintentar' using errcode='40001'; end if;
    update public.planned_session_items set library_video_edits=coalesce(library_video_edits,'[]'::jsonb)||jsonb_build_array(
      jsonb_build_object('video_urls',next_urls,'video_url',nullif(next_urls->>0,''),'membership_id',actor,'edited_at',clock_timestamp(),'revision',rev))
      where id=item_row.id and session_id=p_session_id;
  end loop;
end $$;

create or replace function public.save_planned_session_free_video_links_v1(
  p_cts_id uuid, p_session_id uuid, p_expected_revision integer, p_changes jsonb)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare c jsonb; item_row public.planned_session_items%rowtype; current_urls jsonb; expected_urls jsonb; next_urls jsonb;
  actor uuid; role text; club uuid; status text; rev integer;
begin
  if auth.uid() is null or jsonb_typeof(p_changes) is distinct from 'array' then raise exception 'Contrato inválido' using errcode='22023'; end if;
  if public.can_write_club_team_season(p_cts_id) is not true then raise insufficient_privilege; end if;
  select s.status,c.club_id into status,club from public.club_seasons s join public.club_team_seasons c on c.season_id=s.id and c.club_id=s.club_id where c.id=p_cts_id for update of s;
  if status is distinct from 'open' then raise insufficient_privilege; end if;
  select revision into rev from public.planned_training_sessions where id=p_session_id and club_team_season_id=p_cts_id for update;
  if not found or rev is distinct from p_expected_revision then raise exception 'Revisión obsoleta' using errcode='40001'; end if;
  select m.id,m.role into actor,role from public.club_memberships m where m.club_id=club and m.user_id=auth.uid() and m.is_active and m.role in ('owner','admin','staff') order by m.id limit 1 for share of m;
  if not found then raise insufficient_privilege; end if;
  if role='staff' and not exists(select 1 from public.club_team_season_permissions p where p.membership_id=actor and p.club_id=club and p.club_team_season_id=p_cts_id for share) then raise insufficient_privilege; end if;
  for c in select value from jsonb_array_elements(p_changes) loop
    expected_urls:=c->'expected_urls'; next_urls:=c->'urls';
    if jsonb_typeof(expected_urls)<>'array' or jsonb_typeof(next_urls)<>'array' or jsonb_array_length(next_urls)>50 then raise exception 'Vídeos inválidos' using errcode='23514'; end if;
    if exists(select 1 from jsonb_array_elements_text(next_urls) u where u !~ '^https://[^[:space:]<>"'']+$') then raise exception 'Solo HTTPS' using errcode='23514'; end if;
    select * into item_row from public.planned_session_items where id=(c->>'item_id')::uuid and session_id=p_session_id for update;
    if item_row.kind is distinct from 'free' then raise exception 'Actividad libre no encontrada' using errcode='23514'; end if;
    select coalesce(jsonb_agg(url order by sort_order),'[]'::jsonb) into current_urls from public.planned_session_free_video_links where item_id=item_row.id;
    if current_urls is distinct from expected_urls then raise exception 'Vídeos modificados; recarga antes de reintentar' using errcode='40001'; end if;
    delete from public.planned_session_free_video_links where item_id=item_row.id;
    insert into public.planned_session_free_video_links(item_id,session_id,url,sort_order)
      select item_row.id,p_session_id,value::text,ord-1 from jsonb_array_elements_text(next_urls) with ordinality;
  end loop;
end $$;

revoke all on function public.planned_session_library_video_links_ready_v3(), public.planned_session_free_video_links_ready_v1() from public,anon,authenticated;
revoke all on function public.save_planned_session_library_video_links_v3(uuid,uuid,integer,jsonb), public.save_planned_session_free_video_links_v1(uuid,uuid,integer,jsonb) from public,anon,authenticated;
grant execute on function public.planned_session_library_video_links_ready_v3(), public.planned_session_free_video_links_ready_v1(), public.save_planned_session_library_video_links_v3(uuid,uuid,integer,jsonb), public.save_planned_session_free_video_links_v1(uuid,uuid,integer,jsonb) to authenticated;
commit;
