begin;
\ir _helpers.psql

select plan(20);

-- Sistemas de graduação (migration 37): CBMTT (padrão) e CBMT no Muay Thai; "Padrão" nas demais.
select id as mt from public.martial_arts where slug = 'muay-thai' \gset
select id as bjj from public.martial_arts where slug = 'jiu-jitsu' \gset
select id as cbmtt from public.rank_systems where martial_art_id = :'mt' and slug = 'cbmtt' \gset
select id as cbmt from public.rank_systems where martial_art_id = :'mt' and slug = 'cbmt' \gset

select is(public.default_rank_system(:'mt'), :'cbmtt'::uuid, 'CBMTT é o padrão do Muay Thai');
select is((select count(*)::int from public.martial_arts m
           where not exists (select 1 from public.rank_systems s where s.martial_art_id = m.id and s.is_default)), 0,
  'toda modalidade tem um sistema padrão');
select is((select count(*)::int from public.rank_systems where martial_art_id = :'bjj'), 1, 'Jiu-Jitsu tem um sistema só');

-- Catálogo da CBMT, na ordem.
select results_eq(
  format($$ select name from public.martial_art_ranks where rank_system_id = %L order by ordinal $$, :'cbmt'),
  $$ values ('Kruang Branco'), ('Kruang Branco ponta vermelha'), ('Kruang Vermelho'), ('Kruang Vermelho ponta azul-claro'),
            ('Kruang Azul-claro'), ('Kruang Azul-claro ponta azul-escuro (Monitor)'), ('Kruang Azul-escuro (Instrutor auxiliar)'),
            ('Kruang Azul-escuro ponta preta (Instrutor)'), ('Kruang Preto (Professor)'), ('Kruang Preto ponta branca (Mestre)'),
            ('Kruang Preto ponta branca e vermelha (Grão-mestre)') $$,
  'CBMT: 11 kruangs com pontas');
select is((select count(*)::int from public.martial_art_ranks where rank_system_id = :'cbmtt'), 16, 'CBMTT continua com 16');

-- Nova modalidade nasce com o sistema padrão; graduação sem sistema vai para ele.
insert into public.martial_arts (slug, name) values ('arte-teste', 'Arte Teste');
select id as nova from public.martial_arts where slug = 'arte-teste' \gset
select isnt(public.default_rank_system(:'nova'), null, 'modalidade nova ganha o sistema padrão');
insert into public.martial_art_ranks (martial_art_id, ordinal, name) values (:'nova', 1, 'Faixa Branca');
select is((select rank_system_id from public.martial_art_ranks where martial_art_id = :'nova'), public.default_rank_system(:'nova'),
  'graduação sem sistema vai para o padrão');
-- A mesma ordem pode existir em sistemas diferentes, mas não no mesmo.
select is((select count(*)::int from public.martial_art_ranks where martial_art_id = :'mt' and ordinal = 1), 2,
  'ordem 1 existe na CBMTT e na CBMT');
select throws_ok(format($$ insert into public.martial_art_ranks (martial_art_id, rank_system_id, ordinal, name) values (%L, %L, 1, 'Duplicada') $$, :'mt', :'cbmt'),
  '23505', null, 'ordem repetida no mesmo sistema é recusada');
select throws_ok(format($$ insert into public.martial_art_ranks (martial_art_id, rank_system_id, ordinal, name) values (%L, %L, 99, 'Outra arte') $$, :'bjj', :'cbmt'),
  '23503', null, 'sistema de outra modalidade é recusado');

-- Aluno escolhe a CBMT e só registra kruang da CBMT.
select tests.create_user('rs_aluno') as aluno \gset
select tests.authenticate_as(:'aluno');
insert into public.user_martial_arts (user_id, martial_art_id, rank_system_id) values (auth.uid(), :'mt', :'cbmt');
select id as uma from public.user_martial_arts where user_id = :'aluno' \gset
select throws_ok(format($$ insert into public.rank_promotions (user_martial_art_id, user_id, rank_id, degree, promoted_on)
  select %L, auth.uid(), id, 0, current_date from public.martial_art_ranks where rank_system_id = %L and name = 'Kruang Verde' $$, :'uma', :'cbmtt'),
  '23514', 'rank_not_in_rank_system', 'kruang da CBMTT não entra em quem escolheu a CBMT');
