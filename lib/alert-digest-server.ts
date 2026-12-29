import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendOwnerTelegramMessage } from "@/lib/telegram-notify";
import { bangkokToday } from "@/lib/purchase-receipts";
import {
  CAPITAL_CATEGORIES,
  summarizeCapitalLedger,
  type CapitalCategory,
  type CapitalFundingSource,
} from "@/lib/capital-ledger";
import { buildBranchDigestHtml } from "@/lib/alert-digest";

export async function runBranchAlertDigest(params: {
  tenantId: string;
  branchId: string;
  branchName: string;
  includeAllClear?: boolean;
}): Promise<{
  sent: boolean;
  hasAlerts: boolean;
  alertCount: number;
  reason?: string;
}> {
  const admin = createAdminClient();
  const todayYmd = bangkokToday();

  const [ordersRes, stockRes, itemsRes, countRes, capitalRes] = await Promise.all([
    admin
      .from("service_orders")
      .select("order_no, customer_name, due_date, status")
      .eq("tenant_id", params.tenantId)
      .eq("branch_id", params.branchId)
      .not("status", "in", "(delivered,cancelled)")
      .not("due_date", "is", null)
      .lte("due_date", `${todayYmd}T23:59:59+07:00`)
      .order("due_date", { ascending: true })
      .limit(50),
    admin
      .from("v_item_stock")
      .select("item_id, current_qty, min_stock_level, alert_muted")
      .eq("branch_id", params.branchId),
    admin
      .from("items")
      .select("id, name, base_unit")
      .eq("tenant_id", params.tenantId)
      .eq("is_active", true),
    admin
      .from("inv_stock_count_sessions")
      .select("counted_at")
      .eq("tenant_id", params.tenantId)
      .eq("branch_id", params.branchId)
      .order("counted_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from("inv_capital_movements")
      .select("direction, funding_source, category, counterparty, for_partner, amount")
      .eq("tenant_id", params.tenantId)
      .eq("branch_id", params.branchId),
  ]);

  const overdueOrders: Array<{ order_no: string; customer_name: string; due_date: string }> = [];
  const dueTodayOrders: Array<{ order_no: string; customer_name: string }> = [];

  for (const o of ordersRes.data ?? []) {
    const dueYmd = String(o.due_date ?? "").slice(0, 10);
    if (!dueYmd) continue;
    if (dueYmd < todayYmd) {
      overdueOrders.push({
        order_no: String(o.order_no ?? ""),
        customer_name: String(o.customer_name ?? ""),
        due_date: dueYmd,
      });
    } else if (dueYmd === todayYmd) {
      dueTodayOrders.push({
        order_no: String(o.order_no ?? ""),
        customer_name: String(o.customer_name ?? ""),
      });
    }
  }

  const itemMeta = new Map(
    (itemsRes.data ?? []).map((it) => [
      it.id,
      { name: String(it.name ?? ""), unit: String(it.base_unit ?? "หน่วย") },
    ])
  );

  const lowStockItems = (stockRes.data ?? [])
    .filter((r) => {
      if (r.alert_muted) return false;
      const minLvl = Number(r.min_stock_level ?? 0);
      const curQty = Number(r.current_qty ?? 0);
      return minLvl > 0 && curQty <= minLvl && itemMeta.has(String(r.item_id ?? ""));
    })
    .map((r) => {
      const meta = itemMeta.get(String(r.item_id ?? ""))!;
      return {
        name: meta.name,
        current_qty: Number(r.current_qty ?? 0),
        min_stock_level: Number(r.min_stock_level ?? 0),
        base_unit: meta.unit,
      };
    });

  const lastStockCountYmd = countRes.data?.counted_at
    ? new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Bangkok",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(String(countRes.data.counted_at)))
    : null;

  const capitalSummary = summarizeCapitalLedger(
    (capitalRes.data ?? []).map((m) => {
      const dir = m.direction === "out" ? ("out" as const) : ("in" as const);
      const src: CapitalFundingSource = m.funding_source === "cash" ? "cash" : "bank";
      const cat = (
        m.category in CAPITAL_CATEGORIES ? m.category : dir === "out" ? "other_out" : "other_in"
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

  const built = buildBranchDigestHtml({
    branchName: params.branchName,
    todayYmd,
    overdueOrders,
    dueTodayOrders,
    lowStockItems,
    lastStockCountYmd,
    outstandingLoanTotal: capitalSummary.totalOutstandingLoans,
    outstandingLoanBank: capitalSummary.totalOutstandingLoansBank,
    outstandingLoanCash: capitalSummary.totalOutstandingLoansCash,
    includeAllClear: params.includeAllClear,
  });

  if (!built.hasAlerts && !params.includeAllClear) {
    return { sent: false, hasAlerts: false, alertCount: 0, reason: "no_alerts" };
  }

  // ⚠️ ส่งเฉพาะไปที่ owner_telegram_chat_id (ผู้บริหารเท่านั้น) — ห้ามส่งเข้ากลุ่มพนักงานเด็ดขาด!
  const sent = await sendOwnerTelegramMessage(params.tenantId, built.html);
  return {
    sent,
    hasAlerts: built.hasAlerts,
    alertCount: built.alertCount,
    reason: sent ? undefined : "owner_telegram_not_configured",
  };
}
