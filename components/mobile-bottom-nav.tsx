"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Boxes,
  Calendar,
  ClipboardList,
  LayoutDashboard,
  Store,
  Wallet,
} from "lucide-react";
import type { AppModule, ModuleKey } from "@/lib/permissions";
import { cn } from "@/lib/utils";

type BottomTab = {
  id: string;
  href: string;
  label: string;
  icon: React.ElementType;
  alertKey?: "inventory" | "queue";
};

function isTabActive(pathname: string, id: string): boolean {
  if (id === "dashboard") return pathname === "/dashboard" || pathname === "/";
  if (id === "queue") return pathname.startsWith("/pos/queue");
  if (id === "pos") {
    return (
      pathname === "/pos" ||
      (pathname.startsWith("/pos/") && !pathname.startsWith("/pos/queue"))
    );
  }
  if (id === "inventory") {
    return (
      pathname.startsWith("/inventory") ||
      ["/stock-in", "/stock-out", "/adjustments", "/history", "/reports", "/admin/items"].some(
        (p) => pathname.startsWith(p)
      )
    );
  }
  if (id === "expenses") return pathname.startsWith("/expenses");
  if (id === "roster") return pathname.startsWith("/roster");
  return false;
}

/**
 * แถบนำทางด้านล่างสำหรับมือถือ (< lg) — 5 ปุ่มหลักแตะด้วยนิ้วโป้งใน 1 จังหวะ
 * - Staff: ภาพรวม · รับงาน · คิวงาน · คลัง · ตารางงาน
 * - Admin / Co-Admin: ภาพรวม · รับงาน · คิวงาน · คลัง · รายจ่าย
 */
export function MobileBottomNav({
  items,
  alerts = {},
}: {
  items: readonly AppModule[];
  alerts?: { inventory?: number; queue?: number };
}) {
  const pathname = usePathname();
  const allowed = new Set<ModuleKey>(items.map((m) => m.key));

  const tabs: BottomTab[] = [];
  if (allowed.has("dashboard")) {
    tabs.push({ id: "dashboard", href: "/dashboard", label: "ภาพรวม", icon: LayoutDashboard });
  }
  if (allowed.has("pos")) {
    tabs.push({ id: "pos", href: "/pos", label: "รับงาน", icon: Store });
    tabs.push({
      id: "queue",
      href: "/pos/queue",
      label: "คิวงาน",
      icon: ClipboardList,
      alertKey: "queue",
    });
  }
  if (allowed.has("inventory")) {
    tabs.push({
      id: "inventory",
      href: "/inventory",
      label: "คลัง",
      icon: Boxes,
      alertKey: "inventory",
    });
  }
  if (allowed.has("expenses")) {
    tabs.push({ id: "expenses", href: "/expenses", label: "รายจ่าย", icon: Wallet });
  } else if (allowed.has("roster")) {
    tabs.push({ id: "roster", href: "/roster", label: "ตารางงาน", icon: Calendar });
  }

  const visibleTabs = tabs.slice(0, 5);
  if (visibleTabs.length === 0) return null;

  return (
    <nav
      aria-label="เมนูด่วนมือถือ"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-card/95 backdrop-blur-md lg:hidden print:hidden"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <div className="mx-auto flex h-15 max-w-lg items-stretch justify-around px-1">
        {visibleTabs.map((tab) => {
          const Icon = tab.icon;
          const active = isTabActive(pathname, tab.id);
          const count = tab.alertKey ? (alerts[tab.alertKey] ?? 0) : 0;

          return (
            <Link
              key={tab.id}
              href={tab.href}
              prefetch
              aria-current={active ? "page" : undefined}
              className={cn(
                "relative flex min-w-0 flex-1 flex-col items-center justify-center gap-1 px-1 text-[11px] transition-colors",
                active
                  ? "font-semibold text-foreground"
                  : "font-medium text-muted-foreground hover:text-foreground"
              )}
            >
              {active ? (
                <span
                  aria-hidden="true"
                  className="absolute top-0 left-1/2 h-[2.5px] w-8 -translate-x-1/2 rounded-b-full bg-[#14532D] dark:bg-emerald-400"
                />
              ) : null}

              <span className="relative flex h-6 w-6 items-center justify-center">
                <Icon
                  className={cn(
                    "h-[19px] w-[19px]",
                    active
                      ? "text-[#14532D] stroke-[2.25] dark:text-emerald-400"
                      : "text-muted-foreground"
                  )}
                />
                {count > 0 && (
                  <span className="absolute -right-2 -top-1 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-rose-600 px-1 text-[9px] font-bold leading-none tabular-nums text-white ring-2 ring-card">
                    {count > 99 ? "99+" : count}
                  </span>
                )}
              </span>

              <span className="max-w-full truncate leading-none">{tab.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
