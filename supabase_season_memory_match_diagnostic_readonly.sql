-- Diagn?stico de solo lectura. Ejecutar en SQL Editor y devolver los resultados.
-- La primera ejecuci?n como postgres comprueba datos y esquema. No demuestra visibilidad RLS de la sesi?n web.
begin transaction read only;
with expected(table_name,columns) as (values
    ('partidos','id,club_team_season_id,date,time,type,round,opponent,opponent_crest,is_home,home_team,away_team,status,home_score,away_score,goals_for,goals_against,competition_id,competition_key,captain_player_id,possession,shots,shots_on_target,corners,yellow_cards,red_cards,stats_system,post_video_link,post_notes,post_reality,post_fulfilled,post_not_fulfilled,post_why,post_next_adjustment,post_repeat,post_improve,post_train_week'),
    ('competitions','id,club_id,key,name,competition_type,season'),
    ('player_team_memberships','id,player_id,team_id,start_date,end_date'),
    ('players_database','id,name,shirt_name,photo_url'),
    ('jugadores','id,name,number,position,global_player_id,membership_id,active_in_squad'),
    ('partido_estadisticas_jugador','id,partido_id,jugador_id,role,minutes,yellow,yellow_count,red,injured,incident_minutes'),
    ('partido_alineacion_slots','id,partido_id,scope,slot,jugador_id'),
    ('partido_eventos_sustitucion','id,partido_id,minute,outgoing_jugador_id,incoming_jugador_id'),
    ('partido_eventos_gol','id,partido_id,type,minute,scorer,scorer_id,assistant,assistant_id,is_own_goal,video_url,phase,subphase,shot_zone,assist_zone,goal_zone'),
    ('match_quick_events','id,partido_id,jugador_id,equipo,tipo_evento,minuto,reviewed'),
    ('partido_eventos_post','id,partido_id,minute,type,description,jugador_id,video_seconds'),
    ('partido_convocados','partido_id,jugador_id,player_name'),
    ('players_database','id,name,shirt_name,photo_url'),
    ('season_memory_match_videos','id,club_team_season_id,partido_id,reference_url,title,source_kind,source_id,event_minute,video_seconds,included,sort_order')
), required as (select table_name,unnest(string_to_array(columns,',')) as column_name from expected)
select r.table_name, r.column_name, c.data_type, c.column_name is not null as exists_in_production
from required r left join information_schema.columns c on c.table_schema='public' and c.table_name=r.table_name and c.column_name=r.column_name
order by r.table_name,r.column_name;

select jsonb_build_object('match',to_jsonb(p),'cts',to_jsonb(cts),'season',to_jsonb(s),'team',to_jsonb(t),'own_team',to_jsonb(own),'competition',to_jsonb(c),
 'date_in_season',p.date::text between s.starts_on::text and s.ends_on::text,
 'cts_matches',(select count(*) from public.partidos m where m.club_team_season_id=cts.id),
 'stats',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.partido_estadisticas_jugador x where x.partido_id=p.id),
 'xi',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.partido_alineacion_slots x where x.partido_id=p.id and x.scope='stats'),
 'callups',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.partido_convocados x where x.partido_id=p.id),
 'substitutions',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.partido_eventos_sustitucion x where x.partido_id=p.id),
 'goals',(select coalesce(jsonb_agg(to_jsonb(x)),'[]') from public.partido_eventos_gol x where x.partido_id=p.id)
) as match_data
from public.partidos p left join public.club_team_seasons cts on cts.id=p.club_team_season_id
left join public.club_seasons s on s.id=cts.season_id left join public.club_teams t on t.id=cts.team_id
left join public.equipos_rivales own on own.id=t.id left join public.competitions c on c.id=p.competition_id
where p.id='c8a3e8f2-6fa1-4066-b636-afffce1f523b';

select j.id as jugador_id,j.global_player_id,j.membership_id, m.team_id,m.start_date,m.end_date,
 exists(select 1 from public.club_team_season_players cp where cp.club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61' and cp.player_id=j.global_player_id and cp.voided_at is null) as belongs_to_cts
from public.jugadores j left join public.player_team_memberships m on m.id=j.membership_id
where j.id in (select jugador_id from public.partido_estadisticas_jugador where partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b' union select jugador_id from public.partido_alineacion_slots where partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b' and scope='stats');

select tablename,policyname,roles,cmd,qual from pg_policies where schemaname='public' and tablename in ('partidos','competitions','player_team_memberships','players_database','jugadores','partido_estadisticas_jugador','partido_alineacion_slots','partido_eventos_sustitucion','partido_eventos_gol','match_quick_events','partido_eventos_post','partido_eventos_sistema','partido_snapshots_tacticos','partido_convocados','partido_snapshot_tactico_slots','season_memory_match_videos','club_team_season_players','partido_snapshots_tacticos','partido_snapshot_tactico_slots') order by tablename,policyname;
select p.oid::regprocedure as rpc,pg_get_functiondef(p.oid) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname in ('my_cts_matches_v1','can_read_club_team_season','get_cts_membership_types_v1');
rollback;

-- Segunda ejecuci?n: descomentar este bloque y sustituir el UUID por el auth.users.id
-- del MISMO usuario OWNER/STAFF que export? la Memoria. Simula las lecturas web bajo RLS.
/*
begin transaction read only;
set local role authenticated;
select set_config('request.jwt.claim.sub','UUID_DEL_USUARIO',true);
select auth.uid(),public.current_membership(),public.can_read_club_team_season('961970c8-0fcf-4c45-94d6-787647619c61'::uuid);
select count(*) as direct_match from public.partidos where club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61' and id='c8a3e8f2-6fa1-4066-b636-afffce1f523b';
select count(*) as rpc_match from public.my_cts_matches_v1('961970c8-0fcf-4c45-94d6-787647619c61'::uuid) where id='c8a3e8f2-6fa1-4066-b636-afffce1f523b';
select 'partido_estadisticas_jugador' as source,count(*) as visible_rows from public.partido_estadisticas_jugador where partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b';
select 'partido_alineacion_slots' as source,count(*) as visible_rows from public.partido_alineacion_slots where partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b';
select 'partido_convocados' as source,count(*) as visible_rows from public.partido_convocados where partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b';
select 'partido_eventos_sustitucion' as source,count(*) as visible_rows from public.partido_eventos_sustitucion where partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b';
select 'partido_eventos_gol' as source,count(*) as visible_rows from public.partido_eventos_gol where partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b';
select 'match_quick_events' as source,count(*) as visible_rows from public.match_quick_events where partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b';
select 'partido_eventos_post' as source,count(*) as visible_rows from public.partido_eventos_post where partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b';
select 'partido_eventos_sistema' as source,count(*) as visible_rows from public.partido_eventos_sistema where partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b';
select 'partido_snapshots_tacticos' as source,count(*) as visible_rows from public.partido_snapshots_tacticos where partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b';
select 'season_memory_match_videos' as source,count(*) as visible_rows from public.season_memory_match_videos where partido_id='c8a3e8f2-6fa1-4066-b636-afffce1f523b';
rollback;
*/
