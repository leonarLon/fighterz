"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle2, Flame, MapPin } from "lucide-react";
import { formatTime } from "@figtherz/core";
import { quickCheckin } from "@/app/actions/journey";
import { Button } from "@/components/ui/button";

export type TodayClass = {
  kind: "academy" | "teacher";
  id: string;
  starts_at: string;
  ends_at: string;
  title: string;
  placeName: string;
  teacherName: string | null;
  done: boolean;
  fixed?: boolean;
};

/** Aulas de hoje com um toque para fazer check-in. A academia e o professor da aula veem o check-in. */
export function QuickCheckin({ classes }: { classes: TodayClass[] }) {
  const router = useRouter();
  const [done, setDone] = useState(() => new Set(classes.filter((c) => c.done).map((c) => `${c.kind}:${c.id}`)));
  const [notice, setNotice] = useState<{ key: string; text: string } | null>(null);
  const [pending, startTransition] = useTransition();

  if (classes.length === 0) {
    return (
      <p className="text-sm text-muted">
        Nenhuma aula de hoje nas suas academias ou com seus professores. Use o check-in livre abaixo.
      </p>
    );
  }

  return (
    <ul className="divide-y divide-border rounded-md border border-border">
      {classes.map((c) => {
        const key = `${c.kind}:${c.id}`;
        const isDone = done.has(key);
        return (
          <li key={key} className="flex flex-wrap items-center justify-between gap-2 p-3">
            <div className="min-w-0">
              <p className="font-semibold tabular-nums">
                {formatTime(c.starts_at)}–{formatTime(c.ends_at)} · {c.title}
                {c.fixed && (
                  <span className="ml-2 inline-flex items-center gap-0.5 rounded-full border border-warning px-2 align-middle text-[12px] font-semibold">
                    <Flame aria-hidden className="size-3 fill-warning text-warning" /> Aula fixa
                  </span>
                )}
              </p>
              <p className="flex items-center gap-1 text-[13px] text-muted">
                <MapPin aria-hidden className="size-3.5 shrink-0" />
                {c.placeName}
                {c.teacherName ? ` · com ${c.teacherName}` : ""}
              </p>
              {notice?.key === key && (
                <p role="status" className="text-[13px] font-semibold">
                  {notice.text}
                </p>
              )}
            </div>
            {isDone ? (
              <span className="inline-flex items-center gap-1.5 text-sm font-semibold text-success">
                <CheckCircle2 aria-hidden className="size-4" /> Check-in feito
              </span>
            ) : (
              <Button
                disabled={pending}
                onClick={() =>
                  startTransition(async () => {
                    const result = await quickCheckin(c.kind, c.id);
                    setNotice({ key, text: result.message ?? "" });
                    if (result.ok) {
                      setDone((cur) => new Set(cur).add(key));
                      router.refresh(); // atualiza "Hoje" e a semana
                    }
                  })
                }
              >
                Fazer check-in<span className="sr-only"> na aula das {formatTime(c.starts_at)}</span>
              </Button>
            )}
          </li>
        );
      })}
    </ul>
  );
}
