import Link from "next/link";
import { CalendarCheck } from "lucide-react";
import { formatDateTime, summarizeAttendance, type AttendanceRow } from "@figtherz/core";
import { routes } from "@/lib/routes";
import { Avatar } from "@/components/ui/avatar";

/** Frequência dos últimos dias: total, modalidades e alunos (mais frequentes primeiro). */
export function AttendancePanel({ rows, days, empty }: { rows: AttendanceRow[]; days: number; empty: string }) {
  if (rows.length === 0) {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-dashed border-border px-4 py-5 text-muted">
        <CalendarCheck aria-hidden className="size-5 shrink-0" /> {empty}
      </p>
    );
  }
  const summary = summarizeAttendance(rows);
  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-lg border border-border bg-surface p-3">
          <dt className="text-[13px] text-muted">Check-ins em {days} dias</dt>
          <dd className="font-display text-2xl font-semibold tabular-nums">{summary.total}</dd>
        </div>
        <div className="rounded-lg border border-border bg-surface p-3">
          <dt className="text-[13px] text-muted">Alunos diferentes</dt>
          <dd className="font-display text-2xl font-semibold tabular-nums">{summary.students.length}</dd>
        </div>
        <div className="col-span-2 rounded-lg border border-border bg-surface p-3 sm:col-span-1">
          <dt className="text-[13px] text-muted">Modalidades</dt>
          <dd className="text-sm">
            {summary.arts.map((a) => (
              <span key={a.name} className="mr-2 inline-block">
                {a.name} <span className="font-semibold tabular-nums">{a.count}</span>
              </span>
            ))}
          </dd>
        </div>
      </dl>
      <ul className="divide-y divide-border rounded-lg border border-border bg-surface">
        {summary.students.map((s) => (
          <li key={s.userId} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5">
            <Link href={routes.profile(s.username)} className="flex min-w-0 items-center gap-3 hover:underline">
              <Avatar name={s.displayName} path={s.avatarPath} size="sm" />
              <span className="min-w-0">
                <span className="block truncate font-semibold">{s.displayName}</span>
                <span className="block text-[13px] text-muted">
                  {s.arts.map((a) => `${a.name} (${a.count})`).join(" · ")} · último: {formatDateTime(s.lastAt)}
                </span>
              </span>
            </Link>
            <span className="text-sm">
              <span className="font-semibold tabular-nums">{s.count}</span> {s.count === 1 ? "treino" : "treinos"}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Linhas de checkin_cards → formato da agregação. */
export function attendanceRows(
  rows: { user_id: string | null; user_username: string | null; user_display_name: string | null; user_avatar_path: string | null; martial_art_name: string | null; trained_at: string | null }[],
): AttendanceRow[] {
  return rows.map((r) => ({
    userId: r.user_id ?? "",
    username: r.user_username ?? "",
    displayName: r.user_display_name ?? "",
    avatarPath: r.user_avatar_path,
    martialArtName: r.martial_art_name ?? "",
    trainedAt: r.trained_at ?? "",
  }));
}
