"use client";

import { useActionState, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ACHIEVEMENT_TYPES, ACHIEVEMENT_TYPE_LABELS, MEDALS, MEDAL_LABELS, degreeOptions } from "@figtherz/core";
import { addAchievement, addJourneyArt, addPromotion, setRankSystem } from "@/app/actions/journey";
import { Button } from "@/components/ui/button";
import { InputField, SelectField, TextareaField } from "@/components/ui/field";
import { FormMessage } from "@/components/ui/form-message";
import { idleState } from "@/lib/form-state";

type Option = { id: string; name: string };
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });

/** Sistema de graduação (CBMTT e CBMT no Muay Thai). O primeiro da lista é o padrão. */
export type RankSystemOption = { id: string; name: string; description: string | null };

export function AddArtForm({ arts }: { arts: (Option & { systems?: RankSystemOption[] })[] }) {
  const [state, action, pending] = useActionState(addJourneyArt, idleState);
  const v = state.values;
  const e = state.fieldErrors ?? {};
  const [artId, setArtId] = useState(v?.martialArtId ?? "");
  const systems = arts.find((a) => a.id === artId)?.systems ?? [];
  if (arts.length === 0) return <p className="text-muted">Todas as modalidades já estão na sua jornada.</p>;
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage status={state.status} message={state.message} />
      <SelectField
        id="martialArtId"
        name="martialArtId"
        label="Modalidade"
        value={artId}
        onChange={(ev) => setArtId(ev.target.value)}
        errors={e.martialArtId}
        required
      >
        <option value="">Escolha</option>
        {arts.map((a) => (
          <option key={a.id} value={a.id}>
            {a.name}
          </option>
        ))}
      </SelectField>
      {systems.length > 1 && (
        <SelectField
          id="rankSystemId"
          key={artId}
          label="Sistema de graduação"
          defaultValue={systems[0]!.id}
          help="Escolha o sistema da sua academia ou federação. Dá para trocar enquanto não houver graduação registrada."
        >
          {systems.map((s) => (
            <option key={s.id} value={s.id}>
              {s.description ? `${s.name} (${s.description})` : s.name}
            </option>
          ))}
        </SelectField>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <InputField id="startedOn" label="Começou em (opcional)" type="date" max={today()} defaultValue={v?.startedOn ?? ""} errors={e.startedOn} />
        <InputField
          id="federation"
          label="Federação ou equipe (opcional)"
          maxLength={80}
          help="Sistemas de graduação variam entre federações."
          defaultValue={v?.federation ?? ""}
          errors={e.federation}
        />
      </div>
      <Button type="submit" loading={pending}>
        Adicionar modalidade
      </Button>
    </form>
  );
}

/** Troca do sistema de graduação de uma modalidade da jornada (só sem graduações registradas). */
export function RankSystemSwitch({
  userMartialArtId,
  artName,
  current,
  systems,
}: {
  userMartialArtId: string;
  artName: string;
  current: string;
  systems: RankSystemOption[];
}) {
  const router = useRouter();
  const [value, setValue] = useState(current);
  const [result, setResult] = useState<{ status: "success" | "error"; message: string } | null>(null);
  const [pending, startTransition] = useTransition();
  const id = `rankSystem-${userMartialArtId.slice(0, 8)}`;
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-end gap-2">
        <SelectField id={id} label={`Sistema de graduação em ${artName}`} value={value} onChange={(ev) => setValue(ev.target.value)}>
          {systems.map((s) => (
            <option key={s.id} value={s.id}>
              {s.description ? `${s.name} (${s.description})` : s.name}
            </option>
          ))}
        </SelectField>
        <Button
          type="button"
          variant="secondary"
          loading={pending}
          disabled={value === current}
          onClick={() =>
            startTransition(async () => {
              const r = await setRankSystem(userMartialArtId, value);
              setResult(r.ok ? { status: "success", message: "Sistema trocado." } : { status: "error", message: r.message ?? "Não foi possível trocar." });
              if (r.ok) router.refresh();
            })
          }
        >
          Trocar sistema
        </Button>
      </div>
      {result && <FormMessage status={result.status} message={result.message} />}
    </div>
  );
}

type RankOption = Option & { maxDegrees: number };

export type PromotionInitial = {
  id: string;
  rankId: string;
  degree: number;
  promotedOn: string;
  academyId: string | null;
  teacherUsername: string | null;
  notes: string | null;
  confirmed: boolean;
};

