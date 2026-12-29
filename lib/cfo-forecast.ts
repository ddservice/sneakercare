import type { UsageFormula } from "./service-usage";
import { selectActiveFormulasForService } from "./formula-stockout";

export type MonthlyFinancialPoint = {
  ym: string; // YYYY-MM
  label: string;
  revenue: number;
  transferRevenue: number;
  cashRevenue: number;
  expense: number;
  payroll: number;
  rent: number;
  supplies: number;
  taxAndSso: number;
  pairs: number;
};

export type ForecastMonthProjection = {
  ym: string;
  label: string;
  baseRevenue: number;
  lowRevenue: number;
  highRevenue: number;
  expectedExpense: number;
  baseProfit: number;
  lowProfit: number;
  highProfit: number;
};

export type RunRateAndForecastResult = {
  currentYm: string;
  daysElapsed: number;
  daysInMonth: number;
  actualRevenue: number;
  actualTransfer: number;
  actualCash: number;
  actualExpense: number;
  projectedRevenue: number;
  projectedTransfer: number;
  projectedExpense: number;
  projectedProfit: number;
  avgMonthlyGrowthPct: number;
  next3Months: ForecastMonthProjection[];
  ytdRevenue: number;
  vatThreshold: number;
  vatUsagePct: number;
  vatStatus: "safe" | "watch" | "critical";
};

export type ScheduledCashOutflow = {
  id: string;
  dayOfMonth: number; // 1..31
  label: string;
  amount: number;
  kind: "payroll" | "rent" | "tax" | "custom";
};

export type CashflowDayPoint = {
  ymd: string;
  dayLabel: string;
  inflow: number;
  outflow: number;
  events: string[];
  endingBalance: number;
};

export type CashflowRunwayResult = {
  startingBalance: number;
  avgDailyInflow: number;
  totalInflow30d: number;
  totalOutflow30d: number;
  endingBalance30d: number;
  minBalance: number;
  minBalanceYmd: string;
  hasShortfall: boolean;
  shortfallAmount: number;
  days: CashflowDayPoint[];
};

export type ServiceUnitEconRow = {
  serviceId: string;
  name: string;
  category: string;
  price: number;
  materialCost: number;
  materialSource: "formula" | "avg_estimate";
  laborAlloc: number;
  dropoffComm5Pct: number;
  grossMargin: number;
  grossMarginPct: number;
  netContribution: number;
  netContributionPct: number;
  netWithDropoff: number;
  verdict: "star" | "healthy" | "thin" | "loss";
};

export type ConsolidatedBranchRow = {
  tenantId: string;
  branchId: string;
  branchName: string;
  legalEntityName: string;
  currentMonthRevenue: number;
  currentMonthTransfer: number;
  currentMonthCash: number;
  currentMonthExpense: number;
  currentMonthProfit: number;
  ytdRevenue: number;
  vatUsagePct: number;
  stockValuation: number;
  capitalBankBalance: number;
  outstandingDirectorLoan: number;
};

const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
] as const;

export const VAT_THRESHOLD_THB = 1_800_000;

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function formatYmThaiShort(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return ym;
  return `${THAI_MONTHS_SHORT[m - 1] ?? m} ${String((y + 543) % 100).padStart(2, "0")}`;
}

