-- SOLO LECTURA. Ejecutar después de instalar
-- supabase_season_memory_competitions_v1.sql. No modifica datos ni políticas.

-- 1) Contrato físico, RLS y privilegios (anon debe quedar fuera).
select c.oid::regclass as relation_name,
       c.relrowsecurity,
       c.relforcerowsecurity,
       has_table_privilege('authenticated', c.oid, 'select') as auth_select,
       has_table_privilege('authenticated', c.oid, 'insert') as auth_insert,
       has_table_privilege('authenticated', c.oid, 'update') as auth_update,
       has_table_privilege('authenticated', c.oid, 'delete') as auth_delete,
       has_table_privilege('anon', c.oid, 'select') as anon_select,
       has_table_privilege('anon', c.oid, 'insert') as anon_insert,
       has_table_privilege('anon', c.oid, 'update') as anon_update,
       has_table_privilege('anon', c.oid, 'delete') as anon_delete
from pg_class c
join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public'
  and c.relname in ('season_memory_standings','season_memory_match_videos')
order by c.relname;

select table_name, column_name, data_type, is_nullable, column_default
from information_schema.columns
where table_schema = 'public'
  and table_name in ('season_memory_standings','season_memory_match_videos')
order by table_name, ordinal_position;

-- La lectura de vídeos debe comprobar también que el partido sigue en el CTS
-- almacenado; un cambio de CTS no puede dejar la selección accesible.
select policyname,
       (coalesce(qual, '') ilike '%partidos%'
        and coalesce(qual, '') ilike '%club_team_season_id%') as read_policy_checks_match_cts,
       qual
from pg_policies
where schemaname = 'public'
  and tablename = 'season_memory_match_videos'
  and policyname = 'season_memory_match_videos_read';

select conrelid::regclass as relation_name, conname, contype, convalidated,
       pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid in ('public.season_memory_standings'::regclass,
                   'public.season_memory_match_videos'::regclass)
order by relation_name, conname;

select id, name, public, file_size_limit, allowed_mime_types
from storage.buckets
where id = 'season-memory-standings';

select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where (schemaname = 'public' and tablename in ('season_memory_standings','season_memory_match_videos'))
   or (schemaname = 'storage' and tablename = 'objects'
       and policyname like 'season_memory_standings_storage_%')
order by schemaname, tablename, policyname;

-- No debe haber FOR ALL ni roles anon en las políticas nuevas.
select policyname, cmd,
       (cmd <> 'ALL') as command_is_explicit,
       not ('anon' = any(roles)) as anon_not_granted,
       roles
from pg_policies
where (schemaname = 'public' and tablename in ('season_memory_standings','season_memory_match_videos'))
   or (schemaname = 'storage' and tablename = 'objects'
       and policyname like 'season_memory_standings_storage_%')
order by policyname;

-- Políticas generales de storage que también mencionen este bucket; deben ser
-- compatibles con las cuatro políticas específicas anteriores.
select policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
  and (coalesce(qual, '') ilike '%season-memory-standings%'
       or coalesce(with_check, '') ilike '%season-memory-standings%')
order by policyname;

-- Inventario completo de Storage: revisar manualmente cualquier política
-- general (por ejemplo USING (true)) que pudiera alcanzar este bucket.
select policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'storage' and tablename = 'objects'
order by policyname;

-- 2) Funciones, triggers y permisos de ejecución.
select p.oid::regprocedure as signature,
       p.prosecdef,
       has_function_privilege('authenticated', p.oid, 'execute') as auth_execute,
       has_function_privilege('anon', p.oid, 'execute') as anon_execute,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('can_read_club_team_season', 'can_write_club_team_season',
                    'guard_season_memory_standing_mutation',
                    'guard_season_memory_match_video_mutation',
                    'save_season_memory_match_videos_v1')
order by p.proname, p.oid::regprocedure::text;

select event_object_schema, event_object_table, trigger_name,
       action_timing, event_manipulation, action_statement
