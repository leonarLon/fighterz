"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Plus } from "lucide-react";
import { formatTime, WEEK_ORDER, WEEKDAY_LABELS } from "@figtherz/core";
import { setClassEnrollment } from "@/app/actions/journey";
import { Button } from "@/components/ui/button";

export type FixedClass = {
  kind: "academy" | "teacher";
  id: string;
  weekday: number;
  starts_at: string;
  ends_at: string;
  title: string;
  placeName: string;
  enrolled: boolean;
};

/** Grade das academias e professores da pessoa; ela marca as aulas que faz (base do foguinho). */
export function FixedClasses({ classes }: { classes: FixedClass[] }) {
  const router = useRouter();
  const [enrolled, setEnrolled] = useState(() => new Set(classes.filter((c) => c.enrolled).map((c) => `${c.kind}:${c.id}`)));
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  if (classes.length === 0) {
    return (
      <p className="text-sm text-muted">
        Nenhuma aula encontrada. Peça vínculo de aluno na página da sua academia ou toque em “Sou aluno” na página do seu professor.
      </p>
    );
  }

  const days = WEEK_ORDER.map((weekday) => ({
    weekday,
    items: classes.filter((c) => c.weekday === weekday).sort((a, b) => a.starts_at.localeCompare(b.starts_at)),
  })).filter((d) => d.items.length > 0);

  return (
    <div className="space-y-4">
      {notice && (
        <p role="status" className="text-sm font-semibold text-danger">
          {notice}
        </p>
      )}
      {days.map((d) => (
        <div key={d.weekday}>
          <h3 className="mb-1 text-sm font-semibold text-muted">{WEEKDAY_LABELS[d.weekday]}</h3>
          <ul className="divide-y divide-border rounded-md border border-border">
            {d.items.map((c) => {
              const key = `${c.kind}:${c.id}`;
              const on = enrolled.has(key);
              return (
                <li key={key} className="flex items-center justify-between gap-2 p-3">
                  <span className="min-w-0">
                    <span className="block font-semibold">
                      <span className="tabular-nums">
                        {formatTime(c.starts_at)}–{formatTime(c.ends_at)}
                      </span>{" "}
                      · {c.title}
                    </span>
                    <span className="block text-[13px] text-muted">{c.placeName}</span>
                  </span>
                  <Button
                    variant={on ? "primary" : "secondary"}
                    className="shrink-0"
                    aria-pressed={on}
                    disabled={pending}
                    onClick={() =>
                      startTransition(async () => {
                        const result = await setClassEnrollment(c.kind, c.id, !on);
                        if (!result.ok) {
                          setNotice(result.message);
                          return;
                        }
                        setNotice(null);
                        setEnrolled((cur) => {
                          const next = new Set(cur);
                          if (on) next.delete(key);
                          else next.add(key);
                          return next;
                        });
                        router.refresh(); // atualiza o cartão da sequência
                      })
                    }
                  >
                    {on ? <Check aria-hidden className="size-4" /> : <Plus aria-hidden className="size-4" />}
                    Faço essa aula
                    <span className="sr-only">
                      : {WEEKDAY_LABELS[c.weekday]} {formatTime(c.starts_at)}, {c.title}
                    </span>
                  </Button>
                </li>
              );
            })}
          </ul>
        </div>
      ))}
    </div>
  );
}
