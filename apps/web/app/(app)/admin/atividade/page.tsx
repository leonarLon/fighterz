import type { Metadata } from "next";
import Link from "next/link";
import { Activity, Dumbbell, EyeOff, Lock, Users } from "lucide-react";
import { POST_MEDIA_BUCKET, VISIBILITIES, VISIBILITY_LABELS, formatDateTime, type Visibility } from "@figtherz/core";
import { createClient } from "@/lib/supabase/server";
import { routes } from "@/lib/routes";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { PageHeader } from "@/components/ui/page-header";
import { requireAdmin } from "../access";

export const metadata: Metadata = { title: "Atividade" };

const PAGE = 30;
type Search = { aba?: string; usuario?: string; visibilidade?: string; q?: string; antes?: string };

// Atividade de todos (migration 33): posts de qualquer visibilidade, apagados e removidos, e check-ins.
// Só admin; cada consulta inicial fica no histórico da auditoria (registrado pela função no banco).
export default async function AdminActivityPage({ searchParams }: { searchParams: Promise<Search> }) {
  await requireAdmin();
  const sp = await searchParams;
  const tab = sp.aba === "checkins" ? "checkins" : "posts";
  const userId = sp.usuario && /^[0-9a-f-]{36}$/i.test(sp.usuario) ? sp.usuario : undefined;
  const visibility = VISIBILITIES.includes(sp.visibilidade as Visibility) ? (sp.visibilidade as Visibility) : undefined;
  const q = (sp.q ?? "").trim().slice(0, 80);
  const before = sp.antes && !Number.isNaN(Date.parse(sp.antes)) ? sp.antes : undefined;
  const supabase = await createClient();

  const { data: person } = userId
    ? await supabase.from("profiles").select("username, display_name").eq("id", userId).maybeSingle()
    : { data: null };

  const href = (extra: Partial<Search>) => {
    const params = new URLSearchParams();
    const merged: Search = { aba: tab, usuario: userId, visibilidade: visibility, q: q || undefined, ...extra };
    for (const [k, v] of Object.entries(merged)) if (v) params.set(k, v);
    return `${routes.adminActivity}?${params}`;
  };

  return (
    <>
      <PageHeader
        title="Atividade"
        description="Posts de todos (inclusive privados, só para seguidores, removidos e apagados) e check-ins. Cada consulta fica registrada no histórico."
      />
      <nav aria-label="Tipo de atividade" className="mb-4 flex gap-2">
        <Link href={href({ aba: "posts", antes: undefined })} aria-current={tab === "posts" ? "page" : undefined} className="rounded-md border border-border px-3 py-2 text-sm font-semibold aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent">
          <Activity aria-hidden className="mr-1 inline size-4" /> Posts
        </Link>
        <Link href={href({ aba: "checkins", antes: undefined, visibilidade: undefined, q: undefined })} aria-current={tab === "checkins" ? "page" : undefined} className="rounded-md border border-border px-3 py-2 text-sm font-semibold aria-[current=page]:bg-accent-soft aria-[current=page]:text-accent">
          <Dumbbell aria-hidden className="mr-1 inline size-4" /> Check-ins
        </Link>
      </nav>

      {person && (
        <p className="mb-3 flex flex-wrap items-center gap-2 text-sm">
          <Users aria-hidden className="size-4 text-accent" /> Só de <span className="font-semibold">{person.display_name}</span> (@{person.username}).
          <Link href={href({ usuario: undefined, antes: undefined })} className="font-semibold text-accent hover:underline">
            Ver de todos
          </Link>
        </p>
      )}

      {tab === "posts" ? (
        <PostsTab supabase={supabase} userId={userId} visibility={visibility} q={q} before={before} href={href} />
      ) : (
        <CheckinsTab supabase={supabase} userId={userId} before={before} href={href} />
      )}
    </>
  );
}

type Client = Awaited<ReturnType<typeof createClient>>;
type MediaJson = { path: string; type: "image" | "video"; alt: string | null; poster: string | null };

