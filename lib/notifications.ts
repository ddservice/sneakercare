import "server-only";

import { cache } from "react";
import { revalidateTag, unstable_cache } from "next/cache";
import type { Profile } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { canView } from "@/lib/permissions";
import { bangkokToday } from "@/lib/purchase-receipts";
import { nextMonthFilingDate } from "@/lib/tax-calendar";
import {
  CAPITAL_CATEGORIES,
  summarizeCapitalLedger,
  type CapitalCategory,
  type CapitalFundingSource,
} from "@/lib/capital-ledger";

export type NotificationSeverity = "critical" | "warning" | "info";

export type AppNotification = {
  id: string;
  severity: NotificationSeverity;
  category: "service" | "inventory" | "finance" | "tax";
  title: string;
  detail: string;
  href: string;
  count?: number;
  /** true เฉพาะแจ้งเตือนระดับผู้บริหาร (พนักงานทั่วไปจะไม่ได้รับข้อมูลนี้จาก server เลย) */
  executiveOnly?: boolean;
};

export type AppNotificationSummary = {
  items: AppNotification[];
  totalCount: number;
  criticalCount: number;
  lowStockCount: number;
  overdueOrderCount: number;
};

export const NOTIFICATIONS_CACHE_TAG = "app-notifications";

/** เรียกหลังมีการเปลี่ยนแปลงออเดอร์ สต๊อก ปิดกะ หรือเงินทุน เพื่อให้กระดิ่งอัปเดตทันที */
export function invalidateNotificationsCache(): void {
  try {
    revalidateTag(NOTIFICATIONS_CACHE_TAG, { expire: 0 });
  } catch {
    // ignore outside server action / request context
  }
}

