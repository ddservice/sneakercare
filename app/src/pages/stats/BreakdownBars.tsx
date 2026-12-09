export interface BarDatum {
  label: string;
  value: number;
  sublabel: string;
  color: string;
}

export default function BreakdownBars({ data, emptyText }: { data: BarDatum[]; emptyText: string }) {
  if (!data.length) return <p className="helper-text py-4 text-center">{emptyText}</p>;
  const max = Math.max(...data.map((d) => d.value), 1);
  return (
    <div className="flex flex-col gap-3.5">
      {data.map((d, i) => {
        const pct = Math.max(Math.round((d.value / max) * 100), d.value > 0 ? 2 : 0);
        return (
          <div key={i}>
            <div className="flex items-baseline justify-between gap-2 text-sm mb-1.5">
              <span className="font-medium text-[var(--text)] truncate">{d.label}</span>
              <span className="font-semibold num shrink-0" style={{ color: d.color }}>{d.sublabel}</span>
            </div>
            <div className="h-2.5 w-full rounded-full overflow-hidden bg-[var(--surface-alt)]">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ backgroundColor: d.color, width: `${pct}%` }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
}
