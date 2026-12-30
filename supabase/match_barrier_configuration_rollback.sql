-- Ejecutar manualmente solo si se autoriza retirar la funcionalidad.
-- La eliminación de la columna borra las configuraciones guardadas; exportarlas
-- antes si se necesita conservarlas.
alter table public.partidos drop column if exists barrier_configuration;
