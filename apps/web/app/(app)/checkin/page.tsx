import type { Metadata } from "next";
import Link from "next/link";
import { CalendarPlus } from "lucide-react";
import { currentWeekDays } from "@figtherz/core";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { routes } from "@/lib/routes";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { WeekStrip } from "@/components/checkin/week-strip";
import { StreakCard } from "@/components/checkin/streak";
import { FixedClasses, type FixedClass } from "./fixed-classes";
import { QuickCheckin, type TodayClass } from "./quick-checkin";
import { FreeCheckin } from "./free-checkin";
import { TodayList } from "./today-list";

export const metadata: Metadata = { title: "Check-in" };

const BRT = 3 * 3_600_000; // horário de Brasília (UTC-3 fixo)
const brtDate = (iso: string) => new Date(new Date(iso).getTime() - BRT).toISOString().slice(0, 10);
const brtTime = (iso: string) => new Date(new Date(iso).getTime() - BRT).toISOString().slice(11, 16);

export default async function CheckinPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const now = new Date();
  const local = new Date(now.getTime() - BRT);
  const today = local.getUTCDay();
  const todayIso = local.toISOString().slice(0, 10);
  const week = currentWeekDays([], now);
  const weekStart = new Date(`${week[0]!.date}T00:00:00-03:00`).toISOString();
  const recentSince = new Date(now.getTime() - 60 * 86_400_000).toISOString();

  const [{ data: arts }, { data: journey }, { data: memberships }, { data: myTeachers }, { data: recent }, { data: enrollments }, { data: streakRows }] = await Promise.all([
    supabase.from("martial_arts").select("id, name").eq("is_active", true).order("sort_order"),
    supabase.from("user_martial_arts").select("martial_art_id").eq("user_id", user.id),
    supabase.from("academy_memberships").select("academy_id, academies(name)").eq("user_id", user.id).eq("status", "active"),
    supabase.from("teacher_students").select("teacher_id").eq("student_id", user.id).eq("status", "active"),
    supabase
      .from("checkin_cards")
      .select("id, class_schedule_id, teacher_class_id, trained_at, martial_art_name, academy_name, class_name, place_name")
      .eq("user_id", user.id)
      .gte("trained_at", recentSince)
      .order("trained_at"),
    supabase.from("class_enrollments").select("class_schedule_id, teacher_class_id"),
    supabase.rpc("checkin_streak", { p_user: user.id }),
  ]);
  const streak = streakRows?.[0];
  const academyIds = [...new Set((memberships ?? []).map((m) => m.academy_id))];
  const teacherIds = (myTeachers ?? []).map((t) => t.teacher_id);
  const ids = (values: (string | null | undefined)[]) => [...new Set(values.filter((v): v is string => Boolean(v)))];
  const fixedAcademy = new Set(ids((enrollments ?? []).map((e) => e.class_schedule_id)));
  const fixedTeacher = new Set(ids((enrollments ?? []).map((e) => e.teacher_class_id)));
  const recentClassIds = ids([...(recent ?? []).map((r) => r.class_schedule_id), ...fixedAcademy]);
  const recentTeacherClassIds = ids([...(recent ?? []).map((r) => r.teacher_class_id), ...fixedTeacher]);

  // Grade da semana: academias em que tenho vínculo, meus professores, aulas que já frequentei e as fixas.
  const academyFilter = [
    academyIds.length ? `academy_id.in.(${academyIds.join(",")})` : null,
    recentClassIds.length ? `id.in.(${recentClassIds.join(",")})` : null,
  ].filter(Boolean);
  const teacherFilter = [
    teacherIds.length ? `teacher_id.in.(${teacherIds.join(",")})` : null,
    recentTeacherClassIds.length ? `id.in.(${recentTeacherClassIds.join(",")})` : null,
  ].filter(Boolean);
  const [{ data: academyWeek }, { data: teacherWeek }] = await Promise.all([
    academyFilter.length
      ? supabase.from("class_cards").select("*").eq("status", "active").or(academyFilter.join(","))
      : Promise.resolve({ data: [] }),
    teacherFilter.length
      ? supabase.from("teacher_class_cards").select("*").or(teacherFilter.join(","))
      : Promise.resolve({ data: [] }),
  ]);
  const academyToday = (academyWeek ?? []).filter((c) => c.weekday === today);
  const teacherToday = (teacherWeek ?? []).filter((c) => c.weekday === today);
  const fixedClasses: FixedClass[] = [
    ...(academyWeek ?? []).map((c) => ({
      kind: "academy" as const,
      id: c.id!,
      weekday: c.weekday!,
      starts_at: c.starts_at!,
      ends_at: c.ends_at!,
      title: `${c.name} · ${c.martial_art_name}`,
      placeName: `${c.academy_name}${c.unit_name ? ` · ${c.unit_name}` : ""}`,
      enrolled: fixedAcademy.has(c.id!),
    })),
    ...(teacherWeek ?? []).map((c) => ({
      kind: "teacher" as const,
      id: c.id!,
      weekday: c.weekday!,
      starts_at: c.starts_at!,
      ends_at: c.ends_at!,
      title: `${c.martial_art_name ?? ""} · com ${c.teacher_name ?? ""}`,
      placeName: c.place_name ?? "",
      enrolled: fixedTeacher.has(c.id!),
    })),
  ];

  const doneToday = (recent ?? []).filter((r) => r.trained_at && brtDate(r.trained_at) === todayIso);
  const todayClasses: TodayClass[] = [
    ...academyToday.map((c) => ({
      kind: "academy" as const,
      id: c.id!,
      starts_at: c.starts_at!,
      ends_at: c.ends_at!,
      title: `${c.name} · ${c.martial_art_name}`,
      placeName: `${c.academy_name}${c.unit_name ? ` · ${c.unit_name}` : ""}`,
      teacherName: c.teacher_display_name,
      done: doneToday.some((d) => d.class_schedule_id === c.id),
      fixed: fixedAcademy.has(c.id!),
    })),
    ...teacherToday.map((c) => ({
      kind: "teacher" as const,
      id: c.id!,
      starts_at: c.starts_at!,
      ends_at: c.ends_at!,
      title: c.martial_art_name ?? "",
      placeName: c.place_name ?? "",
      teacherName: c.teacher_name,
      done: doneToday.some((d) => d.teacher_class_id === c.id),
      fixed: fixedTeacher.has(c.id!),
    })),
  ].sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  const weekDays = currentWeekDays(
    (recent ?? []).filter((r) => r.trained_at && r.trained_at >= weekStart).map((r) => r.trained_at!),
    now,
  );

  // Modalidades da jornada viram atalhos; as demais ficam em "Outra".
  const mine = new Set((journey ?? []).map((j) => j.martial_art_id));
  const myArts = (arts ?? []).filter((a) => mine.has(a.id));
  const academies = (memberships ?? []).map((m) => ({
    id: m.academy_id,
    name: (m.academies as unknown as { name: string } | null)?.name ?? "",
  }));

  return (
    <>
      <PageHeader title="Check-in" description="Chegou no treino? Marque aqui. O check-in já entra na sua jornada." />
      <div className="space-y-6">
        <StreakCard
          current={streak?.current_streak ?? 0}
          best={streak?.best_streak ?? 0}
          enrolled={streak?.enrolled_count ?? 0}
          todayPending={streak?.today_pending ?? 0}
        />

        <Card>
          <h2 className="mb-1 font-display text-xl font-semibold">Aulas de hoje</h2>
          <p className="mb-3 text-sm text-muted">
            Abre 3 horas antes da aula. A academia e o professor da aula veem seu check-in, mesmo com a jornada privada.
          </p>
          <QuickCheckin classes={todayClasses} />
        </Card>

        <Card>
          <h2 className="mb-1 font-display text-xl font-semibold">Treinando agora</h2>
          <p className="mb-4 text-sm text-muted">
            Sem aula na lista? Escolha a modalidade e onde está. Treinou mais de uma modalidade? Faça um check-in para cada.
          </p>
          <FreeCheckin myArts={myArts} otherArts={(arts ?? []).filter((a) => !mine.has(a.id))} academies={academies} />
        </Card>

        <section aria-labelledby="hoje">
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h2 id="hoje" className="font-display text-xl font-semibold">
              Hoje: {doneToday.length} {doneToday.length === 1 ? "check-in" : "check-ins"}
            </h2>
            <Link href={`${routes.journey}#treinos`} className="text-sm font-semibold text-accent hover:underline">
              Ver na jornada
            </Link>
          </div>
          <TodayList
            items={doneToday.map((c) => ({
              id: c.id!,
              time: brtTime(c.trained_at!),
              art: c.martial_art_name ?? "",
              place: [c.academy_name ?? c.place_name, c.class_name].filter(Boolean).join(" · ") || null,
            }))}
          />
        </section>

        <WeekStrip days={weekDays} />

        <section aria-labelledby="aulas-fixas-titulo" id="aulas-fixas" className="scroll-mt-20">
          <h2 id="aulas-fixas-titulo" className="mb-1 font-display text-xl font-semibold">
            Minhas aulas fixas
          </h2>
          <p className="mb-3 text-sm text-muted">
            Marque as aulas que você faz toda semana. Cada uma com check-in conta para o foguinho; sem check-in até o fim do dia, é falta.
          </p>
          <FixedClasses classes={fixedClasses} />
        </section>

        <p>
          <Link href={routes.newCheckin} className="inline-flex items-center gap-2 font-semibold text-accent hover:underline">
            <CalendarPlus aria-hidden className="size-4" /> Registrar um treino de outro dia
          </Link>
        </p>
      </div>
    </>
  );
}
