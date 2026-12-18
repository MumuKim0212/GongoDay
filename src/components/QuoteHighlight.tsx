import type { SourceSection } from "@/lib/verdict/prompt";

type Range = { start: number; end: number };

export function QuoteHighlight({
  sections,
  range,
}: {
  sections: SourceSection[];
  range: Range | null;
}) {
  return (
    <>
      {range !== null ? (
        <p className="text-micro text-muted mb-3">
          표시된 문장이 판정 근거로 인용된 문장입니다
        </p>
      ) : null}

      <div className="flex flex-col gap-5">
        {sections.map((section) => (
          <div key={section.label}>
            <h2 className="text-sub">{section.label}</h2>
            <Body text={section.body} range={localRange(section, range)} />
          </div>
        ))}
      </div>
    </>
  );
}

function Body({ text, range }: { text: string; range: Range | null }) {
  const className = "text-compact mt-1 leading-[1.7] break-words whitespace-pre-wrap";

  if (range === null) return <div className={className}>{text}</div>;

  return (
    <div className={className}>
      {text.slice(0, range.start)}
      <mark className="rounded-xs bg-[var(--tint-accent-bg)] px-0.5 text-[var(--tint-accent-fg)]">
        {text.slice(range.start, range.end)}
      </mark>
      {text.slice(range.end)}
    </div>
  );
}

function localRange(section: SourceSection, range: Range | null): Range | null {
  if (range === null) return null;
  const start = Math.max(range.start - section.start, 0);
  const end = Math.min(range.end - section.start, section.body.length);
  return start < end ? { start, end } : null;
}
