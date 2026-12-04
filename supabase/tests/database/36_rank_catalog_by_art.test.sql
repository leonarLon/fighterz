begin;
\ir _helpers.psql

select plan(16);

-- Cada modalidade com o próprio sistema de graduação (migration 36).
select id as bjj from public.martial_arts where slug = 'jiu-jitsu' \gset
select id as mt from public.martial_arts where slug = 'muay-thai' \gset
select id as cap from public.martial_arts where slug = 'capoeira' \gset
select id as judo from public.martial_arts where slug = 'judo' \gset
select id as tkd from public.martial_arts where slug = 'taekwondo' \gset

-- Muay Thai: os 16 kruangs da CBMTT (sistema padrão), nessa ordem. A CBMT é testada em 37_rank_systems.
select results_eq(
  format($$ select name from public.martial_art_ranks where rank_system_id = public.default_rank_system(%L) and track = 'adult' order by ordinal $$, :'mt'),
  $$ values ('Kruang Branco'), ('Kruang Amarelo'), ('Kruang Amarelo e Branco'), ('Kruang Verde'), ('Kruang Verde e Branco'),
            ('Kruang Azul'), ('Kruang Azul e Branco'), ('Kruang Marrom'), ('Kruang Marrom e Branco'), ('Kruang Vermelho'),
            ('Kruang Vermelho e Branco'), ('Kruang Preto'), ('Kruang Preto e Branco (Kru)'), ('Kruang Prata (Arjarn)'),
            ('Kruang Ouro (Arjarn Yai)'), ('Kruang Ouro e Prata') $$,
  'Muay Thai segue a sequência da CBMTT');
select is((select count(*)::int from public.martial_art_ranks where martial_art_id = :'mt' and secondary_color_hex = '#FFFFFF'), 6,
  'kruangs "e Branco" têm a segunda cor trançada');
select is((select count(*)::int from public.martial_art_ranks where martial_art_id = :'mt' and max_degrees > 0), 0, 'kruang não tem graus');

-- Nome certo para cada tipo: kruang, corda ou faixa. Nada de faixa no Muay Thai ou na Capoeira.
select is((select count(*)::int from public.martial_art_ranks where martial_art_id = :'mt' and name not like 'Kruang %'), 0, 'Muay Thai só tem kruang');
select is((select count(*)::int from public.martial_art_ranks where martial_art_id = :'cap' and name not like 'Corda %'), 0, 'Capoeira só tem corda');
select is((select count(*)::int from public.martial_art_ranks r join public.martial_arts m on m.id = r.martial_art_id
           where m.slug in ('jiu-jitsu', 'judo', 'karate', 'taekwondo', 'krav-maga', 'kickboxing') and r.name not like 'Faixa %'), 0,
  'modalidades de faixa só têm faixa');
select is((select count(*)::int from public.martial_arts m where not m.has_ranks
           and exists (select 1 from public.martial_art_ranks r where r.martial_art_id = m.id)), 0,
  'modalidades sem graduação (Boxe, MMA, Luta Olímpica) não têm faixa');

-- Ordem sem buracos em todas as modalidades.
select is((select count(*)::int from (
  select rank_system_id, max(ordinal) = count(*) and min(ordinal) = 1 as ok
  from public.martial_art_ranks where track = 'adult' group by rank_system_id) s where not ok), 0, 'ordinais contínuos de 1 a N em cada sistema');

-- Judô (CBJ): cinza entre a branca e a azul. Taekwondo (CBTKD): vermelha ponta preta antes da preta.
select results_eq(
  format($$ select name from public.martial_art_ranks where martial_art_id = %L and ordinal <= 4 order by ordinal $$, :'judo'),
  $$ values ('Faixa Branca'), ('Faixa Cinza'), ('Faixa Azul'), ('Faixa Amarela') $$, 'Judô começa branca, cinza, azul, amarela');
select is((select ordinal from public.martial_art_ranks where martial_art_id = :'tkd' and name = 'Faixa Vermelha ponta preta') + 1,
  (select ordinal from public.martial_art_ranks where martial_art_id = :'tkd' and name = 'Faixa Preta · 1º Dan'), 'Taekwondo: vermelha ponta preta antes da preta');
select is((select max_degrees from public.martial_art_ranks where martial_art_id = :'bjj' and name = 'Faixa Preta'), 6::smallint, 'Jiu-Jitsu: preta com 6 graus (IBJJF)');

-- Mínimo de professor continua a primeira preta.
select is(public.teacher_min_rank_ordinal(:'mt')::int, (select ordinal from public.martial_art_ranks where martial_art_id = :'mt' and name = 'Kruang Preto'),
  'professor de Muay Thai: a partir do Kruang Preto');
select is(public.teacher_min_rank_ordinal(:'judo')::int, (select ordinal from public.martial_art_ranks where martial_art_id = :'judo' and name = 'Faixa Preta · 1º Dan'),
  'professor de Judô: a partir da preta 1º Dan');

-- Graduação de Muay Thai aparece como Muay Thai (com o slug para o desenho) e não aceita faixa de jiu-jitsu.
select tests.create_user('rk_atleta') as atleta \gset
select tests.authenticate_as(:'atleta');
insert into public.user_martial_arts (user_id, martial_art_id) values (auth.uid(), :'mt');
select id as uma from public.user_martial_arts where user_id = :'atleta' \gset
insert into public.rank_promotions (user_martial_art_id, user_id, rank_id, degree, promoted_on)
select :'uma', auth.uid(), id, 0, current_date from public.martial_art_ranks where martial_art_id = :'mt' and name = 'Kruang Verde e Branco';
select results_eq(format($$ select rank_name, martial_art_slug from public.journey_cards where id = %L $$, :'uma'),
  $$ values ('Kruang Verde e Branco', 'muay-thai') $$, 'perfil mostra o kruang, com a modalidade');
select results_eq(format($$ select rank_name, martial_art_slug from public.promotion_cards where user_martial_art_id = %L $$, :'uma'),
  $$ values ('Kruang Verde e Branco', 'muay-thai') $$, 'histórico também traz a modalidade');
select throws_ok(format($$ insert into public.rank_promotions (user_martial_art_id, user_id, rank_id, degree, promoted_on)
  select %L, auth.uid(), id, 0, current_date from public.martial_art_ranks where martial_art_id = %L and name = 'Faixa Azul' $$, :'uma', :'bjj'),
  '23514', 'rank_not_in_martial_art', 'faixa de jiu-jitsu não entra no Muay Thai');

select * from finish();
rollback;
