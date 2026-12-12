-- Ensayo opcional. SOLO en una base aislada con usuarios de prueba y migración instalada.
-- Selecciona un CTS abierto con OWNER y STAFF de prueba y catálogo vacío para su equipo.
-- Las escrituras de este ensayo se revierten al final. No usar en producción.
begin;
set local lock_timeout = '4s';
set local statement_timeout = '30s';

do $fixtures$
declare v record;
begin
  select c.id cts, c.team_id, o.user_id as owner_user, m.user_id as staff_user into v
  from public.club_team_seasons c
  join public.club_teams t on (t.id,t.club_id) = (c.team_id,c.club_id) and t.is_active
  join public.club_seasons s on (s.id,s.club_id) = (c.season_id,c.club_id) and s.is_active and s.status = 'open'
  join public.club_memberships o on o.club_id = c.club_id and o.is_active and o.role = 'owner'
  join public.club_team_season_permissions p on (p.club_team_season_id,p.club_id) = (c.id,c.club_id)
  join public.club_memberships m on (m.id,m.club_id) = (p.membership_id,p.club_id) and m.is_active and m.role = 'staff'
  where not exists (select 1 from public.training_objective_families f where f.team_id = c.team_id)
  order by c.id limit 1;
  if not found then raise exception 'Se requiere un CTS de prueba con OWNER, STAFF y catálogo vacío.'; end if;
  perform set_config('nexo.test_cts',v.cts::text,true);
  perform set_config('nexo.test_team',v.team_id::text,true);
  perform set_config('nexo.test_owner',v.owner_user::text,true);
  perform set_config('nexo.test_staff',v.staff_user::text,true);
  perform set_config('request.jwt.claim.sub',v.owner_user::text,true);
end;
$fixtures$;

set local role authenticated;
do $owner$
declare c uuid := current_setting('nexo.test_cts')::uuid; t uuid := current_setting('nexo.test_team')::uuid;
  objective public.training_objectives%rowtype; actual jsonb;
begin
  perform public.seed_training_objectives_v1(c);
  if (select count(*) from public.training_objective_families where team_id = t) <> 11 or
     (select count(*) from public.training_objectives where team_id = t) <> 121 then
    raise exception 'La semilla no entregó el catálogo inicial completo';
  end if;
  select * into strict objective from public.training_objectives where team_id = t and name = 'Presión tras pérdida';
  actual := public.save_training_objective_v1(c,'objective',objective.id,1,'Presión inmediata','Personalizada',12,objective.family_id,true);
  perform public.seed_training_objectives_v1(c);
  if (select count(*) from public.training_objectives where team_id = t) <> 121 or not exists (
    select 1 from public.training_objectives where id = objective.id and name = 'Presión inmediata'
      and sort_order = 12 and description = 'Personalizada' and archived_at is not null and created_by = objective.created_by
  ) then raise exception 'Repetir la semilla alteró una personalización o duplicó filas'; end if;
  begin
    perform public.save_training_objective_v1(c,'objective',objective.id,1,'Obsoleto',null,12,objective.family_id,false);
    raise exception 'Se aceptó una revisión obsoleta';
  exception when sqlstate 'PT409' then null;
  end;
  actual := public.save_training_objective_v1(c,'objective',objective.id,2,'Presión inmediata','Personalizada',12,objective.family_id,false);
  if actual->>'id' is distinct from objective.id::text or actual->>'archived_at' is not null then
    raise exception 'La reactivación no conservó la identidad';
  end if;
  perform set_config('nexo.test_seed_id',objective.id::text,true);
end;
$owner$;

select set_config('request.jwt.claim.sub', current_setting('nexo.test_staff'), true);
do $staff$
declare c uuid := current_setting('nexo.test_cts')::uuid; f uuid; v jsonb;
begin
  if not exists (select 1 from public.training_objectives where id = current_setting('nexo.test_seed_id')::uuid) then
    raise exception 'STAFF autorizado no ve el catálogo compartido';
  end if;
  v := public.save_training_objective_v1(c,'family',null,null,'Familia de prueba',null,1000,null,false);
  f := (v->>'id')::uuid;
  v := public.save_training_objective_v1(c,'objective',null,null,'Apóyo sintético',null,1000,f,false);
  if v->>'created_by' is distinct from auth.uid()::text then raise exception 'Autoría incorrecta'; end if;
  perform set_config('nexo.test_custom_id',v->>'id',true);
  begin
    perform public.save_training_objective_v1(c,'objective',null,null,E'  APOYO\t  SINTETICO ',null,1000,f,false);
    raise exception 'Se aceptó un objetivo equivalente';
  exception when unique_violation then null;
  end;
  begin
    perform public.save_training_objective_v1(c,'objective',(v->>'id')::uuid,1,'Cambio STAFF',null,1000,f,true);
    raise exception 'STAFF pudo modificar o archivar un objetivo';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.seed_training_objectives_v1(c);
    raise exception 'STAFF pudo instalar la semilla';
  exception when insufficient_privilege then null;
  end;
end;
$staff$;

select set_config('request.jwt.claim.sub', current_setting('nexo.test_owner'), true);
do $shared$
begin
  if not exists (select 1 from public.training_objectives where id = current_setting('nexo.test_custom_id')::uuid) then
    raise exception 'OWNER no puede reutilizar lo creado por STAFF';
  end if;
end;
$shared$;

select set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
do $unauthorized$
begin
  if public.can_read_training_objectives_v1(current_setting('nexo.test_team')::uuid) is not false
     or exists (select 1 from public.training_objectives where id = current_setting('nexo.test_seed_id')::uuid) then
    raise exception 'Una identidad sin membresía pudo leer el catálogo';
  end if;
  begin
    perform public.save_training_objective_v1(current_setting('nexo.test_cts')::uuid,'family',null,null,'Fuera de ámbito',null,1000,null,false);
    raise exception 'Una identidad sin membresía pudo escribir';
  exception when insufficient_privilege then null;
  end;
end;
$unauthorized$;
reset role;

select 'OK · catálogo, persistencia, duplicados, CAS, autoría y RLS de las identidades de prueba' as resultado;
rollback;
