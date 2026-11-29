-- Solo lectura. Ejecutar después de instalar supabase_training_task_player_distribution_v1.sql.
with contract as (
  select
    to_regclass('public.training_tasks') is not null as table_ok,
    exists (
      select 1 from information_schema.columns
      where table_schema = 'public' and table_name = 'training_tasks'
        and column_name = 'player_distribution' and data_type = 'jsonb'
    ) as column_ok,
    to_regprocedure('public.training_task_player_distribution_valid(jsonb)') is not null as validator_ok,
    to_regprocedure('public.create_shared_training_task_v1(uuid,uuid,jsonb)') is not null as create_rpc_ok
), definitions as (
  select
    pg_get_functiondef('public.create_shared_training_task_v1(uuid,uuid,jsonb)'::regprocedure) as create_rpc,
    pg_get_functiondef('public.training_task_player_distribution_valid(jsonb)'::regprocedure) as validator
)
select contract.*,
  definitions.create_rpc ~ 'player_distribution' as rpc_accepts_distribution,
  definitions.create_rpc ~ 'training_task_library_links' as rpc_keeps_team_link,
  definitions.create_rpc ~ 'can_write_club_team_season' as rpc_keeps_cts_write_check,
  has_function_privilege('authenticated', 'public.training_task_player_distribution_valid(jsonb)', 'EXECUTE') as authenticated_can_validate_updates,
  not has_function_privilege('anon', 'public.training_task_player_distribution_valid(jsonb)', 'EXECUTE') as anon_cannot_validate,
  has_function_privilege('authenticated', 'public.create_shared_training_task_v1(uuid,uuid,jsonb)', 'EXECUTE') as authenticated_can_create,
  not has_function_privilege('anon', 'public.create_shared_training_task_v1(uuid,uuid,jsonb)', 'EXECUTE') as anon_cannot_create
from contract cross join definitions;

select conname, convalidated, pg_get_constraintdef(oid) as definition
from pg_constraint
where conrelid = 'public.training_tasks'::regclass
  and conname = 'training_tasks_player_distribution_check';

select
  public.training_task_player_distribution_valid('{"version":1,"teams":[6,6],"jokers":1,"goalkeepers":2}'::jsonb) as valid_two_teams,
  public.training_task_player_distribution_valid('{"version":1,"teams":[4,4,4,4],"jokers":0,"goalkeepers":0}'::jsonb) as valid_four_teams,
  not public.training_task_player_distribution_valid('{"version":1,"teams":[6,-1],"jokers":1,"goalkeepers":2}'::jsonb) as rejects_negative,
  not public.training_task_player_distribution_valid('{"version":1,"teams":[6,6],"jokers":1.5,"goalkeepers":2}'::jsonb) as rejects_decimal,
  not public.training_task_player_distribution_valid('{"version":1,"teams":[6,6],"jokers":1,"goalkeepers":2,"extra":true}'::jsonb) as rejects_unknown_key;

select
  count(*) as total_tasks,
  count(*) filter (where player_distribution is null) as historical_text_tasks,
  count(*) filter (where player_distribution is not null) as structured_tasks,
  count(*) filter (
    where player_distribution is not null
      and not public.training_task_player_distribution_valid(player_distribution)
  ) as invalid_structured_tasks
from public.training_tasks;

select id, name, players_spec, players_min, players_max, player_distribution
from public.training_tasks
where player_distribution is not null
order by created_at desc, id
limit 50;
