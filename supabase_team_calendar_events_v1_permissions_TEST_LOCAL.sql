-- Ejecutar solo en una base local desechable con Club Core y la migración instalados.
-- psql -v owner_id=... -v staff_id=... -v admin_id=... -v denied_id=... -v cts_id=... -v closed_cts_id=... -f ...
-- Los cuatro usuarios y los contextos corresponden a fixtures locales. STAFF tiene acceso al CTS abierto.
\set ON_ERROR_STOP on
begin;
select set_config('agenda.owner', :'owner_id', true), set_config('agenda.staff', :'staff_id', true),
  set_config('agenda.admin', :'admin_id', true), set_config('agenda.denied', :'denied_id', true),
  set_config('agenda.cts', :'cts_id', true), set_config('agenda.closed', :'closed_cts_id', true);
create temporary table agenda_test_payload as
select jsonb_build_object('type','travel','title','Prueba local','start_date',s.starts_on,'end_date',s.starts_on,
  'all_day',false) as payload
from public.club_team_seasons c join public.club_seasons s on s.id=c.season_id
where c.id=current_setting('agenda.cts')::uuid;
grant select on agenda_test_payload to authenticated;
set local role authenticated;
do $$
declare c uuid := current_setting('agenda.cts')::uuid; event_id uuid := gen_random_uuid();
  p jsonb; e public.team_calendar_events; identity text;
begin
  select payload into strict p from agenda_test_payload;
  perform set_config('request.jwt.claim.sub',current_setting('agenda.owner'),true);
  e := public.save_team_calendar_event_v1(c,event_id,0,p);
  if e.revision<>1 or not exists(select 1 from public.team_calendar_events where id=event_id) then raise exception 'OWNER create/read'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('agenda.staff'),true);
  e := public.save_team_calendar_event_v1(c,event_id,1,p || '{"title":"Actualizado"}');
  if e.revision<>2 or e.title<>'Actualizado' then raise exception 'STAFF update'; end if;
  begin perform public.save_team_calendar_event_v1(c,event_id,1,p); raise exception 'Sin conflicto';
  exception when sqlstate 'PT409' then null; end;
  perform set_config('request.jwt.claim.sub',current_setting('agenda.admin'),true);
  if not exists(select 1 from public.team_calendar_events where id=event_id) then raise exception 'ADMIN read'; end if;
  perform set_config('request.jwt.claim.sub',current_setting('agenda.denied'),true);
  if exists(select 1 from public.team_calendar_events where id=event_id) then raise exception 'Lectura no autorizada'; end if;
  begin perform public.delete_team_calendar_event_v1(c,event_id,2); raise exception 'Borrado no autorizado';
  exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',current_setting('agenda.owner'),true);
  begin perform public.save_team_calendar_event_v1(current_setting('agenda.closed')::uuid,gen_random_uuid(),0,p);
    raise exception 'Escritura en temporada cerrada'; exception when insufficient_privilege then null; end;
  begin insert into public.team_calendar_events(club_team_season_id) values(c); raise exception 'DML directo';
    exception when insufficient_privilege then null; end;
  perform set_config('agenda.event',event_id::text,true);
end $$;
reset role;
-- Revocación real dentro de la transacción local.
delete from public.club_team_season_permissions p using public.club_memberships m
  where p.membership_id=m.id and m.user_id=current_setting('agenda.staff')::uuid
    and p.club_team_season_id=current_setting('agenda.cts')::uuid;
set local role authenticated;
do $$
begin
  perform set_config('request.jwt.claim.sub',current_setting('agenda.staff'),true);
  if exists(select 1 from public.team_calendar_events where id=current_setting('agenda.event')::uuid)
    then raise exception 'Revocación de lectura ineficaz'; end if;
  begin perform public.delete_team_calendar_event_v1(current_setting('agenda.cts')::uuid,current_setting('agenda.event')::uuid,2);
    raise exception 'Revocación de escritura ineficaz'; exception when insufficient_privilege then null; end;
  perform set_config('request.jwt.claim.sub',current_setting('agenda.owner'),true);
  perform public.delete_team_calendar_event_v1(current_setting('agenda.cts')::uuid,current_setting('agenda.event')::uuid,2);
  if exists(select 1 from public.team_calendar_events where id=current_setting('agenda.event')::uuid)
    then raise exception 'Borrado fallido'; end if;
end $$;
rollback;
