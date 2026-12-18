-- Reversión sin pérdida. La tabla y RLS se conservan; el archivo queda inaccesible desde la app.
-- Reinstalar las concesiones de la migración para recuperar el acceso.
begin;
revoke all on public.external_training_sessions from authenticated, anon, public;
revoke update (revision,title,observed_team,category,coach,player_count,goalkeeper_count,session_date,objectives,document) on public.external_training_sessions from authenticated;
commit;
