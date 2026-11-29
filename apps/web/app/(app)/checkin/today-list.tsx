"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2 } from "lucide-react";
import { formatTime } from "@figtherz/core";
import { deleteCheckin } from "@/app/actions/journey";
import { Button } from "@/components/ui/button";

export type TodayCheckin = { id: string; time: string; art: string; place: string | null };

/** Check-ins de hoje, com "Desfazer" para o toque por engano. */
export function TodayList({ items }: { items: TodayCheckin[] }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  if (items.length === 0) return <p className="text-sm text-muted">Nenhum check-in hoje ainda.</p>;
  return (
    <ul className="divide-y divide-border rounded-md border border-border">
      {items.map((c) => (
        <li key={c.id} className="flex items-center justify-between gap-2 p-3">
          <span className="flex min-w-0 flex-1 items-center gap-2">
            <CheckCircle2 aria-hidden className="size-5 shrink-0 text-success" />
            <span className="min-w-0">
              <span className="block font-semibold">
                <span className="tabular-nums">{formatTime(c.time)}</span> · {c.art}
              </span>
              {c.place && <span className="block text-[13px] text-muted">{c.place}</span>}
            </span>
          </span>
          <Button
            variant="ghost"
            className="shrink-0"
            disabled={pending}
            onClick={() =>
              startTransition(async () => {
                const result = await deleteCheckin(c.id);
                if (result.ok) router.refresh();
              })
            }
          >
            Desfazer<span className="sr-only"> check-in de {c.art} às {formatTime(c.time)}</span>
          </Button>
        </li>
      ))}
    </ul>
  );
}
