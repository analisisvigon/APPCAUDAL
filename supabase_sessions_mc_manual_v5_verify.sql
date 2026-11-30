-- Solo lectura. Ejecutar tras instalar V5.
select
 (select btrim(replace(prosrc,E'\r',''),E' \t\n\r') from pg_catalog.pg_proc
  where oid=to_regprocedure('public.guard_planned_session_mc_v4()')) = $expected$begin
  if tg_op='DELETE' then return old; end if;
  if new.mc_number is not null and (new.mc_number<1 or new.mc_number>9999) then
    raise exception 'Número MC fuera de rango' using errcode='23514';
  end if;
  return new;
end$expected$ as contrato_manual,
 exists(select 1 from pg_catalog.pg_trigger where tgrelid='public.planned_training_sessions'::regclass
   and tgname='planned_sessions_mc_v4_guard' and tgfoid=to_regprocedure('public.guard_planned_session_mc_v4()')
   and tgtype=23 and tgenabled='O') as trigger_activo,
 has_function_privilege('authenticated','public.save_planned_session_mc_v4(uuid,integer,integer)','EXECUTE') as autenticado,
 not has_function_privilege('anon','public.save_planned_session_mc_v4(uuid,integer,integer)','EXECUTE') as anon_bloqueado,
 exists(select 1 from pg_catalog.pg_constraint where conrelid='public.planned_training_sessions'::regclass
  and conname='planned_sessions_mc_v4_check' and convalidated) as rango_validado,
 not exists(select 1 from public.planned_training_sessions where mc_number not between 1 and 9999) as datos_en_rango;
select id,club_team_season_id,session_date,session_number,mc_number,revision
from public.planned_training_sessions
where club_team_season_id='961970c8-0fcf-4c45-94d6-787647619c61'
 and (session_date in (date '2026-11-26',date '2026-11-29') or id='acd4da33-10cb-4339-a9a1-8e8bbe15ac5e')
order by session_date;
-- Estos SELECT acreditan estructura y conservación. Probar los permisos,
-- CAS y las asignaciones nuevas con identidades autenticadas en staging.

