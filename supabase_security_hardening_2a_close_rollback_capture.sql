-- Ejecutar antes de instalar el cierre 2A. Una consulta, sin escrituras.
-- Guardar el resultado completo de respaldo_base64 y su huella.
begin read only;
set local search_path = pg_catalog;

with signatures(signature) as (values
  ('public.mutate_match_substitution_atomic(text,uuid,uuid,jsonb,integer)'),
  ('public.get_match_substitution_events(uuid)'),
  ('public.get_physio_player_summary()')
), views(name) as (values
  ('public.global_player_coverage_by_team'),
  ('public.own_player_migration_audit'),
  ('public.player_possible_duplicates')
), functions_before as (
  select s.signature, p.oid, pg_catalog.pg_get_functiondef(p.oid) as ddl, p.prosrc as body,
    pg_catalog.pg_get_userbyid(p.proowner) as owner_name,
    p.proconfig as configuration, p.proacl::text as catalog_acl,
    (select coalesce(jsonb_agg(jsonb_build_object(
      'grantee', case when a.grantee = 0 then null else pg_catalog.pg_get_userbyid(a.grantee) end,
      'grantor', pg_catalog.pg_get_userbyid(a.grantor), 'grantable', a.is_grantable
    ) order by a.grantee, a.grantor), '[]'::jsonb)
     from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
     where a.privilege_type = 'EXECUTE') as execute_acl,
    not exists (select 1 from pg_catalog.aclexplode(coalesce(p.proacl,pg_catalog.acldefault('f',p.proowner))) a
      where a.grantor <> p.proowner) as owner_grants_only
  from signatures s left join pg_catalog.pg_proc p on p.oid = pg_catalog.to_regprocedure(s.signature)
), views_before as (
  select v.name, c.oid, pg_catalog.pg_get_viewdef(c.oid,false) as ddl,
    pg_catalog.pg_get_userbyid(c.relowner) as owner_name,
    c.reloptions as options, c.relacl::text as catalog_acl
  from views v left join pg_catalog.pg_class c on c.oid = pg_catalog.to_regclass(v.name) and c.relkind = 'v'
), snapshot as (
  select jsonb_build_object(
    'format','nexo-2a-close-v1',
    'database',current_database(),
    'functions',(select jsonb_agg(to_jsonb(f) order by f.signature) from functions_before f),
    'views',(select jsonb_agg(to_jsonb(v) order by v.name) from views_before v)
  ) as value
), serialized as (
  select convert_to(value::text,'UTF8') as bytes from snapshot
)
select
  (select count(oid) = 3 and bool_and(owner_grants_only) from functions_before)
    and (select count(oid) = 3 from views_before)
    and to_regprocedure('public.mutate_match_substitution_atomic_internal_2a(text,uuid,uuid,jsonb,integer)') is null
    and to_regprocedure('public.has_authorized_staff_scope()') is not null as listo_para_instalar,
  encode(sha256(bytes),'hex') as huella_sha256,
  replace(encode(bytes,'base64'),chr(10),'') as respaldo_base64,
  (select jsonb_agg(signature) from functions_before where oid is null or not owner_grants_only)
    as rpc_ausente_o_con_cadena_de_grants,
  (select jsonb_agg(name) from views_before where oid is null) as vistas_ausentes
from serialized;

rollback;
