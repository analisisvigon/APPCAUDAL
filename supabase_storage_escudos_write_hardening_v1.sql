-- Registro idempotente de la corrección aplicada manualmente en producción.
-- No crea políticas nuevas ni modifica la lectura pública/autenticada:
-- únicamente elimina las tres políticas anónimas de escritura conocidas.
begin;

drop policy if exists "allow delete escudos" on storage.objects;
drop policy if exists "allow update escudos" on storage.objects;
drop policy if exists "allow upload escudos" on storage.objects;

commit;
