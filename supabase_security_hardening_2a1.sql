-- NEXO CLUB - Auditoria de seguridad 2A.1
-- Aplicado en produccion: 2026-12-07

BEGIN;

DROP POLICY IF EXISTS "allow anon all tipos_evento_post"
ON public.tipos_evento_post;

REVOKE ALL PRIVILEGES
ON TABLE public.tipos_evento_post
FROM anon;

REVOKE TRUNCATE, TRIGGER
ON ALL TABLES IN SCHEMA public
FROM anon, authenticated;

REVOKE ALL PRIVILEGES
ON ALL SEQUENCES IN SCHEMA public
FROM anon;

REVOKE UPDATE
ON ALL SEQUENCES IN SCHEMA public
FROM authenticated;

REVOKE SELECT ON
    public.global_player_coverage_by_team,
    public.own_player_migration_audit,
    public.player_possible_duplicates
FROM anon;

COMMIT;
