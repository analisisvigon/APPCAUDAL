-- Verificador de solo lectura para supabase_storage_escudos_write_hardening_v1.sql.
select
  not exists (
    select 1 from pg_policies
    where schemaname = 'storage' and tablename = 'objects'
      and policyname in ('allow delete escudos', 'allow update escudos', 'allow upload escudos')
  ) as escudos_write_policies_eliminadas,
  exists (
    select 1 from storage.buckets
    where id = 'escudos' or name = 'escudos'
  ) as bucket_escudos_existe;

select policyname, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'storage'
  and tablename = 'objects'
  and (qual ilike '%escudos%' or with_check ilike '%escudos%')
order by policyname;
