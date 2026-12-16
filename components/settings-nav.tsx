"use client";

import { usePathname } from "next/navigation";
import { ShieldAlert, Store, Users } from "lucide-react";
import { UnderlineNav } from "@/components/underline-nav";
import { canView, type ModuleKey, type ModulePermissionMap, type Role } from "@/lib/permissions";

const ITEMS = [
  { id: "/settings", key: "settings" as ModuleKey, label: "ร้านและเอกสาร", href: "/settings", icon: Store },
  { id: "/admin/users", key: "users" as ModuleKey, label: "ผู้ใช้และสิทธิ์", href: "/admin/users", icon: Users },
  { id: "/admin/audit", key: "audit" as ModuleKey, label: "ประวัติการใช้งาน", href: "/admin/audit", icon: ShieldAlert },
] as const;

export function SettingsNav({
  role,
  permissions,
}: {
  role?: Role;
  permissions?: ModulePermissionMap;
}) {
  const pathname = usePathname();
  const visibleItems = role
    ? ITEMS.filter((item) => canView(role, item.key, permissions))
    : ITEMS;
  const value =
    visibleItems.find((item) =>
      item.id === "/settings" ? pathname === "/settings" : pathname.startsWith(item.id)
    )?.id ?? visibleItems[0]?.id ?? "/settings";
  if (visibleItems.length <= 1) return null;
  return <UnderlineNav items={visibleItems} value={value} aria-label="เมนูตั้งค่า" className="print:hidden" />;
}
