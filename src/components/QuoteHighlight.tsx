import type { SourceSection } from "@/lib/verdict/prompt";

import { Words } from "./Sentences";
import { SourceBlock } from "./SourceBlock";

type Range = { start: number; end: number };

export function QuoteHighlight({
  sections,
  range,
}: {
  sections: SourceSection[];
  range: Range | null;
}) {
  return sections.map((section) => (
    <SourceBlock key={section.label} label={section.label}>
      <Body text={section.body} range={localRange(section, range)} />
    </SourceBlock>
  ));
}

function Body({ text, range }: { text: string; range: Range | null }) {
  if (range === null) return <Words text={text} />;

  return (
    <>
      <Words text={text.slice(0, range.start)} />
      <mark className="bg-highlight text-ink box-decoration-clone px-px py-[3px]">
        <Words text={text.slice(range.start, range.end)} />
      </mark>
      <Words text={text.slice(range.end)} />
    </>
  );
}

function localRange(section: SourceSection, range: Range | null): Range | null {
  if (range === null) return null;
  const start = Math.max(range.start - section.start, 0);
  const end = Math.min(range.end - section.start, section.body.length);
  return start < end ? { start, end } : null;
}
