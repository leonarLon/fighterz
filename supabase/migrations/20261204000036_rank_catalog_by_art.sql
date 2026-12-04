-- Graduação certa para cada modalidade (04/12/2026, bug relatado pelo usuário: quem treina Muay Thai via
-- uma "faixa de jiu-jitsu" no perfil). O desenho passa a depender da modalidade (faixa com ponteira, faixa,
-- corda ou kruang, no core) e o catálogo foi revisto:
--   * Muay Thai: sequência de 16 kruangs (prajieds) da CBMTT (Confederação Brasileira de Muaythai
--     Tradicional, filiada à IFMA). O catálogo antigo (laranja, roxo) não seguia nenhum sistema.
--     Os ids são mantidos: quem já registrou graduação continua com o registro, na cor equivalente.
--     Laranja e Roxo não existem na CBMTT e viram o nível intermediário vizinho (Amarelo e branco,
--     Azul e branco). O mínimo para professor continua o Kruang Preto (primeiro com "pret").
--   * Judô: Faixa Cinza (7º kyu da CBJ) entre a branca e a azul.
--   * Taekwondo: "Vermelha ponta preta", como a CBTKD chama o último gub.
-- A ordem relativa das graduações existentes não muda, então a graduação atual de cada pessoa continua certa.

alter table public.martial_art_ranks disable trigger martial_art_ranks_audit;

-- ---------------------------------------------------------------------------
-- Muay Thai (CBMTT)
-- ---------------------------------------------------------------------------
create function pg_temp.remap_muay_thai()
returns void
language plpgsql
as $$
declare
  v_art uuid := (select id from public.martial_arts where slug = 'muay-thai');
  -- ordinal novo | nome | cor | cor secundária (trançada)
  v_new text[][] := array[
    ['1',  'Kruang Branco',             '#FFFFFF', ''],
    ['2',  'Kruang Amarelo',            '#FACC15', ''],
    ['3',  'Kruang Amarelo e Branco',   '#FACC15', '#FFFFFF'],
    ['4',  'Kruang Verde',              '#16A34A', ''],
    ['5',  'Kruang Verde e Branco',     '#16A34A', '#FFFFFF'],
    ['6',  'Kruang Azul',               '#1D4ED8', ''],
    ['7',  'Kruang Azul e Branco',      '#1D4ED8', '#FFFFFF'],
    ['8',  'Kruang Marrom',             '#78350F', ''],
    ['9',  'Kruang Marrom e Branco',    '#78350F', '#FFFFFF'],
    ['10', 'Kruang Vermelho',           '#DC2626', ''],
    ['11', 'Kruang Vermelho e Branco',  '#DC2626', '#FFFFFF'],
    ['12', 'Kruang Preto',              '#111111', ''],
    ['13', 'Kruang Preto e Branco (Kru)', '#111111', '#FFFFFF'],
    ['14', 'Kruang Prata (Arjarn)',     '#C0C0C0', ''],
    ['15', 'Kruang Ouro (Arjarn Yai)',  '#D4A017', ''],
    ['16', 'Kruang Ouro e Prata',       '#D4A017', '#C0C0C0']
  ];
  -- nome antigo -> ordinal novo (mantém o id)
  v_map text[][] := array[
    ['Kruang Branco', '1'], ['Kruang Amarelo', '2'], ['Kruang Laranja', '3'], ['Kruang Verde', '4'],
    ['Kruang Azul', '6'], ['Kruang Roxo', '7'], ['Kruang Marrom', '8'], ['Kruang Vermelho', '10'],
    ['Kruang Preto', '12']
  ];
  i integer;
  v_ord integer;
