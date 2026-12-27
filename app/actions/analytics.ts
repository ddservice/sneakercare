"use server";

import { requireProfile, requireModuleView } from "@/lib/auth";
import { withId, text } from "@/lib/db-rows";
import { createAdminClient } from "@/lib/supabase/admin";
import { tenantFilter } from "@/lib/tenant";

export type MonthlySummary = {
  month: string; // YYYY-MM
  label: string; // เช่น สิงหาคม 2026
  revenue: number;
  cashAmount: number;
  transferAmount: number;
  discount: number;
  daysCount: number;
  totalShoes: number;
  sizeS: number;
  sizeM: number;
  sizeL: number;
  sizeXL: number;
};

export type DailySaleRecord = {
  id: number;
  date: string;
  totalRevenue: number;
  cashAmount: number;
  transferAmount: number;
  discount: number;
  grandTotal: number;
  sizeS: number;
  sizeM: number;
  sizeL: number;
  sizeXL: number;
  totalShoes: number;
  recordedBy: string;
  extraItems: string;
};

export type InventoryItemSummary = {
  id: string;
  name: string;
  category: string;
  baseUnit: string;
  currentQty: number;
  minStock: number;
  unitCost: number;
  totalValuation: number;
  status: "NORMAL" | "LOW_STOCK" | "OUT_OF_STOCK";
};

export type PeakBucket = {
  key: string;
  label: string;
  count: number;
  revenue: number;
};

export type AnalyticsDashboardData = {
  selectedMonth: string;
  monthsList: Array<{ value: string; label: string; totalRevenue: number }>;
  summary: {
    totalRevenue: number;
    totalCash: number;
    totalTransfer: number;
    totalDiscount: number;
    totalShoes: number;
    totalDays: number;
    dailyAvgRevenue: number;
    avgPerShoe: number;
    sizeS: number;
    sizeM: number;
    sizeL: number;
    sizeXL: number;
  };
  monthlyTrends: MonthlySummary[];
  dailyRecords: DailySaleRecord[];
  peakByDow: PeakBucket[];
  peakByHour: PeakBucket[];
  crmSummary: {
    totalCustomers: number;
    repeatCustomers: number;
    vipCustomers: number;
    foreignCustomers: number;
    b2bOrdersRevenue: number;
  };
  inventory: {
    items: InventoryItemSummary[];
    totalItemsCount: number;
    lowStockCount: number;
    totalStockValuation: number;
  };
};

const THAI_MONTHS: Record<string, string> = {
  "01": "มกราคม",
  "02": "กุมภาพันธ์",
  "03": "มีนาคม",
  "04": "เมษายน",
  "05": "พฤษภาคม",
  "06": "มิถุนายน",
  "07": "กรกฎาคม",
  "08": "สิงหาคม",
  "09": "กันยายน",
  "10": "ตุลาคม",
  "11": "พฤศจิกายน",
  "12": "ธันวาคม",
};

function formatMonthLabel(yyyyMm: string): string {
  const [year, month] = yyyyMm.split("-");
  const thYear = Number(year) + 543;
  const thMonth = THAI_MONTHS[month] || month;
  return `${thMonth} ${thYear} (${yyyyMm})`;
}

