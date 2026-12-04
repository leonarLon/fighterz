-- Mais de um sistema de graduação por modalidade (04/12/2026, pedido do usuário: "utilize os dois").
-- No Muay Thai convivem a CBMTT (16 kruangs, migration 36) e a CBMT (11 kruangs, com pontas). Cada pessoa
-- escolhe o sistema da sua modalidade na jornada; o padrão é o primeiro sistema (CBMTT no Muay Thai).
--   * rank_systems: sistemas de cada modalidade; toda modalidade tem um padrão ("Padrão" nas demais).
--   * martial_art_ranks.rank_system_id: a ordem (ordinal) passa a ser única dentro do sistema.
--   * user_martial_arts.rank_system_id: o sistema escolhido. Só troca sem graduações registradas
--     (comparar a ordem de sistemas diferentes daria uma "graduação atual" errada).
--   * rank_promotions: a graduação precisa ser do sistema escolhido.
--   * Professor: o mínimo vale por sistema (CBMT: Kruang Preto "Professor", 9º; CBMTT: Kruang Preto, 12º).
-- CBMT (fonte: tabela publicada pelo Guarda Alta, out/2026): branco, branco ponta vermelha, vermelho,
-- vermelho ponta azul-claro, azul-claro, azul-claro ponta azul-escuro (monitor), azul-escuro (instrutor
-- auxiliar), azul-escuro ponta preta (instrutor), preto (professor), preto ponta branca (mestre),
-- preto ponta branca e vermelha (grão-mestre).

-- ---------------------------------------------------------------------------
-- Sistemas
-- ---------------------------------------------------------------------------
create table public.rank_systems (
  id                  uuid primary key default gen_random_uuid(),
  martial_art_id      uuid not null references public.martial_arts (id) on delete cascade,
  slug                text not null constraint rank_systems_slug_format check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  name                text not null constraint rank_systems_name_length check (char_length(btrim(name)) between 2 and 40),
  description         text constraint rank_systems_description_length check (char_length(description) <= 300),
  is_default          boolean not null default false,
  -- Nulo: a primeira graduação com "pret" no nome (no padrão, antes vale martial_arts.teacher_min_ordinal).
  teacher_min_ordinal smallint check (teacher_min_ordinal >= 1),
  sort_order          integer not null default 0,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now(),
  unique (martial_art_id, slug),
  unique (id, martial_art_id)
);

create unique index rank_systems_one_default_idx on public.rank_systems (martial_art_id) where is_default;

create trigger rank_systems_set_updated_at
  before update on public.rank_systems
  for each row execute function public.set_updated_at();

create trigger rank_systems_audit
  after insert or update or delete on public.rank_systems
  for each row execute function public.audit_row_change();

revoke all on public.rank_systems from anon, authenticated;
grant select on public.rank_systems to anon, authenticated;
grant insert, update, delete on public.rank_systems to authenticated;

alter table public.rank_systems enable row level security;

create policy rank_systems_select on public.rank_systems
  for select to anon, authenticated
  using (exists (
    select 1 from public.martial_arts m
    where m.id = martial_art_id and (m.is_active or (select public.has_role('admin')))
  ));
create policy rank_systems_admin_insert on public.rank_systems
  for insert to authenticated with check ((select public.has_role('admin')));
create policy rank_systems_admin_update on public.rank_systems
  for update to authenticated using ((select public.has_role('admin'))) with check ((select public.has_role('admin')));
create policy rank_systems_admin_delete on public.rank_systems
  for delete to authenticated using ((select public.has_role('admin')));

-- Sistema padrão de cada modalidade (público: o seed, os testes e as telas usam).
create or replace function public.default_rank_system(p_art uuid)
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select id from public.rank_systems where martial_art_id = p_art and is_default;
$$;

grant execute on function public.default_rank_system(uuid) to anon, authenticated;

-- Toda modalidade nasce com o sistema padrão.
create or replace function public.martial_arts_create_default_rank_system()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.rank_systems (martial_art_id, slug, name, is_default)
  values (new.id, 'padrao', 'Padrão', true)
  on conflict (martial_art_id, slug) do nothing;
  return null;
end;
$$;

revoke execute on function public.martial_arts_create_default_rank_system() from public, anon, authenticated;

create trigger martial_arts_create_default_rank_system
  after insert on public.martial_arts
  for each row execute function public.martial_arts_create_default_rank_system();

alter table public.rank_systems disable trigger rank_systems_audit;

