-- Solo lectura. Ejecutar como administrador antes de instalar.
select current_setting('server_encoding') = 'UTF8' as codificacion_compatible,
       to_regclass('public.training_task_library_links') is not null as biblioteca_por_equipo,
       to_regprocedure('public.training_task_team_authorized(uuid,text)') is not null as autorizacion_biblioteca,
       to_regprocedure('public.can_write_club_team_season(uuid)') is not null as autorizacion_escritura_cts,
       to_regclass('public.training_objective_families') as tabla_familias_existente,
       to_regclass('public.training_objectives') as tabla_objetivos_existente,
       to_regprocedure('public.seed_training_objectives_v1(uuid)') as rpc_catalogo_inicial_existente;

select c.id as cts_id, c.club_id, c.team_id, s.status, s.is_active as temporada_activa,
       t.is_active as equipo_activo,
       exists (select 1 from public.club_memberships m where m.club_id = c.club_id
         and m.is_active and m.role = 'owner') as hay_owner_activo
from public.club_team_seasons c
join public.club_seasons s on (s.id, s.club_id) = (c.season_id, c.club_id)
join public.club_teams t on (t.id, t.club_id) = (c.team_id, c.club_id)
order by c.club_id, c.team_id, s.status, c.id;