function daysBetweenYmd(fromYmd: string, toYmd: string): number {
  const a = Date.parse(`${fromYmd}T00:00:00Z`);
  const b = Date.parse(`${toYmd}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

function shiftDaysYmd(ymd: string, deltaDays: number): string {
  const ms = Date.parse(`${ymd}T00:00:00Z`);
  if (!Number.isFinite(ms)) return ymd;
  return new Date(ms + deltaDays * 86_400_000).toISOString().slice(0, 10);
}

function prevMonthYm(todayYmd: string): string {
  const [y, m] = todayYmd.split("-").map(Number);
  if (m === 1) return `${y - 1}-12`;
  return `${y}-${String(m - 1).padStart(2, "0")}`;
}

function fmtMoney(n: number): string {
  return `฿${Math.round(n).toLocaleString("th-TH")}`;
}

const EMPTY_UUID = "00000000-0000-0000-0000-000000000000";

type CachedQueryInput = {
  todayYmd: string;
  isExecutive: boolean;
  canSeePos: boolean;
  canSeeInventory: boolean;
  canSeeTax: boolean;
  selectedBranchId: string | null;
  scopedBranchIds: string[] | null;
};

async function computeAppNotifications(
  input: CachedQueryInput
): Promise<AppNotificationSummary> {
  const admin = createAdminClient();
  const {
    todayYmd,
    isExecutive,
    canSeePos,
    canSeeInventory,
    canSeeTax,
    selectedBranchId,
    scopedBranchIds,
  } = input;
  const sevenDaysAgoYmd = shiftDaysYmd(todayYmd, -7);

  // 1) งานซักที่เลยกำหนด / ครบกำหนดวันนี้
  const ordersPromise = canSeePos
    ? (() => {
        let q = admin
          .from("service_orders")
          .select("order_no, customer_name, due_date")
          .not("status", "in", "(delivered,cancelled)")
          .not("due_date", "is", null)
          .lte("due_date", `${todayYmd}T23:59:59+07:00`)
          .order("due_date", { ascending: true })
          .limit(40);
        if (scopedBranchIds) q = q.in("branch_id", scopedBranchIds);
        return q;
      })()
    : Promise.resolve({ data: null });

  // 2) สต๊อกใกล้หมด (ไม่รวมรายการที่ mute)
  const stockPromise = canSeeInventory
    ? (() => {
        let q = admin
          .from("item_stock")
          .select("item_id, current_qty, min_stock_level")
          .eq("alert_muted", false);
        if (scopedBranchIds) q = q.in("branch_id", scopedBranchIds);
        return q;
      })()
    : Promise.resolve({ data: null });

  // 3) เฉพาะผู้บริหาร: ปรับสต๊อกรออนุมัติ + ตรวจนับสต๊อก + เงินยืมกรรมการ + Anti-Leakage (ส่วนลดสูง/เงินสดปิดกะขาด)
  const pendingAdjPromise = isExecutive
    ? (() => {
        let q = admin
          .from("inv_stock_transactions")
          .select("id", { count: "exact", head: true })
          .eq("status", "pending_approval");
        if (scopedBranchIds) q = q.in("branch_id", scopedBranchIds);
        return q;
      })()
    : Promise.resolve({ count: 0 });

  const lastCountPromise =
    isExecutive && selectedBranchId
      ? admin
          .from("inv_stock_count_sessions")
          .select("counted_at")
          .eq("branch_id", selectedBranchId)
          .order("counted_at", { ascending: false })
          .limit(1)
          .maybeSingle()
      : Promise.resolve({ data: null });

  const capitalPromise = isExecutive
    ? (() => {
        let q = admin
          .from("inv_capital_movements")
          .select("direction, funding_source, category, counterparty, for_partner, amount");
        if (scopedBranchIds) q = q.in("branch_id", scopedBranchIds);
        return q;
      })()
    : Promise.resolve({ data: null });

  const highDiscountPromise = isExecutive
    ? (() => {
        let q = admin
          .from("service_orders")
          .select("order_no, total_amount, discount_amount")
          .neq("status", "cancelled")
          .gt("discount_amount", 0)
          .gte("received_at", `${sevenDaysAgoYmd}T00:00:00+07:00`)
          .order("received_at", { ascending: false })
          .limit(30);
        if (scopedBranchIds) q = q.in("branch_id", scopedBranchIds);
        return q;
      })()
    : Promise.resolve({ data: null });

  const shiftVariancePromise = isExecutive
    ? (() => {
        let q = admin
          .from("sc_cash_shifts")
          .select("shift_date, variance, closed_by_name")
          .gte("shift_date", sevenDaysAgoYmd)
          .lt("variance", -50)
          .order("shift_date", { ascending: false })
          .limit(15);
        if (scopedBranchIds) q = q.in("branch_id", scopedBranchIds);
        return q;
      })()
    : Promise.resolve({ data: null });

  const [
    ordersRes,
    stockRes,
    pendingAdjRes,
    lastCountRes,
    capitalRes,
    highDiscountRes,
    shiftVarianceRes,
  ] = await Promise.all([
    ordersPromise,
    stockPromise,
    pendingAdjPromise,
    lastCountPromise,
    capitalPromise,
    highDiscountPromise,
    shiftVariancePromise,
  ]);

  const items: AppNotification[] = [];

  // ── Operational Alerts (Staff + Executive) ──
  const overdueOrders: Array<{ order_no: string; customer_name: string }> = [];
  const dueTodayOrders: Array<{ order_no: string; customer_name: string }> = [];

  for (const row of ordersRes.data ?? []) {
    const dueYmd = String(row.due_date ?? "").slice(0, 10);
    if (!dueYmd) continue;
    if (dueYmd < todayYmd) {
      overdueOrders.push({
        order_no: String(row.order_no ?? ""),
        customer_name: String(row.customer_name ?? ""),
      });
    } else if (dueYmd === todayYmd) {
      dueTodayOrders.push({
        order_no: String(row.order_no ?? ""),
        customer_name: String(row.customer_name ?? ""),
      });
    }
  }

  if (overdueOrders.length > 0) {
    const preview = overdueOrders
      .slice(0, 2)
      .map((o) => o.order_no || o.customer_name)
      .filter(Boolean)
      .join(", ");
    items.push({
      id: "overdue-orders",
      severity: "critical",
      category: "service",
      title: `ออเดอร์เลยกำหนดส่ง ${overdueOrders.length} รายการ`,
      detail:
        overdueOrders.length > 2
          ? `${preview} และอีก ${overdueOrders.length - 2} รายการ`
          : preview || "ตรวจสอบคิวงานและแจ้งลูกค้า",
      href: "/pos/queue",
      count: overdueOrders.length,
    });
  }

  if (dueTodayOrders.length > 0) {
    const preview = dueTodayOrders
      .slice(0, 2)
      .map((o) => o.order_no || o.customer_name)
      .filter(Boolean)
      .join(", ");
    items.push({
      id: "due-today-orders",
      severity: "warning",
      category: "service",
      title: `ครบกำหนดส่งวันนี้ ${dueTodayOrders.length} รายการ`,
      detail:
        dueTodayOrders.length > 2
          ? `${preview} และอีก ${dueTodayOrders.length - 2} รายการ`
          : preview || "เตรียมเช็กคุณภาพและส่งมอบ",
      href: "/pos/queue",
      count: dueTodayOrders.length,
    });
  }

  const lowStockRows = (stockRes.data ?? []).filter((r) => {
    const min = Number(r.min_stock_level ?? 0);
    return min > 0 && Number(r.current_qty ?? 0) <= min;
  });
  const lowStockCount = lowStockRows.length;

  if (lowStockCount > 0) {
    items.push({
      id: "low-stock",
      severity: "warning",
      category: "inventory",
      title: `สต๊อกใกล้หมด ${lowStockCount} รายการ`,
      detail: "ถึงจุดต่ำกว่าขั้นต่ำที่ตั้งไว้ — ควรสั่งซื้อเพิ่ม",
      href: "/inventory",
      count: lowStockCount,
    });
  }

  // ── Executive-Only Alerts (Admin / Super Admin ONLY) ──
  if (isExecutive) {
    const pendingAdjCount = Number(pendingAdjRes.count ?? 0);
    if (pendingAdjCount > 0) {
      items.push({
        id: "pending-adjustments",
        severity: "critical",
        category: "inventory",
        title: `รออนุมัติปรับปรุงสต๊อก ${pendingAdjCount} รายการ`,
        detail: "มีรายการปรับยอดจากผู้ช่วยรอแอดมินตรวจสอบ",
        href: "/adjustments",
        count: pendingAdjCount,
        executiveOnly: true,
      });
    }

    // Anti-Leakage 1: ปิดกะเงินสดขาดเกิน ฿50 ใน 7 วันล่าสุด
    const shortShifts = shiftVarianceRes.data ?? [];
    if (shortShifts.length > 0) {
      const totalShort = shortShifts.reduce((s, r) => s + Math.abs(Number(r.variance ?? 0)), 0);
      const latest = shortShifts[0];
      items.push({
        id: "cash-shift-shortage",
        severity: "critical",
        category: "finance",
        title: `เงินสดปิดกะขาด ${shortShifts.length} กะ (7 วันล่าสุด)`,
        detail: `ขาดรวม ${fmtMoney(totalShort)} · ล่าสุด ${String(latest?.shift_date ?? "")} (${String(latest?.closed_by_name ?? "-")})`,
        href: "/pos/shift-close",
        count: shortShifts.length,
        executiveOnly: true,
      });
    }

    // Anti-Leakage 2: ส่วนลดสูงผิดปกติ (>= ฿300 หรือ > 15% ของยอดบิล) ใน 7 วันล่าสุด
    const unusualDiscounts = (highDiscountRes.data ?? []).filter((o) => {
      const gross = Number(o.total_amount ?? 0);
      const disc = Number(o.discount_amount ?? 0);
      return disc >= 300 || (gross > 0 && disc / gross > 0.15);
    });
    if (unusualDiscounts.length > 0) {
      const discSum = unusualDiscounts.reduce((s, o) => s + Number(o.discount_amount ?? 0), 0);
      const sample = unusualDiscounts
        .slice(0, 2)
        .map((o) => String(o.order_no ?? ""))
        .filter(Boolean)
        .join(", ");
      items.push({
        id: "unusual-discounts",
        severity: "warning",
        category: "finance",
        title: `บิลส่วนลดสูง ${unusualDiscounts.length} รายการ (7 วันล่าสุด)`,
        detail: `รวมลด ${fmtMoney(discSum)}${sample ? ` · ${sample}` : ""}`,
        href: "/pos/queue",
        count: unusualDiscounts.length,
        executiveOnly: true,
      });
    }

    if (canSeeTax) {
      const prevYm = prevMonthYm(todayYmd);
      const filing = nextMonthFilingDate(prevYm);
      const daysToTax = daysBetweenYmd(todayYmd, filing.dueYmd);
      if (daysToTax >= 0 && daysToTax <= 5) {
        items.push({
          id: "tax-filing-due",
          severity: daysToTax <= 1 ? "critical" : "warning",
          category: "tax",
          title:
            daysToTax === 0
              ? "ครบกำหนดยื่นภาษีและประกันสังคมวันนี้"
              : `ใกล้กำหนดยื่นภาษี (อีก ${daysToTax} วัน)`,
          detail: `งวด ${prevYm} — ยื่น ภ.ง.ด.1 / 3 / 53 และ ปกส. ภายใน ${filing.dueThai}`,
          href: "/tax-filing",
          executiveOnly: true,
        });
      }
    }

    if (selectedBranchId) {
      const lastCountedAt = lastCountRes.data?.counted_at
        ? new Intl.DateTimeFormat("en-CA", {
            timeZone: "Asia/Bangkok",
            year: "numeric",
            month: "2-digit",
            day: "2-digit",
          }).format(new Date(String(lastCountRes.data.counted_at)))
        : null;

      if (!lastCountedAt) {
        items.push({
          id: "stock-count-never",
          severity: "info",
          category: "inventory",
          title: "ยังไม่มีประวัติตรวจนับสต๊อกสาขานี้",
          detail: "แนะนำเช็กสต๊อกเพื่อเทียบของจริงก่อนปิดงบเดือน",
          href: "/adjustments",
          executiveOnly: true,
        });
      } else {
        const daysSince = daysBetweenYmd(lastCountedAt, todayYmd);
        if (daysSince > 30) {
          items.push({
            id: "stock-count-stale",
            severity: "warning",
            category: "inventory",
            title: `ไม่ได้ตรวจนับสต๊อกมาแล้ว ${daysSince} วัน`,
            detail: `ตรวจนับล่าสุดเมื่อ ${lastCountedAt} — ควรเช็กสต๊อกรอบใหม่`,
            href: "/adjustments",
            executiveOnly: true,
          });
        }
      }
    }

    const capRows = capitalRes.data ?? [];
    if (capRows.length > 0) {
      const summary = summarizeCapitalLedger(
        capRows.map((m) => {
          const dir = m.direction === "out" ? ("out" as const) : ("in" as const);
          const src: CapitalFundingSource = m.funding_source === "cash" ? "cash" : "bank";
          const cat = (
            m.category in CAPITAL_CATEGORIES
              ? m.category
              : dir === "out"
                ? "other_out"
                : "other_in"
          ) as CapitalCategory;
          return {
            direction: dir,
            funding_source: src,
            category: cat,
            counterparty: String(m.counterparty ?? ""),
            for_partner: m.for_partner ?? null,
            amount: Number(m.amount ?? 0),
          };
        }),
        []
      );

      if (summary.totalOutstandingLoans > 0) {
        const parts: string[] = [];
        if (summary.totalOutstandingLoansBank > 0) {
          parts.push(`บช. ${fmtMoney(summary.totalOutstandingLoansBank)}`);
        }
        if (summary.totalOutstandingLoansCash > 0) {
          parts.push(`สด ${fmtMoney(summary.totalOutstandingLoansCash)}`);
        }
        items.push({
          id: "director-loan-outstanding",
          severity: "warning",
          category: "finance",
          title: `เงินยืมกรรมการคงค้าง ${fmtMoney(summary.totalOutstandingLoans)}`,
          detail:
            parts.length > 0
              ? `${parts.join(" · ")} — ตรวจสอบรายการเคลียร์ยอด`
              : "ตรวจสอบบัญชีเงินทุน",
          href: "/inventory/ledger",
          executiveOnly: true,
        });
      }
    }
  }

  const severityRank: Record<NotificationSeverity, number> = {
    critical: 0,
    warning: 1,
    info: 2,
  };
  items.sort((a, b) => severityRank[a.severity] - severityRank[b.severity]);

  const criticalCount = items.filter((i) => i.severity === "critical").length;

  return {
    items,
    totalCount: items.length,
    criticalCount,
    lowStockCount,
    overdueOrderCount: overdueOrders.length,
  };
}

const getCachedNotifications = unstable_cache(
  async (
    todayYmd: string,
    isExecutive: boolean,
    canSeePos: boolean,
    canSeeInventory: boolean,
    canSeeTax: boolean,
    selectedBranchId: string | null,
    scopedBranchKey: string
  ) => {
    const scopedBranchIds =
      scopedBranchKey === "__ALL__"
        ? null
        : scopedBranchKey
            .split(",")
            .map((s) => s.trim())
            .filter(Boolean);
    return computeAppNotifications({
      todayYmd,
      isExecutive,
      canSeePos,
      canSeeInventory,
      canSeeTax,
      selectedBranchId,
      scopedBranchIds,
    });
  },
  ["dd-app-notifications-v1"],
  {
    revalidate: 45,
    tags: [NOTIFICATIONS_CACHE_TAG],
  }
);

/**
 * ดึงรายการแจ้งเตือนสำหรับกระดิ่งหัวเว็บ (แคช 45 วินาทีเพื่อเปลี่ยนหน้าได้ลื่น + ล้างแคชทันทีเมื่อมี mutation)
 * แยกสิทธิ์อย่างเข้มงวดฝั่ง Server:
 * - staff / co_admin: เห็นเฉพาะงานหน้าร้านที่ต้องทำ (ออเดอร์เลยกำหนด / ครบกำหนดวันนี้ / สต๊อกใกล้หมด)
 * - admin / super_admin: เห็นเพิ่มในส่วนผู้บริหาร (ปรับสต๊อกรออนุมัติ / ส่วนลดผิดปกติ / ปิดกะขาด / ภาษี / ตรวจนับ / เงินยืมกรรมการ)
 */
export const getAppNotifications = cache(
  async (
    profile: Profile,
    selectedBranchId: string | null,
    allowedBranchIds: readonly string[]
  ): Promise<AppNotificationSummary> => {
    const todayYmd = bangkokToday();
    const isExecutive = profile.role === "admin" || profile.role === "super_admin";
    const canSeePos = canView(profile.role, "pos", profile.module_permissions);
    const canSeeInventory = canView(profile.role, "inventory", profile.module_permissions);
    const canSeeTax =
      isExecutive && canView(profile.role, "tax-filing", profile.module_permissions);

    const scopedBranchKey = selectedBranchId
      ? selectedBranchId
      : profile.role === "super_admin"
        ? "__ALL__"
        : allowedBranchIds.length > 0
          ? [...allowedBranchIds].sort().join(",")
          : EMPTY_UUID;

    return getCachedNotifications(
      todayYmd,
      isExecutive,
      canSeePos,
      canSeeInventory,
      canSeeTax,
      selectedBranchId,
      scopedBranchKey
    );
  }
);
