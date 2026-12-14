"use client";

import { useState, useEffect, useCallback } from "react";
import { useIsMounted } from "@/lib/use-is-mounted";
import { createPortal } from "react-dom";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import { BrandMark } from "@/components/brand-mark";
import { NavItem } from "@/components/main-nav";
import { PwaInstallCard } from "@/components/pwa-install-card";
import { navGroupsFor } from "@/lib/nav-groups";
import type { AppModule } from "@/lib/permissions";

interface MobileNavProps {
  items: readonly AppModule[];
  alerts?: Record<string, number>;
  brandName?: string;
  roleBadge?: string;
  displayName?: string;
  branchPicker?: React.ReactNode;
}

/**
 * MobileNav — Hamburger button + slide-in drawer for screens < lg.
 * Hidden on lg+ (controlled by CSS only, no JS needed for hide/show).
 */
export function MobileNav({
  items,
  alerts = {},
  brandName = "DD Care Studio",
  roleBadge,
  displayName,
  branchPicker,
}: MobileNavProps) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  // Portal target must be read after mount — `document` doesn't exist during SSR,
  // and rendering the portal before mount would mismatch hydration.
  const mounted = useIsMounted();

  // ปิด drawer เมื่อเปลี่ยนหน้า — ปรับ state ระหว่าง render ตามที่ React แนะนำสำหรับ
  // "state ที่ต้องรีเซ็ตเมื่อค่าที่รับเข้ามาเปลี่ยน" ดีกว่าทำใน useEffect ซึ่งจะ render สองรอบ
  // และทำให้ผู้ใช้เห็น drawer ค้างหนึ่งเฟรมหลังกดลิงก์
  const [lastPathname, setLastPathname] = useState(pathname);
  if (pathname !== lastPathname) {
    setLastPathname(pathname);
    setOpen(false);
  }

  // Close on Escape key
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open]);

  // Prevent body scroll while open
  useEffect(() => {
    document.body.style.overflow = open ? "hidden" : "";
    return () => { document.body.style.overflow = ""; };
  }, [open]);

  const close = useCallback(() => setOpen(false), []);

  // Backdrop + drawer render into document.body via a portal, not inline in the header's JSX.
  //
  // ทำไม: <header> ของ layout มี backdrop-blur-sm (backdrop-filter) ซึ่งตาม CSS spec จะสร้าง
  // containing block ใหม่ให้ลูกที่เป็น position:fixed ทุกตัว — ถ้า drawer นี้ยังเป็นลูกของ
  // header อยู่ใน DOM, "fixed inset-y-0" ของมันจะไปยึดกับกรอบของ <header> เอง (แค่สูงเท่า
  // แถบเมนูบนสุด) แทนที่จะยึดกับทั้งหน้าจอ ทำให้ drawer เตี้ยจนเห็นแค่หัวข้อ ไม่มีรายการเมนู
  // โผล่มาให้กด (บั๊กจริงที่เจอบน iPhone — ดู CLAUDE.md 2026-09-01) ใช้ portal ให้หลุดออกจาก
  // DOM ของ header ไปแปะที่ <body> ตรงๆ กัน bug นี้แน่นอนไม่ว่า ancestor จะมี filter/transform
  // อะไรอีกในอนาคต
  const drawer = mounted
    ? createPortal(
        <>
          {/* ── Backdrop ── */}
          {open && (
            <div
              className="fixed inset-0 z-50 bg-black/50 backdrop-blur-sm lg:hidden"
              onClick={close}
              aria-hidden="true"
            />
          )}

          {/* ── Drawer ── */}
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="เมนูหลัก"
            className={`fixed inset-y-0 left-0 z-50 flex w-[min(19rem,88vw)] max-w-full flex-col bg-card shadow-2xl border-r border-border transition-transform duration-300 ease-in-out lg:hidden ${
              open ? "translate-x-0" : "-translate-x-full"
            }`}
            style={{ paddingTop: "env(safe-area-inset-top)", paddingBottom: "env(safe-area-inset-bottom)" }}
          >
            {/* Drawer header */}
            <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
              <div className="flex items-center gap-3 min-w-0">
                <BrandMark size="md" />
                <div className="min-w-0">
                  <div className="truncate text-sm font-semibold text-foreground leading-tight">
                    {brandName}
                  </div>
                  {(roleBadge || displayName) && (
                    <div className="truncate text-[11px] text-muted-foreground mt-0.5">
                      {roleBadge && (
                        <span className="font-semibold text-[#14532D] dark:text-emerald-400">{roleBadge}</span>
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
                className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {branchPicker ? (
              <div className="border-b border-border px-3 py-3">
                <p className="mb-2 px-1 text-[11px] font-medium text-muted-foreground">สาขาที่กำลังดู</p>
                {branchPicker}
              </div>
            ) : null}

            {/* Nav items */}
            <nav aria-label="เมนูหลัก" className="flex-1 overflow-y-auto px-3 py-3">
              {navGroupsFor(items).map((group) => (
                <div key={group.id} className="mb-3 last:mb-0">
                  {group.items.length > 1 ? (
                    <p className="px-3 pb-1 text-[11px] font-medium tracking-wide text-slate-400">
                      {group.label}
                    </p>
                  ) : null}
                  <div className="space-y-0.5">
                    {group.items.map((item) => (
                      <NavItem
                        key={item.href}
                        item={item}
                        alertCount={alerts[item.key] ?? 0}
                        onNavClick={close}
                        variant="vertical"
                      />
                    ))}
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
      {/* ── Hamburger button (visible only on < lg) ── */}
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="เปิดเมนู"
        aria-expanded={open}
        className="lg:hidden flex h-9 w-9 items-center justify-center rounded-lg border border-border bg-background text-foreground hover:bg-muted transition-colors"
      >
        <Menu className="h-5 w-5" />
      </button>

      {drawer}
    </>
  );
}
