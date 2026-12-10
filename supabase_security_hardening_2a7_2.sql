-- NEXO CLUB - Seguridad 2A.7.2
-- Eliminar privilegios anonimos residuales en vistas
BEGIN;
SET LOCAL lock_timeout = '5s';
REVOKE ALL PRIVILEGES ON TABLE public.global_player_coverage_by_team, public.own_player_migration_audit, public.player_possible_duplicates FROM anon;
COMMIT;
