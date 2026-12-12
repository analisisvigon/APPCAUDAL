-- Retirada previa a las fases 2 y 3. Conservar un respaldo si hay uso del catálogo.
-- Este script se detiene si encuentra personalizaciones o dependencias externas.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

lock table public.training_objective_families, public.training_objectives in access exclusive mode;
do $verify$
begin
  if exists (select 1 from public.training_objective_families where seed_key is null or revision <> 1)
     or exists (select 1 from public.training_objectives where seed_key is null or revision <> 1) then
    raise exception 'Reversión detenida. El catálogo contiene datos personalizados y debe conservarse.';
  end if;
end;
$verify$;

drop function public.seed_training_objectives_v1(uuid);
drop function public.save_training_objective_v1(uuid,text,uuid,integer,text,text,integer,uuid,boolean);
drop function public.lock_training_objective_scope_v1(uuid,boolean);
drop table public.training_objectives;
drop table public.training_objective_families;
drop function public.can_read_training_objectives_v1(uuid);
drop function public.training_objective_name_key_v1(text);
notify pgrst, 'reload schema';
commit;