insert into public.rank_systems (martial_art_id, slug, name, description, is_default, sort_order)
select m.id,
       case when m.slug = 'muay-thai' then 'cbmtt' else 'padrao' end,
       case when m.slug = 'muay-thai' then 'CBMTT' else 'Padrão' end,
       case when m.slug = 'muay-thai' then 'Confederação Brasileira de Muaythai Tradicional · 16 kruangs' end,
       true, 0
from public.martial_arts m;

insert into public.rank_systems (martial_art_id, slug, name, description, is_default, teacher_min_ordinal, sort_order)
select m.id, 'cbmt', 'CBMT', 'Confederação Brasileira de Muay Thai · 11 kruangs', false, 9, 1
from public.martial_arts m where m.slug = 'muay-thai';

alter table public.rank_systems enable trigger rank_systems_audit;

-- ---------------------------------------------------------------------------
-- Graduações pertencem a um sistema
-- ---------------------------------------------------------------------------
alter table public.martial_art_ranks add column rank_system_id uuid;

alter table public.martial_art_ranks disable trigger martial_art_ranks_audit;
alter table public.martial_art_ranks disable trigger martial_art_ranks_set_updated_at;
update public.martial_art_ranks r set rank_system_id = public.default_rank_system(r.martial_art_id);
alter table public.martial_art_ranks enable trigger martial_art_ranks_set_updated_at;

alter table public.martial_art_ranks
  alter column rank_system_id set not null,
  add constraint martial_art_ranks_rank_system_fk foreign key (rank_system_id, martial_art_id)
    references public.rank_systems (id, martial_art_id) on delete cascade,
  drop constraint martial_art_ranks_martial_art_id_track_ordinal_key,
  add constraint martial_art_ranks_system_track_ordinal_key unique (rank_system_id, track, ordinal);

create index martial_art_ranks_art_idx on public.martial_art_ranks (martial_art_id);

-- Sem sistema informado (formulário do admin, rotinas antigas): vai para o padrão da modalidade.
create or replace function public.martial_art_ranks_default_system()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.rank_system_id is null then
    new.rank_system_id := public.default_rank_system(new.martial_art_id);
  end if;
  return new;
end;
$$;

create trigger martial_art_ranks_default_system
  before insert on public.martial_art_ranks
  for each row execute function public.martial_art_ranks_default_system();

-- Catálogo da CBMT. A ponta fica no nome ("ponta azul-claro") e o desenho lê de lá.
insert into public.martial_art_ranks (martial_art_id, rank_system_id, track, ordinal, name, color_hex, max_degrees)
select m.id, s.id, 'adult', v.ord, v.name, v.color, 0
from public.martial_arts m
join public.rank_systems s on s.martial_art_id = m.id and s.slug = 'cbmt'
cross join (values
  (1,  'Kruang Branco',                                   '#FFFFFF'),
  (2,  'Kruang Branco ponta vermelha',                    '#FFFFFF'),
  (3,  'Kruang Vermelho',                                 '#DC2626'),
  (4,  'Kruang Vermelho ponta azul-claro',                '#DC2626'),
  (5,  'Kruang Azul-claro',                               '#60A5FA'),
  (6,  'Kruang Azul-claro ponta azul-escuro (Monitor)',   '#60A5FA'),
  (7,  'Kruang Azul-escuro (Instrutor auxiliar)',         '#1E3A8A'),
  (8,  'Kruang Azul-escuro ponta preta (Instrutor)',      '#1E3A8A'),
  (9,  'Kruang Preto (Professor)',                        '#111111'),
  (10, 'Kruang Preto ponta branca (Mestre)',              '#111111'),
  (11, 'Kruang Preto ponta branca e vermelha (Grão-mestre)', '#111111')
) as v(ord, name, color)
where m.slug = 'muay-thai';

alter table public.martial_art_ranks enable trigger martial_art_ranks_audit;

-- ---------------------------------------------------------------------------
-- Sistema escolhido na jornada
-- ---------------------------------------------------------------------------
alter table public.user_martial_arts add column rank_system_id uuid;

alter table public.user_martial_arts disable trigger user_martial_arts_set_updated_at;
update public.user_martial_arts u set rank_system_id = public.default_rank_system(u.martial_art_id);
alter table public.user_martial_arts enable trigger user_martial_arts_set_updated_at;