begin
  if v_art is null then
    return;
  end if;
  -- Tira do caminho da unicidade (martial_art_id, track, ordinal).
  update public.martial_art_ranks set ordinal = ordinal + 1000 where martial_art_id = v_art;
  for i in 1 .. array_length(v_map, 1) loop
    update public.martial_art_ranks set ordinal = v_map[i][2]::integer
    where martial_art_id = v_art and track = 'adult' and name = v_map[i][1];
  end loop;
  for i in 1 .. array_length(v_new, 1) loop
    v_ord := v_new[i][1]::integer;
    update public.martial_art_ranks
       set name = v_new[i][2], color_hex = v_new[i][3], secondary_color_hex = nullif(v_new[i][4], ''), max_degrees = 0
     where martial_art_id = v_art and track = 'adult' and ordinal = v_ord;
    if not found then
      insert into public.martial_art_ranks (martial_art_id, track, ordinal, name, color_hex, secondary_color_hex, max_degrees)
      values (v_art, 'adult', v_ord, v_new[i][2], v_new[i][3], nullif(v_new[i][4], ''), 0);
    end if;
  end loop;
  -- Sobra (renomeada pelo admin, por exemplo): vai para o fim, sem perder registros.
  update public.martial_art_ranks set ordinal = ordinal - 1000 + 100 where martial_art_id = v_art and ordinal > 1000;
end;
$$;

select pg_temp.remap_muay_thai();

-- ---------------------------------------------------------------------------
-- Judô: Faixa Cinza depois da branca
-- ---------------------------------------------------------------------------
do $$
declare
  v_art uuid := (select id from public.martial_arts where slug = 'judo');
begin
  if v_art is null or exists (select 1 from public.martial_art_ranks where martial_art_id = v_art and name = 'Faixa Cinza') then
    return;
  end if;
  update public.martial_art_ranks set ordinal = ordinal + 1000 where martial_art_id = v_art and track = 'adult' and ordinal >= 2;
  update public.martial_art_ranks set ordinal = ordinal - 1000 + 1 where martial_art_id = v_art and track = 'adult' and ordinal >= 1000;
  insert into public.martial_art_ranks (martial_art_id, track, ordinal, name, color_hex, max_degrees)
  values (v_art, 'adult', 2, 'Faixa Cinza', '#9CA3AF', 0);
end;
$$;

-- ---------------------------------------------------------------------------
-- Taekwondo: nome usado pela CBTKD
-- ---------------------------------------------------------------------------
update public.martial_art_ranks r set name = 'Faixa Vermelha ponta preta'
from public.martial_arts m
where m.id = r.martial_art_id and m.slug = 'taekwondo' and r.name = 'Faixa Vermelha e Preta';

alter table public.martial_art_ranks enable trigger martial_art_ranks_audit;

-- ---------------------------------------------------------------------------
-- promotion_cards ganha o slug da modalidade (o desenho depende dele). Coluna nova no fim.
-- ---------------------------------------------------------------------------
create or replace view public.promotion_cards with (security_invoker = true) as
select
  rp.id,
  rp.user_martial_art_id,
  rp.user_id,
  o.username::text     as user_username,
  o.display_name       as user_display_name,
  uma.martial_art_id,
  m.name               as martial_art_name,
  rp.rank_id,
  r.name               as rank_name,
  r.color_hex          as rank_color,
  r.secondary_color_hex as rank_secondary_color,
  r.max_degrees,
  r.ordinal            as rank_ordinal,
  rp.degree,
  rp.promoted_on,
  rp.academy_id,
  a.name               as academy_name,
  a.slug               as academy_slug,
  rp.teacher_id,
  t.username::text     as teacher_username,
  t.display_name       as teacher_display_name,
  rp.verification,
  rp.confirmed_at,
  rp.notes,
  rp.created_at,
  m.slug               as martial_art_slug
from public.rank_promotions rp
join public.user_martial_arts uma on uma.id = rp.user_martial_art_id
join public.martial_arts m on m.id = uma.martial_art_id
join public.martial_art_ranks r on r.id = rp.rank_id
join public.profiles o on o.id = rp.user_id
left join public.academies a on a.id = rp.academy_id
left join public.profiles t on t.id = rp.teacher_id;

revoke all on public.promotion_cards from anon, authenticated;
grant select on public.promotion_cards to anon, authenticated;
