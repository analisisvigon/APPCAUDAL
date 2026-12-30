-- Preparada para revisión e instalación manual. No ejecutar desde la aplicación.
alter table public.partidos
  add column if not exists barrier_configuration jsonb null;

comment on column public.partidos.barrier_configuration is
  'Configuración de barrera defensiva de la hoja de impresión, aislada por partido.';

-- La tabla partidos ya aplica los permisos CTS/RLS de edición. Esta columna no
-- introduce relaciones ni modifica convocatoria, alineación o estadísticas.
