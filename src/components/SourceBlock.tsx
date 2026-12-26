export function SourceBlock({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="border-divider-strong border-t py-5 md:py-6">
      <h3 className="text-faint font-bold">{label}</h3>
      <div className="mt-2 max-w-[40em] text-[18px] leading-[1.75] whitespace-pre-wrap">{children}</div>
    </div>
  );
}
