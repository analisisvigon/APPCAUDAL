-- Incremental extension for installations that already have classification V2.
begin;
select pg_advisory_xact_lock(hashtextextended('nexo:free_activity_classification:review:v1', 0));

do $$
begin
  if to_regclass('public.planned_session_items') is null
     or not exists (select 1 from pg_attribute where attrelid='public.planned_session_items'::regclass
       and attname='statistical_classification' and not attisdropped)
     or to_regprocedure('public.free_activity_classification_valid_v2(jsonb)') is null
     or to_regprocedure('public.classify_free_activity_v2(uuid,uuid,jsonb,jsonb)') is null then
    raise exception 'La clasificación V2 instalada no cumple el contrato previo requerido';
  end if;
end $$;

create or replace function public.free_activity_classification_valid_v2(v jsonb)
returns boolean language sql immutable set search_path=pg_catalog as $$
select v is null or coalesce(
  jsonb_typeof(v)='object'
  and v-array['task_type','game_phase','game_moment','reviewed']::text[]='{}'::jsonb
  and (not (v ? 'reviewed') or v->'reviewed'='null'::jsonb or jsonb_typeof(v->'reviewed')='boolean')
  and (v->>'task_type' is null or v->>'task_type'=any(array[
    'warm_up','passing_patterns','rondos','possession_games','positional_games',
    'directed_actions','attack_defense','finishing','small_sided_games',
    'double_boxes','conditioned_games','set_pieces','position_specific']))
  and (v->>'game_phase' is null or v->>'game_phase'=any(array['offensive','defensive','transition','set_piece']))
  and (v->>'game_moment' is null or case v->>'game_phase'
    when 'offensive' then v->>'game_moment'=any(array['build_up','creation','finishing'])
    when 'defensive' then v->>'game_moment'=any(array['high_block','mid_block','low_block'])
    when 'transition' then v->>'game_moment'=any(array['offensive_transition','defensive_transition'])
    when 'set_piece' then v->>'game_moment'=any(array['offensive_set_piece','defensive_set_piece'])
    else false end),false)
$$;

alter function public.free_activity_classification_valid_v2(jsonb) owner to postgres;
revoke all on function public.free_activity_classification_valid_v2(jsonb) from public,anon,authenticated;
grant execute on function public.free_activity_classification_valid_v2(jsonb) to authenticated;

do $$
begin
  if public.free_activity_classification_valid_v2('{"reviewed":true}'::jsonb) is not true
     or public.free_activity_classification_valid_v2('{"task_type":null,"game_phase":null,"game_moment":null,"reviewed":false}'::jsonb) is not true
     or public.free_activity_classification_valid_v2('{"reviewed":"true"}'::jsonb) is not false
     or public.free_activity_classification_valid_v2('{"reviewed":true,"unknown":1}'::jsonb) is not false then
    raise exception 'El contrato de revisión manual no es válido';
  end if;
end $$;
commit;
