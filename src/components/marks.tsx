import { scoreLabel, scoreOf } from "@/lib/verdict/score";
import type { DecidedVerdict } from "@/lib/verdict/validate";

// Drawn around the center of the target (64, 64). Its colors are the same on both themes.
function Pencil({ shift }: { shift?: string }) {
  return (
    <g transform={`${shift ?? ""} rotate(45 64 64)`}>
      <path d="M58 54h12L64 66z" fill="#F1CE9F" />
      <path d="M61.6 61.2h4.8L64 66z" fill="#3F2A17" />
      <path d="M58 12h12v42H58z" fill="#FDBA12" />
      <path d="M58 12h4v42a2 1.7 0 0 1-4 0z" fill="#FFCB45" />
      <path d="M62 12h4v42a2 1.7 0 0 1-4 0z" fill="#FDBA12" />
      <path d="M66 12h4v42a2 1.7 0 0 1-4 0z" fill="#EFA40A" />
      <rect x="58" y="7" width="12" height="5" fill="#CBD5E1" />
      <path d="M58 8.7h12M58 10.3h12" stroke="#94A3B8" strokeWidth="0.5" />
      <path d="M60.4-2h7.2A2.4 2.4 0 0 1 70 .4V7H58V.4A2.4 2.4 0 0 1 60.4-2z" fill="#F472B6" />
    </g>
  );
}

function Rings({ outer, middle, inner }: { outer: string; middle: string; inner: string }) {
  return (
    <>
      <circle cx="64" cy="64" r="40" className={outer} />
      <circle cx="64" cy="64" r="23" className={middle} />
      <circle cx="64" cy="64" r="10" className={inner} />
    </>
  );
}

export function LogoMark({ className }: { className: string }) {
  return (
    <svg viewBox="20 6 88 100" aria-hidden="true" className={className}>
      <Rings outer="fill-white" middle="fill-band" inner="fill-white" />
      <Pencil />
    </svg>
  );
}

// Cut at the middle of the target, so it stands on whatever comes right below it.
export function HeroTarget({ className }: { className: string }) {
  return (
    <svg viewBox="24 9 96 55" aria-hidden="true" className={`pointer-events-none block ${className}`}>
      <Rings outer="fill-band-ring" middle="fill-white" inner="fill-band" />
      <Pencil shift="translate(2 -2)" />
    </svg>
  );
}

// The big target on a policy's band. The middle says when it closes.
export function DeadlineTarget({ label, tone = "fill-pencil" }: { label: string; tone?: string }) {
  // Hangul is about 0.87em wide and the rest 0.62em. The label has to fit inside the inner circle.
  const width = [...label].reduce((sum, ch) => sum + (ch >= "가" ? 0.87 : 0.62), 0);
  const size = Math.min(58, 128 / width);
  return (
    <svg viewBox="0 0 320 320" aria-hidden="true" className="mx-auto block h-auto w-[clamp(168px,21.9vw,280px)] flex-none">
      <circle cx="160" cy="160" r="160" className="fill-band-ring-outer" />
      <circle cx="160" cy="160" r="130" className="fill-band-ring" />
      <circle cx="160" cy="160" r="98" className="fill-white" />
      <circle cx="160" cy="160" r="74" className={tone} />
      <text
        x="159"
        y={160 + size * 0.345}
        textAnchor="middle"
        fontSize={size}
        fontWeight="800"
        letterSpacing={size * -0.045}
        className="fill-pencil-ink"
      >
        {label}
      </text>
    </svg>
  );
}

function Ring({
  stroke,
  dashed = false,
  className,
  children,
}: {
  stroke: string;
  dashed?: boolean;
  className: string;
  children?: React.ReactNode;
}) {
  return (
    <svg viewBox="0 0 36 36" aria-hidden="true" className={`block shrink-0 fill-none ${stroke} ${className}`}>
      <circle cx="18" cy="18" r="16" strokeDasharray={dashed ? "4.6 5.45" : undefined} />
      {children}
    </svg>
  );
}

function RingText({ children }: { children: string | number }) {
  return (
    <text x="18" y="23.8" textAnchor="middle" fontSize="16.5" fontWeight="800" stroke="none" className="fill-current">
      {children}
    </text>
  );
}

// Every mark below fills the box set by className. Only the pencil sticks out of it.
export function TargetMark({ className }: { className: string }) {
  return (
    <span aria-hidden className={`relative block shrink-0 ${className}`}>
      <svg viewBox="24 8 96 96" className="absolute bottom-0 left-0 size-[120%]">
        <Rings outer="fill-accent" middle="fill-white" inner="fill-accent" />
        <Pencil />
      </svg>
    </span>
  );
}

export function CountMark({ count, className }: { count: number; className: string }) {
  return (
    <Ring stroke="stroke-accent-ink stroke-4 text-accent-ink" className={className}>
      <RingText>{count}</RingText>
    </Ring>
  );
}

export function NoEntryMark({ className }: { className: string }) {
  return (
    <Ring stroke="stroke-mark stroke-3" className={className}>
      <path d="M11.5 18h13" strokeLinecap="round" />
    </Ring>
  );
}

export function VerdictMark({ verdict, className }: { verdict: DecidedVerdict; className: string }) {
  const score = scoreOf(verdict);
  return (
    <>
      <span className="sr-only">{scoreLabel(verdict)}</span>
      {score === 5 ? (
        <TargetMark className={className} />
      ) : score >= 3 ? (
        <CountMark count={verdict.checks.length} className={className} />
      ) : score === 2 ? (
        <Ring stroke="stroke-mark stroke-3" dashed className={className} />
      ) : (
        <NoEntryMark className={className} />
      )}
    </>
  );
}

export function UnjudgedMark({ sign = "!", className }: { sign?: string; className: string }) {
  return (
    <Ring stroke="stroke-mark stroke-3 text-faint" className={className}>
      <RingText>{sign}</RingText>
    </Ring>
  );
}

// The check scripts find a verdict in progress by animate-pulse.
export function PendingMark({ className }: { className: string }) {
  return (
    <span
      aria-hidden
      className={`border-divider-strong block shrink-0 animate-pulse rounded-full border-4 motion-reduce:animate-none ${className}`}
    />
  );
}
