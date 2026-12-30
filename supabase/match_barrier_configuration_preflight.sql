-- Lectura únicamente: comprobar la columna antes de instalar la migración.
select table_schema, table_name, column_name, data_type
from information_schema.columns
where table_schema = 'public'
  and table_name = 'partidos'
  and column_name = 'barrier_configuration';
