-- Solo lectura. La ACL de ejecución no sustituye al permiso CTS del usuario.
select s.id,s.session_number,s.session_date,s.revision,se.status as temporada,
  exists(select from public.planned_session_realizations r where r.session_id=s.id) as realizada,
  (select count(*) from public.planned_session_items i where i.session_id=s.id and i.kind='library_task') as copias,
  has_function_privilege('authenticated','public.save_planned_session_library_video_links_v1(uuid,uuid,integer,jsonb)','execute') as ejecutable_v1
from public.planned_training_sessions s join public.club_team_seasons c on c.id=s.club_team_season_id
join public.club_seasons se on se.id=c.season_id
where c.id='961970c8-0fcf-4c45-94d6-787647619c61' and s.session_number=4;

select a.revision,a.occurred_at,a.event_type,a.changed_sections
from public.planned_session_audit_events a join public.planned_training_sessions s on s.id=a.session_id
where s.club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61' and s.session_number=4
order by a.revision desc limit 15;
