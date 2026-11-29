begin;
\ir _helpers.psql

select plan(9);

-- Admin vê a atividade de todos (inclusive posts privados), e cada consulta fica na auditoria.
select tests.create_user('aa_autor') as autor \gset
select tests.create_user('aa_admin') as adm \gset
select tests.create_user('aa_moder') as moder \gset
select tests.create_user('aa_comum') as comum \gset
insert into public.user_roles (user_id, role) values (:'adm', 'admin'), (:'moder', 'moderator');

select tests.authenticate_as(:'autor');
insert into public.posts (author_id, caption, visibility) values (auth.uid(), 'post privado da auditoria', 'private');
insert into public.posts (author_id, caption, visibility) values (auth.uid(), 'post para seguidores da auditoria', 'followers');

-- Quem não é admin não usa.
select tests.authenticate_as(:'comum');
select throws_ok($$ select * from public.admin_list_posts() $$, '42501', 'forbidden', 'usuário comum não vê a atividade');
select is((select count(*)::int from public.posts where author_id = :'autor' and visibility = 'private'), 0, 'e o post privado segue invisível para ele');
select tests.authenticate_as(:'moder');
select throws_ok($$ select * from public.admin_list_checkins() $$, '42501', 'forbidden', 'moderador não tem a atividade completa');
select tests.as_anon();
select throws_ok($$ select * from public.admin_list_posts() $$, '42501', null, 'visitante não chama');

-- Admin vê privados e para seguidores.
select tests.authenticate_as(:'adm');
select is((select count(*)::int from public.admin_list_posts(p_user => :'autor')), 2, 'admin vê os posts privados e para seguidores');
select is((select count(*)::int from public.admin_list_posts(p_user => :'autor', p_visibility => 'private')), 1, 'filtro por visibilidade');
select is((select count(*)::int from public.admin_list_posts(p_query => 'seguidores da auditoria')), 1, 'busca no texto');

-- Auditoria: cada consulta inicial gera uma linha; paginar não.
select is((select count(*)::int from public.admin_audit_log where actor_id = :'adm' and action = 'activity_view_posts'), 3, 'cada consulta fica registrada');
select count(*) from public.admin_list_posts(p_before => now());
select is((select count(*)::int from public.admin_audit_log where actor_id = :'adm' and action = 'activity_view_posts'), 3, 'paginar não duplica o registro');

select * from finish();
rollback;
