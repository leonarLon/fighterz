"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { checkinNow } from "@/app/actions/journey";
import { Button } from "@/components/ui/button";
import { cn } from "@/components/ui/cn";

type Option = { id: string; name: string };

const chip =
  "relative inline-flex min-h-11 cursor-pointer items-center rounded-full border border-border bg-surface px-4 text-sm font-semibold has-[:checked]:border-accent has-[:checked]:bg-accent has-[:checked]:text-on-primary has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-accent";

const OTHER = "__other";

/** "Estou treinando agora": modalidade + onde, um toque. Dá para repetir com outra modalidade no mesmo dia. */
export function FreeCheckin({ myArts, otherArts, academies }: { myArts: Option[]; otherArts: Option[]; academies: Option[] }) {
  const router = useRouter();
  const [art, setArt] = useState(myArts[0]?.id ?? OTHER);
  const [otherArt, setOtherArt] = useState("");
  const [place, setPlace] = useState(academies.length === 1 ? academies[0]!.id : "");
  const [notice, setNotice] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const chosenArt = art === OTHER ? otherArt : art;

  return (
    <form
      className="space-y-4"
      onSubmit={(ev) => {
        ev.preventDefault();
        if (!chosenArt) {
          setNotice({ ok: false, text: "Escolha a modalidade." });
          return;
        }
        startTransition(async () => {
          const result = await checkinNow(chosenArt, place || null);
          setNotice({ ok: result.ok, text: result.message ?? "" });
          if (result.ok) router.refresh();
        });
      }}
    >
      <fieldset>
        <legend className="mb-2 font-semibold">Modalidade</legend>
        <div className="flex flex-wrap gap-2">
          {myArts.map((a) => (
            <label key={a.id} className={chip}>
              <input type="radio" name="art" value={a.id} checked={art === a.id} onChange={() => setArt(a.id)} className="absolute inset-0 cursor-pointer opacity-0" />
              {a.name}
            </label>
          ))}
          <label className={chip}>
            <input type="radio" name="art" value={OTHER} checked={art === OTHER} onChange={() => setArt(OTHER)} className="absolute inset-0 cursor-pointer opacity-0" />
            {myArts.length ? "Outra" : "Escolher modalidade"}
          </label>
        </div>
        {art === OTHER && (
          <div className="mt-3">
            <label htmlFor="free-art" className="mb-1 block text-sm font-semibold">
              Qual modalidade?
            </label>
            <select
              id="free-art"
              value={otherArt}
              onChange={(ev) => setOtherArt(ev.target.value)}
              className="min-h-11 w-full rounded-md border border-border bg-surface px-3 sm:w-80"
            >
              <option value="">Escolha</option>
              {otherArts.map((a) => (
                <option key={a.id} value={a.id}>
                  {a.name}
                </option>
              ))}
            </select>
          </div>
        )}
      </fieldset>

      <fieldset>
        <legend className="mb-2 font-semibold">Onde</legend>
        <div className="flex flex-wrap gap-2">
          {academies.map((a) => (
            <label key={a.id} className={chip}>
              <input type="radio" name="place" value={a.id} checked={place === a.id} onChange={() => setPlace(a.id)} className="absolute inset-0 cursor-pointer opacity-0" />
              {a.name}
            </label>
          ))}
          <label className={chip}>
            <input type="radio" name="place" value="" checked={place === ""} onChange={() => setPlace("")} className="absolute inset-0 cursor-pointer opacity-0" />
            {academies.length ? "Outro lugar" : "Sem academia"}
          </label>
        </div>
        <p className="mt-2 text-[13px] text-muted">
          {place ? "A academia vê esse check-in na frequência dos alunos." : "Fica só na sua jornada."}
        </p>
      </fieldset>

      {notice && (
        <p role="status" className={cn("text-sm font-semibold", notice.ok ? "text-success" : "text-danger")}>
          {notice.text}
        </p>
      )}
      <Button type="submit" size="lg" loading={pending} disabled={pending}>
        Fazer check-in agora
      </Button>
    </form>
  );
}
