-- NEXO CLUB - Seguridad PLAYER-02 y PLAYER-04
-- Bloqueo provisional de carga colectiva PLAYER
-- Pendiente de atribucion CTS y privacidad de medias
BEGIN;
SET LOCAL lock_timeout = '5s';
REVOKE EXECUTE ON FUNCTION public.get_my_team_load_evolution(date,date) FROM authenticated, anon, PUBLIC;
COMMIT;
