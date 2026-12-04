import { BadgeCheck } from "lucide-react";
import { rankLabel, rankStyle, rankTipColor, type RankStyle } from "@figtherz/core";
import { cn } from "@/components/ui/cn";

type Props = {
  name: string | null;
  color: string | null;
  secondaryColor?: string | null;
  degree?: number | null;
  confirmed?: boolean;
  /** Slug da modalidade: decide se é faixa (com ou sem ponteira), corda ou kruang. */
  artSlug?: string | null;
  className?: string;
  /** Só o desenho, sem o texto ao lado (o texto precisa estar em outro lugar). */
  compact?: boolean;
  /** Sistema de graduação, quando a modalidade tem mais de um (Muay Thai: CBMTT ou CBMT). */
  system?: string | null;
};

const BLACK = "#111111";
const OUTLINE = "var(--border)";

/**
 * Graduação desenhada com as cores do catálogo (dados, não marca: DESIGN_SYSTEM.md §2.6), no formato da
 * modalidade. A informação também vai em texto: a cor nunca é a única pista.
 */
export function RankBelt({ name, color, secondaryColor, degree = 0, confirmed, artSlug, className, compact, system }: Props) {
  const style = rankStyle(artSlug);
  const main = color ?? "#9CA3AF";
  const label = rankLabel(name, degree);

  return (
    <span className={cn("inline-flex items-center gap-2", className)} data-rank-style={style}>
      <RankGraphic style={style} main={main} secondary={secondaryColor ?? null} degree={degree ?? 0} name={name} />
      {!compact && (
        <span className="text-sm font-semibold">
          {label}
          {system && <span className="text-[13px] font-normal text-muted"> · {system}</span>}
        </span>
      )}
      {confirmed && (
        <span className="inline-flex items-center gap-1 text-[13px] font-medium text-success">
          <BadgeCheck aria-hidden className="size-4" /> Confirmada pelo professor
        </span>
      )}
    </span>
  );
}

function RankGraphic({ style, main, secondary, degree, name }: { style: RankStyle; main: string; secondary: string | null; degree: number; name: string | null }) {
  if (style === "corda") return <Cord main={main} secondary={secondary} />;
  if (style === "kruang") return <Kruang main={main} secondary={secondary} tip={rankTipColor(name)} />;

  const background = secondary ? `repeating-linear-gradient(90deg, ${main} 0 14px, ${secondary} 14px 28px)` : main;
  if (style === "faixa") {
    // Faixa lisa: dans ficam no nome; "ponta preta" vira a ponta da faixa.
    // Com ponta, a segunda cor é a da ponta, não listras (o catálogo antigo guardava "Vermelha e Preta" como bicolor).
    const tip = rankTipColor(name);
    return (
      <span
        aria-hidden
        data-rank-tip={tip ? "" : undefined}
        className="relative inline-flex h-3.5 w-28 shrink-0 overflow-hidden rounded-sm border border-border"
        style={{ background: tip ? main : background }}
      >
        {tip && <span className="absolute inset-y-0 right-0 w-5" style={{ background: tip }} />}
      </span>
    );
  }

  // Jiu-Jitsu: ponteira preta (vermelha na faixa preta) com as listras de grau.
  const tip = main.toUpperCase() === BLACK ? "#DC2626" : BLACK;
  return (
    <span aria-hidden className="relative inline-flex h-3.5 w-28 shrink-0 overflow-hidden rounded-sm border border-border" style={{ background }}>
      <span
        className="absolute inset-y-0 right-3 flex items-stretch justify-center gap-[3px] px-1 py-[2px]"
        style={{ background: tip, width: Math.max(28, degree * 6 + 10) }}
      >
        {Array.from({ length: degree }, (_, i) => (
          <span key={i} className="w-[3px] bg-white" />
        ))}
      </span>
    </span>
  );
}

/** Corda de capoeira: trançada, com nó e pontas soltas. Bicolor alterna as duas cores na trança. */
function Cord({ main, secondary }: { main: string; secondary: string | null }) {
  return (
    <svg aria-hidden width="112" height="16" viewBox="0 0 112 16" className="shrink-0">
      <line x1="4" y1="6" x2="92" y2="6" stroke={OUTLINE} strokeWidth="8" strokeLinecap="round" />
      <line x1="4" y1="6" x2="92" y2="6" stroke={main} strokeWidth="6" strokeLinecap="round" />
      <line x1="4" y1="6" x2="92" y2="6" stroke={secondary ?? "rgba(0,0,0,0.22)"} strokeWidth="6" strokeDasharray="3 4" />
      <path d="M93 7 L100 15 M93 7 L108 12" stroke={OUTLINE} strokeWidth="4" strokeLinecap="round" />
      <path d="M93 7 L100 15 M93 7 L108 12" stroke={secondary ?? main} strokeWidth="2.5" strokeLinecap="round" />
      <circle cx="93" cy="6" r="5" fill={main} stroke={OUTLINE} strokeWidth="1" />
    </svg>
  );
}

/**
 * Kruang (prajied) do Muay Thai: cordão de braço trançado. CBMTT: "e Branco" trança a cor com a segunda.
 * CBMT: "ponta azul-claro" pinta as pontas soltas com a cor da ponta.
 */
function Kruang({ main, secondary, tip }: { main: string; secondary: string | null; tip: string | null }) {
  return (
    <svg aria-hidden width="56" height="20" viewBox="0 0 56 20" className="shrink-0">
      <ellipse cx="14" cy="10" rx="10" ry="7" fill="none" stroke={OUTLINE} strokeWidth="6" />
      <ellipse cx="14" cy="10" rx="10" ry="7" fill="none" stroke={main} strokeWidth="4.5" />
      <ellipse cx="14" cy="10" rx="10" ry="7" fill="none" stroke={secondary ?? "rgba(0,0,0,0.22)"} strokeWidth="4.5" strokeDasharray="2.5 3.5" />
      <path d="M24 10 L40 6 M24 10 L44 14" stroke={OUTLINE} strokeWidth="4.5" strokeLinecap="round" />
      <path d="M24 10 L40 6 M24 10 L44 14" stroke={main} strokeWidth="3" strokeLinecap="round" />
      <path d="M24 10 L40 6 M24 10 L44 14" stroke={secondary ?? "rgba(0,0,0,0.22)"} strokeWidth="3" strokeDasharray="2 3" />
      {tip && (
        <g data-rank-tip="">
          <path d="M34 7.5 L40 6 M36 12.4 L44 14" stroke={OUTLINE} strokeWidth="5" strokeLinecap="round" />
          <path d="M34 7.5 L40 6 M36 12.4 L44 14" stroke={tip} strokeWidth="3.5" strokeLinecap="round" />
        </g>
      )}
    </svg>
  );
}
