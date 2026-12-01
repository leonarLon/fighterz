begin;
\ir _helpers.psql

select plan(21);

-- Foguinho: 10 aulas fixas seguidas com check-in; uma falta zera.
select tests.create_user('st_aluno') as aluno \gset
select tests.create_user('st_dono') as dono \gset
select tests.create_user('st_curioso') as curioso \gset
select id as bjj from public.martial_arts where slug = 'jiu-jitsu' \gset
select (now() at time zone 'America/Sao_Paulo')::date as hoje \gset

-- Academia com uma aula às 19h em cada dia da semana e uma aula pausada.
select tests.authenticate_as(:'dono');
select public.create_academy('Academia Foguinho Teste') as slug \gset
select id as aid from public.academies where slug = :'slug' \gset
insert into public.academy_units (academy_id, name, city, state) values (:'aid', 'Sede', 'Curitiba', 'PR');
select id as unit from public.academy_units where academy_id = :'aid' \gset
insert into public.class_schedules (academy_id, unit_id, martial_art_id, name, weekday, starts_at, ends_at)
select :'aid', :'unit', :'bjj', 'Diária ' || d, d, '19:00', '20:00' from generate_series(0, 6) d;
insert into public.class_schedules (academy_id, unit_id, martial_art_id, name, weekday, starts_at, ends_at, status)
values (:'aid', :'unit', :'bjj', 'Pausada', 1, '07:00', '08:00', 'paused');
select id as pausada from public.class_schedules where academy_id = :'aid' and name = 'Pausada' \gset

-- Aluno marca as aulas fixas.
select tests.authenticate_as(:'aluno');
select lives_ok(format($$ insert into public.class_enrollments (class_schedule_id) select id from public.class_schedules where academy_id = %L and name like 'Diária %%' $$, :'aid'),
  'aluno marca aulas fixas');
select is((select count(*)::int from public.class_enrollments), 7, 'vê as próprias aulas fixas');
select throws_ok(format($$ insert into public.class_enrollments (class_schedule_id) values (%L) $$, :'pausada'), 'P0002', 'class_not_found', 'aula pausada não vira fixa');
select throws_ok(format($$ insert into public.class_enrollments (class_schedule_id) select id from public.class_schedules where academy_id = %L and name = 'Diária 1' $$, :'aid'),
  '23505', null, 'mesma aula duas vezes não');
select throws_ok(format($$ insert into public.class_enrollments (user_id, class_schedule_id) values (%L, %L) $$, :'curioso', :'pausada'),
  '42501', null, 'não marca aula fixa para outra pessoa');
select is((select evaluated_through from public.checkin_streaks), (:'hoje'::date - 1), 'sequência começa a contar hoje');
select throws_ok($$ update public.checkin_streaks set current_streak = 50 $$, '42501', null, 'aluno não mexe na sequência');
select throws_ok($$ select public.evaluate_checkin_streaks() $$, '42501', null, 'avaliação é interna');

select tests.authenticate_as(:'curioso');
select is((select count(*)::int from public.class_enrollments where user_id = :'aluno'), 0, 'aulas fixas são privadas');

-- Simula 14 dias: inscrição antiga, check-in em todos menos há 5 dias.
select tests.as_postgres();
update public.class_enrollments set created_at = now() - interval '30 days' where user_id = :'aluno';
update public.checkin_streaks set evaluated_through = :'hoje'::date - 15 where user_id = :'aluno';
insert into public.training_checkins (user_id, martial_art_id, academy_id, class_schedule_id, trained_at)
select :'aluno', :'bjj', :'aid', c.id, ((d + time '19:00') at time zone 'America/Sao_Paulo')
from generate_series(:'hoje'::date - 14, :'hoje'::date - 1, interval '1 day') g(d0)
cross join lateral (select g.d0::date as d) x
join public.class_schedules c on c.academy_id = :'aid' and c.name like 'Diária %' and c.weekday = extract(dow from x.d)
where x.d <> :'hoje'::date - 5;

select is(public.evaluate_checkin_streaks() >= 1, true, 'avaliação roda');
select results_eq(format($$ select current_streak, best_streak, last_miss_on, evaluated_through from public.checkin_streaks where user_id = %L $$, :'aluno'),
  format($$ values (4, 9, %L::date, %L::date) $$, :'hoje'::date - 5, :'hoje'::date - 1), 'falta zera: 4 seguidas depois da falta, melhor 9');
select is((select on_fire from public.checkin_streak(:'aluno')), false, 'sem foguinho com 4');

-- Sem a falta: 14 seguidas, com foguinho.
insert into public.training_checkins (user_id, martial_art_id, academy_id, class_schedule_id, trained_at)
select :'aluno', :'bjj', :'aid', c.id, (((:'hoje'::date - 5) + time '19:00') at time zone 'America/Sao_Paulo')
from public.class_schedules c where c.academy_id = :'aid' and c.name like 'Diária %' and c.weekday = extract(dow from :'hoje'::date - 5);
update public.checkin_streaks set current_streak = 0, best_streak = 0, last_miss_on = null, evaluated_through = :'hoje'::date - 15 where user_id = :'aluno';
select public.evaluate_checkin_streaks();
select is((select current_streak from public.checkin_streaks where user_id = :'aluno'), 14, '14 aulas seguidas');

-- Avaliar de novo não conta duas vezes.
select public.evaluate_checkin_streaks();
select is((select current_streak from public.checkin_streaks where user_id = :'aluno'), 14, 'avaliação não repete dias');

-- Hoje: check-in na aula fixa de hoje soma na hora.
select tests.authenticate_as(:'aluno');
select results_eq(format($$ select current_streak, on_fire, enrolled_count, today_pending from public.checkin_streak(%L) $$, :'aluno'),
  $$ values (14, true, 7, 1) $$, 'dono vê sequência, aulas fixas e a de hoje pendente');
select lives_ok(format($$ select public.create_checkin(now(), p_class_schedule_id => (select id from public.class_schedules where academy_id = %L and name like 'Diária %%' and weekday = extract(dow from %L::date))) $$, :'aid', :'hoje'),
  'check-in na aula fixa de hoje');
select results_eq(format($$ select current_streak, today_pending from public.checkin_streak(%L) $$, :'aluno'), $$ values (15, 0) $$, 'soma na hora');

-- Outros veem o foguinho, mas não as aulas fixas.
select tests.authenticate_as(:'curioso');
select results_eq(format($$ select current_streak, on_fire, enrolled_count from public.checkin_streak(%L) $$, :'aluno'),
  $$ values (15, true, null::integer) $$, 'foguinho é público, aulas fixas não');
select tests.as_anon();
select is((select on_fire from public.checkin_streak(:'aluno')), true, 'visitante vê o foguinho');

-- Tirar a aula fixa não apaga a sequência gravada; quem nunca marcou aula tem zero.
select tests.authenticate_as(:'aluno');
delete from public.class_enrollments where user_id = auth.uid();
select is((select current_streak from public.checkin_streak(:'aluno')), 14, 'sequência gravada continua');
select is((select current_streak from public.checkin_streak(:'curioso')), 0, 'sem aulas fixas: zero');

select * from finish();
rollback;
