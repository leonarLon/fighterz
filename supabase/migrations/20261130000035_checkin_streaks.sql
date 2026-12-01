-- Foguinho de constância (30/11/2026, pedido do usuário).
-- O aluno marca as aulas fixas que frequenta (grade da academia ou grade própria do professor).
-- Cada aula fixa que acontece conta: check-in no dia = +1; sem check-in até o fim do dia = falta, e a
-- sequência volta a zero. Com 10 aulas seguidas o perfil mostra o foguinho, visível para todos.
-- Só check-in em aula conta (decisão do usuário): o check-in livre não entra.
-- A avaliação roda todo dia às 00:05 de Brasília (pg_cron) e grava o resultado; tirar uma aula fixa
-- depois não apaga a falta já registrada.

-- ---------------------------------------------------------------------------
-- Aulas fixas
-- ---------------------------------------------------------------------------
create table public.class_enrollments (
  id                uuid primary key default gen_random_uuid(),
  user_id           uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  class_schedule_id uuid references public.class_schedules (id) on delete cascade,
  teacher_class_id  uuid references public.teacher_classes (id) on delete cascade,
  created_at        timestamptz not null default now(),
  constraint class_enrollments_one_class check (num_nonnulls(class_schedule_id, teacher_class_id) = 1),
  constraint class_enrollments_academy_unique unique (user_id, class_schedule_id),
  constraint class_enrollments_teacher_unique unique (user_id, teacher_class_id)
);

create index class_enrollments_class_idx on public.class_enrollments (class_schedule_id) where class_schedule_id is not null;
create index class_enrollments_teacher_class_idx on public.class_enrollments (teacher_class_id) where teacher_class_id is not null;

create or replace function public.class_enrollments_limit()
returns integer language sql immutable set search_path = '' as $$ select 20 $$;

create or replace function public.streak_fire_min()
returns integer language sql immutable set search_path = '' as $$ select 10 $$;

create or replace function public.class_enrollments_before_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null then
    new.created_at := now();
    if new.user_id is distinct from auth.uid() then
      raise exception 'not_owner' using errcode = '42501';
    end if;
    if (select count(*) from public.class_enrollments where user_id = new.user_id) >= public.class_enrollments_limit() then
      raise exception 'enrollment_limit' using errcode = 'P0429';
    end if;
  end if;
  if new.class_schedule_id is not null
     and not exists (select 1 from public.class_schedules c
                     where c.id = new.class_schedule_id and c.status = 'active' and public.is_academy_visible(c.academy_id)) then
    raise exception 'class_not_found' using errcode = 'P0002';
  end if;
  if new.teacher_class_id is not null
     and not exists (select 1 from public.teacher_classes tc
                     where tc.id = new.teacher_class_id and public.is_approved_teacher(tc.teacher_id)) then
    raise exception 'class_not_found' using errcode = 'P0002';
  end if;
  -- A sequência começa a contar a partir de hoje.
  insert into public.checkin_streaks (user_id, evaluated_through)
  values (new.user_id, ((now() at time zone 'America/Sao_Paulo')::date - 1))
  on conflict (user_id) do nothing;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- Sequência (só o banco escreve)
-- ---------------------------------------------------------------------------
create table public.checkin_streaks (
  user_id           uuid primary key references public.profiles (id) on delete cascade,
  current_streak    integer not null default 0 check (current_streak >= 0),
  best_streak       integer not null default 0 check (best_streak >= 0),
  evaluated_through date not null,  -- último dia (horário de Brasília) já avaliado
  last_miss_on      date,
  updated_at        timestamptz not null default now()
);

create trigger class_enrollments_before_insert
  before insert on public.class_enrollments
  for each row execute function public.class_enrollments_before_insert();

alter table public.class_enrollments enable row level security;
alter table public.checkin_streaks enable row level security;

create policy class_enrollments_select_own on public.class_enrollments
  for select to authenticated using (user_id = (select auth.uid()));
create policy class_enrollments_insert_own on public.class_enrollments
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy class_enrollments_delete_own on public.class_enrollments
  for delete to authenticated using (user_id = (select auth.uid()));

create policy checkin_streaks_select_own on public.checkin_streaks
  for select to authenticated using (user_id = (select auth.uid()));

revoke all on public.class_enrollments from anon, authenticated;
grant select, delete on public.class_enrollments to authenticated;
grant insert (class_schedule_id, teacher_class_id) on public.class_enrollments to authenticated;
revoke all on public.checkin_streaks from anon, authenticated;
grant select on public.checkin_streaks to authenticated;

