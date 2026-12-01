import { Flame } from "lucide-react";
import { STREAK_FIRE_MIN, streakProgress } from "@figtherz/core";
import { cn } from "@/components/ui/cn";

/** Foguinho público do perfil: aluno com 10+ aulas fixas seguidas com check-in. */
export function FireBadge({ streak, className }: { streak: number; className?: string }) {
  return (
    <span
      className={cn("inline-flex items-center gap-1 rounded-full border border-warning px-2.5 py-0.5 text-[13px] font-semibold", className)}
      title={`${streak} aulas seguidas sem faltar`}
    >
      <Flame aria-hidden className="size-4 fill-warning text-warning" />
      Aluno dedicado · {streak} aulas seguidas
    </span>
  );
}

/** Cartão da sequência na aba Check-in, com a barra até o foguinho. */
export function StreakCard({
  current,
  best,
  enrolled,
  todayPending,
}: {
  current: number;
  best: number;
  enrolled: number;
  todayPending: number;
}) {
  const { onFire, remaining, ratio } = streakProgress(current);
  return (
    <section aria-labelledby="sequencia" className={cn("rounded-lg border p-4", onFire ? "border-warning bg-surface" : "border-border bg-surface")}>
      <div className="flex items-center gap-3">
        <Flame aria-hidden className={cn("size-9 shrink-0", onFire ? "fill-warning text-warning" : "text-muted")} />
        <div className="min-w-0">
          <h2 id="sequencia" className="font-display text-xl font-semibold">
            {onFire ? `Foguinho aceso: ${current} aulas seguidas` : `Sequência: ${current} de ${STREAK_FIRE_MIN} aulas`}
          </h2>
          <p className="text-sm text-muted">
            {enrolled === 0
              ? "Marque abaixo as aulas que você faz. Com 10 seguidas com check-in, seu perfil ganha o foguinho."
              : onFire
                ? "Seu perfil mostra o foguinho para todos. Uma falta numa aula fixa apaga e a contagem recomeça."
                : `Faltam ${remaining} ${remaining === 1 ? "aula" : "aulas"} para o foguinho. Faltou numa aula fixa, a contagem recomeça.`}
          </p>
        </div>
      </div>
      {enrolled > 0 && !onFire && (
        <div
          role="progressbar"
          aria-label="Progresso até o foguinho"
          aria-valuemin={0}
          aria-valuemax={STREAK_FIRE_MIN}
          aria-valuenow={Math.min(current, STREAK_FIRE_MIN)}
          className="mt-3 h-2 overflow-hidden rounded-full bg-border"
        >
          <div className="h-full rounded-full bg-warning" style={{ width: `${ratio * 100}%` }} />
        </div>
      )}
      {enrolled > 0 && (
        <p className="mt-2 text-[13px] text-muted">
          {todayPending > 0 ? `Hoje: ${todayPending} ${todayPending === 1 ? "aula fixa" : "aulas fixas"} esperando seu check-in. ` : ""}
          Melhor sequência: {best}.
        </p>
      )}
    </section>
  );
}
