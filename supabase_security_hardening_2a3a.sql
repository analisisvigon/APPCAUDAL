-- NEXO CLUB - Auditoria de seguridad 2A.3.A
-- Aislamiento de ABP por partido y CTS

BEGIN;

DO $$
DECLARE
    t record;
BEGIN
    FOR t IN
        SELECT *
        FROM (VALUES
            ('match_set_piece_diagrams', 'diagrams'),
            ('match_set_piece_notes', 'notes'),
            ('match_set_piece_takers', 'takers')
        ) AS x(tabla, sufijo)
    LOOP
        EXECUTE format(
            'DROP POLICY %I ON public.%I',
            'Authenticated staff can write match set piece ' || t.sufijo,
            t.tabla
        );

        EXECUTE format(
            'ALTER POLICY %I ON public.%I
             USING (public.can_read_match(partido_id))',
            'Authenticated staff can read match set piece ' || t.sufijo,
            t.tabla
        );

        EXECUTE format(
            'CREATE POLICY %I ON public.%I
             FOR INSERT TO authenticated
             WITH CHECK (public.can_write_match(partido_id))',
            t.tabla || '_cts_insert',
            t.tabla
        );

        EXECUTE format(
            'CREATE POLICY %I ON public.%I
             FOR UPDATE TO authenticated
             USING (public.can_write_match(partido_id))
             WITH CHECK (public.can_write_match(partido_id))',
            t.tabla || '_cts_update',
            t.tabla
        );

        EXECUTE format(
            'CREATE POLICY %I ON public.%I
             FOR DELETE TO authenticated
             USING (public.can_write_match(partido_id))',
            t.tabla || '_cts_delete',
            t.tabla
        );
    END LOOP;
END $$;

COMMIT;
