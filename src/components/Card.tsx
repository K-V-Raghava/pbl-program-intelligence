export function Card({
  title,
  hint,
  subtitle,
  actions,
  children,
  id,
}: {
  title: string;
  /** Method note, shown as a tooltip on the title. */
  hint?: string;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  children: React.ReactNode;
  id?: string;
}) {
  return (
    <section className="rounded-xl border border-line bg-surface p-5" aria-labelledby={id}>
      <div className="mb-3 flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id={id} className="text-sm font-semibold" title={hint}>
            {title}
          </h2>
          {subtitle && <div className="mt-0.5 text-xs text-muted">{subtitle}</div>}
        </div>
        {actions}
      </div>
      {children}
    </section>
  );
}
