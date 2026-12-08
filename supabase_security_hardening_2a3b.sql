-- NEXO CLUB - Auditoria de seguridad 2A.3.B
-- Seguridad del scouting rival
-- Aplicado en produccion: 2026-12-08

BEGIN;

DROP POLICY IF EXISTS "allow anon all equipo_rival_alineacion"
ON public.equipo_rival_alineacion;

DROP POLICY IF EXISTS "allow anon all equipo_rival_banquillo"
ON public.equipo_rival_banquillo;

DROP POLICY IF EXISTS "allow anon all jugadores_rivales"
ON public.jugadores_rivales;

ALTER POLICY "allow authenticated all equipo_rival_alineacion"
ON public.equipo_rival_alineacion
USING (public.is_app_staff())
WITH CHECK (public.is_app_staff());

ALTER POLICY "allow authenticated all equipo_rival_banquillo"
ON public.equipo_rival_banquillo
USING (public.is_app_staff())
WITH CHECK (public.is_app_staff());

ALTER POLICY "allow authenticated all jugadores_rivales"
ON public.jugadores_rivales
USING (public.is_app_staff())
WITH CHECK (public.is_app_staff());

DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'rival_scouting_legacy_imports',
        'rival_scouting_player_profiles',
        'rival_scouting_profiles'
    ]
    LOOP
        EXECUTE format(
            'ALTER POLICY %I ON public.%I
             USING (public.is_app_staff())',
            'Authenticated staff can read ' || t, t
        );

        EXECUTE format(
            'ALTER POLICY %I ON public.%I
             WITH CHECK (public.is_app_staff())',
            'Authenticated staff can insert ' || t, t
        );

        EXECUTE format(
            'ALTER POLICY %I ON public.%I
             USING (public.is_app_staff())
             WITH CHECK (public.is_app_staff())',
            'Authenticated staff can update ' || t, t
        );

        EXECUTE format(
            'ALTER POLICY %I ON public.%I
             USING (public.is_app_staff())',
            'Authenticated staff can delete ' || t, t
        );
    END LOOP;
END $$;

ALTER POLICY "Authenticated staff can create rival sync history"
ON public.rival_sync_history
WITH CHECK (public.is_app_staff());

ALTER POLICY "Authenticated staff can read rival sync history"
ON public.rival_sync_history
USING (public.is_app_staff());

DO $$
DECLARE
    t text;
BEGIN
    FOREACH t IN ARRAY ARRAY[
        'rival_scouting_evidence',
        'rival_scouting_connections'
    ]
    LOOP
        EXECUTE format(
            'ALTER POLICY %I ON public.%I
             USING (
                 public.is_app_staff()
                 AND (
                     partido_id IS NULL
                     OR public.can_read_match(partido_id)
                 )
             )',
            'Authenticated staff can read ' || t, t
        );

        EXECUTE format(
            'ALTER POLICY %I ON public.%I
             WITH CHECK (
                 public.is_app_staff()
                 AND (
                     partido_id IS NULL
                     OR public.can_write_match(partido_id)
                 )
             )',
            'Authenticated staff can insert ' || t, t
        );

        EXECUTE format(
            'ALTER POLICY %I ON public.%I
             USING (
                 public.is_app_staff()
                 AND (
                     partido_id IS NULL
                     OR public.can_write_match(partido_id)
                 )
             )
             WITH CHECK (
                 public.is_app_staff()
                 AND (
                     partido_id IS NULL
                     OR public.can_write_match(partido_id)
                 )
             )',
            'Authenticated staff can update ' || t, t
        );

        EXECUTE format(
            'ALTER POLICY %I ON public.%I
             USING (
                 public.is_app_staff()
                 AND (
                     partido_id IS NULL
                     OR public.can_write_match(partido_id)
                 )
             )',
            'Authenticated staff can delete ' || t, t
        );
    END LOOP;
END $$;

COMMIT;
