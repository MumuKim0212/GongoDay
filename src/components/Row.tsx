const ROW =
  "border-divider grid gap-x-12 gap-y-3 border-t py-6 first:border-t-0 md:grid-cols-[280px_minmax(0,1fr)] md:grid-rows-[auto_1fr] md:py-8";

const CONTENT = "min-w-0 md:col-start-2 md:row-span-2 md:row-start-1";

// One field of a form in a card: its name and hint on the left, the control on the right.
export function FieldRow({
  legend,
  hint,
  children,
}: {
  legend: string;
  hint?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <fieldset className={ROW}>
      {/* A floated legend is laid out as a grid item. Otherwise it stays above the grid. */}
      <legend className="text-sub float-left">{legend}</legend>
      <div className={CONTENT}>{children}</div>
      {hint ? <p className="text-micro text-muted">{hint}</p> : null}
    </fieldset>
  );
}

export function TextRow({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className={ROW}>
      <h2 className="text-sub">{title}</h2>
      <div className={CONTENT}>{children}</div>
    </section>
  );
}
