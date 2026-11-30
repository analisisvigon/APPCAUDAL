-- Install before deploying V2. No historical values are populated.
begin;
select pg_advisory_xact_lock(hashtextextended('nexo:free_activity_classification:v2',0));

create function public.free_activity_classification_valid_v2(v jsonb)
returns boolean language sql immutable set search_path=pg_catalog as $$
select v is null or coalesce(
  jsonb_typeof(v)='object'
  and v-array['task_type','game_phase','game_moment']::text[]='{}'::jsonb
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
alter table public.planned_session_items add column statistical_classification jsonb;
alter table public.planned_session_items add constraint planned_item_classification_v2 check (
  public.free_activity_classification_valid_v2(statistical_classification)
  and (kind='free' or statistical_classification is null)
);

create function public.can_classify_free_activities_v2(p_cts_id uuid)
returns boolean language sql stable security definer set search_path=pg_catalog as $$
select auth.uid() is not null
  and public.can_write_club_team_season(p_cts_id) is true
  and exists(select 1 from public.club_team_seasons c
    join public.club_seasons s on s.id=c.season_id and s.club_id=c.club_id
    where c.id=p_cts_id and s.status='open')
$$;

-- Standalone metadata edit: CAS on classification, no session revision or realization mutation.
-- Existing item guards remain enabled and run normally.
create function public.classify_free_activity_v2(p_cts_id uuid,p_item_id uuid,p_expected jsonb,p_value jsonb)
returns void language plpgsql security definer set search_path=pg_catalog as $$
declare v_item public.planned_session_items%rowtype; v_session uuid; v_club uuid;
  v_actor uuid; v_role text; v_status text;
begin
  if public.can_classify_free_activities_v2(p_cts_id) is not true then
    raise exception 'Clasificación no autorizada o temporada cerrada' using errcode='42501';
  end if;
  -- Serialize against season closure as well as ordinary session saves.
  select s.status,c.club_id into v_status,v_club from public.club_seasons s join public.club_team_seasons c
    on c.season_id=s.id and c.club_id=s.club_id where c.id=p_cts_id for update of s;
  if v_status is distinct from 'open' or public.can_write_club_team_season(p_cts_id) is not true then
    raise exception 'Permiso revocado o temporada cerrada' using errcode='42501';
  end if;
  select s.id into strict v_session from public.planned_training_sessions s
    join public.planned_session_items i on i.session_id=s.id
    where i.id=p_item_id and s.club_team_season_id=p_cts_id for update of s;
  select m.id,m.role into v_actor,v_role from public.club_memberships m
    where m.club_id=v_club and m.user_id=auth.uid() and m.is_active
      and m.role in ('owner','admin','staff') order by m.id limit 1 for share of m;
  if not found then raise exception 'Membresía revocada' using errcode='42501'; end if;
  if v_role='staff' then
    perform 1 from public.club_team_season_permissions p
      where p.membership_id=v_actor and p.club_id=v_club and p.club_team_season_id=p_cts_id for share of p;
    if not found then raise exception 'Asignación revocada' using errcode='42501'; end if;
  end if;
  if public.can_write_club_team_season(p_cts_id) is not true then
    raise exception 'Permiso revocado' using errcode='42501';
  end if;
  select * into strict v_item from public.planned_session_items where id=p_item_id and session_id=v_session for update;
  if v_item.kind is distinct from 'free' then raise exception 'Solo actividades libres' using errcode='23514'; end if;
  if v_item.statistical_classification is distinct from p_expected then
    raise exception 'Clasificación modificada por otro usuario; actualiza antes de reintentar' using errcode='40001';
  end if;
  if not public.free_activity_classification_valid_v2(p_value) then
    raise exception 'Clasificación incompatible' using errcode='23514';
  end if;
  update public.planned_session_items set statistical_classification=p_value
    where id=p_item_id and statistical_classification is distinct from p_value;
end $$;

-- Adapter: the installed save functions keep every existing validation, including
-- board validation, snapshots, CAS, permissions and item removal checks.
create function public.save_planned_session_classification_v2(p_payload jsonb,p_use_03c boolean)
returns integer language plpgsql security definer set search_path=pg_catalog as $$
declare v_slot jsonb; v_item jsonb; v_slots jsonb='[]'; v_items jsonb;
  v_result integer; v_expected jsonb; v_classification jsonb; v_session uuid;
begin
  if p_payload-array['p_session_id','p_expected_revision','p_session_date','p_header','p_slots',
    'p_requested_number','p_removed_slot_ids','p_removed_item_ids']::text[] <> '{}'::jsonb then
    raise exception 'Contrato de guardado desconocido' using errcode='23514';
  end if;
  v_session := (p_payload->>'p_session_id')::uuid;
  -- Only transform JSON before delegation. The installed RPC owns all locks,
  -- authorization, numbering, revision and historical state/audit comparisons.
  if jsonb_typeof(p_payload->'p_slots') is distinct from 'array' then
    raise exception 'Franjas inválidas' using errcode='22023';
  end if;
  for v_slot in select value from jsonb_array_elements(p_payload->'p_slots') loop
    if jsonb_typeof(v_slot->'items') is distinct from 'array' then
      raise exception 'Actividades inválidas' using errcode='22023';
    end if;
    v_items := '[]';
    for v_item in select value from jsonb_array_elements(v_slot->'items') loop
      if v_item ? 'statistical_classification' and (v_item->>'kind' <> 'free' or
        not public.free_activity_classification_valid_v2(nullif(v_item->'statistical_classification','null'::jsonb))) then
        raise exception 'Clasificación inválida' using errcode='23514';
      end if;
      if (v_item ? 'statistical_classification') <> (v_item ? 'statistical_classification_expected')
         or (v_item ? 'statistical_classification' and v_item->>'kind' is distinct from 'free') then
        raise exception 'Contrato de clasificación inválido' using errcode='23514';
      end if;
      v_items := v_items || jsonb_build_array(v_item-array['statistical_classification','statistical_classification_expected']);
    end loop;
    v_slots := v_slots || jsonb_build_array(jsonb_set(v_slot,'{items}',v_items));
  end loop;
  if p_use_03c then
    v_result := public.save_planned_session_03c(v_session,(p_payload->>'p_expected_revision')::integer,
      (p_payload->>'p_session_date')::date,p_payload->'p_header',v_slots,(p_payload->>'p_requested_number')::integer,
      array(select jsonb_array_elements_text(p_payload->'p_removed_slot_ids'))::uuid[],
      array(select jsonb_array_elements_text(p_payload->'p_removed_item_ids'))::uuid[]);
  else
    v_result := public.save_planned_session(v_session,(p_payload->>'p_expected_revision')::integer,
      (p_payload->>'p_session_date')::date,p_payload->'p_header',v_slots,(p_payload->>'p_requested_number')::integer,
      array(select jsonb_array_elements_text(p_payload->'p_removed_slot_ids'))::uuid[],
      array(select jsonb_array_elements_text(p_payload->'p_removed_item_ids'))::uuid[]);
  end if;
  for v_slot in select value from jsonb_array_elements(p_payload->'p_slots') loop
    for v_item in select value from jsonb_array_elements(v_slot->'items') loop
      if v_item->>'kind'='free' and v_item ? 'statistical_classification' then
        v_expected := nullif(v_item->'statistical_classification_expected','null'::jsonb);
        v_classification := nullif(v_item->'statistical_classification','null'::jsonb);
        perform 1 from public.planned_session_items
          where id=(v_item->>'id')::uuid and session_id=v_session and kind='free'
            and statistical_classification is not distinct from v_expected for update;
        if not found then
          raise exception 'Actividad eliminada o clasificación modificada; recarga la sesión' using errcode='40001';
        end if;
        if v_expected is distinct from v_classification then
          update public.planned_session_items set statistical_classification=v_classification
            where id=(v_item->>'id')::uuid and session_id=v_session and kind='free';
        end if;
      end if;
    end loop;
  end loop;
  return v_result;
end $$;

alter function public.free_activity_classification_valid_v2(jsonb) owner to postgres;
alter function public.can_classify_free_activities_v2(uuid) owner to postgres;
alter function public.classify_free_activity_v2(uuid,uuid,jsonb,jsonb) owner to postgres;
alter function public.save_planned_session_classification_v2(jsonb,boolean) owner to postgres;
revoke all on function public.free_activity_classification_valid_v2(jsonb),
  public.can_classify_free_activities_v2(uuid),public.classify_free_activity_v2(uuid,uuid,jsonb,jsonb),
  public.save_planned_session_classification_v2(jsonb,boolean) from public,anon,authenticated;
grant execute on function public.free_activity_classification_valid_v2(jsonb),
  public.can_classify_free_activities_v2(uuid),public.classify_free_activity_v2(uuid,uuid,jsonb,jsonb),
  public.save_planned_session_classification_v2(jsonb,boolean) to authenticated;
commit;
