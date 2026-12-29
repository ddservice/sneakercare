import type { AppModule, ModuleKey, Role } from "./permissions";

export type SidebarIconKey =
  | "dashboard"
  | "pos"
  | "queue"
  | "expenses"
  | "invoicing"
  | "tax-filing"
  | "statistics"
  | "forecast"
  | "inventory"
  | "roster"
  | "finance-plan"
  | "settings";

export type SidebarItem = {
  id: string;
  href: string;
  label: string;
  icon: SidebarIconKey;
  alertKey?: "inventory" | "queue";
};

export type SidebarSection = {
  id: string;
  label: string;
  items: SidebarItem[];
};

/**
 * จัดโครงสร้างเมนู Sidebar และ Mobile Drawer แบบระบบครบวงจร (แยกตามสิทธิ์จริงจาก mainNav + role)
 * - หน้าร้านและบริการ: ภาพรวม, รับงาน (POS), คิวงานซัก
 * - การเงินและบัญชี: รายจ่าย & เงินเดือน, เอกสาร & ใบกำกับ, ยื่นภาษี & 50 ทวิ, สถิติ, พยากรณ์ CFO
 * - คลังและทีมงาน: คลังสินค้า & ต้นทุน, ตารางงาน
 * - ระบบ: แผนลงทุน & หุ้นส่วน (super_admin เท่านั้น), ตั้งค่าระบบ
 */
export function buildSidebarSections(
  mainNav: readonly AppModule[],
  role: Role
): SidebarSection[] {
  const byKey = new Map<ModuleKey, AppModule>();
  for (const mod of mainNav) byKey.set(mod.key, mod);

  const sections: SidebarSection[] = [];

  // 1) หน้าร้านและบริการ
  const opsItems: SidebarItem[] = [];
  if (byKey.has("dashboard")) {
    opsItems.push({
      id: "dashboard",
      href: "/dashboard",
      label: "ภาพรวม",
      icon: "dashboard",
    });
  }
  if (byKey.has("pos")) {
    opsItems.push({
      id: "pos",
      href: "/pos",
      label: "รับงาน (POS)",
      icon: "pos",
    });
    opsItems.push({
      id: "queue",
      href: "/pos/queue",
      label: "คิวงานซัก",
      icon: "queue",
      alertKey: "queue",
    });
  }
  if (opsItems.length > 0) {
    sections.push({ id: "operations", label: "หน้าร้านและบริการ", items: opsItems });
  }

  // 2) การเงินและบัญชี
  const financeItems: SidebarItem[] = [];
  if (byKey.has("expenses")) {
    financeItems.push({
      id: "expenses",
      href: "/expenses",
      label: "รายจ่าย & เงินเดือน",
      icon: "expenses",
    });
  }
  if (byKey.has("invoicing")) {
    financeItems.push({
      id: "invoicing",
      href: "/invoicing",
      label: "เอกสาร & ใบกำกับ",
      icon: "invoicing",
    });
  }
  if (byKey.has("tax-filing")) {
    financeItems.push({
      id: "tax-filing",
      href: "/tax-filing",
      label: "ยื่นภาษี & 50 ทวิ",
      icon: "tax-filing",
    });
  }
  if (byKey.has("statistics")) {
    financeItems.push({
      id: "statistics",
      href: "/statistics",
      label: "สถิติ & รายงาน",
      icon: "statistics",
    });
    if (role === "admin" || role === "super_admin") {
      financeItems.push({
        id: "forecast",
        href: "/admin/forecast",
        label: "พยากรณ์ & CFO",
        icon: "forecast",
      });
    }
  }
  if (financeItems.length > 0) {
    sections.push({ id: "finance", label: "การเงินและบัญชี", items: financeItems });
  }

  // 3) คลังและทีมงาน
  const opsBackItems: SidebarItem[] = [];
  if (byKey.has("inventory")) {
    opsBackItems.push({
      id: "inventory",
      href: "/inventory",
      label: "คลังสินค้า & ต้นทุน",
      icon: "inventory",
      alertKey: "inventory",
    });
  }
  if (byKey.has("roster")) {
    opsBackItems.push({
      id: "roster",
      href: "/roster",
      label: "ตารางงาน",
      icon: "roster",
    });
  }
  if (opsBackItems.length > 0) {
    sections.push({ id: "inventory-team", label: "คลังและทีมงาน", items: opsBackItems });
  }

  // 4) ระบบ
  const sysItems: SidebarItem[] = [];
  if (role === "super_admin") {
    sysItems.push({
      id: "finance-plan",
      href: "/admin/finance-plan",
      label: "แผนลงทุน & หุ้นส่วน",
      icon: "finance-plan",
    });
  }
  const settingsMod = byKey.get("settings");
  if (settingsMod) {
    sysItems.push({
      id: "settings",
      href: settingsMod.href,
      label: "ตั้งค่าระบบ",
      icon: "settings",
    });
  }
  if (sysItems.length > 0) {
    sections.push({ id: "system", label: "ระบบ", items: sysItems });
  }

  return sections;
}