export function PromotionForm({
  userMartialArtId,
  ranks,
  academies,
  teachers,
  initial,
}: {
  userMartialArtId: string;
  ranks: RankOption[];
  academies: Option[];
  /** Professores com vínculo ativo (id = @usuário). Só eles recebem pedido de confirmação. */
  teachers: Option[];
  /** Com `initial`, o formulário corrige um registro existente. */
  initial?: PromotionInitial;
}) {
  const [state, action, pending] = useActionState(addPromotion, idleState);
  const v = state.values ?? (initial
    ? {
        rankId: initial.rankId,
        degree: String(initial.degree),
        promotedOn: initial.promotedOn,
        academyId: initial.academyId ?? "",
        teacherUsername: initial.teacherUsername ?? "",
        notes: initial.notes ?? "",
      }
    : undefined);
  const e = state.fieldErrors ?? {};
  const [rankId, setRankId] = useState(v?.rankId ?? "");
  const max = ranks.find((r) => r.id === rankId)?.maxDegrees ?? 0;
  const id = (name: string) => `${name}-${(initial?.id ?? userMartialArtId).slice(0, 8)}`;
  // Registro antigo com professor que não está mais na lista: mantém a opção para não apagar sem querer.
  const teacherOptions =
    initial?.teacherUsername && !teachers.some((t) => t.id === initial.teacherUsername)
      ? [...teachers, { id: initial.teacherUsername, name: `@${initial.teacherUsername} (sem vínculo ativo)` }]
      : teachers;

  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage status={state.status} message={state.message} />
      <input type="hidden" name="userMartialArtId" value={userMartialArtId} />
      {initial && <input type="hidden" name="promotionId" value={initial.id} />}
      {initial?.confirmed && (
        <p className="rounded-md border border-border bg-bg px-3 py-2 text-[13px] text-muted">
          Este registro foi confirmado pelo professor. Se mudar a graduação, os graus, a data ou o professor, ele volta a ser autodeclarado.
        </p>
      )}
      <div className="grid gap-4 sm:grid-cols-[1fr_9rem]">
        <SelectField
          id={id("rankId")}
          name="rankId"
          label="Graduação"
          value={rankId}
          onChange={(ev) => setRankId(ev.target.value)}
          errors={e.rankId}
          required
        >
          <option value="">Escolha</option>
          {ranks.map((r) => (
            <option key={r.id} value={r.id}>
              {r.name}
            </option>
          ))}
        </SelectField>
        <SelectField
          id={id("degree")}
          name="degree"
          label="Graus"
          key={rankId}
          defaultValue={v?.degree && Number(v.degree) <= max ? v.degree : "0"}
          errors={e.degree}
          help={rankId ? (max === 0 ? "Sem graus." : `De 0 a ${max}.`) : undefined}
          disabled={!rankId}
        >
          {degreeOptions(max).map((d) => (
            <option key={d} value={d}>
              {d === 0 ? "Nenhum" : `${d} ${d === 1 ? "grau" : "graus"}`}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <InputField
          id={id("promotedOn")}
          name="promotedOn"
          label="Data da graduação"
          type="date"
          max={today()}
          required
          defaultValue={v?.promotedOn ?? ""}
          errors={e.promotedOn}
        />
        <SelectField id={id("academyId")} name="academyId" label="Academia (opcional)" defaultValue={v?.academyId ?? ""} errors={e.academyId}>
          <option value="">Nenhuma</option>
          {academies.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </SelectField>
      </div>
      <SelectField
        id={id("teacherUsername")}
        name="teacherUsername"
        label="Professor que graduou (opcional)"
        help={
          teachers.length > 0
            ? "O professor escolhido recebe um pedido para confirmar. Só aparecem professores que têm você na lista de alunos."
            : "Para pedir confirmação, entre na lista de alunos do professor (botão “Sou aluno” na página dele)."
        }
        defaultValue={v?.teacherUsername?.replace(/^@/, "") ?? ""}
        errors={e.teacherUsername}
      >
        <option value="">Nenhum</option>
        {teacherOptions.map((t) => (
          <option key={t.id} value={t.id}>
            {t.name}
          </option>
        ))}
      </SelectField>
      <TextareaField id={id("notes")} name="notes" label="Observações (opcional)" rows={2} maxLength={500} defaultValue={v?.notes ?? ""} errors={e.notes} />
      <Button type="submit" loading={pending}>
        {initial ? "Salvar correção" : "Registrar graduação"}
      </Button>
    </form>
  );
}

export function AchievementForm({ arts }: { arts: Option[] }) {
  const [state, action, pending] = useActionState(addAchievement, idleState);
  const v = state.values;
  const e = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4" noValidate>
      <FormMessage status={state.status} message={state.message} />
      <div className="grid gap-4 sm:grid-cols-2">
        <InputField id="ach-title" name="title" label="Título" required maxLength={120} placeholder="Ex.: Campeão estadual" defaultValue={v?.title ?? ""} errors={e.title} />
        <SelectField id="ach-type" name="type" label="Tipo" defaultValue={v?.type ?? "competition_result"} errors={e.type}>
          {ACHIEVEMENT_TYPES.map((t) => (
            <option key={t} value={t}>
              {ACHIEVEMENT_TYPE_LABELS[t]}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <SelectField id="ach-martialArtId" name="martialArtId" label="Modalidade (opcional)" defaultValue={v?.martialArtId ?? ""} errors={e.martialArtId}>
          <option value="">Nenhuma</option>
          {arts.map((a) => (
            <option key={a.id} value={a.id}>
              {a.name}
            </option>
          ))}
        </SelectField>
        <InputField id="ach-achievedOn" name="achievedOn" label="Data" type="date" max={today()} required defaultValue={v?.achievedOn ?? ""} errors={e.achievedOn} />
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <InputField id="ach-eventName" name="eventName" label="Evento (opcional)" maxLength={120} defaultValue={v?.eventName ?? ""} errors={e.eventName} />
        <InputField id="ach-placement" name="placement" label="Colocação (opcional)" type="number" min={1} max={1000} defaultValue={v?.placement ?? ""} errors={e.placement} />
        <SelectField id="ach-medal" name="medal" label="Medalha (opcional)" defaultValue={v?.medal ?? ""} errors={e.medal}>
          <option value="">Nenhuma</option>
          {MEDALS.map((m) => (
            <option key={m} value={m}>
              {MEDAL_LABELS[m]}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <InputField id="ach-division" name="division" label="Categoria (opcional)" maxLength={80} placeholder="Ex.: Adulto azul pena" defaultValue={v?.division ?? ""} errors={e.division} />
        <InputField id="ach-evidenceUrl" name="evidenceUrl" label="Link de comprovação (opcional)" placeholder="https://" defaultValue={v?.evidenceUrl ?? ""} errors={e.evidenceUrl} />
      </div>
      <Button type="submit" loading={pending}>
        Registrar conquista
      </Button>
    </form>
  );
}
