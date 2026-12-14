begin read only;
with contract as (
  select 'public.planned_session_item_classification_corrections'::regclass as relation,
         'public.correct_planned_activity_classification_v1(uuid,uuid,integer,jsonb,jsonb)'::regprocedure as rpc
)
select public.planned_session_delete_contract_v1() as contrato_borrado,
  c.relrowsecurity and exists (
    select 1 from pg_policy policy where policy.polrelid = c.oid and policy.polcmd = 'r'
      and policy.polname = 'planned_activity_classification_corrections_read'
      and policy.polroles = array['authenticated'::regrole::oid]
      and pg_get_expr(policy.polqual, policy.polrelid) like '%can_read_club_team_season%'
  ) as lectura_rls,
  has_table_privilege('authenticated', c.oid, 'SELECT')
    and not has_table_privilege('anon', c.oid, 'SELECT,INSERT,UPDATE,DELETE,TRUNCATE')
    and not has_table_privilege('authenticated', c.oid, 'INSERT,UPDATE,DELETE,TRUNCATE')
    and not has_any_column_privilege('authenticated', c.oid, 'INSERT,UPDATE') as privilegios_tabla,
  p.prosecdef and p.proowner = 'postgres'::regrole and p.proconfig @> array['search_path=pg_catalog']
    and has_function_privilege('authenticated', p.oid, 'EXECUTE')
    and not has_function_privilege('anon', p.oid, 'EXECUTE')
    and not exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) acl
                    where acl.grantee = 0 and acl.privilege_type = 'EXECUTE') as privilegios_rpc,
  p.prosrc like '%lock_training_objective_session_scope_v2%' and p.prosrc like '%for update%'
    and p.prosrc like '%PT409%' and p.prosrc like '%planned_session_realizations%' as bloqueo_cas_realizacion,
  exists (select 1 from pg_trigger where tgrelid = 'public.planned_session_items'::regclass and
    tgname = 'planned_item_classification_correction_guard' and tgenabled = 'O') as proteccion_rpc_anterior,
  public.free_activity_classification_valid_v2('{"task_type":null,"game_phase":null,"game_moment":null}'::jsonb)
    and not public.free_activity_classification_valid_v2('{"game_phase":"defensive","game_moment":"finishing"}'::jsonb)
    as blanco_explicito_y_fase_momento
from contract join pg_class c on c.oid = contract.relation join pg_proc p on p.oid = contract.rpc;
rollback;