-- Ocorrências das aulas fixas de uma pessoa num dia, com o check-in (ou não). Interna.
create or replace function public.enrolled_occurrences(p_user uuid, p_day date)
returns table (starts_at time, attended boolean)
language sql
stable
security definer
set search_path = ''
as $$
  select c.starts_at,
         exists (select 1 from public.training_checkins t
                 where t.user_id = p_user and t.class_schedule_id = c.id
                   and (t.trained_at at time zone 'America/Sao_Paulo')::date = p_day)
  from public.class_enrollments e
  join public.class_schedules c on c.id = e.class_schedule_id
  where e.user_id = p_user
    and c.status = 'active'
    and c.weekday = extract(dow from p_day)
    and ((p_day + c.starts_at) at time zone 'America/Sao_Paulo') >= e.created_at
  union all
  select tc.starts_at,
         exists (select 1 from public.training_checkins t
                 where t.user_id = p_user and t.teacher_class_id = tc.id
                   and (t.trained_at at time zone 'America/Sao_Paulo')::date = p_day)
  from public.class_enrollments e
  join public.teacher_classes tc on tc.id = e.teacher_class_id
  where e.user_id = p_user
    and public.is_approved_teacher(tc.teacher_id)
    and tc.weekday = extract(dow from p_day)
    and ((p_day + tc.starts_at) at time zone 'America/Sao_Paulo') >= e.created_at
$$;

revoke execute on function public.enrolled_occurrences(uuid, date) from public, anon, authenticated;

-- Avalia os dias fechados (até ontem) de todo mundo. Atrasos do agendador são recuperados (até 60 dias).
create or replace function public.evaluate_checkin_streaks()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_yesterday date := (now() at time zone 'America/Sao_Paulo')::date - 1;
  s     record;
  occ   record;
  d     date;
  v_cur integer;
  v_best integer;
  v_miss date;
  v_n   integer := 0;
begin
  for s in select * from public.checkin_streaks where evaluated_through < v_yesterday for update loop
    v_cur := s.current_streak;
    v_best := s.best_streak;
    v_miss := s.last_miss_on;
    d := greatest(s.evaluated_through + 1, v_yesterday - 59);
    while d <= v_yesterday loop
      for occ in select * from public.enrolled_occurrences(s.user_id, d) order by starts_at loop
        if occ.attended then
          v_cur := v_cur + 1;
          v_best := greatest(v_best, v_cur);
        else
          v_cur := 0;
          v_miss := d;
        end if;
      end loop;
      d := d + 1;
    end loop;
    update public.checkin_streaks
       set current_streak = v_cur, best_streak = v_best, last_miss_on = v_miss,
           evaluated_through = v_yesterday, updated_at = now()
     where user_id = s.user_id;
    v_n := v_n + 1;
  end loop;
  return v_n;
end;
$$;

revoke execute on function public.evaluate_checkin_streaks() from public, anon, authenticated;

-- 03:05 UTC = 00:05 em Brasília.
select cron.schedule('evaluate-checkin-streaks', '5 3 * * *', $$select public.evaluate_checkin_streaks()$$);

-- Sequência de qualquer pessoa (o foguinho é público). Soma as aulas fixas de hoje já com check-in;
-- falta de hoje só conta quando o dia fecha. Total de aulas fixas só para a própria pessoa.
create or replace function public.checkin_streak(p_user uuid)
returns table (current_streak integer, best_streak integer, on_fire boolean, enrolled_count integer, today_pending integer)
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'America/Sao_Paulo')::date;
  s public.checkin_streaks;
  v_today_done integer := 0;
  v_today_left integer := 0;
  v_cur integer;
begin
  select * into s from public.checkin_streaks where user_id = p_user;
  if not found or not exists (select 1 from public.profiles where id = p_user and status = 'active') then
    return query select 0, 0, false,
      case when p_user = auth.uid() then (select count(*)::integer from public.class_enrollments where user_id = p_user) end,
      case when p_user = auth.uid() then 0 end;
    return;
  end if;
  if s.evaluated_through = v_today - 1 then
    select count(*) filter (where attended), count(*) filter (where not attended)
      into v_today_done, v_today_left
    from public.enrolled_occurrences(p_user, v_today);
  end if;
  v_cur := s.current_streak + v_today_done;
  return query select v_cur, greatest(s.best_streak, v_cur), v_cur >= public.streak_fire_min(),
    case when p_user = auth.uid() then (select count(*)::integer from public.class_enrollments where user_id = p_user) end,
    case when p_user = auth.uid() then v_today_left end;
end;
$$;

revoke execute on function public.checkin_streak(uuid) from public;
grant execute on function public.checkin_streak(uuid) to anon, authenticated;
