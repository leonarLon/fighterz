-- Atividade de todos para o admin (29/11/2026, pedido do usuário): o admin vê todos os posts (inclusive
-- privados, só para seguidores, removidos e apagados) e todos os check-ins. Decisão: cada consulta fica no
-- histórico da auditoria (admin_audit_log) e a Política de Privacidade avisa que a equipe pode ver conteúdo
-- para moderação. Só admin (e superadmin); moderador continua com o acesso da Fase 6.

-- Fotos e vídeos de qualquer post (o admin precisa ver o que está avaliando).
create policy post_media_objects_select_admin on storage.objects
  for select to authenticated
  using (bucket_id = 'post-media' and (select public.has_role('admin')));

-- Registra a consulta na auditoria (uma linha por página inicial; paginar não gera linha nova).
create or replace function public.log_admin_activity_view(p_kind text, p_user uuid, p_filters jsonb)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.admin_audit_log (actor_id, action, target_type, target_id, details)
  values (auth.uid(), 'activity_view_' || p_kind, case when p_user is null then 'platform' else 'profiles' end,
          coalesce(p_user::text, 'all'), coalesce(p_filters, '{}'::jsonb));
end;
$$;

revoke execute on function public.log_admin_activity_view(text, uuid, jsonb) from public, anon, authenticated;

create or replace function public.admin_list_posts(
  p_user       uuid default null,
  p_visibility public.visibility default null,
  p_query      text default null,
  p_before     timestamptz default null,
  p_limit      integer default 30
)
returns table (
  id uuid, author_id uuid, author_username text, author_display_name text, author_avatar_path text,
  kind public.post_kind, caption text, visibility public.visibility, moderation_status public.moderation_status,
  business_name text, martial_art_name text, like_count integer, comment_count integer,
  media jsonb, created_at timestamptz, deleted_at timestamptz
)
language plpgsql
volatile  -- grava a consulta na auditoria
security definer
set search_path = ''
as $$
begin
  if not public.has_role('admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_before is null then
    perform public.log_admin_activity_view('posts', p_user,
      jsonb_strip_nulls(jsonb_build_object('visibility', p_visibility, 'query', nullif(btrim(p_query), ''))));
  end if;
  return query
  select p.id, p.author_id, a.username::text, a.display_name, a.avatar_path,
         p.kind, p.caption, p.visibility, p.moderation_status,
         b.name, m.name, p.like_count, p.comment_count,
         coalesce((select jsonb_agg(jsonb_build_object('path', pm.storage_path, 'type', pm.type, 'alt', pm.alt_text,
                                                       'poster', pm.thumbnail_path) order by pm.position)
                   from public.post_media pm where pm.post_id = p.id), '[]'::jsonb),
         p.created_at, p.deleted_at
  from public.posts p
  join public.profiles a on a.id = p.author_id
  left join public.businesses b on b.id = p.business_id
  left join public.martial_arts m on m.id = p.martial_art_id
  where (p_user is null or p.author_id = p_user)
    and (p_visibility is null or p.visibility = p_visibility)
    and (nullif(btrim(p_query), '') is null or p.caption ilike '%' || btrim(p_query) || '%')
    and (p_before is null or p.created_at < p_before)
  order by p.created_at desc
  limit least(greatest(p_limit, 1), 100);
end;
$$;

create or replace function public.admin_list_checkins(
  p_user   uuid default null,
  p_before timestamptz default null,
  p_limit  integer default 30
)
returns table (
  id uuid, user_id uuid, username text, display_name text, avatar_path text,
  martial_art_name text, academy_name text, academy_slug text, class_name text,
  trained_at timestamptz, duration_min smallint, notes text, created_at timestamptz
)
language plpgsql
volatile  -- grava a consulta na auditoria
security definer
set search_path = ''
as $$
begin
  if not public.has_role('admin') then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_before is null then
    perform public.log_admin_activity_view('checkins', p_user, '{}'::jsonb);
  end if;
  return query
  select c.id, c.user_id, u.username::text, u.display_name, u.avatar_path,
         m.name, a.name, a.slug, cs.name,
         c.trained_at, c.duration_min, c.notes, c.created_at
  from public.training_checkins c
  join public.profiles u on u.id = c.user_id
  join public.martial_arts m on m.id = c.martial_art_id
  left join public.academies a on a.id = c.academy_id
  left join public.class_schedules cs on cs.id = c.class_schedule_id
  where (p_user is null or c.user_id = p_user)
    and (p_before is null or c.trained_at < p_before)
  order by c.trained_at desc
  limit least(greatest(p_limit, 1), 100);
end;
$$;

revoke execute on function public.admin_list_posts(uuid, public.visibility, text, timestamptz, integer) from public, anon;
revoke execute on function public.admin_list_checkins(uuid, timestamptz, integer) from public, anon;
grant execute on function public.admin_list_posts(uuid, public.visibility, text, timestamptz, integer) to authenticated;
grant execute on function public.admin_list_checkins(uuid, timestamptz, integer) to authenticated;
