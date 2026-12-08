-- NEXO CLUB - Auditoria de seguridad 2A.2
-- Separacion STAFF y PLAYER
-- Aplicado en produccion: 2026-12-07

BEGIN;

ALTER POLICY "allow authenticated all app_config"
ON public.app_config
USING (public.is_app_staff())
WITH CHECK (public.is_app_staff());

ALTER POLICY "allow authenticated all tipos_evento_post"
ON public.tipos_evento_post
USING (public.is_app_staff())
WITH CHECK (public.is_app_staff());

ALTER POLICY "Authenticated staff can write training library"
ON public.training_library
USING (public.is_app_staff())
WITH CHECK (public.is_app_staff());

ALTER POLICY "Authenticated staff can read training library"
ON public.training_library
USING (public.is_app_staff());

ALTER POLICY "Authenticated staff can delete legacy_rival_player_migration"
ON public.legacy_rival_player_migration
USING (public.is_app_staff());

ALTER POLICY "Authenticated staff can insert legacy_rival_player_migration"
ON public.legacy_rival_player_migration
WITH CHECK (public.is_app_staff());

ALTER POLICY "Authenticated staff can read legacy_rival_player_migration"
ON public.legacy_rival_player_migration
USING (public.is_app_staff());

ALTER POLICY "Authenticated staff can update legacy_rival_player_migration"
ON public.legacy_rival_player_migration
USING (public.is_app_staff())
WITH CHECK (public.is_app_staff());

ALTER POLICY "Authenticated staff can delete player_merge_history"
ON public.player_merge_history
USING (public.is_app_staff());

ALTER POLICY "Authenticated staff can insert player_merge_history"
ON public.player_merge_history
WITH CHECK (public.is_app_staff());

ALTER POLICY "Authenticated staff can read player_merge_history"
ON public.player_merge_history
USING (public.is_app_staff());

ALTER POLICY "Authenticated staff can update player_merge_history"
ON public.player_merge_history
USING (public.is_app_staff())
WITH CHECK (public.is_app_staff());

COMMIT;
