"use client";

import { useState, useEffect, useCallback } from "react";
import { useIsMounted } from "@/lib/use-is-mounted";
import { createPortal } from "react-dom";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { SIDEBAR_ICON_MAP } from "@/components/app-sidebar";
import { PwaInstallCard } from "@/components/pwa-install-card";
import {
  isSidebarItemActive,
  type SidebarSection,
} from "@/lib/sidebar-sections";
import { cn } from "@/lib/utils";

interface MobileNavProps {
  sections: SidebarSection[];
  alerts?: { inventory?: number; queue?: number };
  brandName?: string;
  roleBadge?: string;
  displayName?: string;
  branchPicker?: React.ReactNode;
}

/**
 * MobileNav — ปุ่มแฮมเบอร์เกอร์ + ลิ้นชักเมนูเต็มรูปแบบสำหรับมือถือ/แท็บเล็ต (< lg)
 * ใช้หมวดหมู่เดียวกับ Desktop Sidebar เพื่อความสม่ำเสมอข้ามอุปกรณ์
 */
export function MobileNav({
  sections,
  alerts = {},
  brandName = "DD Care Studio",
  roleBadge,
  displayName,
  branchPicker,
}: MobileNavProps) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const mounted = useIsMounted();

  const [lastPathname, setLastPathname] = useState(pathname);
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    setOpen(false);
  }

  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open]);

  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => {
      document.body.style.overflow = "";
    };
  }, [open]);

  const close = useCallback(() => setOpen(false), []);

  // Portal ไปยัง document.body เพื่อกัน bug backdrop-filter ของ <header> บน iPhone Safari
  const drawer = mounted
    ? createPortal(
        <>
          {open && (
            <div
              className="fixed inset-0 z-50 bg-black/50 backdrop-blur-[2px] lg:hidden"
              onClick={close}
              aria-hidden="true"
            />
          )}

          <aside
            role="dialog"
            aria-modal="true"
            aria-label="เมนูหลัก"
            className={`fixed inset-y-0 left-0 z-50 flex w-[min(18.5rem,86vw)] max-w-full flex-col border-r border-border bg-card shadow-2xl transition-transform duration-200 ease-out lg:hidden ${
              open ? "translate-x-0" : "-translate-x-full"
            }`}
            style={{
              paddingTop: "env(safe-area-inset-top)",
              paddingBottom: "env(safe-area-inset-bottom)",
            }}
          >
            {/* Drawer header */}
            <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-4">
              <div className="flex min-w-0 items-center gap-2.5">
                <BrandMark size="md" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold leading-tight text-foreground">
                    {brandName}
                  </div>
                  {(roleBadge || displayName) && (
                    <div className="mt-0.5 truncate text-[11px] text-muted-foreground">
                      {roleBadge && (
                        <span className="font-semibold text-[#14532D] dark:text-emerald-400">
                          {roleBadge}
                        </span>
                      )}
                      {roleBadge && displayName && <span className="mx-1">·</span>}
                      {displayName}
                    </div>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={close}
                aria-label="ปิดเมนู"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {branchPicker ? (
              <div className="border-b border-border px-3 py-3">
                <p className="mb-1.5 px-1 text-[11px] font-medium text-muted-foreground">
                  สาขาที่กำลังทำงาน
                </p>
                {branchPicker}
              </div>
            ) : null}

            {/* Grouped nav items */}
            <nav aria-label="เมนูหลัก" className="flex-1 space-y-4 overflow-y-auto px-3 py-3.5">
              {sections.map((section) => (
                <div key={section.id}>
                  <p className="mb-1 px-2.5 text-[11px] font-semibold tracking-wide text-muted-foreground/75">
                    {section.label}
                  </p>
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
                          onClick={close}
                          aria-current={active ? "page" : undefined}
                          className={cn(
                            "relative flex items-center gap-3 rounded-lg px-2.5 py-2.5 text-sm transition-colors",
                            active
                              ? "bg-muted font-semibold text-foreground"
                              : "font-medium text-muted-foreground hover:bg-muted/65 hover:text-foreground"
                          )}
                        >
                          {active ? (
                            <span
                              aria-hidden="true"
                              className="absolute left-0 top-2 bottom-2 w-[3px] rounded-r-full bg-[#14532D] dark:bg-emerald-400"
                            />
                          ) : null}
                          <Icon
                            className={cn(
                              "h-4 w-4 shrink-0",
                              active
                                ? "text-[#14532D] dark:text-emerald-400"
                                : "text-muted-foreground/80"
                            )}
                          />
                          <span className="min-w-0 flex-1 truncate leading-5">{item.label}</span>
                          {count > 0 ? (
                            <span className="inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full bg-rose-600 px-1.5 text-[10px] font-bold leading-none tabular-nums text-white">
                              {count > 99 ? "99+" : count}
                            </span>
                          ) : null}
                        </Link>
                      );
                    })}
                  </div>
                </div>
              ))}
            </nav>

            <PwaInstallCard />
          </aside>
        </>,
        document.body
      )
    : null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="เปิดเมนูทั้งหมด"
        aria-expanded={open}
        className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-border bg-background text-foreground transition-colors hover:bg-muted lg:hidden"
      >
        <Menu className="h-[18px] w-[18px]" />
      </button>

      {drawer}
    </>
  );
}
