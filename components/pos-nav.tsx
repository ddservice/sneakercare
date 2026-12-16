"use client";

import { usePathname } from "next/navigation";
import { Calendar, Sparkles, Users } from "lucide-react";
import { UnderlineNav } from "@/components/underline-nav";

const ITEMS = [
  { id: "/pos", label: "รับงานบริการ", href: "/pos", icon: Sparkles },
  { id: "/pos/daily-entry", label: "ยอดสรุปรายวัน", href: "/pos/daily-entry", icon: Calendar },
  { id: "/pos/customers", label: "ลูกค้าประจำ", href: "/pos/customers", icon: Users },
] as const;

export function PosNav() {
  const pathname = usePathname();
  const value = pathname.startsWith("/pos/daily-entry")
    ? "/pos/daily-entry"
    : pathname.startsWith("/pos/customers")
      ? "/pos/customers"
      : "/pos";
  return <UnderlineNav items={ITEMS} value={value} aria-label="เมนูงานบริการ" className="print:hidden" />;
}
