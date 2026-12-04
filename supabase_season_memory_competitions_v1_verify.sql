-- SOLO LECTURA. Verificador de la migración de Competiciones 4B.
select to_regclass('public.season_memory_standings') is not null as standings_table,
  to_regclass('public.season_memory_match_videos') is not null as videos_table,
  exists (select 1 from storage.buckets where id = 'season-memory-standings' and public = false) as private_bucket,
  has_table_privilege('authenticated','public.season_memory_standings','select') as standings_select,
  has_table_privilege('authenticated','public.season_memory_match_videos','select') as videos_select;

select schemaname, tablename, policyname, cmd, roles
from pg_policies
where tablename in ('season_memory_standings','season_memory_match_videos')
order by tablename, policyname;

select p.oid::regprocedure as signature, p.prosecdef, pg_get_functiondef(p.oid)
from pg_proc p
where p.oid in (
  to_regprocedure('public.can_read_club_team_season(uuid)'),
  to_regprocedure('public.can_write_club_team_season(uuid)')
);
