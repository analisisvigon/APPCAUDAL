begin;
create table public.external_training_sessions (
  id uuid primary key default gen_random_uuid(),
  author_user_id uuid not null references auth.users(id) on delete cascade default auth.uid(),
  revision integer not null default 1 check (revision > 0),
  title text not null check (length(btrim(title)) between 1 and 300),
  observed_team text not null check (length(btrim(observed_team)) between 1 and 300),
  category text not null default '' check (length(category) <= 300),
  coach text not null default '' check (length(coach) <= 300),
  player_count integer check (player_count between 0 and 999),
  goalkeeper_count integer check (goalkeeper_count between 0 and 999),
  session_date date,
  objectives text[] not null default '{}',
  document jsonb not null check (jsonb_typeof(document) = 'object' and document ? 'editor' and coalesce(jsonb_typeof(document->'editor'->'slots') = 'array', false)),
  updated_at timestamptz not null default now()
);
create index external_training_sessions_author_date_idx on public.external_training_sessions (author_user_id, session_date desc, updated_at desc);
alter table public.external_training_sessions enable row level security;
alter table public.external_training_sessions force row level security;
revoke all on public.external_training_sessions from public, anon, authenticated;
grant select, insert, delete on public.external_training_sessions to authenticated;
grant update (revision,title,observed_team,category,coach,player_count,goalkeeper_count,session_date,objectives,document) on public.external_training_sessions to authenticated;
create policy external_session_select on public.external_training_sessions for select to authenticated using (author_user_id = (select auth.uid()));
create policy external_session_insert on public.external_training_sessions for insert to authenticated with check (author_user_id = (select auth.uid()));
create policy external_session_update on public.external_training_sessions for update to authenticated using (author_user_id = (select auth.uid())) with check (author_user_id = (select auth.uid()));
create policy external_session_delete on public.external_training_sessions for delete to authenticated using (author_user_id = (select auth.uid()));
create function public.external_training_session_revision() returns trigger language plpgsql set search_path = '' as $$
begin
  if new.revision <> old.revision + 1 then raise exception 'Revisión incorrecta' using errcode = '40001'; end if;
  new.updated_at := now();
  return new;
end;
$$;
revoke all on function public.external_training_session_revision() from public, anon, authenticated;
create trigger external_session_revision before update on public.external_training_sessions for each row execute function public.external_training_session_revision();
commit;
