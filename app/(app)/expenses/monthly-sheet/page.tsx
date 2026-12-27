import { requireModuleView, requireProfile } from "@/lib/auth";
import { getSelectedBranchId } from "@/lib/branch";
import { tenantFilter } from "@/lib/tenant";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllExpensesData } from "@/app/actions/expenses";
import { fetchPartnerMonthlyReport } from "@/app/actions/partners";
import { fetchShopProfile } from "@/app/actions/shop-settings";
import { buildMonthlyDailyGrid } from "@/lib/monthly-pnl";
import { buildMonthlyTaxCalendar } from "@/lib/tax-calendar";
import { classifyExpenseCategory } from "@/lib/expense-categories";
import { canWrite } from "@/lib/permissions";
import { num } from "@/lib/db-rows";
import { MonthlySheetClient } from "./monthly-sheet-client";

export const dynamic = "force-dynamic";

function currentBangkokYm(): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
  }).format(new Date());
}

export default async function MonthlyPnlSheetPage({
  searchParams,
}: {
  searchParams: Promise<{ ym?: string }>;
}) {
  const profile = await requireProfile();
  requireModuleView(profile, "expenses");

  const params = await searchParams;
  const periodYm =
    params.ym && /^\d{4}-\d{2}$/.test(params.ym) ? params.ym : currentBangkokYm();
  const [yStr, mStr] = periodYm.split("-");
  const monthMY = `${mStr}/${yStr}`;
  const lastDay = new Date(Number(yStr), Number(mStr), 0).getDate();
  const dateFrom = `${periodYm}-01`;
  const dateTo = `${periodYm}-${String(lastDay).padStart(2, "0")}`;

  const tenantId = await tenantFilter(profile);
  const branchId = await getSelectedBranchId(profile);
  const admin = createAdminClient();

  let salesQ = admin
    .from("sc_sales")
    .select(
      "date, size_s, size_m, size_l, size_xl, transfer_amount, cash_amount, total_revenue, grand_total, discount"
    )
    .gte("date", dateFrom)
    .lte("date", dateTo)
    .order("date", { ascending: true });
  if (tenantId) salesQ = salesQ.eq("tenant_id", tenantId);

  let whtQ = admin
    .from("sc_wht_certificates")
    .select("form_type, direction, tax_amount, condition_code, income_type_label")
    .gte("payment_date", dateFrom)
    .lte("payment_date", dateTo);
  if (tenantId) whtQ = whtQ.eq("tenant_id", tenantId);

  let staffStatsQ = admin
    .from("sc_staff_daily_stats")
    .select("employee_name, attendance_status, ot_hours, pairs_handled")
    .gte("stat_date", dateFrom)
    .lte("stat_date", dateTo);
  if (tenantId) staffStatsQ = staffStatsQ.eq("tenant_id", tenantId);

  const branchQ = branchId
    ? admin.from("branches").select("name").eq("id", branchId).maybeSingle()
    : Promise.resolve({ data: null });

  const [expensesData, partnerReport, shopProfile, salesRes, whtRes, staffStatsRes, branchRes] =
    await Promise.all([
      fetchAllExpensesData(monthMY),
      fetchPartnerMonthlyReport(periodYm),
      fetchShopProfile(),
      salesQ,
      whtQ,
      staffStatsQ,
      branchQ,
    ]);

  const dailyGrid = buildMonthlyDailyGrid(periodYm, salesRes.data ?? []);

  // แยกหมวดรายจ่ายดำเนินการ ออกจาก "ส่วนแบ่งกำไรหุ้นส่วน"
  const operatingOpexItems = expensesData.opexList.filter(
    (item) => classifyExpenseCategory(item.category, item.name) !== "partner_share"
  );
  const partnerShareItems = expensesData.opexList.filter(
    (item) => classifyExpenseCategory(item.category, item.name) === "partner_share"
  );

  let whtPnd3 = 0;
  let whtPnd53 = 0;
  for (const w of whtRes.data ?? []) {
    if (w.direction !== "payable") continue;
    const tax = num(w.tax_amount);
    if (w.form_type === "PND3") whtPnd3 += tax;
    else if (w.form_type === "PND53") whtPnd53 += tax;
  }

  const taxCalendar = buildMonthlyTaxCalendar({
    periodYm,
    pnd3Amount: whtPnd3,
    pnd53Amount: whtPnd53,
    payslips: expensesData.payslips,
  });

  const rosterMap = new Map<
    string,
    { employeeName: string; absentDays: number; leaveDays: number; lateDays: number; otHours: number; pairs: number }
  >();
  for (const s of staffStatsRes.data ?? []) {
    const name = String(s.employee_name ?? "").trim();
    if (!name) continue;
    const cur = rosterMap.get(name) ?? {
      employeeName: name,
      absentDays: 0,
      leaveDays: 0,
      lateDays: 0,
      otHours: 0,
      pairs: 0,
    };
    if (s.attendance_status === "absent") cur.absentDays += 1;
    else if (s.attendance_status === "leave") cur.leaveDays += 1;
    else if (s.attendance_status === "late") cur.lateDays += 1;
    cur.otHours += num(s.ot_hours);
    cur.pairs += num(s.pairs_handled);
    rosterMap.set(name, cur);
  }

  return (
    <MonthlySheetClient
      periodYm={periodYm}
      monthMY={monthMY}
      branchName={branchRes.data?.name ?? shopProfile.name}
      shopName={shopProfile.name}
      daily={dailyGrid}
      operatingOpexItems={operatingOpexItems}
      partnerShareItems={partnerShareItems}
      totalPartnerShare={expensesData.totalPartnerShare}
      totalOpexExcludingPartner={Math.max(
        0,
        Math.round((expensesData.totalOpex - expensesData.totalPartnerShare) * 100) / 100
      )}
      payslips={expensesData.payslips}
      totalPayroll={expensesData.totalPayroll}
      rentals={expensesData.rentals}
      totalRentalIncome={expensesData.totalRentalIncome}
      stockCheck={expensesData.stockCheck}
      partnerReport={partnerReport}
      whtSummary={{
        pnd3: Math.round(whtPnd3 * 100) / 100,
        pnd53: Math.round(whtPnd53 * 100) / 100,
        total: Math.round((whtPnd3 + whtPnd53) * 100) / 100,
      }}
      taxCalendar={taxCalendar}
      rosterAttendance={Array.from(rosterMap.values())}
      canWriteExpenses={canWrite(profile.role, "expenses", profile.module_permissions)}
    />
  );
}
