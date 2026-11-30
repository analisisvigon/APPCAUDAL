-- SOLO LECTURA. Ejecutar en Supabase SQL Editor y devolver todos los resultados.
-- La búsqueda por nombre identifica candidatos; las asociaciones usan UUID.
-- No se llama a RPC de aplicación ni se alteran datos, permisos o cachés.

-- 1. Identidad global y ficha propia: incluye duplicados y vínculos divergentes.
with candidates as (
  select id from public.players_database p
  where concat_ws(' ',to_jsonb(p)->>'name',to_jsonb(p)->>'shirt_name') ~* 'HAMMAM|AYOUB'
  union
  select nullif(to_jsonb(j)->>'global_player_id','')::uuid
  from public.jugadores j
  where concat_ws(' ',to_jsonb(j)->>'name',to_jsonb(j)->>'shirt_name') ~* 'HAMMAM|AYOUB'
)
select 'global' as origen, p.id::text as id,
  jsonb_build_object('name',p.name,'photo_url',p.photo_url,
    'updated_at',to_jsonb(p)->>'updated_at','field_sources',to_jsonb(p)->'field_sources') as datos
from public.players_database p where p.id in (select id from candidates)
union all
select 'jugadores',j.id::text,jsonb_build_object(
  'name',to_jsonb(j)->>'name','number',to_jsonb(j)->>'number',
  'global_player_id',to_jsonb(j)->>'global_player_id','membership_id',to_jsonb(j)->>'membership_id',
  'club_team_season_id',to_jsonb(j)->>'club_team_season_id',
  'image',to_jsonb(j)->>'image','original_image',to_jsonb(j)->>'original_image',
  'photo_url',to_jsonb(j)->>'photo_url','updated_at',to_jsonb(j)->>'updated_at')
from public.jugadores j where nullif(to_jsonb(j)->>'global_player_id','')::uuid in (select id from candidates)
  or concat_ws(' ',to_jsonb(j)->>'name',to_jsonb(j)->>'shirt_name') ~* 'HAMMAM|AYOUB'
order by origen,id;

-- 2. CTS destino y asociaciones (sin inferir identidades por nombre).
select to_jsonb(c) as cts
from public.club_team_seasons c
where c.id='961970c8-0fcf-4c45-94d6-787647619c61'::uuid;

with ids as (
 select p.id from public.players_database p
 where concat_ws(' ',to_jsonb(p)->>'name',to_jsonb(p)->>'shirt_name') ~* 'HAMMAM|AYOUB'
 union
 select nullif(to_jsonb(j)->>'global_player_id','')::uuid from public.jugadores j
 where concat_ws(' ',to_jsonb(j)->>'name',to_jsonb(j)->>'shirt_name') ~* 'HAMMAM|AYOUB'
)
select 'pertenencia_cts' as origen,to_jsonb(c) as referencia
from public.club_team_season_players c where c.player_id in (select id from ids)
union all
select 'etapa',to_jsonb(m) from public.player_team_memberships m where m.player_id in (select id from ids)
union all
select 'mapeo_legacy',to_jsonb(m) from public.legacy_own_player_migration m where m.global_player_id in (select id from ids);

-- 3. Definiciones INSTALADAS: qué devuelve Plantilla y qué sincroniza el guardado.
select p.oid::regprocedure::text as firma,p.prosecdef as security_definer,
  pg_get_functiondef(p.oid) as definicion
from pg_proc p join pg_namespace n on n.oid=p.pronamespace
where n.nspname='public' and p.prokind='f' and p.proname in (
  'my_cts_jugadores_v1','my_cts_roster_links_v1','save_global_player_profile'
);

-- 4. Triggers instalados sobre los registros actuales y sus funciones.
select c.relname as tabla,t.tgname,pg_get_triggerdef(t.oid,true) as trigger,
  pg_get_functiondef(t.tgfoid) as funcion
from pg_trigger t join pg_class c on c.oid=t.tgrelid
join pg_namespace n on n.oid=c.relnamespace
where n.nspname='public' and c.relname in ('players_database','jugadores','player_team_memberships')
  and not t.tgisinternal order by c.relname,t.tgname;

-- 5. Existencia y metadatos de los objetos de fotos referenciados por ambos.
-- La comparación usa el sufijo de ruta del URL público, sin leer el archivo.
with urls as (
 select p.name,'global' as origen,p.photo_url as url from public.players_database p
 where concat_ws(' ',to_jsonb(p)->>'name',to_jsonb(p)->>'shirt_name') ~* 'HAMMAM|AYOUB'
 union all
 select to_jsonb(j)->>'name','jugadores.image',to_jsonb(j)->>'image' from public.jugadores j
 where concat_ws(' ',to_jsonb(j)->>'name',to_jsonb(j)->>'shirt_name') ~* 'HAMMAM|AYOUB'
 union all
 select to_jsonb(j)->>'name','jugadores.original_image',to_jsonb(j)->>'original_image' from public.jugadores j
 where concat_ws(' ',to_jsonb(j)->>'name',to_jsonb(j)->>'shirt_name') ~* 'HAMMAM|AYOUB'
)
select u.*,o.bucket_id,o.name as storage_path,o.created_at,o.updated_at,o.metadata
from urls u left join storage.objects o
 on split_part(u.url,'?',1) like '%/storage/v1/object/public/'||o.bucket_id||'/'||o.name
order by u.name,u.origen;
