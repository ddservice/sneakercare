import { requireModuleView, requireProfile } from "@/lib/auth";
import { getSelectedBranchId } from "@/lib/branch";
import { tenantFilter } from "@/lib/tenant";
import { createAdminClient } from "@/lib/supabase/admin";
import { fetchAllExpensesData } from "@/app/actions/expenses";
import { fetchPartnerMonthlyReport } from "@/app/actions/partners";
import { fetchShopProfile } from "@/app/actions/shop-settings";
import { buildMonthlyDailyGrid } from "@/lib/monthly-pnl";
import { classifyExpenseCategory } from "@/lib/expense-categories";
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

  const branchQ = branchId
    ? admin.from("branches").select("name").eq("id", branchId).maybeSingle()
    : Promise.resolve({ data: null });

  const [expensesData, partnerReport, shopProfile, salesRes, whtRes, branchRes] =
    await Promise.all([
      fetchAllExpensesData(monthMY),
      fetchPartnerMonthlyReport(periodYm),
      fetchShopProfile(),
      salesQ,
      whtQ,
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
    />
  );
}