export async function fetchAnalyticsData(targetMonth: string = "all"): Promise<AnalyticsDashboardData> {
  const profile = await requireProfile();
  requireModuleView(profile, "statistics");
  const supabase = createAdminClient();
  // ⚠️ ใช้ createAdminClient() (service_role) — bypass RLS ของ migration 0031 ทั้งหมด ต้องกรอง
  // tenant_id เองตรงนี้เสมอ ไม่งั้นสถิติของ tenant นี้จะรวมยอดขาย/สต๊อกของ tenant อื่นปนเข้ามา
  const tenantId = await tenantFilter(profile);

  // 1. Fetch sales from sc_sales — only needed columns, with date range limit
  // "all" mode: rolling 13-month window (12 months history + current month)
  // Specific month: filter exact month range only
  const NEEDED_COLS = "id, date, size_s, size_m, size_l, size_xl, cash_amount, transfer_amount, discount, grand_total, total_revenue, recorded_by, extra_items";

  let salesQuery = supabase.from("sc_sales")
    .select(NEEDED_COLS)
    .order("date", { ascending: false });
  if (tenantId) salesQuery = salesQuery.eq("tenant_id", tenantId);

  if (targetMonth !== "all") {
    // Specific month: e.g. "2026-08" → filter 2026-08-01 to 2026-08-31
    const [yr, mo] = targetMonth.split("-").map(Number);
    const monthStart = `${targetMonth}-01`;
    const lastDay = new Date(yr, mo, 0).getDate();
    const monthEnd = `${targetMonth}-${String(lastDay).padStart(2, "0")}`;
    salesQuery = salesQuery.gte("date", monthStart).lte("date", monthEnd);
  } else {
    // "all" mode: last 13 months to avoid unbounded scans
    const cutoff = new Date();
    cutoff.setMonth(cutoff.getMonth() - 12);
    cutoff.setDate(1);
    salesQuery = salesQuery.gte("date", cutoff.toISOString().slice(0, 10));
  }

  const { data: salesRows } = await salesQuery;


  // 2. Fetch inventory items and stock
  let itemsQuery = supabase.from("items").select("id, name, category, base_unit");
  // ⚠️ (แก้บั๊ก 2026-09-07) เดิม select "min_stock, unit_cost" ซึ่งไม่มีอยู่จริงในตาราง
  // (ของจริงคือ min_stock_level / avg_unit_cost) ⇒ query ทั้งชุด error แล้วสถิติคลังสินค้า
  // ว่างเปล่ามาตลอด — ไม่มีใครเห็นเพราะโค้ดไม่ได้เช็ค error ที่คืนมา
  let stockQuery = supabase.from("item_stock").select("item_id, current_qty, min_stock_level, avg_unit_cost");
  if (tenantId) {
    itemsQuery = itemsQuery.eq("tenant_id", tenantId);
    stockQuery = stockQuery.eq("tenant_id", tenantId);
  }
  const [itemsRes, stockRes, customersRes, ordersRes] = await Promise.all([
    itemsQuery,
    stockQuery,
    tenantId
      ? supabase
          .from("customers")
          .select("id, legacy_visits, preferred_lang")
          .eq("tenant_id", tenantId)
          .limit(3000)
      : supabase.from("customers").select("id, legacy_visits, preferred_lang").limit(3000),
    tenantId
      ? supabase
          .from("service_orders")
          .select("received_at, net_amount, status, dropoff_partner_id")
          .eq("tenant_id", tenantId)
          .neq("status", "cancelled")
          .limit(3000)
      : supabase
          .from("service_orders")
          .select("received_at, net_amount, status, dropoff_partner_id")
          .neq("status", "cancelled")
          .limit(3000),
  ]);

  const stockMap: Record<string, { currentQty: number; minStock: number; unitCost: number }> = {};
  (stockRes.data || []).forEach((st) => {
    if (!st.item_id) return; // view alias คืน nullable — แถวไม่มี item_id ใช้เป็น key ไม่ได้
    stockMap[st.item_id] = {
      currentQty: Number(st.current_qty || 0),
      minStock: Number(st.min_stock_level || 0),
      unitCost: Number(st.avg_unit_cost || 0),
    };
  });

  const inventoryItems: InventoryItemSummary[] = withId(itemsRes.data).map((it) => {
    const st = stockMap[it.id] || { currentQty: 0, minStock: 0, unitCost: 0 };
    const currentQty = st.currentQty;
    const minStock = st.minStock;
    const unitCost = st.unitCost;
    let status: "NORMAL" | "LOW_STOCK" | "OUT_OF_STOCK" = "NORMAL";
    if (currentQty <= 0) {
      status = "OUT_OF_STOCK";
    } else if (currentQty <= minStock) {
      status = "LOW_STOCK";
    }

    return {
      id: it.id,
      name: text(it.name),
      category: it.category ?? "ทั่วไป",
      baseUnit: it.base_unit || "ชิ้น",
      currentQty,
      minStock,
      unitCost,
      totalValuation: currentQty * unitCost,
      status,
    };
  });

  const lowStockCount = inventoryItems.filter((i) => i.status !== "NORMAL").length;
  const totalStockValuation = inventoryItems.reduce((sum, i) => sum + i.totalValuation, 0);

  // Group sales by month
  const monthlyGroups: Record<string, DailySaleRecord[]> = {};

  (salesRows || []).forEach((row) => {
    const dateStr = row.date; // YYYY-MM-DD
    const monthKey = dateStr.slice(0, 7); // YYYY-MM
    const sizeS = Number(row.size_s || 0);
    const sizeM = Number(row.size_m || 0);
    const sizeL = Number(row.size_l || 0);
    const sizeXL = Number(row.size_xl || 0);
    const totalShoes = sizeS + sizeM + sizeL + sizeXL;

    const record: DailySaleRecord = {
      id: row.id,
      date: dateStr,
      totalRevenue: Number(row.total_revenue || row.grand_total || 0),
      cashAmount: Number(row.cash_amount || 0),
      transferAmount: Number(row.transfer_amount || 0),
      discount: Number(row.discount || 0),
      grandTotal: Number(row.grand_total || 0),
      sizeS,
      sizeM,
      sizeL,
      sizeXL,
      totalShoes,
      recordedBy: row.recorded_by || "-",
      extraItems: row.extra_items || "",
    };

    if (!monthlyGroups[monthKey]) {
      monthlyGroups[monthKey] = [];
    }
    monthlyGroups[monthKey].push(record);
  });

  const monthlyTrends: MonthlySummary[] = Object.keys(monthlyGroups)
    .sort((a, b) => b.localeCompare(a))
    .map((monthKey) => {
      const records = monthlyGroups[monthKey];
      const revenue = records.reduce((sum, r) => sum + r.grandTotal, 0);
      const cashAmount = records.reduce((sum, r) => sum + r.cashAmount, 0);
      const transferAmount = records.reduce((sum, r) => sum + r.transferAmount, 0);
      const discount = records.reduce((sum, r) => sum + r.discount, 0);
      const sizeS = records.reduce((sum, r) => sum + r.sizeS, 0);
      const sizeM = records.reduce((sum, r) => sum + r.sizeM, 0);
      const sizeL = records.reduce((sum, r) => sum + r.sizeL, 0);
      const sizeXL = records.reduce((sum, r) => sum + r.sizeXL, 0);
      const totalShoes = sizeS + sizeM + sizeL + sizeXL;

      return {
        month: monthKey,
        label: formatMonthLabel(monthKey),
        revenue,
        cashAmount,
        transferAmount,
        discount,
        daysCount: records.length,
        totalShoes,
        sizeS,
        sizeM,
        sizeL,
        sizeXL,
      };
    });

  const monthsList = [
    {
      value: "all",
      label: "📊 ดูข้อมูลสะสมทั้งหมด (All Time)",
      totalRevenue: (salesRows || []).reduce((s, r) => s + Number(r.grand_total || 0), 0),
    },
    ...monthlyTrends.map((m) => ({
      value: m.month,
      label: m.label,
      totalRevenue: m.revenue,
    })),
  ];

  // Filter records based on targetMonth
  let filteredRecords: DailySaleRecord[] = [];
  if (targetMonth === "all" || !monthlyGroups[targetMonth]) {
    filteredRecords = Object.values(monthlyGroups).flat().sort((a, b) => b.date.localeCompare(a.date));
  } else {
    filteredRecords = monthlyGroups[targetMonth].sort((a, b) => b.date.localeCompare(a.date));
  }

  const totalRevenue = filteredRecords.reduce((sum, r) => sum + r.grandTotal, 0);
  const totalCash = filteredRecords.reduce((sum, r) => sum + r.cashAmount, 0);
  const totalTransfer = filteredRecords.reduce((sum, r) => sum + r.transferAmount, 0);
  const totalDiscount = filteredRecords.reduce((sum, r) => sum + r.discount, 0);
  const sizeS = filteredRecords.reduce((sum, r) => sum + r.sizeS, 0);
  const sizeM = filteredRecords.reduce((sum, r) => sum + r.sizeM, 0);
  const sizeL = filteredRecords.reduce((sum, r) => sum + r.sizeL, 0);
  const sizeXL = filteredRecords.reduce((sum, r) => sum + r.sizeXL, 0);
  const totalShoes = sizeS + sizeM + sizeL + sizeXL;
  const totalDays = filteredRecords.length;
  const dailyAvgRevenue = totalDays > 0 ? totalRevenue / totalDays : 0;
  const avgPerShoe = totalShoes > 0 ? totalRevenue / totalShoes : 0;

  // Peak Day of Week from dailyRecords (14-mo history ready immediately)
  const DOW_LABELS = ["อาทิตย์", "จันทร์", "อังคาร", "พุธ", "พฤหัสฯ", "ศุกร์", "เสาร์"];
  const dowAcc = Array.from({ length: 7 }, (_, i) => ({
    key: String(i),
    label: DOW_LABELS[i],
    count: 0,
    revenue: 0,
  }));
  for (const r of filteredRecords) {
    const d = new Date(`${r.date}T00:00:00Z`);
    if (!Number.isNaN(d.getTime())) {
      const idx = d.getUTCDay();
      dowAcc[idx].count += 1;
      dowAcc[idx].revenue += r.totalRevenue;
    }
  }
  const peakByDow: PeakBucket[] = [1, 2, 3, 4, 5, 6, 0].map((i) => ({
    key: dowAcc[i].key,
    label: dowAcc[i].label,
    count: dowAcc[i].count,
    revenue: Math.round(dowAcc[i].revenue * 100) / 100,
  }));

  // Peak Hour from service_orders (Asia/Bangkok)
  const hourMap = new Map<number, { count: number; revenue: number }>();
  let b2bOrdersRevenue = 0;
  for (const ord of ordersRes.data ?? []) {
    const net = Number(ord.net_amount ?? 0);
    if (ord.dropoff_partner_id) b2bOrdersRevenue += net;
    if (!ord.received_at) continue;
    const dt = new Date(ord.received_at);
    if (Number.isNaN(dt.getTime())) continue;
    const bkkHour = (dt.getUTCHours() + 7) % 24;
    const cur = hourMap.get(bkkHour) ?? { count: 0, revenue: 0 };
    cur.count += 1;
    cur.revenue += net;
    hourMap.set(bkkHour, cur);
  }
  const peakByHour: PeakBucket[] = Array.from({ length: 13 }, (_, idx) => {
    const h = 9 + idx; // 09:00 - 21:00
    const cur = hourMap.get(h) ?? { count: 0, revenue: 0 };
    return {
      key: String(h).padStart(2, "0"),
      label: `${String(h).padStart(2, "0")}:00`,
      count: cur.count,
      revenue: Math.round(cur.revenue * 100) / 100,
    };
  });

  // CRM Summary
  let repeatCustomers = 0;
  let vipCustomers = 0;
  let foreignCustomers = 0;
  const custList = (customersRes.data ?? []) as Array<{
    id: string;
    legacy_visits?: number | null;
    preferred_lang?: string | null;
  }>;
  for (const c of custList) {
    const v = Number(c.legacy_visits ?? 0);
    if (v >= 2) repeatCustomers += 1;
    if (v >= 5) vipCustomers += 1;
    if (c.preferred_lang === "en") foreignCustomers += 1;
  }

  return {
    selectedMonth: targetMonth,
    monthsList,
    summary: {
      totalRevenue,
      totalCash,
      totalTransfer,
      totalDiscount,
      totalShoes,
      totalDays,
      dailyAvgRevenue,
      avgPerShoe,
      sizeS,
      sizeM,
      sizeL,
      sizeXL,
    },
    monthlyTrends,
    dailyRecords: filteredRecords,
    peakByDow,
    peakByHour,
    crmSummary: {
      totalCustomers: custList.length,
      repeatCustomers,
      vipCustomers,
      foreignCustomers,
      b2bOrdersRevenue: Math.round(b2bOrdersRevenue * 100) / 100,
    },
    inventory: {
      items: inventoryItems,
      totalItemsCount: inventoryItems.length,
      lowStockCount,
      totalStockValuation,
    },
  };
}
