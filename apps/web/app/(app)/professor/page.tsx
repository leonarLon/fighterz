import type { Metadata } from "next";
import Link from "next/link";
import { BadgeCheck, ExternalLink, Info, XCircle } from "lucide-react";
import { teacherRankOptionsBySystem } from "@figtherz/core";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { daysAgoIso } from "@/lib/time";
import { routes } from "@/lib/routes";
import { ScheduleGrid, type ScheduleItem } from "@/components/academy/schedule-grid";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { InviteStudentForm, StudentLinkList, type StudentLink } from "@/components/teacher/student-links";
import { AttendancePanel, attendanceRows } from "@/components/attendance/attendance-panel";
import { MySchedule, type OwnClass, type Place } from "./my-schedule";
import { TeacherMemberships } from "./memberships";
import { PromotionRequests, type PromotionRequest } from "./promotion-requests";
import { TeacherForm, type TeacherFormValues } from "./teacher-form";

export const metadata: Metadata = { title: "Área do professor" };

export default async function TeacherAreaPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const [{ data: profile }, { data: me }, { data: arts }, { data: ranks }, { data: taught }, { data: systems }] = await Promise.all([
    supabase.from("teacher_profiles").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("profiles").select("username").eq("id", user.id).single(),
    supabase.from("martial_arts").select("id, name, has_ranks, teacher_min_ordinal").order("sort_order"),
    supabase.from("martial_art_ranks").select("id, name, martial_art_id, rank_system_id, ordinal").eq("track", "adult").order("ordinal"),
    supabase.from("teacher_martial_arts").select("martial_art_id, rank_id").eq("teacher_id", user.id),
    supabase.from("rank_systems").select("id, martial_art_id, name, is_default, teacher_min_ordinal, sort_order"),
  ]);

  // Só as graduações que permitem ser professor (faixa preta ou equivalente); o banco confere de novo.
  const artOptions = (arts ?? []).map((a) => ({
    id: a.id,
    name: a.name,
    // Com mais de um sistema (Muay Thai: CBMTT e CBMT), o nome do sistema vai junto da graduação.
    ranks: teacherRankOptionsBySystem(
      { hasRanks: a.has_ranks, teacherMinOrdinal: a.teacher_min_ordinal },
      (systems ?? [])
        .filter((s) => s.martial_art_id === a.id)
        .map((s) => ({ id: s.id, name: s.name, isDefault: s.is_default, teacherMinOrdinal: s.teacher_min_ordinal, sortOrder: s.sort_order })),
      (ranks ?? []).filter((r) => r.martial_art_id === a.id),
    ).map((r) => ({ id: r.id, name: r.systemName ? `${r.name} · ${r.systemName}` : r.name })),
  }));
  const certs = (profile?.certifications as { title: string; issuer: string | null; year: number | null }[] | undefined) ?? [];
  const initial: TeacherFormValues = {
    professionalName: profile?.professional_name ?? "",
    bio: profile?.bio ?? "",
    experienceYears: profile?.experience_years?.toString() ?? "",
    lineage: profile?.lineage ?? "",
    accessPlans: profile?.access_plans ?? "",
    certifications: certs.map((c) => [c.title, c.issuer, c.year].filter(Boolean).join(" — ")).join("\n"),
    contactEmail: profile?.contact_email ?? "",
    contactPhone: profile?.contact_phone ?? "",
    showContact: profile?.show_contact ?? false,
    socialLinks: ((profile?.social_links as string[] | undefined) ?? []).join("\n"),
    arts: Object.fromEntries((taught ?? []).map((t) => [t.martial_art_id, t.rank_id ?? ""])),
  };

  const approved = profile?.status === "approved";
  let schedule: ScheduleItem[] = [];
  let memberships: { academyId: string; slug: string; name: string; status: string; requestedBy: string }[] = [];
  let requests: PromotionRequest[] = [];
  let students: StudentLink[] = [];
  let places: Place[] = [];
  let ownClasses: OwnClass[] = [];
  let academyOptions: { id: string; name: string; city: string | null }[] = [];
  let attendance: ReturnType<typeof attendanceRows> = [];
  if (approved) {
    const since = daysAgoIso(30);
    const [{ data: pl }, { data: oc }, { data: ac }, { data: activeTeaching }, { data: ck }] = await Promise.all([
      supabase.from("teacher_places").select("id, name, academy_id, street, number, complement, neighborhood, city, state, academies(slug)").eq("teacher_id", user.id).order("created_at"),
      supabase.from("teacher_class_cards").select("*").eq("teacher_id", user.id),
      // Academias com endereço cadastrado (o local copia o endereço da unidade).
      supabase.from("academy_units").select("academy_id, city, academies!inner(id, name, status)").eq("is_active", true).eq("academies.status", "active").order("city").limit(1000),
      supabase.from("academy_memberships").select("academy_id").eq("user_id", user.id).eq("role", "teacher").eq("status", "active"),
      // Só os check-ins nas aulas dele (decisão do usuário; RLS da migration 34).
      supabase
        .from("checkin_cards")
        .select("user_id, user_username, user_display_name, user_avatar_path, martial_art_name, trained_at")
        .eq("teacher_id", user.id)
        .gte("trained_at", since)
        .order("trained_at", { ascending: false })
        .limit(3000),
    ]);
    attendance = attendanceRows(ck ?? []);
    const confirmedAcademies = new Set((activeTeaching ?? []).map((m) => m.academy_id));
    places = (pl ?? []).map((p) => ({
      id: p.id,
      name: p.name,
      academyId: p.academy_id,
      academySlug: (p.academies as unknown as { slug: string } | null)?.slug ?? null,
      confirmed: p.academy_id != null && confirmedAcademies.has(p.academy_id),
      address: { street: p.street, number: p.number, complement: p.complement, neighborhood: p.neighborhood, city: p.city, state: p.state },
    }));
    ownClasses = (oc ?? []).map((c) => ({
      id: c.id!,
      placeId: c.place_id!,
      weekday: c.weekday!,
      starts_at: c.starts_at!,
      ends_at: c.ends_at!,
      level: c.level!,
      martialArtName: c.martial_art_name ?? "",
      acceptsTrial: c.accepts_trial ?? false,
      notes: c.notes,
    }));
    const seen = new Map<string, { id: string; name: string; city: string | null }>();
    for (const u of ac ?? []) {
      const a = u.academies as unknown as { id: string; name: string };
      if (!seen.has(a.id)) seen.set(a.id, { id: a.id, name: a.name, city: u.city });
    }
    academyOptions = [...seen.values()].sort((x, y) => x.name.localeCompare(y.name, "pt-BR"));
  }
  const taughtArts = (arts ?? []).filter((a) => (taught ?? []).some((t) => t.martial_art_id === a.id)).map((a) => ({ id: a.id, name: a.name }));
  if (approved) {
    const [{ data: s }, { data: m }, { data: pr }, { data: st }] = await Promise.all([
      supabase.rpc("get_teacher_schedule", { p_teacher: user.id }),
      supabase
        .from("academy_memberships")
        .select("academy_id, status, requested_by, academies(slug, name)")
        .eq("user_id", user.id)
        .eq("role", "teacher")
        .in("status", ["active", "pending"]),
      supabase
        .from("promotion_cards")
        .select("*")
        .eq("teacher_id", user.id)
        .eq("verification", "self_reported")
        .order("created_at"),
      supabase.from("teacher_student_cards").select("*").eq("teacher_id", user.id).order("created_at").limit(500),
    ]);
    students = (st ?? []).map((l) => ({
      teacherId: l.teacher_id!,
      studentId: l.student_id!,
      status: l.status as StudentLink["status"],
      requestedBy: l.requested_by as StudentLink["requestedBy"],
      name: l.student_display_name ?? "",
      username: l.student_username ?? "",
      avatarPath: l.student_avatar_path,
    }));
    requests = (pr ?? []).map((p) => ({
      id: p.id!,
      username: p.user_username ?? "",
      displayName: p.user_display_name ?? "",
      martialArt: p.martial_art_name ?? "",
      martialArtSlug: p.martial_art_slug,
      rankName: p.rank_name ?? "",
      rankColor: p.rank_color,
      rankSecondaryColor: p.rank_secondary_color,
      degree: p.degree ?? 0,
      promotedOn: p.promoted_on!,
      academyName: p.academy_name,
    }));
    schedule = (s ?? []) as unknown as ScheduleItem[];
    memberships = (m ?? []).map((row) => {
      const academy = row.academies as unknown as { slug: string; name: string };
      return { academyId: row.academy_id, slug: academy.slug, name: academy.name, status: row.status, requestedBy: row.requested_by };
    });
  }

  return (
    <>
      <PageHeader title="Área do professor" description="Perfil profissional, vínculos com academias e sua grade em um só lugar." />

      {profile && (
        <div className="mb-6">
          {profile.status === "approved" && (
            <p role="status" className="flex flex-wrap items-center gap-2 rounded-md border border-success/40 px-3 py-2.5 text-sm font-medium text-success">
              <BadgeCheck aria-hidden className="size-4" /> Perfil de professor ativo.
              <Link href={routes.teacher(me?.username ?? "")} className="inline-flex items-center gap-1 underline">
                Ver página pública <ExternalLink aria-hidden className="size-3.5" />
              </Link>
            </p>
          )}
          {(profile.status === "pending" || profile.status === "rejected") && (
            <p role="status" className="flex items-start gap-2 rounded-md border border-warning/40 px-3 py-2.5 text-sm font-medium text-warning">
              <Info aria-hidden className="mt-0.5 size-4 shrink-0" />
              Perfil ainda não ativo. Para ser professor, marque pelo menos uma modalidade em que você é faixa preta ou equivalente (Kruang Preto no Muay Thai, Corda Vermelha na Capoeira).
              Modalidades sem graduação, como Boxe e MMA, não exigem faixa.
            </p>
          )}
          {profile.status === "revoked" && (
            <div role="status" className="rounded-md border border-danger/40 px-3 py-2.5 text-sm text-danger">
              <p className="flex items-center gap-2 font-medium">
                <XCircle aria-hidden className="size-4" /> Perfil profissional revogado pela equipe Fighterz.
              </p>
              {profile.review_notes && <p className="mt-1">Motivo: {profile.review_notes}</p>}
            </div>
          )}
        </div>
      )}

      {approved && (
        <div className="mb-6 space-y-6">
          <section aria-labelledby="minha-grade" className="scroll-mt-20">
            <h2 id="minha-grade" className="font-display text-2xl font-semibold">
              Minha grade
            </h2>
            <p className="mb-3 text-muted">
              Informe onde, em que dias e horários você dá aula. A grade aparece no seu perfil, na busca de aulas e no Explorar,
              com a próxima aula em destaque para seus alunos.
            </p>
            <MySchedule places={places} classes={ownClasses} arts={taughtArts} academies={academyOptions} />
            {schedule.length > 0 && (
              <div className="mt-6">
                <h3 className="mb-1 font-display text-xl font-semibold">Aulas na grade das academias</h3>
                <p className="mb-3 text-sm text-muted">Cadastradas pelas academias em que você tem vínculo. Só a academia altera.</p>
                <ScheduleGrid items={schedule} showAcademy />
              </div>
            )}
          </section>
          <section aria-labelledby="frequencia" className="scroll-mt-20">
            <h2 id="frequencia" className="font-display text-2xl font-semibold">
              Frequência nas suas aulas
            </h2>
            <p className="mb-3 text-muted">Check-ins dos últimos 30 dias nas aulas que você dá (na grade das academias ou na sua grade).</p>
            <AttendancePanel rows={attendance} days={30} empty="Ninguém fez check-in nas suas aulas nos últimos 30 dias." />
          </section>
          <section aria-labelledby="graduacoes-pendentes">
            <h2 id="graduacoes-pendentes" className="mb-3 font-display text-2xl font-semibold">
              Graduações para confirmar
            </h2>
            <PromotionRequests items={requests} />
          </section>
          <section aria-labelledby="alunos">
            <h2 id="alunos" className="font-display text-2xl font-semibold">
              Alunos
            </h2>
            <p className="mb-3 text-muted">
              {(() => {
                const n = students.filter((l) => l.status === "active").length;
                return `${n} ${n === 1 ? "aluno" : "alunos"} na sua lista. O total aparece no seu perfil; a lista só você e cada aluno veem.`;
              })()}
            </p>
            <Card className="space-y-4">
              <InviteStudentForm />
              <StudentLinkList
                key={students.map((l) => `${l.studentId}:${l.status}`).join(",")}
                side="teacher"
                items={students}
                empty={<p className="text-muted">Nenhum aluno ainda. Convide pelo @usuário ou peça para seus alunos tocarem em “Sou aluno” na sua página.</p>}
              />
            </Card>
          </section>
          <section aria-labelledby="vinculos">
            <h2 id="vinculos" className="mb-3 font-display text-2xl font-semibold">
              Academias
            </h2>
            <TeacherMemberships userId={user.id} items={memberships} />
          </section>
        </div>
      )}

      <Card>
        <h2 className="mb-1 font-display text-2xl font-semibold">{profile ? "Perfil profissional" : "Quero ser professor"}</h2>
        {!profile && (
          <p className="mb-4 text-muted">
            Professores ganham página própria, entram na grade das academias, têm lista de alunos e confirmam graduações.
            Basta ser faixa preta (ou equivalente) em pelo menos uma modalidade: o perfil é ativado na hora, sem fila de aprovação.
          </p>
        )}
        <TeacherForm arts={artOptions} initial={initial} isNew={!profile} />
      </Card>
    </>
  );
}