export function isSidebarItemActive(pathname: string, item: SidebarItem): boolean {
  switch (item.id) {
    case "dashboard":
      return pathname === "/dashboard" || pathname === "/";
    case "queue":
      return pathname.startsWith("/pos/queue");
    case "pos":
      return (
        pathname === "/pos" ||
        (pathname.startsWith("/pos/") && !pathname.startsWith("/pos/queue"))
      );
    case "inventory":
      return (
        pathname.startsWith("/inventory") ||
        [
          "/stock-in",
          "/stock-out",
          "/adjustments",
          "/history",
          "/reports",
          "/admin/items",
        ].some((p) => pathname.startsWith(p))
      );
    case "forecast":
      return pathname.startsWith("/admin/forecast");
    case "finance-plan":
      return pathname.startsWith("/admin/finance-plan");
    case "settings":
      return (
        pathname.startsWith("/settings") ||
        pathname.startsWith("/admin/users") ||
        pathname.startsWith("/admin/audit") ||
        pathname.startsWith("/admin/settings")
      );
    default:
      return pathname.startsWith(item.href);
  }
}

export function resolveTopBarTitle(pathname: string): string {
  if (pathname === "/dashboard" || pathname === "/") return "ภาพรวมร้าน";
  if (pathname.startsWith("/pos/queue")) return "คิวงานซัก";
  if (pathname.startsWith("/pos/customers")) return "ฐานข้อมูลลูกค้า";
  if (pathname.startsWith("/pos/catalog")) return "รายการบริการและราคา";
  if (pathname.startsWith("/pos")) return "รับงานหน้าร้าน (POS)";
  if (pathname.startsWith("/expenses")) return "รายจ่าย & เงินเดือน";
  if (pathname.startsWith("/invoicing")) return "เอกสาร & ใบกำกับภาษี";
  if (pathname.startsWith("/tax-filing")) return "ยื่นภาษี & 50 ทวิ";
  if (pathname.startsWith("/statistics")) return "สถิติ & รายงาน";
  if (pathname.startsWith("/admin/forecast")) return "พยากรณ์ & CFO";
  if (pathname.startsWith("/admin/finance-plan")) return "แผนลงทุน & หุ้นส่วน";
  if (pathname.startsWith("/inventory/ledger")) return "เงินทุน & โอนเข้า-ออก";
  if (pathname.startsWith("/inventory")) return "คลังสินค้า & ต้นทุน";
  if (pathname.startsWith("/stock-in/prices")) return "ประวัติสั่งซื้อ";
  if (pathname.startsWith("/stock-in")) return "รับของเข้าคลัง";
  if (pathname.startsWith("/stock-out")) return "เบิกใช้น้ำยาและวัสดุ";
  if (pathname.startsWith("/adjustments")) return "ตรวจนับและปรับสต๊อก";
  if (pathname.startsWith("/history")) return "ประวัติความเคลื่อนไหว";
  if (pathname.startsWith("/reports")) return "รายงานคลังและบัญชี";
  if (pathname.startsWith("/admin/items")) return "ทะเบียนสินค้า";
  if (pathname.startsWith("/roster")) return "ตารางงานพนักงาน";
  if (pathname.startsWith("/admin/users")) return "ผู้ใช้และสิทธิ์";
  if (pathname.startsWith("/admin/audit")) return "ประวัติการใช้งาน";
  if (pathname.startsWith("/settings")) return "ตั้งค่าระบบ";
  if (pathname.startsWith("/account")) return "บัญชีของฉัน";
  return "DD Care Studio";
}
