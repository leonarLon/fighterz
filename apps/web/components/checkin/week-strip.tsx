import { WEEKDAY_LABELS, WEEKDAY_SHORT } from "@figtherz/core";
import { cn } from "@/components/ui/cn";

type Day = { date: string; weekday: number; count: number; isToday: boolean };

/** Semana de segunda a domingo com o número de check-ins de cada dia. */
export function WeekStrip({ days }: { days: Day[] }) {
  const total = days.reduce((sum, d) => sum + d.count, 0);
  return (
    <section aria-labelledby="semana">
      <h2 id="semana" className="mb-2 font-display text-xl font-semibold">
        Esta semana: {total} {total === 1 ? "treino" : "treinos"}
      </h2>
      <ol className="grid grid-cols-7 gap-1.5">
        {days.map((d) => (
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
  );
}
