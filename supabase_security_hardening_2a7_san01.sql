-- NEXO CLUB - Seguridad SAN-01
-- Correccion del trigger de invalidacion de sanciones
BEGIN;
SET LOCAL lock_timeout = '5s';
CREATE OR REPLACE FUNCTION public.invalidate_suspension_link_2a4()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'pg_catalog'
AS $function$
DECLARE
    v_jugador_id uuid;
BEGIN
    IF TG_TABLE_SCHEMA = 'public' AND TG_TABLE_NAME = 'jugadores' THEN
        v_jugador_id := OLD.id;
    ELSIF TG_TABLE_SCHEMA = 'public' AND TG_TABLE_NAME = 'legacy_jugador_cts_links_v1' THEN
        v_jugador_id := OLD.jugador_id;
    ELSE
        RAISE EXCEPTION 'Origen de invalidacion no autorizado' USING ERRCODE = '42501';
    END IF;
    DELETE FROM public.suspension_cycle_context_2a4 proof
    WHERE proof.jugador_id = v_jugador_id;
    RETURN NULL;
END;
$function$;
COMMIT;