insert into public.rank_promotions (user_martial_art_id, user_id, rank_id, degree, promoted_on)
select :'uma', auth.uid(), id, 0, current_date - 10 from public.martial_art_ranks where rank_system_id = :'cbmt' and name = 'Kruang Vermelho';
insert into public.rank_promotions (user_martial_art_id, user_id, rank_id, degree, promoted_on)
select :'uma', auth.uid(), id, 0, current_date - 300 from public.martial_art_ranks where rank_system_id = :'cbmt' and name = 'Kruang Branco ponta vermelha';
select results_eq(format($$ select rank_name, rank_system_name, martial_art_slug from public.journey_cards where id = %L $$, :'uma'),
  $$ values ('Kruang Vermelho', 'CBMT', 'muay-thai') $$, 'graduação atual é a maior da CBMT, com o nome do sistema');
select throws_ok(format($$ update public.user_martial_arts set rank_system_id = %L where id = %L $$, :'cbmtt', :'uma'),
  '23514', 'rank_system_has_promotions', 'não troca de sistema com graduações registradas');
select throws_ok(format($$ update public.rank_promotions set rank_id = (select id from public.martial_art_ranks where rank_system_id = %L and ordinal = 2)
  where user_martial_art_id = %L $$, :'cbmtt', :'uma'),
  '23514', 'rank_not_in_rank_system', 'corrigir para kruang da CBMTT também é recusado');

-- Sem graduação, troca à vontade; sem sistema, fica o padrão.
delete from public.rank_promotions where user_martial_art_id = :'uma';
update public.user_martial_arts set rank_system_id = :'cbmtt' where id = :'uma';
select is((select rank_system_id from public.user_martial_arts where id = :'uma'), :'cbmtt'::uuid, 'sem graduação, troca de sistema');
insert into public.user_martial_arts (user_id, martial_art_id) values (auth.uid(), :'bjj');
select is((select rank_system_id from public.user_martial_arts where user_id = :'aluno' and martial_art_id = :'bjj'),
  public.default_rank_system(:'bjj'), 'sem sistema escolhido, fica o padrão');
select is((select rank_system_name from public.journey_cards where user_id = :'aluno' and martial_art_id = :'bjj'), null,
  'modalidade com um sistema só não mostra nome de sistema');

-- Professor: o mínimo vale por sistema (CBMT: Preto "Professor"; "ponta preta" do Instrutor não basta).
select tests.as_postgres();
select tests.create_user('rs_prof') as prof \gset
select tests.authenticate_as(:'prof');
insert into public.teacher_profiles (user_id, professional_name) values (auth.uid(), 'Kru CBMT');
select throws_ok(format($$ insert into public.teacher_martial_arts (teacher_id, martial_art_id, rank_id)
  select auth.uid(), %L, id from public.martial_art_ranks where rank_system_id = %L and name = 'Kruang Azul-escuro ponta preta (Instrutor)' $$, :'mt', :'cbmt'),
  '23514', 'rank_below_teacher_min', 'CBMT: instrutor ainda não é professor');
insert into public.teacher_martial_arts (teacher_id, martial_art_id, rank_id)
select auth.uid(), :'mt', id from public.martial_art_ranks where rank_system_id = :'cbmt' and name = 'Kruang Preto (Professor)';
select is((select status::text from public.teacher_profiles where user_id = :'prof'), 'approved', 'CBMT: Kruang Preto (Professor) aprova');
select ok(not public.teacher_art_qualifies(:'mt', (select id from public.martial_art_ranks where rank_system_id = :'cbmtt' and ordinal = 11)),
  'CBMTT: Vermelho e Branco (11º) não aprova, mesmo acima do 9º da CBMT');

select * from finish();
rollback;
