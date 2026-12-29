import { cn } from "@/lib/utils";

/**
 * โครงโหลดหน้าแบบมาตรฐาน (Calm Neutral Skeleton) — ช่วยให้การสลับแท็บบนมือถือตอบสนองทันที
 * โดยไม่ใช้สีฉูดฉาดหรือเอฟเฟกต์ฟุ้งเฟ้อ
 */
export function PageSkeleton({
  cards = 4,
  rows = 5,
}: {
  cards?: number;
  rows?: number;
}) {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="กำลังโหลดข้อมูล">
      {/* Header skeleton */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-2">
          <div className="h-6 w-44 animate-pulse rounded-md bg-muted" />
          <div className="h-3.5 w-64 max-w-[75vw] animate-pulse rounded-md bg-muted/70" />
        </div>
        <div className="flex items-center gap-2">
          <div className="h-9 w-24 animate-pulse rounded-lg bg-muted" />
          <div className="h-9 w-28 animate-pulse rounded-lg bg-muted/80" />
        </div>
      </div>

      {/* KPI cards skeleton */}
      {cards > 0 ? (
        <div
          className={cn(
            "grid gap-3",
            cards === 3
              ? "grid-cols-1 sm:grid-cols-3"
              : "grid-cols-2 lg:grid-cols-4"
          )}
        >
          {Array.from({ length: cards }).map((_, i) => (
            <div
              key={i}
              className="rounded-xl border border-border bg-card p-4 space-y-2.5"
            >
              <div className="h-3.5 w-24 animate-pulse rounded bg-muted" />
              <div className="h-7 w-28 animate-pulse rounded bg-muted/90" />
              <div className="h-3 w-20 animate-pulse rounded bg-muted/60" />
            </div>
          ))}
        </div>
      ) : null}

      {/* Main list/table card skeleton */}
      <div className="rounded-xl border border-border bg-card p-4 space-y-3">
        <div className="flex items-center justify-between gap-2 pb-1">
          <div className="h-4 w-36 animate-pulse rounded bg-muted" />
          <div className="h-8 w-40 animate-pulse rounded-lg bg-muted/70" />
        </div>
        <div className="divide-y divide-border/60">
          {Array.from({ length: rows }).map((_, i) => (
            <div key={i} className="flex items-center justify-between gap-3 py-3">
              <div className="min-w-0 flex-1 space-y-1.5">
                <div className="h-4 w-48 max-w-[65%] animate-pulse rounded bg-muted" />
                <div className="h-3 w-32 max-w-[45%] animate-pulse rounded bg-muted/65" />
              </div>
              <div className="h-5 w-20 shrink-0 animate-pulse rounded bg-muted/80" />
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
