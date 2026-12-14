"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ICON_MAP, isActivePath } from "@/components/main-nav";
import type { AppModule, ModuleKey } from "@/lib/permissions";
import { cn } from "@/lib/utils";
import { LayoutDashboard } from "lucide-react";

const PREFERRED_KEYS: readonly ModuleKey[] = [
  "dashboard",
  "pos",
  "inventory",
  "expenses",
  "roster",
];

/**
 * แถบนำทางด้านล่างสำหรับมือถือ (< lg) — เข้าถึงงานหลักด้วยนิ้วโป้งใน 1 แตะ
 * กรองเฉพาะเมนูที่ role ของผู้ใช้มีสิทธิ์เห็นจริงจาก items
 */
export function MobileBottomNav({
  items,
  alerts = {},
}: {
  items: readonly AppModule[];
  alerts?: Record<string, number>;
}) {
  const pathname = usePathname();
  const byKey = new Map(items.map((item) => [item.key, item]));

  const primary = PREFERRED_KEYS.map((k) => byKey.get(k))
    .filter((item): item is AppModule => Boolean(item))
    .slice(0, 5);

  if (primary.length === 0) return null;

  return (
    <nav
      aria-label="เมนูด่วนมือถือ"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 backdrop-blur-md lg:hidden print:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto flex h-16 max-w-lg items-stretch justify-around px-1">
        {primary.map((item) => {
          const Icon = ICON_MAP[item.key] ?? LayoutDashboard;
          const active = isActivePath(pathname, item.href, item.key);
          const count = alerts[item.key] ?? 0;
          const shortLabel = item.navLabel ?? item.label;

          return (
            <Link
              key={item.key}
              href={item.href}
              prefetch
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-lg px-1 text-[11px] font-medium transition-colors",
                active
                  ? "text-[#14532D] dark:text-emerald-400"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <span
                className={cn(
                  "relative flex h-7 w-11 items-center justify-center rounded-full transition-colors",
                  active && "bg-[#EEF5F0] dark:bg-emerald-950/60"
                )}
              >
                <Icon className={cn("h-4 w-4", active && "stroke-[2.25]")} />
                {count > 0 && (
                  <span className="absolute -right-0.5 -top-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold leading-none text-white">
                    {count > 99 ? "99+" : count}
                  </span>
                )}
              </span>
              <span className="max-w-full truncate leading-none">{shortLabel}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
