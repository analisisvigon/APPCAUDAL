-- NEXO CLUB - Registro incremental de seguridad para enlaces de video libres.
-- No modifica filas de sesiones. Ejecutar solo tras revisar y verificar el
-- contrato de eliminacion instalado.
begin;

do $$
begin
  if to_regclass('public.planned_session_free_video_links') is null
     or to_regclass('public.planned_session_delete_fk_manifest_v1') is null
     or to_regprocedure('public.planned_session_delete_contract_v1()') is null
     or to_regprocedure('public.can_read_club_team_season(uuid)') is null then
    raise exception 'Prerequisitos de enlaces libres o contrato de eliminacion ausentes';
  end if;
end $$;

alter table public.planned_session_free_video_links enable row level security;
revoke all on public.planned_session_free_video_links from public, anon, authenticated;
grant select on public.planned_session_free_video_links to authenticated;

-- El manifiesto no tiene una clave natural declarada en instalaciones
-- anteriores; la comprobacion completa evita insertar entradas duplicadas.
insert into public.planned_session_delete_fk_manifest_v1(
  child_schema, child_name, parent_schema, parent_name,
  child_columns, parent_columns, delete_action, update_action,
  is_validated, is_deferrable)
select 'public','planned_session_free_video_links','public','planned_training_sessions',
  array['session_id']::text[], array['id']::text[], 'c', 'a', true, false
where not exists (
  select 1 from public.planned_session_delete_fk_manifest_v1 m
  where m.child_schema='public' and m.child_name='planned_session_free_video_links'
    and m.parent_schema='public' and m.parent_name='planned_training_sessions'
    and m.child_columns=array['session_id']::text[]
    and m.parent_columns=array['id']::text[]
    and m.delete_action='c' and m.update_action='a'
    and m.is_validated is true and m.is_deferrable is false
);

insert into public.planned_session_delete_fk_manifest_v1(
  child_schema, child_name, parent_schema, parent_name,
  child_columns, parent_columns, delete_action, update_action,
  is_validated, is_deferrable)
select 'public','planned_session_free_video_links','public','planned_session_items',
  array['item_id']::text[], array['id']::text[], 'c', 'a', true, false
where not exists (
  select 1 from public.planned_session_delete_fk_manifest_v1 m
  where m.child_schema='public' and m.child_name='planned_session_free_video_links'
    and m.parent_schema='public' and m.parent_name='planned_session_items'
    and m.child_columns=array['item_id']::text[]
    and m.parent_columns=array['id']::text[]
    and m.delete_action='c' and m.update_action='a'
    and m.is_validated is true and m.is_deferrable is false
);

drop policy if exists planned_free_video_links_read on public.planned_session_free_video_links;
create policy planned_free_video_links_read
  on public.planned_session_free_video_links
  for select to authenticated
  using (exists (
    select 1
    from public.planned_session_items i
    join public.planned_training_sessions s on s.id=i.session_id
    where i.id=planned_session_free_video_links.item_id
      and i.session_id=planned_session_free_video_links.session_id
      and i.kind='free'
      and public.can_read_club_team_season(s.club_team_season_id)
  ));

do $$
begin
  if public.planned_session_delete_contract_v1() is not true then
    raise exception 'El contrato de eliminacion de sesiones no es valido; se revierte la migracion';
  end if;
end $$;

commit;

