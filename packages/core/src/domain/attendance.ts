// Frequência a partir dos check-ins (academia: os feitos nela; professor: os das aulas dele).

export type AttendanceRow = {
  userId: string;
  username: string;
  displayName: string;
  avatarPath: string | null;
  martialArtName: string;
  trainedAt: string;
};

export type StudentAttendance = {
  userId: string;
  username: string;
  displayName: string;
  avatarPath: string | null;
  count: number;
  lastAt: string;
  /** Modalidades mais frequentes primeiro. */
  arts: { name: string; count: number }[];
};

export type AttendanceSummary = {
  total: number;
  students: StudentAttendance[];
  arts: { name: string; count: number }[];
};

function ranked(counts: Map<string, number>) {
  return [...counts.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'pt-BR'));
}

/** Agrupa por aluno (mais frequentes primeiro) e por modalidade. */
export function summarizeAttendance(rows: AttendanceRow[]): AttendanceSummary {
  const byStudent = new Map<string, { base: AttendanceRow; count: number; lastAt: string; arts: Map<string, number> }>();
  const arts = new Map<string, number>();
  for (const row of rows) {
    arts.set(row.martialArtName, (arts.get(row.martialArtName) ?? 0) + 1);
    const cur = byStudent.get(row.userId) ?? { base: row, count: 0, lastAt: row.trainedAt, arts: new Map<string, number>() };
    cur.count += 1;
    if (row.trainedAt > cur.lastAt) cur.lastAt = row.trainedAt;
    cur.arts.set(row.martialArtName, (cur.arts.get(row.martialArtName) ?? 0) + 1);
    byStudent.set(row.userId, cur);
  }
  const students = [...byStudent.values()]
    .map(({ base, count, lastAt, arts: a }) => ({
      userId: base.userId,
      username: base.username,
      displayName: base.displayName,
      avatarPath: base.avatarPath,
      count,
      lastAt,
      arts: ranked(a),
    }))
    .sort((a, b) => b.count - a.count || b.lastAt.localeCompare(a.lastAt));
  return { total: rows.length, students, arts: ranked(arts) };
}

/** Dias da semana atual (segunda a domingo, horário de Brasília) com quantos treinos houve em cada um. */
export function currentWeekDays(checkins: string[], now: Date = new Date()) {
  const offset = -3 * 60 * 60_000;
  const local = new Date(now.getTime() + offset);
  const dow = (local.getUTCDay() + 6) % 7; // 0 = segunda
  const monday = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate() - dow);
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(monday + i * 86_400_000);
    return { date: d.toISOString().slice(0, 10), weekday: (i + 1) % 7, count: 0, isToday: i === dow };
  });
  for (const iso of checkins) {
    const day = new Date(new Date(iso).getTime() + offset).toISOString().slice(0, 10);
    const hit = days.find((d) => d.date === day);
    if (hit) hit.count += 1;
  }
  return days;
}

/** Aulas fixas seguidas com check-in para ganhar o foguinho (espelha `streak_fire_min()` no banco). */
export const STREAK_FIRE_MIN = 10;

/** Progresso até o foguinho: quantas faltam e a fração para a barra. */
export function streakProgress(current: number) {
  const safe = Math.max(0, Math.floor(current));
  return {
    onFire: safe >= STREAK_FIRE_MIN,
    remaining: Math.max(0, STREAK_FIRE_MIN - safe),
    ratio: Math.min(1, safe / STREAK_FIRE_MIN),
  };
}
