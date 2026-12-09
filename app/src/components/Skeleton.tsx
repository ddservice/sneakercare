export function SkeletonCards({ count = 4 }: { count?: number }) {
  return (
    <div className="stat-grid">
      {Array.from({ length: count }, (_, i) => (
        <div key={i} className="stat-tile">
          <span className="skeleton block h-3 w-1/2 mb-2" />
          <span className="skeleton block h-7 w-4/5" />
        </div>
      ))}
    </div>
  );
}

export function SkeletonRows({ rows = 4 }: { rows?: number }) {
  return (
    <div className="flex flex-col gap-3 py-2">
      {Array.from({ length: rows }, (_, i) => (
        <span
          key={i}
          className="skeleton block h-5"
          style={{ width: `${92 - i * 8}%` }}
        />
      ))}
    </div>
  );
}
