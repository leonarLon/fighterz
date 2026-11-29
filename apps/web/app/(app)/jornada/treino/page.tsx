import type { Metadata } from "next";
import { currentWeekDays, isoToLocalDateTime, WEEKDAY_LABELS, WEEKDAY_SHORT } from "@figtherz/core";
import { requireUser } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Card } from "@/components/ui/card";
import { PageHeader } from "@/components/ui/page-header";
import { cn } from "@/components/ui/cn";
import { CheckinForm } from "./checkin-form";
import { QuickCheckin, type TodayClass } from "./quick-checkin";

export const metadata: Metadata = { title: "Check-in e treinos" };

export default async function NewCheckinPage() {
  const user = await requireUser();
  const supabase = await createClient();
  const now = new Date();
  const local = new Date(now.getTime() - 3 * 3_600_000); // horário de Brasília (UTC-3)
  const today = local.getUTCDay();
  const todayIso = local.toISOString().slice(0, 10);
  const week = currentWeekDays([], now);
  const weekStart = new Date(`${week[0]!.date}T00:00:00-03:00`).toISOString();
  const recentSince = new Date(now.getTime() - 60 * 86_400_000).toISOString();

  const [{ data: arts }, { data: journey }, { data: memberships }, { data: myTeachers }, { data: recent }] = await Promise.all([
    supabase.from("martial_arts").select("id, name").order("sort_order"),
    supabase.from("user_martial_arts").select("martial_art_id").eq("user_id", user.id),
    supabase.from("academy_memberships").select("academy_id, academies(name)").eq("user_id", user.id).eq("status", "active"),
    supabase.from("teacher_students").select("teacher_id").eq("student_id", user.id).eq("status", "active"),
    supabase.from("training_checkins").select("class_schedule_id, teacher_class_id, trained_at").eq("user_id", user.id).gte("trained_at", recentSince),
  ]);
  const academyIds = [...new Set((memberships ?? []).map((m) => m.academy_id))];
  const teacherIds = (myTeachers ?? []).map((t) => t.teacher_id);
  const recentClassIds = [...new Set((recent ?? []).map((r) => r.class_schedule_id).filter((v): v is string => Boolean(v)))];
  const recentTeacherClassIds = [...new Set((recent ?? []).map((r) => r.teacher_class_id).filter((v): v is string => Boolean(v)))];

  // Aulas de hoje: das academias em que tenho vínculo, dos meus professores e das que já frequentei.
  const academyFilter = [
    academyIds.length ? `academy_id.in.(${academyIds.join(",")})` : null,
    recentClassIds.length ? `id.in.(${recentClassIds.join(",")})` : null,
  ].filter(Boolean);
  const teacherFilter = [
    teacherIds.length ? `teacher_id.in.(${teacherIds.join(",")})` : null,
    recentTeacherClassIds.length ? `id.in.(${recentTeacherClassIds.join(",")})` : null,
  ].filter(Boolean);
  const [{ data: academyToday }, { data: teacherToday }, { data: allAcademyClasses }] = await Promise.all([
    academyFilter.length
      ? supabase.from("class_cards").select("*").eq("weekday", today).eq("status", "active").or(academyFilter.join(","))
      : Promise.resolve({ data: [] }),
    teacherFilter.length
      ? supabase.from("teacher_class_cards").select("*").eq("weekday", today).or(teacherFilter.join(","))
      : Promise.resolve({ data: [] }),
    academyIds.length
      ? supabase
          .from("class_cards")
          .select("id, academy_id, name, weekday, starts_at, martial_art_id, martial_art_name")
          .in("academy_id", academyIds)
          .eq("status", "active")
          .order("weekday")
          .order("starts_at")
      : Promise.resolve({ data: [] }),
  ]);

  const doneToday = (recent ?? []).filter((r) => new Date(new Date(r.trained_at).getTime() - 3 * 3_600_000).toISOString().slice(0, 10) === todayIso);
  const todayClasses: TodayClass[] = [
    ...(academyToday ?? []).map((c) => ({
      kind: "academy" as const,
      id: c.id!,
      starts_at: c.starts_at!,
      ends_at: c.ends_at!,
      title: `${c.name} · ${c.martial_art_name}`,
      placeName: `${c.academy_name}${c.unit_name ? ` · ${c.unit_name}` : ""}`,
      teacherName: c.teacher_display_name,
      done: doneToday.some((d) => d.class_schedule_id === c.id),
    })),
    ...(teacherToday ?? []).map((c) => ({
      kind: "teacher" as const,
      id: c.id!,
      starts_at: c.starts_at!,
      ends_at: c.ends_at!,
      title: c.martial_art_name ?? "",
      placeName: c.place_name ?? "",
      teacherName: c.teacher_name,
      done: doneToday.some((d) => d.teacher_class_id === c.id),
    })),
  ].sort((a, b) => a.starts_at.localeCompare(b.starts_at));

  const weekDays = currentWeekDays((recent ?? []).filter((r) => r.trained_at >= weekStart).map((r) => r.trained_at), now);
  const weekTotal = weekDays.reduce((sum, d) => sum + d.count, 0);

  // Modalidades da jornada primeiro.
  const mine = new Set((journey ?? []).map((j) => j.martial_art_id));
  const sortedArts = [...(arts ?? [])].sort((a, b) => Number(mine.has(b.id)) - Number(mine.has(a.id)));

  return (
    <>
      <PageHeader title="Check-in e treinos" description="Marque presença nas aulas e acompanhe seus treinos da semana." />
      <div className="space-y-6">
        <section aria-labelledby="semana">
          <h2 id="semana" className="mb-2 font-display text-xl font-semibold">
            Esta semana: {weekTotal} {weekTotal === 1 ? "treino" : "treinos"}
          </h2>
          <ol className="grid grid-cols-7 gap-1.5">
            {weekDays.map((d) => (
              <li
                key={d.date}
                className={cn(
                  "flex flex-col items-center rounded-md border px-1 py-2 text-center",
                  d.count > 0 ? "border-accent bg-accent text-on-primary" : "border-border bg-surface",
                  d.isToday && d.count === 0 && "border-accent",
                )}
              >
                <span className="text-[12px] font-semibold" aria-hidden>
                  {WEEKDAY_SHORT[d.weekday]}
                </span>
                <span className="sr-only">
                  {WEEKDAY_LABELS[d.weekday]}
                  {d.isToday ? " (hoje)" : ""}: {d.count === 0 ? "sem treino" : `${d.count} ${d.count === 1 ? "treino" : "treinos"}`}
                </span>
                <span aria-hidden className="text-lg font-semibold tabular-nums">
                  {d.count > 0 ? d.count : "·"}
                </span>
              </li>
            ))}
          </ol>
        </section>

        <Card>
          <h2 className="mb-1 font-display text-xl font-semibold">Check-in nas aulas de hoje</h2>
          <p className="mb-3 text-sm text-muted">
            Abre 3 horas antes da aula. A academia e o professor da aula veem seu check-in, mesmo com a jornada privada.
          </p>
          <QuickCheckin classes={todayClasses} />
        </Card>

        <Card>
          <h2 className="mb-1 font-display text-xl font-semibold">Registrar outro treino</h2>
          <p className="mb-4 text-sm text-muted">Fica na sua jornada. No feed aparece como “registrou um treino”, só se você quiser.</p>
          <CheckinForm
            arts={sortedArts.map((a) => ({ id: a.id, name: a.name }))}
            defaultArt={sortedArts.find((a) => mine.has(a.id))?.id ?? ""}
            academies={(memberships ?? []).map((m) => ({
              id: m.academy_id,
              name: (m.academies as unknown as { name: string } | null)?.name ?? "",
            }))}
            classes={(allAcademyClasses ?? []).map((c) => ({
              id: c.id!,
              academyId: c.academy_id!,
              label: `${c.name} · ${WEEKDAY_SHORT[c.weekday!]} ${c.starts_at!.slice(0, 5)} · ${c.martial_art_name}`,
            }))}
            now={isoToLocalDateTime(new Date().toISOString())}
          />
        </Card>
      </div>
    </>
  );
}