from information_schema.triggers
where event_object_schema = 'public'
  and event_object_table in ('season_memory_standings','season_memory_match_videos')
order by event_object_table, trigger_name, event_manipulation;

select event_object_table,
       bool_or(event_manipulation = 'INSERT') as guards_insert,
       bool_or(event_manipulation = 'UPDATE') as guards_update,
       bool_or(event_manipulation = 'DELETE') as guards_delete
from information_schema.triggers
where event_object_schema = 'public'
  and event_object_table in ('season_memory_standings','season_memory_match_videos')
group by event_object_table
order by event_object_table;

select has_function_privilege('authenticated', 'public.save_season_memory_match_videos_v1(uuid,uuid,integer,timestamptz,jsonb)', 'execute') as rpc_auth_execute,
       has_function_privilege('anon', 'public.save_season_memory_match_videos_v1(uuid,uuid,integer,timestamptz,jsonb)', 'execute') as rpc_anon_execute,
       has_table_privilege('authenticated', 'public.season_memory_match_videos', 'insert') as direct_insert_granted,
       has_table_privilege('authenticated', 'public.season_memory_match_videos', 'update') as direct_update_granted,
       has_table_privilege('authenticated', 'public.season_memory_match_videos', 'delete') as direct_delete_granted;

-- Las funciones de guardia deben exigir autoría activa en INSERT, proteger
-- created_at y usar comparaciones NULL-safe para la identidad inmutable.
select p.proname,
       pg_get_functiondef(p.oid) ilike '%author_active%'
         and pg_get_functiondef(p.oid) ilike '%auth.uid()%'
         and pg_get_functiondef(p.oid) ilike '%created_at%'
         and pg_get_functiondef(p.oid) ilike '%is distinct from%' as guard_contract_hardened,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('guard_season_memory_standing_mutation',
                    'guard_season_memory_match_video_mutation')
order by p.proname;

-- 3) Índice de ruta: solo los objetos reales deben ser únicos; '' puede repetirse
-- en filas not_applicable.
select i.relname as index_name,
       ix.indisunique,
       ix.indpred is not null as is_partial,
       pg_get_indexdef(ix.indexrelid) as definition
from pg_index ix
join pg_class i on i.oid = ix.indexrelid
where ix.indrelid = 'public.season_memory_standings'::regclass
  and i.relname = 'season_memory_standings_path_unique';

-- 4) Estados imposibles y alcance CTS/competición/ruta.
select s.id, s.club_team_season_id, s.competition_id, s.not_applicable,
       s.storage_path, s.content_type, s.byte_size,
       cts.club_id as cts_club_id, comp.club_id as competition_club_id,
       split_part(s.storage_path, '/', 1) as path_cts,
       split_part(s.storage_path, '/', 2) as path_competition,
       split_part(s.storage_path, '/', 3) as path_standing,
       case
         when s.not_applicable and (s.storage_path <> '' or s.content_type is not null or s.byte_size is not null)
           then 'contradictory_not_applicable'
         when not s.not_applicable and (s.storage_path = '' or s.content_type is null or s.byte_size is null)
           then 'missing_file_metadata'
         when not s.not_applicable and (cts.id is null or comp.id is null)
           then 'missing_scope_reference'
         when not s.not_applicable and comp.club_id is not null and comp.club_id <> cts.club_id
           then 'competition_club_mismatch'
         when not s.not_applicable and (
           split_part(s.storage_path, '/', 1) <> s.club_team_season_id::text
           or split_part(s.storage_path, '/', 2) <> s.competition_id::text
           or split_part(s.storage_path, '/', 3) <> s.id::text
         ) then 'path_scope_mismatch'
         else null
       end as integrity_issue
