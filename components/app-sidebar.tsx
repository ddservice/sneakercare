"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  Boxes,
  Calculator,
  Calendar,
  ClipboardList,
  FileText,
  Landmark,
  LayoutDashboard,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Store,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import {
  isSidebarItemActive,
  type SidebarIconKey,
  type SidebarSection,
} from "@/lib/sidebar-sections";
import { cn } from "@/lib/utils";

export const SIDEBAR_ICON_MAP: Record<SidebarIconKey, React.ElementType> = {
  dashboard: LayoutDashboard,
  pos: Store,
  queue: ClipboardList,
  expenses: Wallet,
  invoicing: FileText,
  "tax-filing": Landmark,
  statistics: BarChart3,
  forecast: TrendingUp,
  inventory: Boxes,
  roster: Calendar,
  "finance-plan": Calculator,
  settings: Settings,
};

const STORAGE_KEY = "dd_sidebar_collapsed_v1";

interface AppSidebarProps {
  sections: SidebarSection[];
  alerts?: { inventory?: number; queue?: number };
}

export function AppSidebar({ sections, alerts = {} }: AppSidebarProps) {
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      try {
        if (window.localStorage.getItem(STORAGE_KEY) === "1") {
          setCollapsed(true);
        }
      } catch {
        // ignore storage errors
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, []);

  function toggleCollapsed() {
    setCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(STORAGE_KEY, next ? "1" : "0");
      } catch {
        // ignore
      }
      return next;
    });
  }

  return (
    <aside
      aria-label="แถบเมนูหลัก"
      className={cn(
        "hidden lg:flex lg:shrink-0 lg:flex-col sticky top-0 h-svh border-r border-border bg-card transition-[width] duration-200 ease-out print:hidden",
        collapsed ? "w-[68px]" : "w-60"
      )}
    >
      {/* Brand header */}
      <div
        className={cn(
          "flex h-14 shrink-0 items-center border-b border-border",
          collapsed ? "justify-center px-2" : "gap-2.5 px-4"
        )}
      >
        <Link
          href="/dashboard"
          title="DD Care Studio"
          className="flex min-w-0 items-center gap-2.5"
        >
          <BrandMark size="md" />
          {!collapsed ? (
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold tracking-tight text-foreground">
                DD Care Studio
              </span>
              <span className="block truncate text-[10px] leading-3 text-muted-foreground">
                Shoes · Bags · Hats · Luxury
              </span>
            </span>
          ) : null}
        </Link>
      </div>

      {/* Navigation sections */}
      <nav
        aria-label="เมนูหลัก"
        className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4"
      >
        {sections.map((section) => (
          <div key={section.id}>
            {!collapsed ? (
              <p className="mb-1.5 px-2.5 text-[11px] font-semibold tracking-wide text-muted-foreground/75">
                {section.label}
              </p>
            ) : (
              <div className="mx-2 mb-2 h-px bg-border/70 first:hidden" />
            )}
            <div className="space-y-0.5">
              {section.items.map((item) => {
                const Icon = SIDEBAR_ICON_MAP[item.icon];
                const active = isSidebarItemActive(pathname, item);
                const count = item.alertKey ? (alerts[item.alertKey] ?? 0) : 0;

                return (
                  <Link
                    key={item.id}
                    href={item.href}
                    prefetch
                    title={collapsed ? item.label : undefined}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "group relative flex items-center rounded-lg text-[13px] transition-colors",
                      collapsed
                        ? "mx-auto h-10 w-10 justify-center"
                        : "gap-2.5 px-2.5 py-2",
                      active
                        ? "bg-muted font-semibold text-foreground"
                        : "font-medium text-muted-foreground hover:bg-muted/65 hover:text-foreground"
                    )}
                  >
                    {active && !collapsed ? (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 top-1.5 bottom-1.5 w-[3px] rounded-r-full bg-[#14532D] dark:bg-emerald-400"
                      />
                    ) : null}

                    <Icon
                      className={cn(
                        "h-[17px] w-[17px] shrink-0 transition-colors",
                        active
                          ? "text-[#14532D] dark:text-emerald-400"
                          : "text-muted-foreground/80 group-hover:text-foreground"
                      )}
                    />

                    {!collapsed ? (
                      <span className="min-w-0 flex-1 truncate leading-5">
                        {item.label}
                      </span>
                    ) : null}

                    {count > 0 ? (
                      collapsed ? (
                        <span className="absolute right-1.5 top-1.5 h-2 w-2 rounded-full bg-rose-600 ring-2 ring-card" />
                      ) : (
                        <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-rose-600 px-1.5 text-[10px] font-bold leading-none tabular-nums text-white">
                          {count > 99 ? "99+" : count}
                        </span>
                      )
                    ) : null}
                  </Link>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Collapse toggle footer */}
      <div className="shrink-0 border-t border-border p-2">
        <button
          type="button"
          onClick={toggleCollapsed}
          aria-label={collapsed ? "ขยายแถบเมนู" : "ย่อแถบเมนู"}
          title={collapsed ? "ขยายแถบเมนู" : "ย่อแถบเมนู"}
          className={cn(
            "flex w-full items-center rounded-lg text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground cursor-pointer",
            collapsed ? "h-9 justify-center" : "h-9 gap-2 px-2.5"
          )}
        >
          {collapsed ? (
            <PanelLeftOpen className="h-4 w-4" />
          ) : (
            <>
              <PanelLeftClose className="h-4 w-4" />
              <span>ย่อแถบเมนู</span>
            </>
          )}
        </button>
      </div>
    </aside>
  );
}
