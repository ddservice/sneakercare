import { redirect } from "next/navigation";
import { requireAdmin, requireModuleView, requireProfile } from "@/lib/auth";
import { getSelectedBranchId } from "@/lib/branch";
import { canSeeCost, firstAllowedHref } from "@/lib/permissions";
import { tenantFilter } from "@/lib/tenant";
import { createAdminClient } from "@/lib/supabase/admin";
import { bangkokToday } from "@/lib/purchase-receipts";
import { readServiceUsageConfig } from "@/lib/service-usage-store";
import {
  CAPITAL_CATEGORIES,
  summarizeCapitalLedger,
  type CapitalCategory,
  type CapitalFundingSource,
} from "@/lib/capital-ledger";
import {
  VAT_THRESHOLD_THB,
  computeRunRateAndForecast,
  computeServiceUnitEconomics,
  formatYmThaiShort,
  type ConsolidatedBranchRow,
  type MonthlyFinancialPoint,
  type ScheduledCashOutflow,
} from "@/lib/cfo-forecast";
import { PageHeader } from "@/components/page-header";
import { SettingsNav } from "@/components/settings-nav";
import { ForecastClient } from "./forecast-client";

export const dynamic = "force-dynamic";

function shiftMonthsYm(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + delta, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export default async function CfoForecastPage() {
  const profile = await requireProfile();
  requireAdmin(profile);
  requireModuleView(profile, "statistics");
  if (!canSeeCost(profile.role)) {
    redirect(firstAllowedHref(profile.role, profile.module_permissions));
  }

  const branchId = await getSelectedBranchId(profile);
  const tenantId = await tenantFilter(profile);
  const todayYmd = bangkokToday();
  const currentYm = todayYmd.slice(0, 7);
  const currentYear = Number(currentYm.slice(0, 4));
  const currentMonth = Number(currentYm.slice(5, 7));
  const daysElapsed = Number(todayYmd.slice(8, 10));
  const daysInMonth = new Date(Date.UTC(currentYear, currentMonth, 0)).getUTCDate();
  const startYm = shiftMonthsYm(currentYm, -11);
  const startDate = `${startYm}-01`;

  const admin = createAdminClient();

  // 1) ดึงรายชื่อสาขาทั้งหมดที่ผู้ใช้มีสิทธิ์ดู (สำหรับ Consolidated View)
  let branchesQuery = admin
    .from("inv_branches")
    .select("id, tenant_id, name")
    .eq("is_active", true)
    .order("name");
  if (profile.role !== "super_admin" && tenantId) {
    branchesQuery = branchesQuery.eq("tenant_id", tenantId);
  }
  const { data: accessibleBranches } = await branchesQuery;
  const branchesList = accessibleBranches ?? [];

  const activeBranch =
    branchesList.find((b) => b.id === branchId) ?? branchesList[0] ?? null;
  const activeTenantId = activeBranch?.tenant_id ?? tenantId ?? "";
  const activeBranchId = activeBranch?.id ?? branchId ?? "";
  const activeBranchName = activeBranch?.name ?? "สาขาหลัก";

  // 2) ดึงข้อมูล 12 เดือนของสาขาที่เลือก (ยอดขาย + รายจ่าย + บริการ + สูตร + สต๊อก + เงินทุน)
  const [salesRes, expRes, servicesRes, itemsRes, stockRes, capitalRes, usageCfg] =
    activeTenantId
      ? await Promise.all([
          admin
            .from("sc_sales")
            .select("date, total_revenue, transfer_amount, cash_amount, size_s, size_m, size_l, size_xl")
            .eq("tenant_id", activeTenantId)
            .gte("date", startDate)
            .order("date", { ascending: true }),
          admin
            .from("sc_expense_entries")
            .select("entry_date, category, amount")
            .eq("tenant_id", activeTenantId)
            .gte("entry_date", startDate),
          admin
            .from("services")
            .select("id, name, category, base_price")
            .eq("tenant_id", activeTenantId)
            .eq("is_active", true)
            .order("base_price", { ascending: true }),
          admin
            .from("items")
            .select("id")
            .eq("tenant_id", activeTenantId)
            .eq("is_active", true),
          activeBranchId
            ? admin
                .from("item_stock")
                .select("item_id, current_qty, avg_unit_cost")
                .eq("branch_id", activeBranchId)
            : Promise.resolve({ data: [] }),
          activeBranchId
            ? admin
                .from("inv_capital_movements")
                .select("direction, funding_source, category, counterparty, for_partner, amount")
                .eq("tenant_id", activeTenantId)
                .eq("branch_id", activeBranchId)
            : Promise.resolve({ data: [] }),
          readServiceUsageConfig(activeTenantId),
        ])
      : [
          { data: [] },
          { data: [] },
          { data: [] },
          { data: [] },
          { data: [] },
          { data: [] },
          { flags: { autoIssueEnabled: false, cutPoint: null }, formulas: [] },
        ];

  // Aggregate 12 monthly points
  const monthMap = new Map<string, MonthlyFinancialPoint>();
  for (let i = 0; i < 12; i++) {
    const ym = shiftMonthsYm(startYm, i);
    monthMap.set(ym, {
      ym,
      label: formatYmThaiShort(ym),
      revenue: 0,
      transferRevenue: 0,
      cashRevenue: 0,
      expense: 0,
      payroll: 0,
      rent: 0,
      supplies: 0,
      taxAndSso: 0,
      pairs: 0,
    });
  }

  for (const s of salesRes.data ?? []) {
    const ym = String(s.date ?? "").slice(0, 7);
    const p = monthMap.get(ym);
    if (!p) continue;
    p.revenue += Number(s.total_revenue ?? 0);
    p.transferRevenue += Number(s.transfer_amount ?? 0);
    p.cashRevenue += Number(s.cash_amount ?? 0);
    const pairs =
      Number(s.size_s ?? 0) +
      Number(s.size_m ?? 0) +
      Number(s.size_l ?? 0) +
      Number(s.size_xl ?? 0);
    p.pairs += pairs > 0 ? pairs : Math.max(1, Math.round(Number(s.total_revenue ?? 0) / 220));
  }

  for (const e of expRes.data ?? []) {
    const ym = String(e.entry_date ?? "").slice(0, 7);
    const p = monthMap.get(ym);
    if (!p) continue;
    const amt = Number(e.amount ?? 0);
    p.expense += amt;
    if (e.category === "payroll") p.payroll += amt;
    else if (e.category === "building_rent") p.rent += amt;
    else if (e.category === "supplies_cogs") p.supplies += amt;
    else if (e.category === "tax_professional") p.taxAndSso += amt;
  }

  const monthlyPoints = Array.from(monthMap.values()).map((p) => ({
    ...p,
    revenue: Math.round(p.revenue * 100) / 100,
    transferRevenue: Math.round(p.transferRevenue * 100) / 100,
    cashRevenue: Math.round(p.cashRevenue * 100) / 100,
    expense: Math.round(p.expense * 100) / 100,
    payroll: Math.round(p.payroll * 100) / 100,
    rent: Math.round(p.rent * 100) / 100,
    supplies: Math.round(p.supplies * 100) / 100,
    taxAndSso: Math.round(p.taxAndSso * 100) / 100,
  }));

  const forecast = computeRunRateAndForecast(
    monthlyPoints,
    currentYm,
    daysElapsed,
    daysInMonth
  );

  // Average daily transfer inflow (last 60 days actual)
  const sixtyDaysAgo = new Date(Date.parse(`${todayYmd}T12:00:00Z`) - 60 * 86_400_000)
    .toISOString()
    .slice(0, 10);
  const recent60Sales = (salesRes.data ?? []).filter(
    (s) => String(s.date ?? "") >= sixtyDaysAgo
  );
  const recent60Transfer = recent60Sales.reduce(
    (sum, s) => sum + Number(s.transfer_amount ?? 0),
    0
  );
  const avgDailyTransferInflow =
    recent60Transfer > 0 ? Math.round((recent60Transfer / 60) * 100) / 100 : 0;

  // Capital ledger bank balance default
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

  // Default recurring monthly outflows inferred from latest month with expenses
  const latestExpMonth =
    [...monthlyPoints].reverse().find((p) => p.expense > 0) ?? null;
  const isWatKutao = activeTenantId === "ec284c55-a8c8-4d31-9d93-a2c1dfb73b19";
  const defaultOutflows: ScheduledCashOutflow[] = [
    {
      id: "rent",
      dayOfMonth: 5,
      label: "ค่าเช่าร้านประจำเดือน",
      amount: latestExpMonth?.rent ? Math.round(latestExpMonth.rent) : isWatKutao ? 9000 : 16000,
      kind: "rent",
    },
    {
      id: "tax",
      dayOfMonth: 15,
      label: "ภาษี ภ.ง.ด.1 / ภ.ง.ด.3 & ประกันสังคม",
      amount: latestExpMonth?.taxAndSso
        ? Math.round(latestExpMonth.taxAndSso + 2400)
        : isWatKutao
          ? 500
          : 3400,
      kind: "tax",
    },
    {
      id: "payroll",
      dayOfMonth: 30,
      label: "เงินเดือนพนักงานประจำเดือน",
      amount: latestExpMonth?.payroll ? Math.round(latestExpMonth.payroll) : isWatKutao ? 0 : 60000,
      kind: "payroll",
    },
  ];

  // Unit Economics per service
  const last3Pairs = monthlyPoints
    .slice(-3)
    .reduce((s, p) => s + p.pairs, 0);
  const last3Supplies = monthlyPoints
    .slice(-3)
    .reduce((s, p) => s + p.supplies, 0);
  const last3Payroll = monthlyPoints
    .slice(-3)
    .reduce((s, p) => s + p.payroll, 0);
  const fallbackMaterialCostPerPair =
    last3Pairs > 0 && last3Supplies > 0
      ? Math.round((last3Supplies / last3Pairs) * 100) / 100
      : 28;
  const avgLaborCostPerPair =
    last3Pairs > 0 && last3Payroll > 0
      ? Math.round((last3Payroll / last3Pairs) * 100) / 100
      : 95;

  const activeItemIds = new Set((itemsRes.data ?? []).map((i) => i.id));
  const itemCostsById = new Map<string, number>();
  for (const s of stockRes.data ?? []) {
    if (s.item_id && activeItemIds.has(s.item_id)) {
      itemCostsById.set(s.item_id, Number(s.avg_unit_cost ?? 0));
    }
  }

  const unitEconomics = computeServiceUnitEconomics({
    services: (servicesRes.data ?? []).map((s) => ({
      id: s.id,
      name: String(s.name ?? ""),
      category: String(s.category ?? "shoes"),
      basePrice: Number(s.base_price ?? 0),
    })),
    formulas: usageCfg.formulas,
    itemCostsById,
    fallbackMaterialCostPerPair,
    avgLaborCostPerPair,
    onDate: todayYmd,
  });

  // 3) Consolidated Multi-Branch View (every accessible branch)
  const yearStart = `${currentYear}-01-01`;
  const monthStart = `${currentYm}-01`;
  const consolidated: ConsolidatedBranchRow[] = await Promise.all(
    branchesList.map(async (b) => {
      const [bSales, bExp, bStock, bCap, bSettings] = await Promise.all([
        admin
          .from("sc_sales")
          .select("date, total_revenue, transfer_amount, cash_amount")
          .eq("tenant_id", b.tenant_id)
          .gte("date", yearStart),
        admin
          .from("sc_expense_entries")
          .select("amount")
          .eq("tenant_id", b.tenant_id)
          .gte("entry_date", monthStart),
        admin
          .from("item_stock")
          .select("current_qty, avg_unit_cost")
          .eq("branch_id", b.id),
        admin
          .from("inv_capital_movements")
          .select("direction, funding_source, category, counterparty, for_partner, amount")
          .eq("tenant_id", b.tenant_id)
          .eq("branch_id", b.id),
        admin
          .from("sc_settings")
          .select("key, value")
          .eq("tenant_id", b.tenant_id)
          .in("key", ["shop_name", "bank_account_name"]),
      ]);

      let ytdRev = 0;
      let curRev = 0;
      let curTransfer = 0;
      let curCash = 0;
      for (const s of bSales.data ?? []) {
        const amt = Number(s.total_revenue ?? 0);
        ytdRev += amt;
        if (String(s.date ?? "").startsWith(currentYm)) {
          curRev += amt;
          curTransfer += Number(s.transfer_amount ?? 0);
          curCash += Number(s.cash_amount ?? 0);
        }
      }
      const curExp = (bExp.data ?? []).reduce((sum, e) => sum + Number(e.amount ?? 0), 0);
      const stockVal = (bStock.data ?? []).reduce(
        (sum, st) => sum + Number(st.current_qty ?? 0) * Number(st.avg_unit_cost ?? 0),
        0
      );
      const capSum = summarizeCapitalLedger(
        (bCap.data ?? []).map((m) => {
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

      const sMap: Record<string, string> = {};
      for (const r of bSettings.data ?? []) sMap[String(r.key)] = String(r.value ?? "");
      const legalName =
        sMap.bank_account_name ||
        (b.tenant_id === "00000000-0000-0000-0000-000000000001"
          ? "บจก. รวยรับทรัพย์ 168 จำกัด"
          : b.tenant_id === "ec284c55-a8c8-4d31-9d93-a2c1dfb73b19"
            ? "บจก. ซักเกิบ กรุ๊ป จำกัด"
            : sMap.shop_name || b.name);

      return {
        tenantId: b.tenant_id,
        branchId: b.id,
        branchName: b.name,
        legalEntityName: legalName,
        currentMonthRevenue: Math.round(curRev * 100) / 100,
        currentMonthTransfer: Math.round(curTransfer * 100) / 100,
        currentMonthCash: Math.round(curCash * 100) / 100,
        currentMonthExpense: Math.round(curExp * 100) / 100,
        currentMonthProfit: Math.round((curRev - curExp) * 100) / 100,
        ytdRevenue: Math.round(ytdRev * 100) / 100,
        vatUsagePct: Math.round((ytdRev / VAT_THRESHOLD_THB) * 10000) / 100,
        stockValuation: Math.round(stockVal * 100) / 100,
        capitalBankBalance: capSum.bankBalance,
        outstandingDirectorLoan: capSum.totalOutstandingLoans,
      };
    })
  );

  return (
    <div className="space-y-5">
      <PageHeader
        title="พยากรณ์ธุรกิจ & กระแสเงินสด (CFO Forecast)"
        description={`คาดการณ์รายได้-กำไร 3 เดือน · กระแสเงินสด 30 วัน · กำไรต่อบริการ · ภาพรวมทุกสาขา (${activeBranchName})`}
      />
      <SettingsNav role={profile.role} permissions={profile.module_permissions} />
      <ForecastClient
        branchId={activeBranchId}
        branchName={activeBranchName}
        todayYmd={todayYmd}
        monthlyPoints={monthlyPoints}
        forecast={forecast}
        defaultStartingBankBalance={Math.max(0, capitalSummary.bankBalance)}
        defaultAvgDailyInflow={avgDailyTransferInflow}
        defaultOutflows={defaultOutflows}
        unitEconomics={unitEconomics}
        fallbackMaterialCostPerPair={fallbackMaterialCostPerPair}
        avgLaborCostPerPair={avgLaborCostPerPair}
        consolidated={consolidated}
      />
    </div>
  );
}