from public.season_memory_standings s
left join public.club_team_seasons cts on cts.id = s.club_team_season_id
left join public.competitions comp on comp.id = s.competition_id
where (s.not_applicable and (s.storage_path <> '' or s.content_type is not null or s.byte_size is not null))
   or (not s.not_applicable and (s.storage_path = '' or s.content_type is null or s.byte_size is null))
   or (not s.not_applicable and (cts.id is null or comp.id is null))
   or (not s.not_applicable and comp.club_id is not null and comp.club_id <> cts.club_id)
   or (not s.not_applicable and (
       split_part(s.storage_path, '/', 1) <> s.club_team_season_id::text
       or split_part(s.storage_path, '/', 2) <> s.competition_id::text
       or split_part(s.storage_path, '/', 3) <> s.id::text));

-- Referencias sin objeto y objetos sin referencia. Ambos resultados deben quedar vacíos.
select s.id, s.storage_path
from public.season_memory_standings s
left join storage.objects o
  on o.bucket_id = 'season-memory-standings' and o.name = s.storage_path
where not s.not_applicable and o.id is null;

select o.id, o.name, o.owner_id, o.created_at
from storage.objects o
left join public.season_memory_standings s
  on s.storage_path = o.name and not s.not_applicable
where o.bucket_id = 'season-memory-standings' and s.id is null;

-- 5) Vídeos: URL persistente HTTPS, partido y CTS coherentes, autor del mismo club.
select v.id, v.club_team_season_id, v.partido_id, v.reference_url,
       v.included, v.sort_order, v.created_by_membership_id,
       p.club_team_season_id as match_cts,
       cts.club_id as cts_club_id,
       m.club_id as author_club_id,
       case
         when p.id is null then 'missing_match'
         when p.club_team_season_id is distinct from v.club_team_season_id then 'match_cts_mismatch'
         when cts.id is null then 'missing_cts'
         when m.id is null or m.club_id is distinct from cts.club_id then 'author_club_mismatch'
         when v.reference_url !~ '^https://[^[:space:]/?#]+(?:[/?#][^[:space:]]*)?$'
           or v.reference_url ~ '[[:cntrl:]<>"'']'
           or v.reference_url ~* '^https://[^/@[:space:]]+(?::[^/@[:space:]]*)?@' then 'invalid_https'
         when v.reference_url ~* '/storage/v1/object/(sign|authenticated)/'
           or v.reference_url ~* '(^|[?&])(token|expire|expires|signature|x-amz-[^&=]*|x-goog-[^&=]*)(=|&|$)' then 'signed_or_expiring_url'
         else null
       end as integrity_issue
from public.season_memory_match_videos v
left join public.partidos p on p.id = v.partido_id
left join public.club_team_seasons cts on cts.id = v.club_team_season_id
left join public.club_memberships m on m.id = v.created_by_membership_id
where p.id is null
   or p.club_team_season_id is distinct from v.club_team_season_id
   or cts.id is null
   or m.id is null or m.club_id is distinct from cts.club_id
   or v.reference_url !~ '^https://[^[:space:]/?#]+(?:[/?#][^[:space:]]*)?$'
   or v.reference_url ~ '[[:cntrl:]<>"'']'
   or v.reference_url ~* '^https://[^/@[:space:]]+(?::[^/@[:space:]]*)?@'
   or v.reference_url ~* '/storage/v1/object/(sign|authenticated)/'
   or v.reference_url ~* '(^|[?&])(token|expire|expires|signature|x-amz-[^&=]*|x-goog-[^&=]*)(=|&|$)';

select club_team_season_id, partido_id, reference_url, count(*) as duplicate_count
from public.season_memory_match_videos
group by club_team_season_id, partido_id, reference_url
having count(*) > 1;

-- 6) Comprobaciones de aplicación: el cuerpo de can_write debe contener la
-- protección de temporada cerrada (el verificador no suplanta una sesión STAFF).
select p.oid::regprocedure as signature,
       (lower(pg_get_functiondef(p.oid)) like '%closed%'
        or lower(pg_get_functiondef(p.oid)) like '%open%'
        or lower(pg_get_functiondef(p.oid)) like '%status%') as mentions_season_state,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname = 'can_write_club_team_season';