async function PostsTab({
  supabase,
  userId,
  visibility,
  q,
  before,
  href,
}: {
  supabase: Client;
  userId?: string;
  visibility?: Visibility;
  q: string;
  before?: string;
  href: (extra: Partial<Search>) => string;
}) {
  const { data, error } = await supabase.rpc("admin_list_posts", {
    p_user: userId,
    p_visibility: visibility,
    p_query: q || undefined,
    p_before: before,
    p_limit: PAGE,
  });
  const rows = data ?? [];
  // Miniaturas: o admin lê o bucket privado pela política da migration 33.
  const paths = rows.flatMap((r) => ((r.media as MediaJson[]) ?? []).slice(0, 1).map((m) => (m.type === "video" ? (m.poster ?? m.path) : m.path)));
  const { data: signed } = paths.length ? await supabase.storage.from(POST_MEDIA_BUCKET).createSignedUrls(paths, 60 * 30) : { data: [] };
  const urlOf = new Map((signed ?? []).filter((s) => s.signedUrl).map((s) => [s.path, s.signedUrl]));

  return (
    <>
      <form className="mb-4 flex flex-wrap gap-2" role="search">
        <input type="hidden" name="aba" value="posts" />
        {userId && <input type="hidden" name="usuario" value={userId} />}
        <label htmlFor="q" className="sr-only">
          Buscar no texto
        </label>
        <input id="q" name="q" defaultValue={q} placeholder="Buscar no texto" className="min-h-11 min-w-56 flex-1 rounded-md border border-border bg-surface px-3" />
        <label htmlFor="visibilidade" className="sr-only">
          Visibilidade
        </label>
        <select id="visibilidade" name="visibilidade" defaultValue={visibility ?? ""} className="min-h-11 rounded-md border border-border bg-surface px-3">
          <option value="">Todas as visibilidades</option>
          {VISIBILITIES.map((v) => (
            <option key={v} value={v}>
              {VISIBILITY_LABELS[v]}
            </option>
          ))}
        </select>
        <Button type="submit" variant="secondary">
          Filtrar
        </Button>
      </form>
      {error ? (
        <p role="alert" className="text-danger">
          Não foi possível carregar a atividade.
        </p>
      ) : rows.length === 0 ? (
        <EmptyState icon={Activity} title="Nenhum post" description="Ajuste os filtros." />
      ) : (
        <ul className="space-y-3">
          {rows.map((p) => {
            const media = (p.media as MediaJson[]) ?? [];
            const first = media[0];
            const thumb = first ? urlOf.get(first.type === "video" ? (first.poster ?? first.path) : first.path) : undefined;
            return (
              <li key={p.id} className="rounded-lg border border-border bg-surface p-4">
                <div className="flex items-start gap-3">
                  <Avatar name={p.author_display_name} path={p.author_avatar_path} size="sm" />
                  <div className="min-w-0 flex-1">
                    <p className="text-sm">
                      <Link href={href({ usuario: p.author_id, antes: undefined })} className="font-semibold hover:underline">
                        {p.author_display_name}
                      </Link>{" "}
                      <span className="text-muted">
                        @{p.author_username} · {formatDateTime(p.created_at)}
                      </span>
                    </p>
                    <p className="mt-0.5 flex flex-wrap gap-1 text-[12px]">
                      <span className="inline-flex items-center gap-1 rounded-sm border border-border px-1.5 py-0.5 font-semibold">
                        {p.visibility === "private" && <Lock aria-hidden className="size-3" />}
                        {VISIBILITY_LABELS[p.visibility]}
                      </span>
                      {p.business_name && <span className="rounded-sm border border-border px-1.5 py-0.5">Como página: {p.business_name}</span>}
                      {p.kind === "checkin" && <span className="rounded-sm border border-border px-1.5 py-0.5">Treino</span>}
                      {p.moderation_status !== "visible" && (
                        <span className="rounded-sm border border-warning/50 px-1.5 py-0.5 font-semibold text-warning">
                          {p.moderation_status === "removed" ? "Removido pela moderação" : "Em revisão"}
                        </span>
                      )}
                      {p.deleted_at && (
                        <span className="inline-flex items-center gap-1 rounded-sm border border-danger/50 px-1.5 py-0.5 font-semibold text-danger">
                          <EyeOff aria-hidden className="size-3" /> Apagado pelo autor em {formatDateTime(p.deleted_at)}
                        </span>
                      )}
                    </p>
                    {p.caption && <p className="mt-2 whitespace-pre-line break-words">{p.caption}</p>}
                    {thumb && (
                      // eslint-disable-next-line @next/next/no-img-element -- URL assinada temporária do Storage
                      <img src={thumb} alt={first?.alt ?? "Mídia do post"} className="mt-2 max-h-56 rounded-md border border-border object-cover" />
                    )}
                    <p className="mt-2 text-[13px] text-muted">
                      {media.length > 0 && `${media.length} ${media.length === 1 ? "mídia" : "mídias"} · `}
                      {p.like_count} curtidas · {p.comment_count} comentários
                      {p.martial_art_name ? ` · ${p.martial_art_name}` : ""}
                      {!p.deleted_at && p.visibility === "public" && p.moderation_status === "visible" && (
                        <>
                          {" · "}
                          <Link href={routes.post(p.id)} className="font-semibold text-accent hover:underline">
                            Abrir post
                          </Link>
                        </>
                      )}
                    </p>
                  </div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {rows.length === PAGE && (
        <p className="mt-4">
          <Link href={href({ antes: rows[rows.length - 1]!.created_at })} className="font-semibold text-accent hover:underline">
            Mais antigos →
          </Link>
        </p>
      )}
    </>
  );
}

async function CheckinsTab({
  supabase,
  userId,
  before,
  href,
}: {
  supabase: Client;
  userId?: string;
  before?: string;
  href: (extra: Partial<Search>) => string;
}) {
  const { data, error } = await supabase.rpc("admin_list_checkins", { p_user: userId, p_before: before, p_limit: PAGE });
  const rows = data ?? [];
  if (error) {
    return (
      <p role="alert" className="text-danger">
        Não foi possível carregar os check-ins.
      </p>
    );
  }
  if (rows.length === 0) return <EmptyState icon={Dumbbell} title="Nenhum check-in" description="Ainda não há treinos registrados." />;
  return (
    <>
      <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
        {rows.map((c) => (
          <li key={c.id} className="flex items-start gap-3 px-4 py-3">
            <Avatar name={c.display_name} path={c.avatar_path} size="sm" />
            <div className="min-w-0 text-sm">
              <p>
                <Link href={href({ usuario: c.user_id, antes: undefined })} className="font-semibold hover:underline">
                  {c.display_name}
                </Link>{" "}
                <span className="text-muted">@{c.username}</span>
              </p>
              <p>
                {formatDateTime(c.trained_at)} · {c.martial_art_name}
                {c.academy_name ? ` · ${c.academy_name}` : ""}
                {c.class_name ? ` · ${c.class_name}` : ""}
                {c.duration_min ? ` · ${c.duration_min} min` : ""}
              </p>
              {c.notes && <p className="text-muted">{c.notes}</p>}
            </div>
          </li>
        ))}
      </ul>
      {rows.length === PAGE && (
        <p className="mt-4">
          <Link href={href({ antes: rows[rows.length - 1]!.trained_at })} className="font-semibold text-accent hover:underline">
            Mais antigos →
          </Link>
        </p>
      )}
    </>
  );
}