alter table public.user_martial_arts
  alter column rank_system_id set not null,
  add constraint user_martial_arts_rank_system_fk foreign key (rank_system_id, martial_art_id)
    references public.rank_systems (id, martial_art_id);

create or replace function public.user_martial_arts_before_write()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.started_on > current_date then
    raise exception 'started_on_in_future' using errcode = '23514';
  end if;
  if new.rank_system_id is null then
    new.rank_system_id := public.default_rank_system(new.martial_art_id);
  end if;
  if tg_op = 'UPDATE' and new.rank_system_id is distinct from old.rank_system_id
     and exists (select 1 from public.rank_promotions where user_martial_art_id = new.id) then
    raise exception 'rank_system_has_promotions' using errcode = '23514';
  end if;
  return new;
end;
$$;

grant insert (rank_system_id), update (rank_system_id) on public.user_martial_arts to authenticated;

-- A graduação registrada precisa ser do sistema escolhido.
create or replace function public.rank_promotions_check_system()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not exists (
    select 1 from public.martial_art_ranks r
    join public.user_martial_arts u on u.id = new.user_martial_art_id and u.rank_system_id = r.rank_system_id
    where r.id = new.rank_id
  ) then
    raise exception 'rank_not_in_rank_system' using errcode = '23514';
  end if;
  return new;
end;
$$;

-- Nome depois de rank_promotions_before_write: a checagem de modalidade vem primeiro.
create trigger rank_promotions_check_system
  before insert or update of rank_id on public.rank_promotions
  for each row execute function public.rank_promotions_check_system();

-- ---------------------------------------------------------------------------
-- Mínimo de professor por sistema
-- ---------------------------------------------------------------------------
create or replace function public.rank_system_teacher_min(p_system uuid)
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select case when not m.has_ranks then null else coalesce(
    s.teacher_min_ordinal,
    case when s.is_default then m.teacher_min_ordinal end,
    (select min(r.ordinal) from public.martial_art_ranks r
      where r.rank_system_id = s.id and r.track = 'adult' and r.name ilike '%pret%'),
    (select max(r.ordinal) from public.martial_art_ranks r where r.rank_system_id = s.id and r.track = 'adult')
  )::smallint end
  from public.rank_systems s join public.martial_arts m on m.id = s.martial_art_id
  where s.id = p_system;
$$;

-- Mantida para quem consulta pela modalidade: responde pelo sistema padrão.
create or replace function public.teacher_min_rank_ordinal(p_art uuid)
returns smallint
language sql
stable
security definer
set search_path = ''
as $$
  select public.rank_system_teacher_min(public.default_rank_system(p_art));
$$;

create or replace function public.teacher_art_qualifies(p_art uuid, p_rank uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when not m.has_ranks then true
    when p_rank is null then false
    else coalesce((select r.ordinal >= public.rank_system_teacher_min(r.rank_system_id)
                   from public.martial_art_ranks r where r.id = p_rank and r.martial_art_id = m.id), false)
  end
  from public.martial_arts m where m.id = p_art;
$$;

revoke execute on function public.rank_system_teacher_min(uuid) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- journey_cards: sistema escolhido (nome só quando a modalidade tem mais de um). Colunas novas no fim.
-- ---------------------------------------------------------------------------
create or replace view public.journey_cards with (security_invoker = true) as
select
  uma.id,
  uma.user_id,
  uma.martial_art_id,
  m.name                as martial_art_name,
  m.slug                as martial_art_slug,
  m.has_ranks,
  m.sort_order,
  uma.current_rank_id,
  r.name                as rank_name,
  r.color_hex           as rank_color,
  r.secondary_color_hex as rank_secondary_color,
  r.max_degrees,
  uma.current_degree,
  uma.started_on,
  uma.federation,
  exists (select 1 from public.rank_promotions rp
          where rp.user_martial_art_id = uma.id and rp.rank_id = uma.current_rank_id
            and rp.degree = uma.current_degree and rp.verification = 'teacher_confirmed') as current_confirmed,
  uma.rank_system_id,
  case when (select count(*) from public.rank_systems s2 where s2.martial_art_id = uma.martial_art_id) > 1
       then s.name end  as rank_system_name
from public.user_martial_arts uma
join public.martial_arts m on m.id = uma.martial_art_id
join public.rank_systems s on s.id = uma.rank_system_id
left join public.martial_art_ranks r on r.id = uma.current_rank_id;

revoke all on public.journey_cards from anon, authenticated;
grant select on public.journey_cards to anon, authenticated;
