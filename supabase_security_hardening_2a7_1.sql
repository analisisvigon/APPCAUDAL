-- NEXO CLUB - Seguridad 2A.7.1
-- Limpieza final de privilegios anonimos
-- Aplicado en produccion: 2026-12-10
BEGIN;
SET LOCAL lock_timeout = '5s';
REVOKE ALL PRIVILEGES ON TABLE public.app_config, public.legacy_own_player_migration, public.legacy_rival_player_migration, public.player_merge_history, public.player_positions, public.player_scouting_traits, public.player_sources, public.player_team_memberships, public.players_database, public.rival_sync_history, public.rpe_entries, public.tactical_play_templates, public.training_library, public.training_sessions, public.wellness_entries FROM anon;
GRANT EXECUTE ON FUNCTION public.project_global_player_shirt_name_on_legacy_insert(), public.set_club_core_updated_at(), public.set_training_load_updated_at(), public.set_updated_at(), public.sync_global_player_shirt_name_to_legacy(), public.touch_updated_at() TO authenticated, service_role;
REVOKE EXECUTE ON FUNCTION public.project_global_player_shirt_name_on_legacy_insert(), public.set_club_core_updated_at(), public.set_training_load_updated_at(), public.set_updated_at(), public.sync_global_player_shirt_name_to_legacy(), public.touch_updated_at() FROM anon, PUBLIC;
COMMIT;
