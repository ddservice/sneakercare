"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  CheckCircle2,
  ChevronRight,
  Lock,
  X,
} from "lucide-react";
import type { AppNotification, NotificationSeverity } from "@/lib/notifications";
import { useIsMounted } from "@/lib/use-is-mounted";
import { cn } from "@/lib/utils";

interface NotificationBellProps {
  items: AppNotification[];
  branchLabel?: string;
}

const SEVERITY_DOT: Record<NotificationSeverity, string> = {
  critical: "bg-rose-600 dark:bg-rose-500",
  warning: "bg-amber-600 dark:bg-amber-400",
  info: "bg-slate-400 dark:bg-slate-500",
};

const SEVERITY_BG: Record<NotificationSeverity, string> = {
  critical: "hover:bg-rose-50/70 dark:hover:bg-rose-950/25",
  warning: "hover:bg-amber-50/60 dark:hover:bg-amber-950/20",
  info: "hover:bg-muted/70",
};

export function NotificationBell({ items, branchLabel }: NotificationBellProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  const mounted = useIsMounted();

  const [lastPath, setLastPath] = useState(pathname);
  if (pathname !== lastPath) {
    setLastPath(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") setOpen(false);
    }
    function onPointerDown(e: MouseEvent) {
      const target = e.target as Node;
      if (rootRef.current?.contains(target)) return;
      // ปล่อยให้ mobile portal backdrop จัดการปิดเอง
      const panelEl = document.getElementById("notification-mobile-sheet");
      if (panelEl?.contains(target)) return;
      setOpen(false);
    }
    document.addEventListener("keydown", onKey);
    document.addEventListener("mousedown", onPointerDown);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("mousedown", onPointerDown);
    };
  }, [open]);

  const count = items.length;
  const hasCritical = items.some((i) => i.severity === "critical");

  const listContent = (
    <>
      <div className="flex items-center justify-between border-b border-border px-4 py-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h2 className="text-sm font-semibold text-foreground">การแจ้งเตือน</h2>
            {count > 0 ? (
              <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-muted px-1.5 text-[11px] font-semibold tabular-nums text-foreground">
                {count}
              </span>
            ) : null}
          </div>
          {branchLabel ? (
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">{branchLabel}</p>
          ) : null}
        </div>
        <button
          type="button"
          onClick={() => setOpen(false)}
          aria-label="ปิดการแจ้งเตือน"
          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground sm:hidden"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {count === 0 ? (
        <div className="flex flex-col items-center justify-center px-6 py-10 text-center">
          <CheckCircle2 className="h-7 w-7 text-muted-foreground/60" />
          <p className="mt-2.5 text-sm font-medium text-foreground">ไม่มีรายการเร่งด่วน</p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            งานคิว สต๊อก และกำหนดการทั้งหมดอยู่ในเกณฑ์ปกติ
          </p>
        </div>
      ) : (
        <ul className="max-h-[min(24rem,65vh)] divide-y divide-border/60 overflow-y-auto py-1">
          {items.map((item) => (
            <li key={item.id}>
              <Link
                href={item.href}
                onClick={() => setOpen(false)}
                className={cn(
                  "flex items-start gap-3 px-4 py-3 transition-colors",
                  SEVERITY_BG[item.severity]
                )}
              >
                <span
                  className={cn(
                    "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                    SEVERITY_DOT[item.severity]
                  )}
                  aria-hidden="true"
                />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p className="truncate text-[13px] font-semibold text-foreground leading-snug">
                      {item.title}
                    </p>
                    {item.executiveOnly ? (
                      <span
                        title="เห็นเฉพาะผู้บริหาร — พนักงานทั่วไปไม่เห็นรายการนี้"
                        className="inline-flex shrink-0 items-center gap-0.5 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium text-muted-foreground"
                      >
                        <Lock className="h-2.5 w-2.5" />
                        ผู้บริหาร
                      </span>
                    ) : null}
                  </div>
                  <p className="mt-0.5 line-clamp-2 text-xs text-muted-foreground leading-relaxed">
                    {item.detail}
                  </p>
                </div>
                <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-muted-foreground/50" />
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );

  // มือถือ (< sm) render ผ่าน portal เพื่อกัน bug backdrop-filter ของ <header> บน iPhone Safari
  const mobileSheet =
    mounted && open
      ? createPortal(
          <div className="sm:hidden">
            <div
              className="fixed inset-0 z-50 bg-black/45"
              onClick={() => setOpen(false)}
              aria-hidden="true"
            />
            <div
              id="notification-mobile-sheet"
              role="dialog"
              aria-modal="true"
              aria-label="การแจ้งเตือน"
              className="fixed inset-x-3 top-16 z-50 overflow-hidden rounded-xl border border-border bg-popover shadow-xl"
              style={{ marginTop: "env(safe-area-inset-top)" }}
            >
              {listContent}
            </div>
          </div>,
          document.body
        )
      : null;

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={count > 0 ? `การแจ้งเตือน ${count} รายการ` : "การแจ้งเตือน"}
        aria-expanded={open}
        aria-haspopup="dialog"
        className={cn(
          "relative flex h-9 w-9 items-center justify-center rounded-lg border transition-colors cursor-pointer",
          open
            ? "border-foreground/25 bg-muted text-foreground"
            : "border-transparent text-muted-foreground hover:bg-muted hover:text-foreground"
        )}
      >
        <Bell className="h-[18px] w-[18px]" />
        {count > 0 ? (
          <span
            className={cn(
              "absolute right-1 top-1 flex h-4 min-w-4 items-center justify-center rounded-full px-1 text-[10px] font-bold leading-none tabular-nums text-white ring-2 ring-card",
              hasCritical ? "bg-rose-600" : "bg-amber-600"
            )}
          >
            {count > 9 ? "9+" : count}
          </span>
        ) : null}
      </button>

      {/* Desktop / Tablet dropdown (>= sm) */}
      {open ? (
        <div
          role="dialog"
          aria-label="การแจ้งเตือน"
          className="absolute right-0 top-full z-50 mt-2 hidden w-[22.5rem] overflow-hidden rounded-xl border border-border bg-popover shadow-xl sm:block"
        >
          {listContent}
        </div>
      ) : null}

      {mobileSheet}
    </div>
  );
}
