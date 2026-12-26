import { Fragment } from "react";

// A line break falls between two sentences before it falls inside one.
export function Sentences({ text }: { text: string }) {
  return text.split(/(?<=[.!?])\s+/).map((sentence, i) => (
    <Fragment key={i}>
      {i > 0 ? " " : null}
      <span className="inline-block">
        <Words text={sentence} />
      </span>
    </Fragment>
  ));
}

// A word like 신청·접수 stays on one line. A longer chain may not fit on a phone, so it can break after a dot.
const DOTTED = /((?<!\S)(?=\S*·)\S{1,10}(?!\S)|\S·)/;

export function Words({ text }: { text: string }) {
  return text.split(DOTTED).map((part, i) =>
    i % 2 === 1 ? (
      <span key={i} className="whitespace-nowrap">
        {part}
      </span>
    ) : (
      part
    ),
  );
}
