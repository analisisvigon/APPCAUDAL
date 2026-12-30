-- Lectura únicamente: verificar la columna y que no se hayan creado filas paralelas.
select count(*) filter (where barrier_configuration is not null) as configured_matches,
       count(*) as total_matches
from public.partidos;

select column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'partidos'
  and column_name = 'barrier_configuration';
