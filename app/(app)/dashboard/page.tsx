import Link from "next/link";
import { CalendarOff } from "lucide-react";
import { requireProfile, requireModuleView } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActiveBranches, getSelectedBranchId } from "@/lib/branch";
import { tenantFilter } from "@/lib/tenant";
import { canSeeCost } from "@/lib/permissions";
import { getAppNotifications } from "@/lib/notifications";
import { dashboardLookbackOpexMonths, dashboardLookbackStart } from "@/lib/dashboard-books";
import { formatMoney, moneyString, parseMoney } from "@/lib/money";
import { isDepositCategory } from "@/lib/inventory-sku";
import {
  formatClosureRangeThai,
  parseShopClosures,
  shopClosureSettingKey,
  upcomingShopClosures,
} from "@/lib/shop-closures";
import {
  DashboardClient,
  type BranchComparisonMeta,
  type DashboardAssetSummary,
} from "./dashboard-client";

export const dynamic = "force-dynamic";

function todayYmdBangkok(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
}

export default async function DashboardPage() {
  const profile = await requireProfile();
  requireModuleView(profile, "dashboard");
  const supabase = await createClient();

  // กรองตาม tenant ของสาขาที่กำลังเลือกอยู่ (รองรับทั้ง super_admin และผู้ใช้ที่ได้รับสิทธิ์หลายสาขา)
  const selectedBranchId = await getSelectedBranchId(profile);
  const tenantId = await tenantFilter(profile);
  const isCostVisible = canSeeCost(profile.role);
  const todayYmd = todayYmdBangkok();
  const lookbackStart = dashboardLookbackStart(todayYmd);
  const opexMonths = dashboardLookbackOpexMonths(todayYmd);

  let salesQuery = supabase
    .from("sc_sales")
    .select("*")
    .gte("date", lookbackStart)
    .order("date", { ascending: false });
  let opexQuery = supabase
    .from("sc_opex")
    .select("*")
    .in("month", opexMonths)
    .order("month", { ascending: false });
  let paymentsQuery = supabase
    .from("sc_payments")
    .select("*")
    .or(`received_date.gte.${lookbackStart},sale_date.gte.${lookbackStart}`)
    .order("sale_date", { ascending: false });
  let expenseEntriesQuery = supabase
    .from("sc_expense_entries")
    .select("id, tenant_id, entry_date, amount, category, title, pay_method, legacy_ref")
    .gte("entry_date", lookbackStart);
  let itemsCountQuery = supabase.from("items").select("id", { count: "exact", head: true });

  if (tenantId) {
    salesQuery = salesQuery.eq("tenant_id", tenantId);
    opexQuery = opexQuery.eq("tenant_id", tenantId);
    paymentsQuery = paymentsQuery.eq("tenant_id", tenantId);
    expenseEntriesQuery = expenseEntriesQuery.eq("tenant_id", tenantId);
    itemsCountQuery = itemsCountQuery.eq("tenant_id", tenantId);
  }

  // ต้นทุนคลังสินค้า / งบลงทุน CapEx (ดึงเฉพาะ role ที่มีสิทธิ์เห็นต้นทุน — ห้ามส่งให้ staff)
  const stockCostPromise = isCostVisible
    ? Promise.all([
        (() => {
          let q = supabase
            .from("items")
            .select("id, item_type, category, default_min_stock_level, tenant_id")
            .eq("is_active", true);
          if (tenantId) q = q.eq("tenant_id", tenantId);
          return q;
        })(),
        (() => {
          let q = supabase
            .from("item_stock")
            .select("item_id, branch_id, current_qty, avg_unit_cost, min_stock_level, alert_muted");
          if (selectedBranchId) q = q.eq("branch_id", selectedBranchId);
          return q;
        })(),
      ])
    : Promise.resolve([{ data: null }, { data: null }] as const);

  const adminClient = createAdminClient();
  const closurePromise = selectedBranchId
    ? Promise.all([
        (() => {
          let q = adminClient
            .from("sc_settings")
            .select("value")
            .eq("key", shopClosureSettingKey(selectedBranchId));
          if (tenantId) q = q.eq("tenant_id", tenantId);
          return q.maybeSingle();
        })(),
        adminClient
          .from("inv_branches")
          .select("name")
          .eq("id", selectedBranchId)
          .maybeSingle(),
      ])
    : Promise.resolve([{ data: null }, { data: null }] as const);

  const activeBranches = await getActiveBranches();
  const allowedBranchIds = activeBranches
    .map((b) => b.id)
    .filter((id): id is string => Boolean(id));

  const [
    { data: salesRows },
    { data: opexRows },
    { data: paymentsRows },
    { data: expenseEntries },
    { count: catalogCount },
    notificationSummary,
    [closureRow, branchRow],
    [costItemsRes, stockCostRes],
  ] = await Promise.all([
    salesQuery,
    opexQuery,
    paymentsQuery,
    expenseEntriesQuery,
    itemsCountQuery,
    getAppNotifications(profile, selectedBranchId, allowedBranchIds).catch(() => ({
      items: [],
      totalCount: 0,
      criticalCount: 0,
      lowStockCount: 0,
      overdueOrderCount: 0,
    })),
    closurePromise,
    stockCostPromise,
  ]);
  const lowStockCount = notificationSummary.lowStockCount;

  // คำนวณงบลงทุน (CapEx = item_type 'inventory') แยกจากสต๊อกหมุนเวียน (consumable) ด้วยเลขสตางค์
  let assetSummary: DashboardAssetSummary | null = null;
  let branchComparisons: BranchComparisonMeta[] = [];

  if (isCostVisible) {
    const itemMeta = new Map<
      string,
      { itemType: string; category: string; defaultMin: number; tenantId: string | null }
    >();
    for (const item of costItemsRes.data ?? []) {
      if (!item.id) continue;
      itemMeta.set(item.id, {
        itemType: item.item_type || "inventory",
        category: item.category || "",
        defaultMin: Number(item.default_min_stock_level ?? 0),
        tenantId: item.tenant_id ?? null,
      });
    }

    let totalCapexSatang = BigInt(0);
    let totalDepositSatang = BigInt(0);
    let totalConsumableSatang = BigInt(0);
    let totalCapexCount = 0;
    let totalDepositCount = 0;
    let totalConsumableCount = 0;

    const byBranch = new Map<
      string,
      {
        capexSatang: bigint;
        depositSatang: bigint;
        consumableSatang: bigint;
        lowStockCount: number;
        itemCount: number;
      }
    >();

    for (const row of stockCostRes.data ?? []) {
      const itemId = row.item_id;
      if (!itemId) continue;
      const meta = itemMeta.get(itemId);
      if (!meta) continue;

      const qty = Number(row.current_qty ?? 0);
      const unitCost = Number(row.avg_unit_cost ?? 0);
      const minStock = Number(row.min_stock_level ?? meta.defaultMin ?? 0);
      const muted = Boolean(row.alert_muted);
      const lineSatang = parseMoney(moneyString(qty * unitCost));
      const isDeposit = isDepositCategory(meta.category);
      const isCapex = !isDeposit && meta.itemType !== "consumable";

      if (isDeposit) {
        totalDepositSatang += lineSatang;
        totalDepositCount += 1;
      } else if (isCapex) {
        totalCapexSatang += lineSatang;
        totalCapexCount += 1;
      } else {
        totalConsumableSatang += lineSatang;
        totalConsumableCount += 1;
      }

      const bId = row.branch_id ?? "";
      if (bId) {
        const cur = byBranch.get(bId) ?? {
          capexSatang: BigInt(0),
          depositSatang: BigInt(0),
          consumableSatang: BigInt(0),
          lowStockCount: 0,
          itemCount: 0,
        };
        if (isDeposit) cur.depositSatang += lineSatang;
        else if (isCapex) cur.capexSatang += lineSatang;
        else cur.consumableSatang += lineSatang;
        cur.itemCount += 1;
        if (!muted && minStock > 0 && qty <= minStock) {
          cur.lowStockCount += 1;
        }
        byBranch.set(bId, cur);
      }
    }

    if (
      totalCapexSatang > BigInt(0) ||
      totalDepositSatang > BigInt(0) ||
      totalConsumableSatang > BigInt(0)
    ) {
      assetSummary = {
        capexTotal: Number(formatMoney(totalCapexSatang)),
        depositTotal: Number(formatMoney(totalDepositSatang)),
        consumableTotal: Number(formatMoney(totalConsumableSatang)),
        capexCount: totalCapexCount,
        depositCount: totalDepositCount,
        consumableCount: totalConsumableCount,
        branchLabel: branchRow?.data?.name ?? (selectedBranchId ? null : "รวมทุกสาขา"),
      };
    }

    if (!selectedBranchId && activeBranches.length > 1) {
      branchComparisons = activeBranches
        .filter((b): b is { id: string; name: string; tenant_id: string } =>
          Boolean(b.id && b.name && b.tenant_id)
        )
        .map((b) => {
          const stats = byBranch.get(b.id);
          return {
            branchId: b.id,
            branchName: b.name,
            tenantId: b.tenant_id,
            capexTotal: stats ? Number(formatMoney(stats.capexSatang + stats.depositSatang)) : 0,
            consumableTotal: stats ? Number(formatMoney(stats.consumableSatang)) : 0,
            lowStockCount: stats?.lowStockCount ?? 0,
            itemCount: stats?.itemCount ?? 0,
          };
        });
    }
  }

  const upcomingClosures = upcomingShopClosures(
    parseShopClosures(closureRow?.data?.value),
    todayYmd,
    45
  );
  const branchName = branchRow?.data?.name ?? null;

  return (
    <div className="space-y-4">
      {upcomingClosures.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/75 px-4 py-3 text-xs dark:border-rose-900/70 dark:bg-rose-950/30">
          <div className="flex items-start gap-2.5">
            <CalendarOff className="mt-0.5 h-4 w-4 shrink-0 text-rose-700 dark:text-rose-300" />
            <div className="space-y-0.5">
              <p className="font-semibold text-rose-900 dark:text-rose-100">
                ประกาศวันหยุดร้าน{branchName ? ` (${branchName})` : ""}
              </p>
              {upcomingClosures.map((c) => (
                <p key={c.id} className="text-rose-800 dark:text-rose-200">
                  <strong>{c.title}</strong> · {formatClosureRangeThai(c.startDate, c.endDate)}
                  {c.note ? ` — ${c.note}` : ""}
                </p>
              ))}
            </div>
          </div>
          <Link
            href="/roster"
            className="shrink-0 font-semibold text-rose-800 underline underline-offset-2 hover:text-rose-950 dark:text-rose-200"
          >
            ดูตารางงาน
          </Link>
        </div>
      )}
      <DashboardClient
        salesRows={salesRows || []}
        opexRows={opexRows || []}
        paymentsRows={paymentsRows || []}
        catalogCount={catalogCount ?? 0}
        lowStockCount={lowStockCount}
        expenseEntries={expenseEntries || []}
        lookbackStart={lookbackStart}
        assetSummary={assetSummary}
        branchComparisons={branchComparisons}
      />
    </div>
  );
}
