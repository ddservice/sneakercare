"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  ArrowLeft,
  Building2,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Download,
  Handshake,
  Landmark,
  Printer,
  Receipt,
  Send,
  Users,
  Zap,
} from "lucide-react";
import type {
  RealExpenseRecord,
  RentalRecord,
  StaffPayslip,
} from "@/app/actions/expenses";
import {
  recordExpressCommissionExpense,
  type PartnerMonthlyReportPayload,
} from "@/app/actions/partners";
import type { TaxFilingCalendarSummary } from "@/lib/tax-calendar";
import {
  computeMonthlyWaterfall,
  type MonthlyDailyRow,
  type MonthlyDailyTotals,
} from "@/lib/monthly-pnl";
import { PageHeader } from "@/components/page-header";
import { Button } from "@/components/ui/button";

const THAI_MONTHS = [
  "มกราคม",
  "กุมภาพันธ์",
  "มีนาคม",
  "เมษายน",
  "พฤษภาคม",
  "มิถุนายน",
  "กรกฎาคม",
  "สิงหาคม",
  "กันยายน",
  "ตุลาคม",
  "พฤศจิกายน",
  "ธันวาคม",
];

function formatYmThai(ym: string): string {
  const [y, m] = ym.split("-").map(Number);
  if (!y || !m) return ym;
  return `${THAI_MONTHS[m - 1]} ${y + 543}`;
}

