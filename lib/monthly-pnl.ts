export type DailySaleRowInput = {
  date: string;
  size_s: number | null;
  size_m: number | null;
  size_l: number | null;
  size_xl: number | null;
  transfer_amount: number | null;
  cash_amount: number | null;
  total_revenue: number | null;
  grand_total: number | null;
  discount: number | null;
};

export type MonthlyDailyRow = {
  day: number;
  date: string;
  sizeS: number;
  sizeM: number;
  sizeL: number;
  sizeXl: number;
  totalPairs: number;
  transferAmount: number;
  cashAmount: number;
  netRevenue: number;
};

export type MonthlyDailyTotals = {
  sizeS: number;
  sizeM: number;
  sizeL: number;
  sizeXl: number;
  totalPairs: number;
  transferAmount: number;
  cashAmount: number;
  netRevenue: number;
  activeDays: number;
  avgPerPair: number;
  transferPct: number;
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * สร้างตารางรายวันครบ 1..lastDay ของเดือน (YYYY-MM) จากแถว sc_sales
 * ใช้รูปแบบเดียวกับชีตรายรับรายวันของร้าน (S/M/L/XL, โอน, เงินสด, รายรับสุทธิ)
 */
export function buildMonthlyDailyGrid(
  periodYm: string,
  salesRows: readonly DailySaleRowInput[]
): { days: MonthlyDailyRow[]; totals: MonthlyDailyTotals } {
  const [yStr, mStr] = periodYm.split("-");
  const year = Number(yStr) || new Date().getFullYear();
  const month = Number(mStr) || new Date().getMonth() + 1;
  const lastDay = new Date(year, month, 0).getDate();

  const map = new Map<number, MonthlyDailyRow>();
  for (let d = 1; d <= lastDay; d++) {
    const date = `${year}-${String(month).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    map.set(d, {
      day: d,
      date,
      sizeS: 0,
      sizeM: 0,
      sizeL: 0,
      sizeXl: 0,
      totalPairs: 0,
      transferAmount: 0,
      cashAmount: 0,
      netRevenue: 0,
    });
  }

  for (const r of salesRows) {
    if (!r.date || !r.date.startsWith(periodYm)) continue;
    const day = Number(r.date.slice(8, 10));
    const slot = map.get(day);
    if (!slot) continue;

    const s = Number(r.size_s || 0);
    const m = Number(r.size_m || 0);
    const l = Number(r.size_l || 0);
    const xl = Number(r.size_xl || 0);
    const transfer = Number(r.transfer_amount || 0);
    const cash = Number(r.cash_amount || 0);
    const net =
      r.grand_total !== null && r.grand_total !== undefined
        ? Number(r.grand_total)
        : Math.max(0, Number(r.total_revenue || 0) - Number(r.discount || 0));

    slot.sizeS += s;
    slot.sizeM += m;
    slot.sizeL += l;
    slot.sizeXl += xl;
    slot.totalPairs += s + m + l + xl;
    slot.transferAmount = round2(slot.transferAmount + transfer);
    slot.cashAmount = round2(slot.cashAmount + cash);
    slot.netRevenue = round2(slot.netRevenue + net);
  }

  const days = Array.from(map.values());
  const sizeS = days.reduce((a, b) => a + b.sizeS, 0);
  const sizeM = days.reduce((a, b) => a + b.sizeM, 0);
  const sizeL = days.reduce((a, b) => a + b.sizeL, 0);
  const sizeXl = days.reduce((a, b) => a + b.sizeXl, 0);
  const totalPairs = days.reduce((a, b) => a + b.totalPairs, 0);
  const transferAmount = round2(days.reduce((a, b) => a + b.transferAmount, 0));
  const cashAmount = round2(days.reduce((a, b) => a + b.cashAmount, 0));
  const netRevenue = round2(days.reduce((a, b) => a + b.netRevenue, 0));
  const activeDays = days.filter((d) => d.netRevenue > 0 || d.totalPairs > 0).length;
  const avgPerPair = totalPairs > 0 ? round2(netRevenue / totalPairs) : 0;
  const transferPct = netRevenue > 0 ? round2((transferAmount / netRevenue) * 100) : 0;

  return {
    days,
    totals: {
      sizeS,
      sizeM,
      sizeL,
      sizeXl,
      totalPairs,
      transferAmount,
      cashAmount,
      netRevenue,
      activeDays,
      avgPerPair,
      transferPct,
    },
  };
}

export function computeMonthlyWaterfall(input: {
  serviceRevenue: number;
  rentalIncome: number;
  operatingOpex: number; // ค่าใช้จ่ายดำเนินการ (ไม่รวมส่วนแบ่งหุ้นส่วน)
  payrollTotal: number;
  partnerDistribution: number;
}): {
  totalIncome: number;
  totalOperatingExpense: number;
  operatingProfit: number;
  operatingMarginPct: number;
  retainedProfit: number;
} {
  const totalIncome = round2(input.serviceRevenue + input.rentalIncome);
  const totalOperatingExpense = round2(input.operatingOpex + input.payrollTotal);
  const operatingProfit = round2(totalIncome - totalOperatingExpense);
  const operatingMarginPct =
    totalIncome > 0 ? round2((operatingProfit / totalIncome) * 100) : 0;
  const retainedProfit = round2(operatingProfit - input.partnerDistribution);

  return {
    totalIncome,
    totalOperatingExpense,
    operatingProfit,
    operatingMarginPct,
    retainedProfit,
  };
}
