-- Solo base aislada. Introducir UUID de un CTS de prueba, dos actividades nuevas
-- (libre y Biblioteca) de una sesión realizada, y tres usuarios sintéticos.
-- Todo el ensayo termina en ROLLBACK.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '30s';

do $$
declare
  c uuid := null; -- CTS sintético abierto
  f uuid := null; -- Actividad libre
  l uuid := null; -- Actividad de Biblioteca
  o uuid := null; -- Usuario OWNER
  s uuid := null; -- Usuario STAFF autorizado
  p uuid := null; -- Usuario PLAYER
begin
  if num_nonnulls(c,f,l,o,s,p) <> 6 then raise exception 'Introduce los seis UUID sintéticos'; end if;
  if (select count(*) from public.planned_session_items i
      join public.planned_training_sessions ps on ps.id = i.session_id and ps.club_team_season_id = c
      join public.planned_session_realizations r on r.session_id = ps.id
      where (i.id = f and i.kind = 'free' or i.id = l and i.kind = 'library_task')) <> 2
     or exists (select 1 from public.planned_session_item_classification_corrections where item_id in (f,l))
  then raise exception 'Se requieren dos actividades realizadas de prueba sin correcciones'; end if;
  perform set_config('nexo.test_fixture', jsonb_build_object('cts',c,'free',f,'library',l,'owner',o,'staff',s,'player',p)::text, true);
  perform set_config('request.jwt.claim.sub', o::text, true);
end $$;

set local role authenticated;
do $$
declare
  f jsonb := current_setting('nexo.test_fixture')::jsonb;
  c uuid := (f->>'cts')::uuid;
  lib uuid := (f->>'library')::uuid;
  free uuid := (f->>'free')::uuid;
  correction jsonb := '{"task_type":"rondos","game_phase":"defensive","game_moment":"mid_block"}';
  empty_value jsonb := '{"task_type":null,"game_phase":null,"game_moment":null}';
  item_before jsonb;
  objectives_before jsonb;
begin
  select to_jsonb(i) into strict item_before from public.planned_session_items i where i.id = lib;
  select to_jsonb(i) into objectives_before from public.planned_session_item_objectives i where i.item_id = lib;
  perform public.correct_planned_activity_classification_v1(c, lib, 0, correction, null);
  perform set_config('request.jwt.claim.sub', f->>'staff', true);
  if not exists (
    select 1 from public.planned_session_item_classification_corrections x where x.item_id = lib and x.revision = 1
      and x.correction = correction and x.correction_history->0->>'actor' = f->>'owner'
  ) then raise exception 'El STAFF no puede leer la corrección del OWNER'; end if;
  begin
    perform public.correct_planned_activity_classification_v1(c, lib, 0, empty_value, null);
    raise exception 'Se aceptó una revisión obsoleta';
  exception when sqlstate 'PT409' then null;
  end;
  begin
    perform public.correct_planned_activity_classification_v1(c, lib, 1,
      '{"task_type":null,"game_phase":"defensive","game_moment":"finishing"}', null);
    raise exception 'Se aceptó una combinación incompatible';
  exception when invalid_parameter_value then null;
  end;
  perform public.correct_planned_activity_classification_v1(c, lib, 1, empty_value, null);
  perform public.correct_planned_activity_classification_v1(c, free, 0, correction,
    (select statistical_classification from public.planned_session_items where id = free));
  if (select to_jsonb(i) from public.planned_session_items i where i.id = lib) is distinct from item_before
     or (select to_jsonb(i) from public.planned_session_item_objectives i where i.item_id = lib) is distinct from objectives_before
     or not exists (select 1 from public.planned_session_item_classification_corrections x where x.item_id = lib
       and x.revision = 2 and x.correction = empty_value and x.correction_history->1->>'actor' = f->>'staff')
  then raise exception 'Se alteró el original, los objetivos o el historial de correcciones'; end if;

  begin
    update public.planned_session_item_classification_corrections set correction = empty_value where item_id = lib;
    raise exception 'La escritura directa no fue rechazada';
  exception when insufficient_privilege then null;
  end;
  perform set_config('request.jwt.claim.sub', f->>'player', true);
  begin
    perform public.correct_planned_activity_classification_v1(c, lib, 2, empty_value, null);
    raise exception 'Un PLAYER pudo corregir';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

-- Revocación solo sobre el CTS sintético.
delete from public.club_team_season_permissions p using public.club_memberships m
where m.id = p.membership_id and m.user_id = (current_setting('nexo.test_fixture')::jsonb->>'staff')::uuid
  and p.club_team_season_id = (current_setting('nexo.test_fixture')::jsonb->>'cts')::uuid;
set local role authenticated;
do $$
declare f jsonb := current_setting('nexo.test_fixture')::jsonb;
begin
  perform set_config('request.jwt.claim.sub', f->>'staff', true);
  if exists (select 1 from public.planned_session_item_classification_corrections where item_id = (f->>'library')::uuid)
  then raise exception 'El STAFF revocado pudo leer la corrección'; end if;
  begin
    perform public.correct_planned_activity_classification_v1((f->>'cts')::uuid, (f->>'library')::uuid, 2,
      '{"task_type":null,"game_phase":null,"game_moment":null}', null);
    raise exception 'El STAFF revocado pudo corregir';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

with fixture as (select current_setting('nexo.test_fixture')::jsonb as f)
update public.club_seasons s
set status = 'closed', closed_at = clock_timestamp(), closed_by_membership_id = m.id
from fixture join public.club_team_seasons c on c.id = (fixture.f->>'cts')::uuid
join public.club_memberships m on m.club_id = c.club_id and m.user_id = (fixture.f->>'owner')::uuid
  and m.role = 'owner' and m.is_active
where s.id = c.season_id and s.club_id = c.club_id and s.status = 'open';

set local role authenticated;
do $$
declare f jsonb := current_setting('nexo.test_fixture')::jsonb;
begin
  perform set_config('request.jwt.claim.sub', f->>'owner', true);
  if not exists (select 1 from public.planned_session_item_classification_corrections where item_id = (f->>'library')::uuid)
  then raise exception 'El OWNER no pudo leer la corrección tras el cierre de temporada'; end if;
  begin
    perform public.correct_planned_activity_classification_v1((f->>'cts')::uuid, (f->>'library')::uuid, 2,
      '{"task_type":null,"game_phase":null,"game_moment":null}', null);
    raise exception 'El OWNER pudo corregir en temporada cerrada';
  exception when insufficient_privilege then null;
  end;
end $$;
reset role;

select 'OK · OWNER, STAFF, PLAYER, revocación, temporada cerrada, RLS, CAS e histórico' as resultado;
rollback;