function shiftYm(ym: string, delta: number): string {
  const [y, m] = ym.split("-").map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

function money(n: number): string {
  return `฿${n.toLocaleString("th-TH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

function numFmt(n: number): string {
  return n.toLocaleString("th-TH", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export function MonthlySheetClient({
  periodYm,
  monthMY,
  branchName,
  shopName,
  daily,
  operatingOpexItems,
  partnerShareItems,
  totalPartnerShare,
  totalOpexExcludingPartner,
  payslips,
  totalPayroll,
  rentals,
  totalRentalIncome,
  stockCheck,
  partnerReport,
  whtSummary,
  taxCalendar,
  rosterAttendance = [],
  canWriteExpenses = false,
}: {
  periodYm: string;
  monthMY: string;
  branchName: string;
  shopName: string;
  daily: { days: MonthlyDailyRow[]; totals: MonthlyDailyTotals };
  operatingOpexItems: RealExpenseRecord[];
  partnerShareItems: RealExpenseRecord[];
  totalPartnerShare: number;
  totalOpexExcludingPartner: number;
  payslips: StaffPayslip[];
  totalPayroll: number;
  rentals: RentalRecord[];
  totalRentalIncome: number;
  stockCheck: { month: string; stockPurchases: number; supplyExpenses: number } | null;
  partnerReport: PartnerMonthlyReportPayload;
  whtSummary: { pnd3: number; pnd53: number; total: number };
  taxCalendar: TaxFilingCalendarSummary;
  rosterAttendance?: Array<{
    employeeName: string;
    absentDays: number;
    leaveDays: number;
    lateDays: number;
    otHours: number;
    pairs: number;
  }>;
  canWriteExpenses?: boolean;
}) {
  const router = useRouter();
  const [onlyActiveDays, setOnlyActiveDays] = useState(false);
  const [isExpressPending, startExpressTransition] = useTransition();

  function handlePostExpressCommission() {
    if (partnerReport.express.totalCommission <= 0) return;
    if (
      !confirm(
        `ส่งค่าคอมซักด่วน (${partnerReport.express.totalQty} คู่ = ${money(partnerReport.express.totalCommission)}) ลงเป็นรายจ่ายประจำเดือน ${formatYmThai(periodYm)} ใช่หรือไม่?`
      )
    ) {
      return;
    }
    startExpressTransition(async () => {
      const res = await recordExpressCommissionExpense({
        periodYm,
        totalQty: partnerReport.express.totalQty,
        totalCommission: partnerReport.express.totalCommission,
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success("บันทึกค่าคอมซักด่วนลงหน้ารายจ่ายเรียบร้อยแล้ว");
      router.refresh();
    });
  }

  const monthOptions = useMemo(() => {
    const now = new Date();
    const list: { ym: string; label: string }[] = [];
    for (let i = 0; i < 24; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      list.push({ ym, label: formatYmThai(ym) });
    }
    return list;
  }, []);

  const waterfall = useMemo(
    () =>
      computeMonthlyWaterfall({
        serviceRevenue: daily.totals.netRevenue,
        rentalIncome: totalRentalIncome,
        operatingOpex: totalOpexExcludingPartner,
        payrollTotal: totalPayroll,
        partnerDistribution: totalPartnerShare,
      }),
    [
      daily.totals.netRevenue,
      totalRentalIncome,
      totalOpexExcludingPartner,
      totalPayroll,
      totalPartnerShare,
    ]
  );

  const visibleDays = useMemo(
    () =>
      onlyActiveDays
        ? daily.days.filter((d) => d.netRevenue > 0 || d.totalPairs > 0)
        : daily.days,
    [daily.days, onlyActiveDays]
  );

  function goMonth(nextYm: string) {
    router.push(`/expenses/monthly-sheet?ym=${nextYm}`);
  }

  async function handleExportExcel() {
    try {
      const XLSX = await import("xlsx");
      const dailySheetRows = daily.days.map((d) => ({
        "วันที่": d.day,
        "S": d.sizeS || "",
        "M": d.sizeM || "",
        "L": d.sizeL || "",
        "XL": d.sizeXl || "",
        "ยอดซัก (คู่)": d.totalPairs,
        "โอน (KSHOP)": d.transferAmount,
        "เงินสด": d.cashAmount,
        "รายรับสุทธิ (บาท)": d.netRevenue,
      }));
      dailySheetRows.push({
        "วันที่": 0,
        "S": daily.totals.sizeS,
        "M": daily.totals.sizeM,
        "L": daily.totals.sizeL,
        "XL": daily.totals.sizeXl,
        "ยอดซัก (คู่)": daily.totals.totalPairs,
        "โอน (KSHOP)": daily.totals.transferAmount,
        "เงินสด": daily.totals.cashAmount,
        "รายรับสุทธิ (บาท)": daily.totals.netRevenue,
      });

      const pnlRows: Array<{ หมวด: string; รายการ: string; จำนวนเงิน: number }> = [
        { หมวด: "รายได้", รายการ: "รายได้งานซัก / บริการ", จำนวนเงิน: daily.totals.netRevenue },
        { หมวด: "รายได้", รายการ: "รายรับค่าเช่าห้องพัก", จำนวนเงิน: totalRentalIncome },
        { หมวด: "รายได้", รายการ: "รวมรายได้ทั้งหมด", จำนวนเงิน: waterfall.totalIncome },
        ...operatingOpexItems.map((e) => ({
          หมวด: `ค่าใช้จ่ายดำเนินการ (${e.category})`,
          รายการ: e.name,
          จำนวนเงิน: e.amount,
        })),
        ...payslips.map((p) => ({
          หมวด: "ค่าแรงพนักงาน",
          รายการ: `${p.employeeName}${p.nickname ? ` (${p.nickname})` : ""}`,
          จำนวนเงิน: p.netPay,
        })),
        { หมวด: "สรุปผล", รายการ: "รวมค่าใช้จ่ายดำเนินงาน", จำนวนเงิน: waterfall.totalOperatingExpense },
        { หมวด: "สรุปผล", รายการ: "กำไรจากการดำเนินงาน (Operating Profit)", จำนวนเงิน: waterfall.operatingProfit },
        { หมวด: "หุ้นส่วน", รายการ: "ส่วนแบ่งกำไร / คืนทุนหุ้นส่วน", จำนวนเงิน: totalPartnerShare },
        { หมวด: "สรุปผล", รายการ: "กำไรคงเหลือสุทธิเข้าบริษัท", จำนวนเงิน: waterfall.retainedProfit },
        { หมวด: "ข้อมูลเสริม", รายการ: `ค่าคอมจุดฝากรับ (Drop-off) งวด ${monthMY}`, จำนวนเงิน: partnerReport.totalCommissionDue },
        { หมวด: "ข้อมูลเสริม", รายการ: `งานซักด่วน (${partnerReport.express.totalQty} คู่)`, จำนวนเงิน: partnerReport.express.totalCommission },
        { หมวด: "ภาษี", รายการ: "ภาษีหัก ณ ที่จ่าย ภ.ง.ด.3 + ภ.ง.ด.53", จำนวนเงิน: whtSummary.total },
      ];

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(dailySheetRows), "รายรับรายวัน");
      XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pnlRows), "สรุปรายเดือน");
      XLSX.writeFile(wb, `monthly-pnl-${periodYm}.xlsx`);
      toast.success("ส่งออก Excel สรุปรายเดือนเรียบร้อย");
    } catch {
      toast.error("ส่งออก Excel ไม่สำเร็จ");
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        className="print:hidden"
        title="สรุปรายรับ-รายจ่ายประจำเดือน (แผ่นเดียว)"
        description={`${branchName} · ดึงข้อมูลอัตโนมัติจาก POS ค่าใช้จ่าย เงินเดือน จุดฝากรับ และภาษี โดยไม่ต้องคีย์ซ้ำ`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Link
              href="/expenses"
              className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-medium text-foreground hover:bg-muted"
            >
              <ArrowLeft className="h-3.5 w-3.5" />
              หน้าค่าใช้จ่าย
            </Link>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => window.print()}
              className="h-9 gap-1.5 text-xs"
            >
              <Printer className="h-3.5 w-3.5" />
              พิมพ์ A4
            </Button>
            <Button
              type="button"
              size="sm"
              onClick={handleExportExcel}
              className="h-9 gap-1.5 bg-[#14532D] text-xs text-white hover:bg-[#14532D]/90 dark:bg-emerald-600 dark:hover:bg-emerald-500"
            >
              <Download className="h-3.5 w-3.5" />
              ส่งออก Excel
            </Button>
          </div>
        }
      />

      {/* Print Header */}
      <div className="hidden border-b border-border pb-3 print:block">
        <h1 className="text-lg font-bold text-foreground">
          สรุปรายรับ-รายจ่ายประจำเดือน {formatYmThai(periodYm)}
        </h1>
        <p className="text-xs text-muted-foreground">
          {shopName} · สาขา {branchName}
        </p>
      </div>

      {/* Month Picker Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 print:hidden">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="เดือนก่อนหน้า"
            onClick={() => goMonth(shiftYm(periodYm, -1))}
            className="h-9 w-9"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <select
            aria-label="เลือกเดือน"
            value={periodYm}
            onChange={(e) => goMonth(e.target.value)}
            className="h-9 rounded-lg border border-input bg-background px-3 text-sm font-semibold text-foreground"
          >
            {!monthOptions.some((o) => o.ym === periodYm) && (
              <option value={periodYm}>{formatYmThai(periodYm)}</option>
            )}
            {monthOptions.map((o) => (
              <option key={o.ym} value={o.ym}>
                {o.label}
              </option>
            ))}
          </select>
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label="เดือนถัดไป"
            onClick={() => goMonth(shiftYm(periodYm, 1))}
            className="h-9 w-9"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>

        <label className="flex cursor-pointer items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={onlyActiveDays}
            onChange={(e) => setOnlyActiveDays(e.target.checked)}
            className="h-4 w-4 rounded accent-[#14532D]"
          />
          แสดงเฉพาะวันที่มีรายการ ({daily.totals.activeDays} วัน)
        </label>
      </div>

      {/* 5 Executive KPI Cards */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">รายได้รวมเดือนนี้</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
            {money(waterfall.totalIncome)}
          </p>
          <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
            {daily.totals.totalPairs.toLocaleString("th-TH")} คู่ · เฉลี่ย {money(daily.totals.avgPerPair)}/คู่
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">ค่าใช้จ่ายดำเนินงาน</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
            {money(waterfall.totalOperatingExpense)}
          </p>
          <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
            ดำเนินการ {money(totalOpexExcludingPartner)} · ค่าแรง {money(totalPayroll)}
          </p>
        </div>
        <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-4 dark:border-emerald-900/50 dark:bg-emerald-950/20">
          <p className="text-xs font-medium text-emerald-800 dark:text-emerald-300">
            กำไรจากการดำเนินงาน
          </p>
          <p
            className={`mt-1 text-xl font-bold tabular-nums ${
              waterfall.operatingProfit >= 0
                ? "text-[#14532D] dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {waterfall.operatingProfit >= 0 ? "+" : ""}
            {money(waterfall.operatingProfit)}
          </p>
          <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
            Margin {waterfall.operatingMarginPct.toFixed(1)}% (ก่อนปันผลหุ้นส่วน)
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">ส่วนแบ่ง / คืนทุนหุ้นส่วน</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
            {money(totalPartnerShare)}
          </p>
          <p className="mt-0.5 text-[11px] text-muted-foreground">
            แยกออกจากหมวดค่าแรงชัดเจน
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">กำไรคงเหลือเข้าบริษัท</p>
          <p
            className={`mt-1 text-xl font-bold tabular-nums ${
              waterfall.retainedProfit >= 0
                ? "text-[#14532D] dark:text-emerald-400"
                : "text-rose-600 dark:text-rose-400"
            }`}
          >
            {waterfall.retainedProfit >= 0 ? "+" : ""}
            {money(waterfall.retainedProfit)}
          </p>
          <p className="mt-0.5 text-[11px] tabular-nums text-muted-foreground">
            โอน {daily.totals.transferPct.toFixed(0)}% / เงินสด {(100 - daily.totals.transferPct).toFixed(0)}%
          </p>
        </div>
      </div>

      {/* Main 2-Column Accounting Sheet */}
      <div className="grid gap-5 xl:grid-cols-12">
        {/* Left: Daily Revenue Table (1..31) */}
        <div className="overflow-hidden rounded-xl border border-border bg-card xl:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-3">
            <h2 className="text-sm font-semibold text-foreground">
              1. ตารางรายรับรายวัน ({formatYmThai(periodYm)})
            </h2>
            <span className="text-xs tabular-nums text-muted-foreground">
              S {daily.totals.sizeS} · M {daily.totals.sizeM} · L {daily.totals.sizeL} · XL {daily.totals.sizeXl}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-right text-xs">
              <thead className="border-b border-border bg-muted/20 text-muted-foreground">
                <tr>
                  <th className="px-2.5 py-2 text-center font-medium">วัน</th>
                  <th className="px-2 py-2 font-medium">S</th>
                  <th className="px-2 py-2 font-medium">M</th>
                  <th className="px-2 py-2 font-medium">L</th>
                  <th className="px-2 py-2 font-medium">XL</th>
                  <th className="px-2.5 py-2 font-medium">รวมคู่</th>
                  <th className="px-2.5 py-2 font-medium">โอน (KSHOP)</th>
                  <th className="px-2.5 py-2 font-medium">เงินสด</th>
                  <th className="px-3 py-2 font-semibold text-foreground">รายรับสุทธิ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/70 tabular-nums">
                {visibleDays.length === 0 ? (
                  <tr>
                    <td colSpan={9} className="px-4 py-10 text-center text-muted-foreground">
                      ยังไม่มีรายการรายรับในงวด {formatYmThai(periodYm)}
                    </td>
                  </tr>
                ) : (
                  visibleDays.map((d) => {
                    const hasData = d.netRevenue > 0 || d.totalPairs > 0;
                    return (
                      <tr
                        key={d.date}
                        className={hasData ? "hover:bg-muted/20" : "text-muted-foreground/50"}
                      >
                        <td className="px-2.5 py-1.5 text-center font-medium">{d.day}</td>
                        <td className="px-2 py-1.5">{d.sizeS || ""}</td>
                        <td className="px-2 py-1.5">{d.sizeM || ""}</td>
                        <td className="px-2 py-1.5">{d.sizeL || ""}</td>
                        <td className="px-2 py-1.5">{d.sizeXl || ""}</td>
                        <td className="px-2.5 py-1.5 font-medium">{d.totalPairs || 0}</td>
                        <td className="px-2.5 py-1.5">
                          {d.transferAmount > 0 ? numFmt(d.transferAmount) : "-"}
                        </td>
                        <td className="px-2.5 py-1.5">
                          {d.cashAmount > 0 ? numFmt(d.cashAmount) : "-"}
                        </td>
                        <td className="px-3 py-1.5 font-semibold text-foreground">
                          {numFmt(d.netRevenue)}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
              <tfoot className="border-t-2 border-border bg-muted/40 font-semibold tabular-nums">
                <tr>
                  <td className="px-2.5 py-2.5 text-center">รวม</td>
                  <td className="px-2 py-2.5">{daily.totals.sizeS}</td>
                  <td className="px-2 py-2.5">{daily.totals.sizeM}</td>
                  <td className="px-2 py-2.5">{daily.totals.sizeL}</td>
                  <td className="px-2 py-2.5">{daily.totals.sizeXl}</td>
                  <td className="px-2.5 py-2.5">{daily.totals.totalPairs}</td>
                  <td className="px-2.5 py-2.5">{numFmt(daily.totals.transferAmount)}</td>
                  <td className="px-2.5 py-2.5">{numFmt(daily.totals.cashAmount)}</td>
                  <td className="px-3 py-2.5 text-[#14532D] dark:text-emerald-400">
                    {numFmt(daily.totals.netRevenue)}
                  </td>
                </tr>
              </tfoot>
            </table>
          </div>
        </div>

        {/* Right: Structured P&L Summary Blocks */}
        <div className="space-y-4 xl:col-span-5">
          {/* Block 2: Operating Expenses */}
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-2.5">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Receipt className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                2. ค่าใช้จ่ายดำเนินการ ({operatingOpexItems.length} รายการ)
              </h2>
              <span className="text-xs font-bold tabular-nums text-foreground">
                {money(totalOpexExcludingPartner)}
              </span>
            </div>
            <div className="divide-y divide-border/70 text-xs">
              {operatingOpexItems.length === 0 ? (
                <p className="px-4 py-4 text-center text-muted-foreground">
                  ยังไม่มีรายการค่าใช้จ่ายดำเนินการในงวดนี้
                </p>
              ) : (
                operatingOpexItems.map((item) => (
                  <div key={String(item.id)} className="flex items-center justify-between gap-2 px-4 py-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">{item.name}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {item.category} · {item.payMethod}
                      </p>
                    </div>
                    <span className="shrink-0 font-medium tabular-nums text-foreground">
                      {numFmt(item.amount)}
                    </span>
                  </div>
                ))
              )}
            </div>
            {stockCheck && stockCheck.stockPurchases > 0 && (
              <div className="border-t border-border bg-muted/20 px-4 py-2 text-[11px] text-muted-foreground">
                ยอดซื้อเข้าคลัง (`/stock-in`) งวดนี้:{" "}
                <strong className="tabular-nums text-foreground">
                  {money(stockCheck.stockPurchases)}
                </strong>{" "}
                (เทียบกับหมวดของใช้ในรายจ่าย {money(stockCheck.supplyExpenses)})
              </div>
            )}
          </div>

          {/* Block 3: Room Rental Income */}
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-2.5">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Building2 className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                3. รายรับค่าเช่าห้องพัก (แยกจากค่าเช่าร้าน)
              </h2>
              <span className="text-xs font-bold tabular-nums text-[#14532D] dark:text-emerald-400">
                +{money(totalRentalIncome)}
              </span>
            </div>
            <div className="divide-y divide-border/70 text-xs">
              {rentals.length === 0 ? (
                <p className="px-4 py-3 text-center text-muted-foreground">ไม่มีรายรับค่าเช่าห้องในงวดนี้</p>
              ) : (
                rentals.map((r) => (
                  <div key={r.id} className="flex items-center justify-between gap-2 px-4 py-2">
                    <span className="text-foreground">
                      {r.roomName} ({r.tenantName})
                    </span>
                    <span className="font-medium tabular-nums text-[#14532D] dark:text-emerald-400">
                      +{numFmt(r.totalIncome)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Block 4: Payroll (Excluding Partner Share) */}
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-2.5">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Users className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                4. ค่าแรงพนักงาน ({payslips.length} ท่าน)
              </h2>
              <span className="text-xs font-bold tabular-nums text-foreground">
                {money(totalPayroll)}
              </span>
            </div>
            <div className="divide-y divide-border/70 text-xs">
              {payslips.length === 0 ? (
                <p className="px-4 py-3 text-center text-muted-foreground">ยังไม่มีข้อมูลเงินเดือนในงวดนี้</p>
              ) : (
                payslips.map((p) => (
                  <div key={p.employeeName} className="flex items-center justify-between gap-2 px-4 py-2">
                    <div className="min-w-0">
                      <p className="truncate font-medium text-foreground">
                        {p.nickname || p.employeeName}
                      </p>
                      <p className="text-[11px] tabular-nums text-muted-foreground">
                        ฐาน {numFmt(p.baseSalary)}
                        {p.diligence > 0 ? ` + เบี้ยขยัน ${numFmt(p.diligence)}` : ""}
                        {p.ot > 0 ? ` + OT ${numFmt(p.ot)}` : ""}
                        {p.commission > 0 ? ` + คอม ${numFmt(p.commission)}` : ""}
                      </p>
                    </div>
                    <span className="shrink-0 font-medium tabular-nums text-foreground">
                      {numFmt(p.netPay)}
                    </span>
                  </div>
                ))
              )}
            </div>
          </div>

          {/* Block 5: Drop-off Partners & Express Wash */}
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-2.5">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Handshake className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                5. จุดฝากรับ (Drop-off) & ซักด่วน
              </h2>
              <Link
                href={`/pos/partners?ym=${periodYm}`}
                className="text-[11px] font-medium text-[#14532D] hover:underline dark:text-emerald-400 print:hidden"
              >
                จัดการ/จ่ายคอม →
              </Link>
            </div>
            <div className="divide-y divide-border/70 text-xs">
              {partnerReport.items.map((item) => (
                <div key={item.partner.id} className="flex items-center justify-between gap-2 px-4 py-2">
                  <div>
                    <span className="font-medium text-foreground">{item.partner.name}</span>
                    <span className="ml-1.5 text-[11px] text-muted-foreground">
                      ({item.orderCount} บิล · ยอด {money(item.grossSales)})
                    </span>
                  </div>
                  <div className="text-right tabular-nums">
                    <span className="font-semibold text-foreground">
                      {money(item.payout ? item.payout.commission_amount : item.calculatedCommission)}
                    </span>
                    <span
                      className={`ml-1.5 text-[10px] ${
                        item.payout ? "text-emerald-700 dark:text-emerald-400" : "text-amber-600"
                      }`}
                    >
                      {item.payout ? "จ่ายแล้ว" : "รอจ่าย"}
                    </span>
                  </div>
                </div>
              ))}
              <div className="flex flex-wrap items-center justify-between gap-2 bg-muted/20 px-4 py-2">
                <span className="flex items-center gap-1 font-medium text-foreground">
                  <Zap className="h-3.5 w-3.5 text-amber-500" />
                  งานซักด่วน ({partnerReport.express.totalQty} คู่/ชิ้น)
                </span>
                <div className="flex items-center gap-2">
                  <span className="font-semibold tabular-nums text-foreground">
                    ค่าคอม {money(partnerReport.express.totalCommission)}
                  </span>
                  {canWriteExpenses && partnerReport.express.totalCommission > 0 && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isExpressPending}
                      onClick={handlePostExpressCommission}
                      className="h-7 gap-1 px-2 text-[11px] font-semibold text-[#14532D] print:hidden dark:text-emerald-300"
                    >
                      <Send className="h-3 w-3" /> ลงรายจ่าย
                    </Button>
                  )}
                </div>
              </div>
              {rosterAttendance.length > 0 && (
                <div className="space-y-1 bg-card px-4 py-2.5">
                  <div className="flex items-center justify-between text-[11px] font-semibold text-muted-foreground">
                    <span>สรุปวันหยุด / ขาด-ลา-สาย / OT จากตารางเวร (/roster)</span>
                    <Link href="/roster" className="text-[#14532D] hover:underline dark:text-emerald-400 print:hidden">
                      เปิดตารางเวร →
                    </Link>
                  </div>
                  <div className="divide-y divide-border/50">
                    {rosterAttendance.map((r) => (
                      <div key={r.employeeName} className="flex flex-wrap items-center justify-between gap-2 py-1 text-[11px] tabular-nums">
                        <span className="font-medium text-foreground">{r.employeeName}</span>
                        <span className="text-muted-foreground">
                          ขาด {r.absentDays} · ลา {r.leaveDays} · สาย {r.lateDays}
                          {r.otHours > 0 ? ` · OT ${r.otHours} ชม.` : ""}
                          {r.pairs > 0 ? ` · ${r.pairs} คู่` : ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Block 6: Monthly Tax & SSO Calendar (Due 15th of Next Month) */}
          <div className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-2.5">
              <h2 className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                <Landmark className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                6. ปฏิทินภาษี &amp; ประกันสังคมของงวดนี้ (ยื่นเดือนถัดไป)
              </h2>
              <Link
                href="/tax-filing"
                className="text-[11px] font-medium text-[#14532D] hover:underline dark:text-emerald-400 print:hidden"
              >
                ยื่นภาษี →
              </Link>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-amber-50/70 px-4 py-2 text-[11px] text-amber-950 dark:bg-amber-950/30 dark:text-amber-200">
              <span className="flex items-center gap-1.5 font-semibold">
                <CalendarClock className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" />
                กำหนดยื่นออนไลน์ (ภ.ง.ด.1 / ภ.ง.ด.3 / ภ.ง.ด.53 / ปกส.):
              </span>
              <span className="font-bold tabular-nums">
                ภายในวันที่ {taxCalendar.onlineDueThai}
                {taxCalendar.wasShiftedForWeekend ? " (เลื่อนจาก ส./อา.)" : ""}
              </span>
            </div>
            <div className="grid grid-cols-2 divide-x divide-y divide-border text-center text-xs sm:grid-cols-4 sm:divide-y-0">
              <div className="p-2.5">
                <p className="text-[11px] text-muted-foreground">ภ.ง.ด.3 (ค่าเช่า/บุคคล)</p>
                <p className="mt-0.5 font-semibold tabular-nums">{money(whtSummary.pnd3)}</p>
              </div>
              <div className="p-2.5">
                <p className="text-[11px] text-muted-foreground">ภ.ง.ด.53 (นิติบุคคล)</p>
                <p className="mt-0.5 font-semibold tabular-nums">{money(whtSummary.pnd53)}</p>
              </div>
              <div className="p-2.5">
                <p className="text-[11px] text-muted-foreground">ภ.ง.ด.1 (เงินเดือน {taxCalendar.pnd1StaffCount} คน)</p>
                <p className="mt-0.5 font-semibold tabular-nums">{money(taxCalendar.pnd1GrossSalary)}</p>
              </div>
              <div className="p-2.5">
                <p className="text-[11px] text-muted-foreground">ประกันสังคม ม.33 (รวม 2 ฝั่ง)</p>
                <p className="mt-0.5 font-bold tabular-nums text-[#14532D] dark:text-emerald-400">
                  {money(taxCalendar.ssoTotalRemittance)}
                </p>
              </div>
            </div>
          </div>

          {/* Block 7: Bottom-line P&L Waterfall */}
          <div className="overflow-hidden rounded-xl border-2 border-[#14532D]/30 bg-card dark:border-emerald-700/50">
            <div className="border-b border-border bg-[#EEF5F0] px-4 py-2.5 dark:bg-emerald-950/40">
              <h2 className="text-xs font-bold text-[#14532D] dark:text-emerald-300">
                7. สรุปงบกำไรขาดทุนสุทธิ ({formatYmThai(periodYm)})
              </h2>
            </div>
            <div className="divide-y divide-border text-xs tabular-nums">
              <div className="flex justify-between px-4 py-2">
                <span className="text-muted-foreground">รายได้งานบริการ</span>
                <span className="font-medium">{money(daily.totals.netRevenue)}</span>
              </div>
              {totalRentalIncome > 0 && (
                <div className="flex justify-between px-4 py-2">
                  <span className="text-muted-foreground">+ รายรับค่าเช่าห้องพัก</span>
                  <span className="font-medium text-[#14532D] dark:text-emerald-400">
                    +{money(totalRentalIncome)}
                  </span>
                </div>
              )}
              <div className="flex justify-between bg-muted/20 px-4 py-2 font-semibold">
                <span>รวมรายได้ทั้งหมด</span>
                <span>{money(waterfall.totalIncome)}</span>
              </div>
              <div className="flex justify-between px-4 py-2">
                <span className="text-muted-foreground">− ค่าใช้จ่ายดำเนินการ</span>
                <span>-{money(totalOpexExcludingPartner)}</span>
              </div>
              <div className="flex justify-between px-4 py-2">
                <span className="text-muted-foreground">− ค่าแรงพนักงาน</span>
                <span>-{money(totalPayroll)}</span>
              </div>
              <div className="flex justify-between bg-emerald-50/60 px-4 py-2.5 font-bold dark:bg-emerald-950/30">
                <span>กำไรจากการดำเนินงาน (Operating Profit)</span>
                <span
                  className={
                    waterfall.operatingProfit >= 0
                      ? "text-[#14532D] dark:text-emerald-400"
                      : "text-rose-600"
                  }
                >
                  {waterfall.operatingProfit >= 0 ? "+" : ""}
                  {money(waterfall.operatingProfit)}
                </span>
              </div>
              {partnerShareItems.length > 0 && (
                <div className="flex justify-between px-4 py-2">
                  <span className="text-muted-foreground">
                    − ส่วนแบ่งกำไร / คืนทุนหุ้นส่วน ({partnerShareItems.length} รายการ)
                  </span>
                  <span>-{money(totalPartnerShare)}</span>
                </div>
              )}
              <div className="flex justify-between bg-muted/40 px-4 py-3 text-sm font-bold">
                <span>กำไรคงเหลือสุทธิเข้าบริษัท</span>
                <span
                  className={
                    waterfall.retainedProfit >= 0
                      ? "text-[#14532D] dark:text-emerald-400"
                      : "text-rose-600"
                  }
                >
                  {waterfall.retainedProfit >= 0 ? "+" : ""}
                  {money(waterfall.retainedProfit)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
