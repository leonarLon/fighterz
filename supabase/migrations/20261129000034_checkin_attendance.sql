-- Check-in de presença (29/11/2026, pedido do usuário): o aluno faz check-in na aula em que vai treinar
-- (grade da academia ou grade própria do professor, migration 32) e marca os treinos da semana.
-- Quem vê (decisão do usuário):
--   * a academia vê os check-ins feitos nela (frequência e modalidades dos alunos);
--   * o professor vê só os check-ins nas aulas dele.
-- O público continua sujeito à privacidade da jornada (user_settings.show_checkins).

alter table public.training_checkins
  add column teacher_class_id uuid references public.teacher_classes (id) on delete set null,
  add column teacher_id       uuid references public.profiles (id) on delete set null;

create index training_checkins_academy_idx on public.training_checkins (academy_id, trained_at desc) where academy_id is not null;
create index training_checkins_teacher_idx on public.training_checkins (teacher_id, trained_at desc) where teacher_id is not null;

-- "Estou indo treinar": aceita até 3 h antes da aula (antes era 1 h).
create or replace function public.training_checkins_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.trained_at > now() + interval '3 hours' then
    raise exception 'trained_at_in_future' using errcode = '23514';
  end if;
  if new.trained_at < now() - interval '5 years' then
    raise exception 'trained_at_too_old' using errcode = '23514';
  end if;
  if tg_op = 'INSERT' and auth.uid() is not null then
    perform public.enforce_rate_limit('checkin:' || new.user_id, 5, interval '1 day');
  end if;
  return new;
end;
$$;

-- Nova assinatura: aula da grade própria do professor. teacher_id e academy_id são decididos aqui
-- (o usuário não escreve essas colunas).
drop function public.create_checkin(timestamptz, uuid, integer, text, uuid, uuid, boolean, public.visibility);

create or replace function public.create_checkin(
  p_trained_at        timestamptz,
  p_martial_art_id    uuid default null,
  p_duration_min      integer default null,
  p_notes             text default null,
  p_academy_id        uuid default null,
  p_class_schedule_id uuid default null,
  p_share             boolean default false,
  p_visibility        public.visibility default 'followers',
  p_teacher_class_id  uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid     uuid := auth.uid();
  v_art     uuid := p_martial_art_id;
  v_academy uuid := p_academy_id;
  v_teacher uuid;
  v_notes   text := nullif(btrim(p_notes), '');
  v_post    uuid;
  v_id      uuid;
  v_day     date := (p_trained_at at time zone 'America/Sao_Paulo')::date;
begin
  if v_uid is null then
    raise exception 'not_authenticated' using errcode = '42501';
  end if;
  if not exists (select 1 from public.profiles where id = v_uid and status = 'active') then
    raise exception 'account_inactive' using errcode = '42501';
  end if;
  if p_class_schedule_id is not null and p_teacher_class_id is not null then
    raise exception 'one_class_only' using errcode = '22023';
  end if;

  -- Aula da grade da academia: academia, modalidade e professor vêm da aula.
  if p_class_schedule_id is not null then
    select c.academy_id, coalesce(v_art, c.martial_art_id), c.teacher_id into v_academy, v_art, v_teacher
    from public.class_schedules c
    where c.id = p_class_schedule_id and c.status = 'active' and (p_academy_id is null or c.academy_id = p_academy_id);
    if not found then
      raise exception 'class_not_in_academy' using errcode = '23514';
    end if;
  end if;

  -- Aula da grade própria do professor (só de professor aprovado). A academia entra só se confirmou o professor.
  if p_teacher_class_id is not null then
    select tc.teacher_id, coalesce(v_art, tc.martial_art_id),
           case when exists (select 1 from public.academy_memberships m
                             where m.academy_id = pl.academy_id and m.user_id = tc.teacher_id
                               and m.role = 'teacher' and m.status = 'active') then pl.academy_id end
      into v_teacher, v_art, v_academy
    from public.teacher_classes tc
    join public.teacher_places pl on pl.id = tc.place_id
    where tc.id = p_teacher_class_id and public.is_approved_teacher(tc.teacher_id);
    if not found then
      raise exception 'class_not_found' using errcode = 'P0002';
    end if;
  end if;

  if v_teacher = v_uid then
    v_teacher := null;  -- professor treinando na própria aula não "vê" a si mesmo
  end if;

  -- Um check-in por aula por dia.
  if exists (select 1 from public.training_checkins t
             where t.user_id = v_uid
               and (t.trained_at at time zone 'America/Sao_Paulo')::date = v_day
               and ((p_class_schedule_id is not null and t.class_schedule_id = p_class_schedule_id)
                 or (p_teacher_class_id is not null and t.teacher_class_id = p_teacher_class_id))) then
    raise exception 'already_checked_in' using errcode = '23505';
  end if;

  if v_academy is not null and not exists (select 1 from public.academies where id = v_academy and status = 'active') then
    raise exception 'academy_not_found' using errcode = 'P0002';
  end if;
  if v_art is null or not exists (select 1 from public.martial_arts where id = v_art and is_active) then
    raise exception 'martial_art_not_found' using errcode = 'P0002';
  end if;

  if p_share then
    insert into public.posts (author_id, kind, caption, visibility, martial_art_id, academy_id)
    values (v_uid, 'checkin', coalesce(v_notes, ''), p_visibility, v_art, v_academy)
    returning id into v_post;
  end if;

  insert into public.training_checkins
    (user_id, martial_art_id, academy_id, class_schedule_id, teacher_class_id, teacher_id, trained_at, duration_min, notes, post_id)
  values (v_uid, v_art, v_academy, p_class_schedule_id, p_teacher_class_id, v_teacher, p_trained_at, p_duration_min, v_notes, v_post)
  returning id into v_id;
  return v_id;
end;
$$;

revoke execute on function public.create_checkin(timestamptz, uuid, integer, text, uuid, uuid, boolean, public.visibility, uuid) from public, anon;
grant execute on function public.create_checkin(timestamptz, uuid, integer, text, uuid, uuid, boolean, public.visibility, uuid) to authenticated;

-- Quem vê, além da privacidade da jornada: a academia (check-ins nela) e o professor (check-ins nas aulas dele).
create policy training_checkins_select_academy on public.training_checkins
  for select to authenticated
  using (academy_id is not null and public.is_academy_manager(academy_id));
create policy training_checkins_select_teacher on public.training_checkins
  for select to authenticated
  using (teacher_id = (select auth.uid()));

-- checkin_cards ganha aula do professor, local e quem treinou (colunas novas sempre no fim).
create or replace view public.checkin_cards with (security_invoker = true) as
select
  c.id,
  c.user_id,
  c.martial_art_id,
  m.name     as martial_art_name,
  c.academy_id,
  a.name     as academy_name,
  a.slug     as academy_slug,
  c.class_schedule_id,
  cs.name    as class_name,
  c.trained_at,
  c.duration_min,
  c.notes,
  c.post_id,
  c.created_at,
  c.teacher_class_id,
  c.teacher_id,
  pl.name    as place_name,
  u.username::text as user_username,
  u.display_name   as user_display_name,
  u.avatar_path    as user_avatar_path
from public.training_checkins c
join public.martial_arts m on m.id = c.martial_art_id
join public.profiles u on u.id = c.user_id
left join public.academies a on a.id = c.academy_id
left join public.class_schedules cs on cs.id = c.class_schedule_id
left join public.teacher_classes tc on tc.id = c.teacher_class_id
left join public.teacher_places pl on pl.id = tc.place_id;

revoke all on public.checkin_cards from anon, authenticated;
grant select on public.checkin_cards to anon, authenticated;
