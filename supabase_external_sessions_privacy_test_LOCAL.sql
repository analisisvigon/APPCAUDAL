-- Prueba funcional opcional, en una BD local con dos usuarios de prueba existentes.
-- La transacción se revierte, incluidos todos sus registros de prueba.
begin;
do $$ begin
  if (select count(*) from auth.users) < 2 then raise exception 'Se requieren dos usuarios de prueba'; end if;
end $$;
select set_config('external_test.user_a', (select id::text from auth.users order by id limit 1), true);
select set_config('external_test.user_b', (select id::text from auth.users order by id offset 1 limit 1), true);
select set_config('external_test.row_id', gen_random_uuid()::text, true);
set local role authenticated;
select set_config('request.jwt.claim.sub', current_setting('external_test.user_a'), true);
select set_config('request.jwt.claims', json_build_object('sub',current_setting('external_test.user_a'),'role','authenticated')::text,true);
insert into public.external_training_sessions(id,title,observed_team,document) values (current_setting('external_test.row_id')::uuid,'Prueba privada','Equipo observado','{"editor":{"slots":[]}}');
do $$ begin
  if not exists (select 1 from public.external_training_sessions where id=current_setting('external_test.row_id')::uuid) then raise exception 'El autor no puede leer'; end if;
  update public.external_training_sessions set title='Prueba editada',revision=2 where id=current_setting('external_test.row_id')::uuid;
  if not found then raise exception 'El autor no puede editar'; end if;
end $$;
select set_config('request.jwt.claim.sub', current_setting('external_test.user_b'), true);
select set_config('request.jwt.claims', json_build_object('sub',current_setting('external_test.user_b'),'role','authenticated')::text,true);
do $$ begin
  if exists (select 1 from public.external_training_sessions where id=current_setting('external_test.row_id')::uuid) then raise exception 'Lectura cruzada'; end if;
  update public.external_training_sessions set title='Intrusión',revision=3 where id=current_setting('external_test.row_id')::uuid;
  if found then raise exception 'Edición cruzada'; end if;
  delete from public.external_training_sessions where id=current_setting('external_test.row_id')::uuid;
  if found then raise exception 'Eliminación cruzada'; end if;
  begin
    insert into public.external_training_sessions(author_user_id,title,observed_team,document) values (current_setting('external_test.user_a')::uuid,'Intrusión','Equipo','{"editor":{"slots":[]}}');
    raise exception 'Suplantación de autor';
  exception when insufficient_privilege then null; end;
end $$;
select set_config('request.jwt.claim.sub', current_setting('external_test.user_a'), true);
select set_config('request.jwt.claims', json_build_object('sub',current_setting('external_test.user_a'),'role','authenticated')::text,true);
do $$ begin
  delete from public.external_training_sessions where id=current_setting('external_test.row_id')::uuid and revision=2;
  if not found then raise exception 'El autor no puede eliminar'; end if;
end $$;
reset role;
rollback;
