-- Verificador de solo lectura. No modifica tablas, politicas ni datos.
with expected(name, ok) as (
  values
    ('contrato_borrado_correcto', coalesce(public.planned_session_delete_contract_v1(), false)),
    ('rls_activado', coalesce((select c.relrowsecurity from pg_catalog.pg_class c
      join pg_catalog.pg_namespace n on n.oid=c.relnamespace
      where n.nspname='public' and c.relname='planned_session_free_video_links'), false)),
    ('lectura_autenticada', has_table_privilege('authenticated', 'public.planned_session_free_video_links', 'select')),
    ('anon_bloqueado', not has_table_privilege('anon', 'public.planned_session_free_video_links', 'select')),
    ('escritura_directa_bloqueada',
      not has_table_privilege('authenticated', 'public.planned_session_free_video_links', 'insert,update,delete')),
    ('politica_rls_instalada', exists (
      select 1 from pg_catalog.pg_policies p
      where p.schemaname='public' and p.tablename='planned_session_free_video_links'
        and p.policyname='planned_free_video_links_read' and p.cmd='SELECT'
        and p.roles @> array['authenticated']::name[]
        and position('can_read_club_team_season' in coalesce(p.qual,'')) > 0
        and position('planned_session_items' in coalesce(p.qual,'')) > 0
    )),
    ('fk_session_en_manifest', exists (
      select 1 from public.planned_session_delete_fk_manifest_v1 m
      where m.child_schema='public' and m.child_name='planned_session_free_video_links'
        and m.parent_schema='public' and m.parent_name='planned_training_sessions'
        and m.child_columns=array['session_id']::text[] and m.parent_columns=array['id']::text[]
        and m.delete_action='c' and m.update_action='a' and m.is_validated and not m.is_deferrable
    )),
    ('fk_item_en_manifest', exists (
      select 1 from public.planned_session_delete_fk_manifest_v1 m
      where m.child_schema='public' and m.child_name='planned_session_free_video_links'
        and m.parent_schema='public' and m.parent_name='planned_session_items'
        and m.child_columns=array['item_id']::text[] and m.parent_columns=array['id']::text[]
        and m.delete_action='c' and m.update_action='a' and m.is_validated and not m.is_deferrable
    ))
)
select name, ok from expected order by name;