-- Resumen booleano de los contratos instalados.
select
  to_regclass('public.season_memory_standings') is not null as standings_table,
  to_regclass('public.season_memory_match_videos') is not null as videos_table,
  exists (select 1 from storage.buckets where id = 'season-memory-standings' and public = false) as private_bucket,
  exists (select 1 from pg_constraint where conrelid = 'public.season_memory_standings'::regclass and conname = 'season_memory_standings_path_check' and convalidated) as standings_path_constraint,
  exists (select 1 from pg_constraint where conrelid = 'public.season_memory_match_videos'::regclass and conname = 'season_memory_match_videos_reference_url_check' and convalidated) as video_url_constraint,
  exists (select 1 from pg_index ix join pg_class i on i.oid = ix.indexrelid where ix.indrelid = 'public.season_memory_standings'::regclass and i.relname = 'season_memory_standings_path_unique' and ix.indisunique and ix.indpred is not null) as unique_real_paths,
  not exists (select 1 from pg_policies where (schemaname = 'public' and tablename in ('season_memory_standings','season_memory_match_videos') or schemaname = 'storage' and tablename = 'objects' and policyname like 'season_memory_standings_storage_%') and cmd = 'ALL') as no_for_all_policies,
  to_regprocedure('public.save_season_memory_match_videos_v1(uuid,uuid,integer,timestamptz,jsonb)') is not null as videos_rpc,
  has_function_privilege('authenticated', 'public.save_season_memory_match_videos_v1(uuid,uuid,integer,timestamptz,jsonb)', 'execute') as videos_rpc_auth,
  not has_function_privilege('anon', 'public.save_season_memory_match_videos_v1(uuid,uuid,integer,timestamptz,jsonb)', 'execute') as videos_rpc_anon_blocked,
  not has_table_privilege('authenticated', 'public.season_memory_match_videos', 'insert') as direct_video_insert_blocked,
  not has_table_privilege('authenticated', 'public.season_memory_match_videos', 'update') as direct_video_update_blocked,
  not has_table_privilege('authenticated', 'public.season_memory_match_videos', 'delete') as direct_video_delete_blocked,
  exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'season_memory_match_videos' and policyname = 'season_memory_match_videos_read' and coalesce(qual, '') ilike '%partidos%' and coalesce(qual, '') ilike '%club_team_season_id%') as videos_read_checks_match_cts,
  (select count(*) = 2 from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname in ('guard_season_memory_standing_mutation','guard_season_memory_match_video_mutation') and pg_get_functiondef(p.oid) ilike '%author_active%' and pg_get_functiondef(p.oid) ilike '%created_at%' and pg_get_functiondef(p.oid) ilike '%is distinct from%') as guards_hardened,
  (select pg_get_functiondef(p.oid) ilike '%p_expected_count%' and pg_get_functiondef(p.oid) ilike '%p_expected_updated_at%' and pg_get_functiondef(p.oid) ilike '%for update%' from pg_proc p join pg_namespace n on n.oid = p.pronamespace where n.nspname = 'public' and p.proname = 'save_season_memory_match_videos_v1') as videos_rpc_has_locked_cas,
  exists (select 1 from information_schema.triggers where event_object_schema = 'public' and event_object_table = 'season_memory_standings' and event_manipulation = 'DELETE') as standing_delete_guard,
  not exists (select 1 from pg_policies where schemaname = 'storage' and tablename = 'objects' and policyname like 'season_memory_standings_storage_%' and 'anon' = any(roles)) as storage_anon_blocked;

-- El SQL anterior es intencionadamente de solo lectura. Para validar OWNER/STAFF,
-- CTS ajeno y temporada cerrada hay que repetir las operaciones con sesiones
-- autenticadas reales; no se deben probar con postgres/service_role.
