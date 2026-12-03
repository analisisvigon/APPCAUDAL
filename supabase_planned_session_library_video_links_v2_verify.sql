-- Solo lectura.
select public.planned_session_library_video_links_ready_v2() as rpc_lista,
  has_function_privilege('authenticated','public.save_planned_session_library_video_links_v2(uuid,uuid,integer,jsonb)','execute') as authenticated_ok,
  not has_function_privilege('anon','public.save_planned_session_library_video_links_v2(uuid,uuid,integer,jsonb)','execute') as anon_bloqueado,
  not has_column_privilege('authenticated','public.planned_session_items','library_video_edits','UPDATE') as escritura_directa_bloqueada;

select i.id, jsonb_array_length(i.library_video_edits) as cambios,
  i.library_video_edits->-1->>'edited_at' as ultima_edicion,
  i.library_video_edits->-1->>'membership_id' as autor,
  i.library_video_edits->-1->>'video_url' is not null as complemento_con_url
from public.planned_session_items i join public.planned_training_sessions s on s.id=i.session_id
where s.club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61' and s.session_number=4
  and i.library_video_edits is not null;
