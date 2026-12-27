"use client";

import { usePathname } from "next/navigation";
import { Calculator, Calendar, ClipboardList, Handshake, Sparkles, Users } from "lucide-react";
import { UnderlineNav } from "@/components/underline-nav";

export function PosNav({
  activeQueueCount,
  showDailyEntry = true,
}: {
  activeQueueCount?: number;
  showDailyEntry?: boolean;
}) {
  const pathname = usePathname();
  const value = pathname.startsWith("/pos/queue")
    ? "/pos/queue"
    : pathname.startsWith("/pos/partners")
      ? "/pos/partners"
      : pathname.startsWith("/pos/daily-entry")
        ? "/pos/daily-entry"
        : pathname.startsWith("/pos/shift-close")
          ? "/pos/shift-close"
          : pathname.startsWith("/pos/customers")
            ? "/pos/customers"
            : "/pos";

  const items = [
    { id: "/pos", label: "รับงาน (POS)", href: "/pos", icon: Sparkles },
    {
      id: "/pos/queue",
      label:
        typeof activeQueueCount === "number" && activeQueueCount > 0 ? (
          <span className="inline-flex items-center gap-1.5">
            <span>คิวงาน</span>
            <span className="inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-[#14532D] px-1.5 text-[10px] font-bold tabular-nums text-white dark:bg-emerald-500 dark:text-[#0C1610]">
              {activeQueueCount > 99 ? "99+" : activeQueueCount}
            </span>
          </span>
        ) : (
          "คิวงาน"
        ),
      href: "/pos/queue",
      icon: ClipboardList,
    },
    { id: "/pos/partners", label: "จุดฝากรับ", href: "/pos/partners", icon: Handshake },
    ...(showDailyEntry
      ? [{ id: "/pos/daily-entry", label: "ยอดสรุปรายวัน", href: "/pos/daily-entry", icon: Calendar }]
      : []),
    { id: "/pos/shift-close", label: "ปิดกะเงินสด", href: "/pos/shift-close", icon: Calculator },
    { id: "/pos/customers", label: "ลูกค้าประจำ", href: "/pos/customers", icon: Users },
  ];

  return <UnderlineNav items={items} value={value} aria-label="เมนูงานบริการ" className="print:hidden" />;
}
