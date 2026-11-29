begin;
\ir _helpers.psql

select plan(16);

-- Check-in de presença: academia vê os feitos nela; professor vê só os das aulas dele.
select tests.create_user('ck_aluno') as aluno \gset
select tests.create_user('ck_dono') as dono \gset
select tests.create_user('ck_prof') as prof \gset
select tests.create_user('ck_outro_prof') as outro \gset
select tests.create_user('ck_curioso') as curioso \gset
select id as bjj from public.martial_arts where slug = 'jiu-jitsu' \gset
select id as preta from public.martial_art_ranks where martial_art_id = :'bjj' and track = 'adult' and name = 'Faixa Preta' \gset

-- Professores ativos.
select tests.authenticate_as(:'prof');
insert into public.teacher_profiles (user_id, professional_name) values (auth.uid(), 'Prof Check');
insert into public.teacher_martial_arts (teacher_id, martial_art_id, rank_id) values (auth.uid(), :'bjj', :'preta');
select tests.authenticate_as(:'outro');
insert into public.teacher_profiles (user_id, professional_name) values (auth.uid(), 'Outro Prof');
insert into public.teacher_martial_arts (teacher_id, martial_art_id, rank_id) values (auth.uid(), :'bjj', :'preta');

-- Academia com unidade e aula dada pelo prof (vínculo ativo).
select tests.authenticate_as(:'dono');
select public.create_academy('Academia Check Teste') as slug \gset
select id as aid from public.academies where slug = :'slug' \gset
insert into public.academy_units (academy_id, name, city, state) values (:'aid', 'Sede', 'Curitiba', 'PR');
select id as unit from public.academy_units where academy_id = :'aid' \gset
select public.invite_member(:'aid', 'ck_prof', 'teacher');
select tests.authenticate_as(:'prof');
select public.respond_membership(:'aid', :'prof', 'teacher', true);
select tests.authenticate_as(:'dono');
insert into public.class_schedules (academy_id, unit_id, teacher_id, martial_art_id, name, weekday, starts_at, ends_at)
values (:'aid', :'unit', :'prof', :'bjj', 'Fundamentos', 1, '19:00', '20:00');
select id as aula from public.class_schedules where academy_id = :'aid' \gset

-- Aula da grade própria do outro professor, num parque.
select tests.authenticate_as(:'outro');
insert into public.teacher_places (teacher_id, name, city, state) values (auth.uid(), 'Praça Check', 'Curitiba', 'PR');
select id as praca from public.teacher_places where teacher_id = :'outro' \gset
insert into public.teacher_classes (teacher_id, place_id, martial_art_id, weekday, starts_at, ends_at) values (auth.uid(), :'praca', :'bjj', 6, '08:00', '09:00');
select id as aula_praca from public.teacher_classes where teacher_id = :'outro' \gset

-- Aluno com jornada privada faz check-in nas duas aulas.
select tests.authenticate_as(:'aluno');
update public.user_settings set show_checkins = 'private' where user_id = auth.uid();
select lives_ok(format($$ select public.create_checkin(now(), p_class_schedule_id => %L) $$, :'aula'), 'check-in na aula da academia');
select throws_ok(format($$ select public.create_checkin(now(), p_class_schedule_id => %L) $$, :'aula'), '23505', 'already_checked_in', 'um check-in por aula por dia');
select lives_ok(format($$ select public.create_checkin(now(), p_teacher_class_id => %L) $$, :'aula_praca'), 'check-in na aula da grade do professor');
select throws_ok($$ select public.create_checkin(now() + interval '4 hours', p_martial_art_id => (select id from public.martial_arts where slug = 'judo')) $$,
  '23514', 'trained_at_in_future', 'até 3 h antes, não mais');
select lives_ok($$ select public.create_checkin(now() + interval '2 hours', p_martial_art_id => (select id from public.martial_arts where slug = 'judo')) $$,
  '"estou indo treinar" até 3 h antes');

select results_eq(format($$ select academy_id, teacher_id, martial_art_id from public.training_checkins where class_schedule_id = %L $$, :'aula'),
  format($$ values (%L::uuid, %L::uuid, %L::uuid) $$, :'aid', :'prof', :'bjj'), 'academia, professor e modalidade vêm da aula');
select is((select teacher_id from public.training_checkins where teacher_class_id = :'aula_praca'), :'outro'::uuid, 'aula da grade própria guarda o professor');
select is((select academy_id from public.training_checkins where teacher_class_id = :'aula_praca'), null, 'local sem academia não vincula academia');

-- Quem vê.
select tests.authenticate_as(:'dono');
select is((select count(*)::int from public.checkin_cards where user_id = :'aluno'), 1, 'academia vê só o check-in feito nela (mesmo com jornada privada)');
select is((select user_username from public.checkin_cards where user_id = :'aluno'), 'ck_aluno', 'com o nome do aluno');
select tests.authenticate_as(:'prof');
select is((select count(*)::int from public.checkin_cards where user_id = :'aluno'), 1, 'professor vê o check-in da aula dele');
select tests.authenticate_as(:'outro');
select is((select count(*)::int from public.checkin_cards where user_id = :'aluno'), 1, 'outro professor vê só o da aula dele');
select is((select count(*)::int from public.checkin_cards where user_id = :'aluno' and academy_id is not null), 0, 'não vê o da academia');
select tests.authenticate_as(:'curioso');
select is((select count(*)::int from public.checkin_cards where user_id = :'aluno'), 0, 'terceiro não vê check-ins de jornada privada');

-- Ninguém grava academia ou professor no check-in direto.
select tests.authenticate_as(:'aluno');
select throws_ok(format($$ update public.training_checkins set teacher_id = %L where user_id = auth.uid() $$, :'curioso'), '42501', null, 'aluno não troca o professor');
select throws_ok(format($$ insert into public.training_checkins (user_id, martial_art_id, trained_at, academy_id) values (auth.uid(), %L, now(), %L) $$, :'bjj', :'aid'),
  '42501', null, 'check-in só nasce pela função');

select * from finish();
rollback;
