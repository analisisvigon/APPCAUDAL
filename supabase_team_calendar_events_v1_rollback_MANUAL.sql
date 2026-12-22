-- Retirada reversible de la interfaz de escritura y lectura. Conserva eventos y autoría.
-- Reinstalar los grants del MANUAL y mantener la tabla para reactivar.
begin;
revoke all on public.team_calendar_events from public, anon, authenticated;
revoke all on function public.save_team_calendar_event_v1(uuid,uuid,integer,jsonb),
  public.delete_team_calendar_event_v1(uuid,uuid,integer),
  public.lock_team_calendar_scope_v1(uuid) from public, anon, authenticated;
commit;
