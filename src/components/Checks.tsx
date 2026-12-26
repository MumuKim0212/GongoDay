import { Words } from "./Sentences";

export function Checks({ checks, className }: { checks: string[]; className: string }) {
  return (
    <ul className={`text-check flex flex-col gap-2 ${className}`}>
      {checks.map((c) => (
        <li key={c} className="flex gap-3">
          <span aria-hidden className="border-accent-ink mt-1.5 size-2.5 shrink-0 rounded-full border-3 md:mt-2" />
          <span className="min-w-0 text-balance">
            <Words text={c} />
          </span>
        </li>
      ))}
    </ul>
  );
}