function addMonthsYm(ym: string, offset: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(Date.UTC(y, m - 1 + offset, 1));
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export function computeRunRateAndForecast(
  points: readonly MonthlyFinancialPoint[],
  currentYm: string,
  daysElapsed: number,
  daysInMonth: number
): RunRateAndForecastResult {
  const sorted = [...points].sort((a, b) => a.ym.localeCompare(b.ym));
  const cur = sorted.find((p) => p.ym === currentYm) ?? {
    ym: currentYm,
    label: formatYmThaiShort(currentYm),
    revenue: 0,
    transferRevenue: 0,
    cashRevenue: 0,
    expense: 0,
    payroll: 0,
    rent: 0,
    supplies: 0,
    taxAndSso: 0,
    pairs: 0,
  };

  const completed = sorted.filter((p) => p.ym < currentYm && p.revenue > 0);
  const recentCompleted = completed.slice(-6);

  const safeElapsed = Math.max(1, Math.min(daysElapsed, daysInMonth));
  const safeDays = Math.max(28, daysInMonth);

  const projectedRevenue =
    cur.revenue > 0
      ? round2((cur.revenue / safeElapsed) * safeDays)
      : recentCompleted.length > 0
        ? round2(
            recentCompleted.reduce((s, p) => s + p.revenue, 0) /
              recentCompleted.length
          )
        : 0;

  const projectedTransfer =
    cur.transferRevenue > 0
      ? round2((cur.transferRevenue / safeElapsed) * safeDays)
      : 0;

  const recentExpCompleted = sorted
    .filter((p) => p.ym < currentYm && p.expense > 0)
    .slice(-3);
  const avgRecentExp =
    recentExpCompleted.length > 0
      ? round2(
          recentExpCompleted.reduce((s, p) => s + p.expense, 0) /
            recentExpCompleted.length
        )
      : 0;

  const projectedExpense = round2(
    cur.expense > 0 ? Math.max(cur.expense, avgRecentExp * 0.85) : avgRecentExp
  );
  const projectedProfit = round2(projectedRevenue - projectedExpense);

  // คำนวณอัตราการเติบโตเฉลี่ยต่อเดือนแบบลดความผันผวน (Damped MoM Growth)
  const momRates: number[] = [];
  for (let i = 1; i < recentCompleted.length; i++) {
    const prev = recentCompleted[i - 1].revenue;
    const next = recentCompleted[i].revenue;
    if (prev > 0) {
      const r = (next - prev) / prev;
      momRates.push(Math.max(-0.25, Math.min(0.25, r)));
    }
  }
  const rawAvgGrowth =
    momRates.length > 0
      ? momRates.reduce((s, r) => s + r, 0) / momRates.length
      : 0;
  // Dampen to conservative [-6%, +8%] monthly step so forecasts remain realistic
  const dampedGrowth = Math.max(-0.06, Math.min(0.08, rawAvgGrowth * 0.5));

  // Weighted base from recent 3 completed + current projected
  const anchorList = [
    ...recentCompleted.slice(-2).map((p) => p.revenue),
    ...(projectedRevenue > 0 ? [projectedRevenue] : []),
  ];
  const anchorRev =
    anchorList.length > 0
      ? anchorList.reduce((s, v) => s + v, 0) / anchorList.length
      : 0;

  const next3Months: ForecastMonthProjection[] = [1, 2, 3].map((step) => {
    const ym = addMonthsYm(currentYm, step);
    const factor = Math.pow(1 + dampedGrowth, step);
    const baseRevenue = round2(Math.max(0, anchorRev * factor));
    const lowRevenue = round2(baseRevenue * 0.88);
    const highRevenue = round2(baseRevenue * 1.12);
    const expectedExpense = round2(projectedExpense);
    return {
      ym,
      label: formatYmThaiShort(ym),
      baseRevenue,
      lowRevenue,
      highRevenue,
      expectedExpense,
      baseProfit: round2(baseRevenue - expectedExpense),
      lowProfit: round2(lowRevenue - expectedExpense),
      highProfit: round2(highRevenue - expectedExpense),
    };
  });

  const currentYearPrefix = currentYm.slice(0, 4);
  const ytdRevenue = round2(
    sorted
      .filter((p) => p.ym.startsWith(currentYearPrefix))
      .reduce((s, p) => s + p.revenue, 0)
  );
  const vatUsagePct = round2((ytdRevenue / VAT_THRESHOLD_THB) * 100);
  const vatStatus: "safe" | "watch" | "critical" =
    vatUsagePct >= 90 ? "critical" : vatUsagePct >= 75 ? "watch" : "safe";

  return {
    currentYm,
    daysElapsed: safeElapsed,
    daysInMonth: safeDays,
    actualRevenue: round2(cur.revenue),
    actualTransfer: round2(cur.transferRevenue),
    actualCash: round2(cur.cashRevenue),
    actualExpense: round2(cur.expense),
    projectedRevenue,
    projectedTransfer,
    projectedExpense,
    projectedProfit,
    avgMonthlyGrowthPct: round2(dampedGrowth * 100),
    next3Months,
    ytdRevenue,
    vatThreshold: VAT_THRESHOLD_THB,
    vatUsagePct,
    vatStatus,
  };
}

export function computeCashflowRunway30Days(params: {
  startYmd: string; // YYYY-MM-DD
  startingBalance: number;
  avgDailyInflow: number;
  scheduledOutflows: readonly ScheduledCashOutflow[];
}): CashflowRunwayResult {
  const start = new Date(`${params.startYmd}T12:00:00Z`);
  let balance = round2(params.startingBalance);
  let totalInflow30d = 0;
  let totalOutflow30d = 0;
  let minBalance = balance;
  let minBalanceYmd = params.startYmd;
  const days: CashflowDayPoint[] = [];

  const dailyIn = Math.max(0, round2(params.avgDailyInflow));

  for (let i = 1; i <= 30; i++) {
    const d = new Date(start.getTime() + i * 86_400_000);
    const y = d.getUTCFullYear();
    const m = d.getUTCMonth() + 1;
    const dom = d.getUTCDate();
    const lastDom = new Date(Date.UTC(y, m, 0)).getUTCDate();
    const ymd = `${y}-${String(m).padStart(2, "0")}-${String(dom).padStart(2, "0")}`;
    const dayLabel = `${dom} ${THAI_MONTHS_SHORT[m - 1] ?? m}`;

    let outflow = 0;
    const events: string[] = [];
    for (const item of params.scheduledOutflows) {
      if (!(item.amount > 0)) continue;
      const targetDay = Math.min(item.dayOfMonth, lastDom);
      if (dom === targetDay) {
        outflow = round2(outflow + item.amount);
        events.push(`${item.label} (-฿${item.amount.toLocaleString("th-TH")})`);
      }
    }

    balance = round2(balance + dailyIn - outflow);
    totalInflow30d = round2(totalInflow30d + dailyIn);
    totalOutflow30d = round2(totalOutflow30d + outflow);

    if (balance < minBalance) {
      minBalance = balance;
      minBalanceYmd = ymd;
    }

    days.push({
      ymd,
      dayLabel,
      inflow: dailyIn,
      outflow,
      events,
      endingBalance: balance,
    });
  }

  return {
    startingBalance: round2(params.startingBalance),
    avgDailyInflow: dailyIn,
    totalInflow30d,
    totalOutflow30d,
    endingBalance30d: balance,
    minBalance,
    minBalanceYmd,
    hasShortfall: minBalance < 0,
    shortfallAmount: minBalance < 0 ? round2(Math.abs(minBalance)) : 0,
    days,
  };
}

export function computeServiceUnitEconomics(params: {
  services: ReadonlyArray<{ id: string; name: string; category: string; basePrice: number }>;
  formulas: readonly UsageFormula[];
  itemCostsById: ReadonlyMap<string, number>;
  fallbackMaterialCostPerPair: number;
  avgLaborCostPerPair: number;
  onDate: string;
}): ServiceUnitEconRow[] {
  return params.services
    .filter((s) => s.basePrice > 0)
    .map((svc) => {
      const matched = selectActiveFormulasForService(
        params.formulas,
        svc.id,
        params.onDate
      );
      let materialCost = 0;
      let materialSource: "formula" | "avg_estimate" = "avg_estimate";
      if (matched.length > 0) {
        materialSource = "formula";
        for (const f of matched) {
          const unitCost = params.itemCostsById.get(f.itemId) ?? 0;
          materialCost += f.qtyBase * unitCost;
        }
        materialCost = round2(materialCost);
      } else {
        materialCost = round2(Math.max(0, params.fallbackMaterialCostPerPair));
      }

      const price = round2(svc.basePrice);
      const laborAlloc = round2(Math.max(0, params.avgLaborCostPerPair));
      const dropoffComm5Pct = round2(price * 0.05);
      const grossMargin = round2(price - materialCost);
      const grossMarginPct = price > 0 ? round2((grossMargin / price) * 100) : 0;
      const netContribution = round2(price - materialCost - laborAlloc);
      const netContributionPct =
        price > 0 ? round2((netContribution / price) * 100) : 0;
      const netWithDropoff = round2(netContribution - dropoffComm5Pct);

      const verdict: ServiceUnitEconRow["verdict"] =
        netContribution < 0
          ? "loss"
          : netContributionPct >= 50
            ? "star"
            : netContributionPct >= 25
              ? "healthy"
              : "thin";

      return {
        serviceId: svc.id,
        name: svc.name,
        category: svc.category,
        price,
        materialCost,
        materialSource,
        laborAlloc,
        dropoffComm5Pct,
        grossMargin,
        grossMarginPct,
        netContribution,
        netContributionPct,
        netWithDropoff,
        verdict,
      };
    })
    .sort((a, b) => b.netContributionPct - a.netContributionPct || b.price - a.price);
}
