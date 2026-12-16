"use client";

import { useState, useMemo, useTransition } from "react";
import { useRouter } from "next/navigation";
import { setActiveBranch } from "@/app/actions/branch";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import {
  ShoppingBag,
  Boxes,
  Wallet,
  TrendingUp,
  TrendingDown,
  AlertTriangle,
  Clock,
  ArrowRight,
  Receipt,
  Plus,
  CalendarRange,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Building2,
  Landmark,
} from "lucide-react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { type ExpenseEntryLike } from "@/lib/expense-totals";
import {
  DEFAULT_REVENUE_BASIS,
  planDashboardBooks,
  dashboardSaleKey,
  saleNet,
  type DashboardPeriod,
  type RevenueBasis,
} from "@/lib/dashboard-books";
import type { Tables } from "@/lib/supabase/database.types";

export type DashboardSaleRow = Tables<"sc_sales">;
export type DashboardOpexRow = Tables<"sc_opex">;
export type DashboardPaymentRow = Tables<"sc_payments">;

export type DashboardExpenseEntry = ExpenseEntryLike & {
  tenant_id?: string | null;
};

export type DashboardAssetSummary = {
  capexTotal: number;
  depositTotal: number;
  consumableTotal: number;
  capexCount: number;
  depositCount: number;
  consumableCount: number;
  branchLabel: string | null;
};

export type BranchComparisonMeta = {
  branchId: string;
  branchName: string;
  tenantId: string;
  capexTotal: number;
  consumableTotal: number;
  lowStockCount: number;
  itemCount: number;
};

export function DashboardClient({
  salesRows,
  opexRows,
  paymentsRows,
  catalogCount,
  lowStockCount,
  expenseEntries = [],
  lookbackStart,
  assetSummary = null,
  branchComparisons = [],
}: {
  salesRows: DashboardSaleRow[];
  opexRows: DashboardOpexRow[];
  paymentsRows: DashboardPaymentRow[];
  catalogCount: number;
  lowStockCount: number;
  /**
   * แถวจาก `sc_expense_entries` — ฝั่ง OPEX ของยอดค่าใช้จ่ายมาจากตารางนี้แล้ว
   * (ขั้นที่ 4 ของ docs/sc-opex-refactor-plan.md) ส่วนเงินเดือน/ห้องเช่ายังมาจาก `sc_opex`
   * ถ้าไม่ส่งมา จะตกกลับไปคำนวณจาก `sc_opex` ทั้งก้อนเหมือนเดิม
   */
  expenseEntries?: DashboardExpenseEntry[];
  /** วันแรกของช่วงที่เซิร์ฟเวอร์ดึงมา — ปุ่ม «ทั้งหมด» ไม่ใช่ทั้งประวัติ */
  lookbackStart?: string;
  /** สรุปมูลค่าทรัพย์สิน/งบลงทุน CapEx แยกจากสต๊อกหมุนเวียน (ส่งเฉพาะ role ที่เห็นต้นทุน) */
  assetSummary?: DashboardAssetSummary | null;
  /** ข้อมูลสาขาสำหรับตารางเปรียบเทียบรายสาขา (ส่งเฉพาะตอนเลือก "ทุกสาขา" และมีหลายสาขา) */
  branchComparisons?: BranchComparisonMeta[];
}) {
  const router = useRouter();
  const [switchingBranchId, setSwitchingBranchId] = useState<string | null>(null);
  const [isSwitchingBranch, startSwitchBranch] = useTransition();
  // Period state
  //
  // ⚠️ (แก้ 2026-09-02) เดิม filterDate/customStartDate/customEndDate hardcode เป็นวันที่ตายตัว
  // ในเดือนสิงหาคม — บั๊กคลาสเดียวกับที่เจอในหน้า /expenses และ /statistics (ดู CLAUDE.md) หน้า
  // แดชบอร์ดเป็นหน้าแรกที่พนักงานเห็นทุกครั้งที่ล็อกอิน ถ้าค้างที่เดือนสิงหาคมตลอดกาลจะเห็นตัวเลข
  // ผิดทันทีโดยไม่รู้ตัว ต้องกดเปลี่ยนวันที่เองทุกครั้งถึงจะเห็นข้อมูลจริง แก้ให้เริ่มที่วันนี้/เดือนนี้เสมอ
  // (คำนวณจากเวลาเครื่องผู้ใช้ — คอมโพเนนต์นี้เป็น client component รันในเบราว์เซอร์จริง)
  const toTodayLocal = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const toFirstOfMonthLocal = () => {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-01`;
  };

  const [period, setPeriod] = useState<DashboardPeriod>("month");

  // ── เกณฑ์รายรับ ───────────────────────────────────────────────────────────
  // "cash" = เงินเข้าจริงในช่วงเวลานี้ · "accrual" = ยอดตามบิลที่ออกในช่วงเวลานี้
  //
  // ⚠️ ค่าเริ่มต้นต้องเป็น "cash" เสมอ — เจ้าของกระทบยอดกับ Excel ด้วยเกณฑ์เงินเข้าจริง
  // (ส.ค. 2569 = ฿24,524.79) **ห้ามเปลี่ยนค่าเริ่มต้นโดยไม่ถามเจ้าของ** (ดู CLAUDE.md)
  // ตัวเลือกนี้เพิ่มมาเพื่อให้เทียบกับ Excel เดือนอื่นที่คิดตามบิลได้โดยไม่ต้องแก้โค้ด
  const [revenueBasis, setRevenueBasis] = useState<RevenueBasis>(DEFAULT_REVENUE_BASIS);
  const [filterDate, setFilterDate] = useState(toTodayLocal);
  const [customStartDate, setCustomStartDate] = useState(toFirstOfMonthLocal);
  const [customEndDate, setCustomEndDate] = useState(toTodayLocal);



  // Shift period navigator
  function shiftPeriod(delta: number) {
    const cur = new Date(filterDate);
    if (period === "day") {
      cur.setDate(cur.getDate() + delta);
      setFilterDate(cur.toISOString().slice(0, 10));
    } else if (period === "week") {
      cur.setDate(cur.getDate() + delta * 7);
      setFilterDate(cur.toISOString().slice(0, 10));
    } else if (period === "month") {
      cur.setMonth(cur.getMonth() + delta);
      setFilterDate(cur.toISOString().slice(0, 10));
    }
  }

  const books = useMemo(
    () =>
      planDashboardBooks({
        sales: salesRows,
        opex: opexRows,
        payments: paymentsRows,
        expenseEntries,
        period,
        filterDate,
        customStartDate,
        customEndDate,
        revenueBasis,
      }),
    [salesRows, opexRows, paymentsRows, expenseEntries, period, filterDate, customStartDate, customEndDate, revenueBasis]
  );

  const filteredSales = books.filteredSales as DashboardSaleRow[];
  const {
    totalExpensesForPeriod,
    partnerShareForPeriod,
    cashRevenueForPeriod,
    rentalIncomeForPeriod,
    outstandingForPeriod,
    paidBySaleKey,
    billRevenueForPeriod,
    posTicketPaid,
    dailyEntryPaid,
    posTicketCount,
    serviceRevenueForPeriod,
    totalIncomeForPeriod,
    netProfit,
  } = books;

  const totalTransfer = filteredSales.reduce((acc, s) => acc + Number(s.transfer_amount || 0), 0);
  const totalCash = filteredSales.reduce((acc, s) => acc + Number(s.cash_amount || 0), 0);
  const totalOutstanding = outstandingForPeriod;
  const sizeSCount = filteredSales.reduce((acc, s) => acc + Number(s.size_s || 0), 0);
  const sizeMCount = filteredSales.reduce((acc, s) => acc + Number(s.size_m || 0), 0);
  const sizeLCount = filteredSales.reduce((acc, s) => acc + Number(s.size_l || 0), 0);
  const sizeXLCount = filteredSales.reduce((acc, s) => acc + Number(s.size_xl || 0), 0);
  const totalShoes = sizeSCount + sizeMCount + sizeLCount + sizeXLCount;
  const totalNetRevenue = billRevenueForPeriod;
  const profitMarginPct = totalIncomeForPeriod > 0 ? (netProfit / totalIncomeForPeriod) * 100 : 0;
  const isProfitable = netProfit >= 0;

  // ── ส่วนแบ่งกำไรหุ้นส่วน ──────────────────────────────────────────────────
  //
  // ส่วนแบ่งหุ้นส่วนคิดเป็น % ของ "กำไรสุทธิก่อนแบ่ง" แต่ถูกบันทึกกลับเข้ามาเป็นค่าใช้จ่าย
  // ⇒ ตัวเลข netProfit ข้างบนคือยอด*หลัง*แบ่งไปแล้ว เอาไปคูณ % ซ้ำไม่ได้ (งูกินหาง)
  // จึงต้องโชว์ฐานก่อนแบ่งกำกับไว้ด้วย ให้ตรงกับ Excel ที่เจ้าของกระทบยอด (แสดงสองบรรทัดเสมอ)
  const netProfitBeforePartnerShare = netProfit + partnerShareForPeriod;
  const hasPartnerShare = partnerShareForPeriod > 0;

  // กำไรสุทธิสะสมในช่วงย้อนหลัง (14 เดือน) สำหรับเทียบกับงบลงทุนเปิดร้าน (CapEx Payback)
  const cumulativeBooks = useMemo(
    () =>
      assetSummary && assetSummary.capexTotal > 0
        ? planDashboardBooks({
            sales: salesRows,
            opex: opexRows,
            payments: paymentsRows,
            expenseEntries,
            period: "all",
            filterDate,
            customStartDate,
            customEndDate,
            revenueBasis,
          })
        : null,
    [assetSummary, salesRows, opexRows, paymentsRows, expenseEntries, filterDate, customStartDate, customEndDate, revenueBasis]
  );

  // เปรียบเทียบรายสาขาแบบ Side-by-Side (เฉพาะตอนเลือก "ทุกสาขา")
  const branchComparisonRows = useMemo(() => {
    if (branchComparisons.length <= 1) return [];
    return branchComparisons.map((meta) => {
      const bSales = salesRows.filter((s) => s.tenant_id === meta.tenantId);
      const bOpex = opexRows.filter((o) => o.tenant_id === meta.tenantId);
      const bPayments = paymentsRows.filter((p) => p.tenant_id === meta.tenantId);
      const bEntries = expenseEntries.filter((e) => e.tenant_id === meta.tenantId);
      const bBooks = planDashboardBooks({
        sales: bSales,
        opex: bOpex,
        payments: bPayments,
        expenseEntries: bEntries,
        period,
        filterDate,
        customStartDate,
        customEndDate,
        revenueBasis,
      });
      const pairs = (bBooks.filteredSales as DashboardSaleRow[]).reduce(
        (acc, s) =>
          acc +
          Number(s.size_s || 0) +
          Number(s.size_m || 0) +
          Number(s.size_l || 0) +
          Number(s.size_xl || 0),
        0
      );
      const marginPct =
        bBooks.totalIncomeForPeriod > 0
          ? (bBooks.netProfit / bBooks.totalIncomeForPeriod) * 100
          : 0;
      return {
        ...meta,
        revenue: bBooks.totalIncomeForPeriod,
        expenses: bBooks.totalExpensesForPeriod,
        netProfit: bBooks.netProfit,
        marginPct,
        pairs,
        stockTotal: meta.capexTotal + meta.consumableTotal,
      };
    });
  }, [
    branchComparisons,
    salesRows,
    opexRows,
    paymentsRows,
    expenseEntries,
    period,
    filterDate,
    customStartDate,
    customEndDate,
    revenueBasis,
  ]);

  function handleInspectBranch(branchId: string) {
    setSwitchingBranchId(branchId);
    startSwitchBranch(async () => {
      await setActiveBranch(branchId);
      router.refresh();
    });
  }

  // Period label
  const periodLabel = useMemo(() => {
    if (period === "all") {
      return lookbackStart
        ? `สะสมย้อนหลังตั้งแต่ ${lookbackStart} (ไม่ดึงทั้งประวัติ)`
        : "ภาพรวมสะสมทั้งหมด (All Time)";
    }
    if (period === "day") return `รายวัน: ${filterDate}`;
    if (period === "week") {
      const baseDate = new Date(filterDate);
      const diffToMonday = (baseDate.getDay() + 6) % 7;
      const mon = new Date(baseDate);
      mon.setDate(baseDate.getDate() - diffToMonday);
      const sun = new Date(mon);
      sun.setDate(mon.getDate() + 6);
      return `รายสัปดาห์: ${mon.toISOString().slice(0, 10)} ถึง ${sun.toISOString().slice(0, 10)}`;
    }
    if (period === "month") {
      const [y, m] = filterDate.slice(0, 7).split("-");
      const monthNames = [
        "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
        "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"
      ];
      return `รายเดือน: ${monthNames[parseInt(m) - 1]} ${parseInt(y) + 543} (${filterDate.slice(0, 7)})`;
    }
    if (period === "custom") return `ช่วงวันที่: ${customStartDate} ถึง ${customEndDate}`;
    return "";
  }, [period, filterDate, customStartDate, customEndDate, lookbackStart]);

  const periodBtn = (active: boolean) =>
    `h-8 rounded-lg px-3 text-xs font-medium transition-colors ${
      active
        ? "bg-[#14532D] text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610] dark:hover:bg-emerald-400"
        : "bg-card text-muted-foreground border-border hover:bg-muted hover:text-foreground"
    }`;

  return (
    <div className="space-y-6">
      <PageHeader
        title="ภาพรวม"
        description="สรุปรายรับงานบริการ ค่าใช้จ่าย กำไรสุทธิ ปริมาณงาน และยอดค้างชำระ"
        actions={
          <>
            <Link href="/pos">
              <Button size="lg" className="h-9 gap-1.5 rounded-lg bg-[#14532D] px-3.5 text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610] dark:hover:bg-emerald-400">
                <Sparkles className="h-3.5 w-3.5" /> รับงานใหม่
              </Button>
            </Link>
            <Link href="/pos/daily-entry">
              <Button variant="outline" size="lg" className="h-9 gap-1.5 rounded-lg text-xs">
                <Plus className="h-3.5 w-3.5" /> บันทึกยอดรายวัน
              </Button>
            </Link>
            <Link href="/expenses" className="hidden sm:inline-flex">
              <Button variant="outline" size="lg" className="h-9 gap-1.5 rounded-lg text-xs">
                <Wallet className="h-3.5 w-3.5" /> ค่าใช้จ่าย
              </Button>
            </Link>
            <Link href="/inventory" className="hidden md:inline-flex">
              <Button variant="outline" size="lg" className="h-9 gap-1.5 rounded-lg text-xs">
                <Boxes className="h-3.5 w-3.5" /> คลังสินค้า
              </Button>
            </Link>
          </>
        }
      />

      {/* ── Period Selector Toolbar ── */}
      <Card className="border-border bg-card">
        <CardContent className="space-y-3 p-4">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <div className="flex flex-col gap-2.5 sm:flex-row sm:flex-wrap sm:items-center">
              <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                <span className="mr-1 flex items-center gap-1 text-xs font-semibold leading-5 text-muted-foreground">
                  <CalendarRange className="h-3.5 w-3.5" /> ช่วงเวลา
                </span>
                {(
                  [
                    ["day", "รายวัน"],
                    ["week", "สัปดาห์"],
                    ["month", "เดือน"],
                    ["all", "ย้อนหลัง"],
                    ["custom", "กำหนดเอง"],
                  ] as const
                ).map(([value, label]) => (
                  <Button
                    key={value}
                    type="button"
                    size="sm"
                    variant={period === value ? "default" : "outline"}
                    onClick={() => setPeriod(value)}
                    className={periodBtn(period === value)}
                  >
                    {label}
                  </Button>
                ))}
              </div>

              {/* เกณฑ์รายรับ: เงินเข้าจริง = ค่าเริ่มต้นที่กระทบยอด Excel — ห้ามสลับโดยไม่ถาม */}
              <div className="flex min-w-0 flex-wrap items-center gap-1.5 sm:border-l sm:border-border sm:pl-3">
                <span className="text-[11px] font-semibold leading-4 text-muted-foreground">เกณฑ์รายรับ</span>
                {([
                  ["cash", "เงินเข้าจริง"],
                  ["accrual", "ตามบิล"],
                ] as const).map(([value, label]) => (
                  <Button
                    key={value}
                    type="button"
                    size="sm"
                    variant={revenueBasis === value ? "default" : "outline"}
                    onClick={() => setRevenueBasis(value)}
                    className={`h-7 rounded-md px-2.5 text-[11px] font-medium ${
                      revenueBasis === value
                        ? "bg-foreground text-background hover:bg-foreground/90"
                        : "bg-background text-muted-foreground border-border hover:bg-muted"
                    }`}
                  >
                    {label}
                  </Button>
                ))}
              </div>
            </div>

            {/* Date Navigator for Day / Week / Month — ไม่บีบความกว้างจนไอคอนทับตัวเลขปี */}
            {period !== "all" && period !== "custom" && (
              <div className="flex w-full items-center justify-between gap-1 rounded-lg border border-border bg-background p-1 sm:w-auto sm:justify-start">
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => shiftPeriod(-1)}
                  className="h-8 w-8 shrink-0 p-0 text-muted-foreground hover:bg-muted hover:text-foreground"
                  title="ช่วงก่อนหน้า"
                >
                  <ChevronLeft className="h-4 w-4" />
                </Button>
                <Input
                  type={period === "month" ? "month" : "date"}
                  value={period === "month" ? filterDate.slice(0, 7) : filterDate}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    if (period === "month") {
                      setFilterDate(e.target.value + "-01");
                    } else {
                      setFilterDate(e.target.value);
                    }
                  }}
                  className="h-8 min-w-[11rem] flex-1 border-0 bg-transparent px-2 text-center text-xs font-medium shadow-none focus-visible:ring-0 sm:w-44 sm:flex-none"
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => shiftPeriod(1)}
                  className="h-8 w-8 shrink-0 p-0 text-muted-foreground hover:bg-muted hover:text-foreground"
                  title="ช่วงถัดไป"
                >
                  <ChevronRight className="h-4 w-4" />
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={() => setFilterDate(toTodayLocal())}
                  className="h-8 shrink-0 rounded-md border-border px-2.5 text-[11px] font-medium text-foreground hover:bg-muted"
                >
                  งวดปัจจุบัน
                </Button>
              </div>
            )}

            {/* Custom Date Range Picker */}
            {period === "custom" && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-background p-1.5 text-xs">
                <span className="pl-1 text-muted-foreground font-medium">ตั้งแต่</span>
                <Input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="h-8 min-w-[9.5rem] flex-1 text-xs sm:w-36 sm:flex-none"
                />
                <span className="text-muted-foreground font-medium">ถึง</span>
                <Input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="h-8 min-w-[9.5rem] flex-1 text-xs sm:w-36 sm:flex-none"
                />
              </div>
            )}
          </div>

          {revenueBasis === "accrual" && (
            <div className="rounded-lg border border-amber-200/80 bg-amber-50/70 px-3 py-1.5 text-[11px] font-medium text-amber-800 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-300">
              โหมดตามบิล: รวมบิลที่ลูกค้ายังไม่จ่าย — ยอดอาจไม่ตรงกับเงินเข้าบัญชีจริง
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
            <span>
              กำลังแสดง:{" "}
              <span className="font-semibold text-[#14532D] dark:text-emerald-400">
                {periodLabel}
              </span>
            </span>
            <span className="tabular-nums">บันทึกยอดขาย {filteredSales.length} วัน</span>
          </div>
        </CardContent>
      </Card>

      {/* ── Low Stock Alert Banner (if any) ── */}
      {lowStockCount > 0 && (
        <div className="flex flex-col gap-3 rounded-xl border border-rose-200/80 bg-rose-50/80 p-4 text-rose-900 sm:flex-row sm:items-center sm:justify-between dark:border-rose-900/60 dark:bg-rose-950/30 dark:text-rose-200">
          <div className="flex items-start gap-3">
            <div className="shrink-0 rounded-lg bg-rose-100 p-2 text-rose-700 dark:bg-rose-900/50 dark:text-rose-300">
              <AlertTriangle className="h-4 w-4" />
            </div>
            <div>
              <div className="text-sm font-semibold">ตรวจพบน้ำยาและวัสดุอุปกรณ์ใกล้หมด {lowStockCount} รายการ</div>
              <div className="mt-0.5 text-xs text-rose-700/90 dark:text-rose-300/80">
                กรุณาตรวจสอบและสั่งซื้อเติมคลังเพื่อไม่ให้งานบริการสะดุด
              </div>
            </div>
          </div>
          <Link href="/inventory" className="shrink-0">
            <Button size="sm" variant="outline" className="h-8 border-rose-300 bg-white text-xs text-rose-800 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-200">
              ตรวจสอบคลัง
            </Button>
          </Link>
        </div>
      )}

      {/* ── Core KPI Grid (6 Metric Cards Including Net Profit) ── */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
        {/* 1. Net Revenue */}
        <Card className="border-border">
          <CardContent className="flex items-start justify-between gap-3 p-5">
            <div className="min-w-0 space-y-1.5">
              <span className="block text-xs font-medium text-muted-foreground">
                รายรับจากการบริการ{" "}
                <span className="text-muted-foreground/75">
                  ({revenueBasis === "cash" ? "เงินเข้าจริง" : "ตามบิล"})
                </span>
              </span>
              <div className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                ฿{serviceRevenueForPeriod.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
              </div>
              {totalNetRevenue - cashRevenueForPeriod > 0.005 && (
                <div className="text-[11px] text-muted-foreground">
                  {revenueBasis === "cash" ? "ยอดตามบิล " : "เงินเข้าจริง "}
                  ฿{(revenueBasis === "cash" ? totalNetRevenue : cashRevenueForPeriod).toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                  <span className="font-semibold text-amber-700 dark:text-amber-400">
                    {" "}(ยังไม่เข้า ฿{(totalNetRevenue - cashRevenueForPeriod).toLocaleString("th-TH", { minimumFractionDigits: 2 })})
                  </span>
                </div>
              )}
              {rentalIncomeForPeriod > 0 && (
                <div className="text-[11px] font-semibold text-[#14532D] dark:text-emerald-400">
                  + ค่าเช่าห้อง ฿{rentalIncomeForPeriod.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                </div>
              )}
              {(posTicketPaid > 0 || dailyEntryPaid > 0) && (
                <div className="text-[11px] text-muted-foreground">
                  {posTicketPaid > 0 && (
                    <span>
                      ใบรับงาน ฿{posTicketPaid.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                      {posTicketCount > 0 ? ` (${posTicketCount} ใบ)` : ""}
                    </span>
                  )}
                  {posTicketPaid > 0 && dailyEntryPaid > 0 && <span> · </span>}
                  {dailyEntryPaid > 0 && (
                    <span>
                      ยอดรายวัน ฿{dailyEntryPaid.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                    </span>
                  )}
                  {posTicketPaid > 0 && (
                    <span className="block text-amber-700 dark:text-amber-400">ห้ามกรอกใบรับงานที่ชำระแล้วซ้ำที่ยอดขายรายวัน</span>
                  )}
                </div>
              )}
              <div className="flex flex-wrap items-center gap-2 pt-0.5 text-[11px] font-medium text-muted-foreground">
                <span className="tabular-nums text-sky-700 dark:text-sky-400">โอน ฿{totalTransfer.toLocaleString()}</span>
                <span>·</span>
                <span className="tabular-nums text-[#14532D] dark:text-emerald-400">สด ฿{totalCash.toLocaleString()}</span>
              </div>
            </div>
            <div className="sc-icon-badge-primary shrink-0">
              <Receipt className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        {/* 2. Total Combined Expenses */}
        <Card className="border-border">
          <CardContent className="flex items-start justify-between gap-3 p-5">
            <div className="min-w-0 space-y-1.5">
              <span className="block text-xs font-medium text-muted-foreground">
                ต้นทุนและค่าใช้จ่ายรวม
              </span>
              <div className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                ฿{totalExpensesForPeriod.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
              </div>
              <div className="text-[11px] text-muted-foreground">
                ค่าดำเนินการ · เงินเดือน · ภาษี · ค่าเช่า
              </div>
              {hasPartnerShare && (
                <div className="text-[11px] font-medium text-indigo-700 dark:text-indigo-300">
                  รวมส่วนแบ่งหุ้นส่วน ฿
                  {partnerShareForPeriod.toLocaleString("th-TH", { minimumFractionDigits: 2 })} ไว้แล้ว
                </div>
              )}
            </div>
            <div className="sc-icon-badge-amber shrink-0">
              <Wallet className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        {/* 3. NET PROFIT (กำไรสุทธิ) */}
        <Card
          className={
            isProfitable
              ? "border-[#14532D]/35 bg-[#EEF5F0]/55 dark:border-emerald-500/40 dark:bg-emerald-950/20"
              : "border-rose-300 bg-rose-50/40 dark:border-rose-800/60 dark:bg-rose-950/20"
          }
        >
          <CardContent className="flex items-start justify-between gap-3 p-5">
            <div className="min-w-0 space-y-1.5">
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-xs font-semibold text-foreground">
                  {hasPartnerShare ? "กำไรสุทธิ (หลังแบ่งหุ้นส่วน)" : "กำไรสุทธิ"}
                </span>
                <Badge
                  variant="outline"
                  className={`text-[10px] font-semibold ${
                    isProfitable
                      ? "border-[#14532D]/25 bg-[#14532D]/10 text-[#14532D] dark:border-emerald-500/40 dark:bg-emerald-950/60 dark:text-emerald-300"
                      : "border-rose-300 bg-rose-100 text-rose-800 dark:border-rose-800 dark:bg-rose-950/60 dark:text-rose-300"
                  }`}
                >
                  {isProfitable ? "กำไร" : "ขาดทุน"} {profitMarginPct.toFixed(1)}%
                </Badge>
              </div>
              <div
                className={`text-2xl font-semibold tracking-tight tabular-nums ${
                  isProfitable ? "text-[#14532D] dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"
                }`}
              >
                ฿{netProfit.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
              </div>
              {hasPartnerShare ? (
                <div className="text-[11px] leading-relaxed text-muted-foreground">
                  <div>
                    ก่อนแบ่ง{" "}
                    <span className="font-semibold tabular-nums text-foreground">
                      ฿{netProfitBeforePartnerShare.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                    </span>
                  </div>
                  <div className="text-indigo-700 dark:text-indigo-300">
                    − ส่วนแบ่งหุ้นส่วน ฿
                    {partnerShareForPeriod.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                  </div>
                </div>
              ) : (
                <div className="text-[11px] text-muted-foreground">
                  รายรับสุทธิ − ค่าใช้จ่ายและเงินเดือนรวม
                </div>
              )}
            </div>
            <div
              className={`shrink-0 rounded-xl p-2.5 ${
                isProfitable
                  ? "bg-[#14532D] text-white dark:bg-emerald-600"
                  : "bg-rose-600 text-white"
              }`}
            >
              {isProfitable ? <TrendingUp className="h-5 w-5" /> : <TrendingDown className="h-5 w-5" />}
            </div>
          </CardContent>
        </Card>

        {/* 4. Service Volume (Shoes + Care Packages) */}
        <Card className="border-border">
          <CardContent className="flex items-start justify-between gap-3 p-5">
            <div className="min-w-0 space-y-1.5">
              <span className="block text-xs font-medium text-muted-foreground">ปริมาณงานแพ็กเกจหลัก</span>
              <div className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {totalShoes.toLocaleString()} <span className="text-sm font-medium text-muted-foreground">คู่/ชิ้น</span>
              </div>
              <div className="flex flex-wrap gap-x-2 gap-y-0.5 text-[11px] tabular-nums text-muted-foreground">
                <span>S: {sizeSCount}</span>
                <span>·</span>
                <span>M: {sizeMCount}</span>
                <span>·</span>
                <span>L: {sizeLCount}</span>
                <span>·</span>
                <span>XL: {sizeXLCount}</span>
              </div>
            </div>
            <div className="sc-icon-badge-primary shrink-0">
              <ShoppingBag className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        {/* 5. Total Stock Items */}
        <Card className="border-border">
          <CardContent className="flex items-start justify-between gap-3 p-5">
            <div className="min-w-0 space-y-1.5">
              <span className="block text-xs font-medium text-muted-foreground">สต๊อกน้ำยา & วัสดุอุปกรณ์</span>
              <div className="text-2xl font-semibold tracking-tight tabular-nums text-foreground">
                {catalogCount} <span className="text-sm font-medium text-muted-foreground">รายการ</span>
              </div>
              <div className="text-[11px]">
                {lowStockCount > 0 ? (
                  <span className="font-semibold text-rose-600 dark:text-rose-400">ใกล้หมด {lowStockCount} รายการ</span>
                ) : (
                  <span className="font-medium text-[#14532D] dark:text-emerald-400">สต๊อกเพียงพอทุกรายการ</span>
                )}
              </div>
            </div>
            <div className="sc-icon-badge-slate shrink-0">
              <Boxes className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>

        {/* 6. Outstanding Receivables */}
        <Card className="border-border">
          <CardContent className="flex items-start justify-between gap-3 p-5">
            <div className="min-w-0 space-y-1.5">
              <span className="block text-xs font-medium text-muted-foreground">ยอดค้างชำระ</span>
              <div className="text-2xl font-semibold tracking-tight tabular-nums">
                {totalOutstanding > 0 ? (
                  <span className="text-rose-600 dark:text-rose-400">฿{totalOutstanding.toLocaleString()}</span>
                ) : (
                  <span className="text-[#14532D] dark:text-emerald-400">฿0.00</span>
                )}
              </div>
              <div className="text-[11px] text-muted-foreground">
                {totalOutstanding > 0 ? "คงเหลือหลังหักรับชำระเพิ่มแล้ว" : "ชำระครบถ้วน ไม่มีค้างชำระในช่วงนี้"}
              </div>
            </div>
            <div className={totalOutstanding > 0 ? "sc-icon-badge-rose shrink-0" : "sc-icon-badge-slate shrink-0"}>
              <Clock className="h-5 w-5" />
            </div>
          </CardContent>
        </Card>
      </div>

      {/* ── Multi-Branch Executive Comparison (shown when viewing "ทุกสาขา") ── */}
      {branchComparisonRows.length > 1 && (
        <Card className="border-border">
          <CardHeader className="border-b border-border bg-muted/40 p-4">
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Building2 className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
              เปรียบเทียบผลประกอบการรายสาขา ({branchComparisonRows.length} สาขา)
            </CardTitle>
            <CardDescription className="mt-0.5 text-xs text-muted-foreground">
              เทียบรายรับ ค่าใช้จ่าย กำไรสุทธิ สต๊อก และงบลงทุนของแต่ละสาขาในช่วงเวลาที่เลือก — แตะ «ดูสาขานี้» เพื่อสลับมุมมองทันที
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0">
            {/* Mobile Cards */}
            <div className="divide-y divide-border md:hidden">
              {branchComparisonRows.map((b) => (
                <div key={b.branchId} className="space-y-2.5 p-4">
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-foreground">{b.branchName}</p>
                      <p className="text-[11px] text-muted-foreground">
                        {b.pairs.toLocaleString()} คู่/ชิ้น
                        {b.lowStockCount > 0 ? ` · ใกล้หมด ${b.lowStockCount} รายการ` : ""}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={isSwitchingBranch}
                      onClick={() => handleInspectBranch(b.branchId)}
                      className="h-8 shrink-0 gap-1 text-xs"
                    >
                      {switchingBranchId === b.branchId ? "กำลังสลับ..." : "ดูสาขานี้"}
                      <ArrowRight className="h-3 w-3" />
                    </Button>
                  </div>
                  <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/40 p-2.5 text-xs">
                    <div>
                      <p className="text-[10px] text-muted-foreground">รายรับ</p>
                      <p className="font-semibold tabular-nums text-foreground">
                        ฿{b.revenue.toLocaleString("th-TH", { maximumFractionDigits: 0 })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground">ค่าใช้จ่าย</p>
                      <p className="font-semibold tabular-nums text-foreground">
                        ฿{b.expenses.toLocaleString("th-TH", { maximumFractionDigits: 0 })}
                      </p>
                    </div>
                    <div>
                      <p className="text-[10px] text-muted-foreground">กำไรสุทธิ</p>
                      <p
                        className={`font-semibold tabular-nums ${
                          b.netProfit >= 0
                            ? "text-[#14532D] dark:text-emerald-400"
                            : "text-rose-700 dark:text-rose-400"
                        }`}
                      >
                        {b.netProfit >= 0 ? "" : "-"}฿
                        {Math.abs(b.netProfit).toLocaleString("th-TH", { maximumFractionDigits: 0 })}
                      </p>
                    </div>
                  </div>
                  {b.stockTotal > 0 && (
                    <div className="flex items-center justify-between text-[11px] text-muted-foreground">
                      <span>งบลงทุน + สต๊อก</span>
                      <span className="font-medium tabular-nums text-foreground">
                        ฿{b.stockTotal.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                      </span>
                    </div>
                  )}
                </div>
              ))}
            </div>

            {/* Desktop Table */}
            <div className="hidden overflow-x-auto md:block">
              <table className="w-full text-xs">
                <thead className="border-b border-border bg-muted/60 text-[11px] font-semibold tracking-wide text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-left">สาขา</th>
                    <th className="px-3 py-2.5 text-right">รายรับ</th>
                    <th className="px-3 py-2.5 text-right">ค่าใช้จ่าย</th>
                    <th className="px-3 py-2.5 text-right">กำไรสุทธิ</th>
                    <th className="px-3 py-2.5 text-center">งาน (คู่/ชิ้น)</th>
                    <th className="px-3 py-2.5 text-center">สต๊อกใกล้หมด</th>
                    <th className="px-3 py-2.5 text-right">ทรัพย์สิน / สต๊อก</th>
                    <th className="px-4 py-2.5 text-right">จัดการ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {branchComparisonRows.map((b) => (
                    <tr key={b.branchId} className="transition-colors hover:bg-muted/40">
                      <td className="px-4 py-3 font-semibold text-foreground">{b.branchName}</td>
                      <td className="px-3 py-3 text-right tabular-nums text-foreground">
                        ฿{b.revenue.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-muted-foreground">
                        ฿{b.expenses.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums">
                        <span
                          className={`font-semibold ${
                            b.netProfit >= 0
                              ? "text-[#14532D] dark:text-emerald-400"
                              : "text-rose-700 dark:text-rose-400"
                          }`}
                        >
                          {b.netProfit >= 0 ? "" : "-"}฿
                          {Math.abs(b.netProfit).toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                        </span>
                        {b.revenue > 0 && (
                          <span className="ml-1.5 text-[10px] text-muted-foreground">
                            ({b.marginPct.toFixed(1)}%)
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-center tabular-nums text-muted-foreground">
                        {b.pairs.toLocaleString()}
                      </td>
                      <td className="px-3 py-3 text-center">
                        {b.lowStockCount > 0 ? (
                          <Badge
                            variant="outline"
                            className="border-rose-200 bg-rose-50 text-[10px] font-semibold text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                          >
                            {b.lowStockCount} รายการ
                          </Badge>
                        ) : (
                          <span className="text-[11px] text-muted-foreground">ปกติ</span>
                        )}
                      </td>
                      <td className="px-3 py-3 text-right tabular-nums text-foreground">
                        {b.stockTotal > 0
                          ? `฿${b.stockTotal.toLocaleString("th-TH", { minimumFractionDigits: 2 })}`
                          : "—"}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          disabled={isSwitchingBranch}
                          onClick={() => handleInspectBranch(b.branchId)}
                          className="h-7 gap-1 px-2.5 text-[11px]"
                        >
                          {switchingBranchId === b.branchId ? "กำลังสลับ..." : "ดูสาขานี้"}
                          <ArrowRight className="h-3 w-3" />
                        </Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </CardContent>
        </Card>
      )}

      {/* ── CapEx / Startup Investment & Payback Tracker (Cost-Visible Roles Only) ── */}
      {assetSummary && (
        <Card className="border-border">
          <CardHeader className="flex flex-col gap-2 border-b border-border bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <CardTitle className="flex items-center gap-2 text-sm font-semibold text-foreground">
                <Landmark className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
                สรุปงบลงทุนเปิดร้านและสต๊อกคงคลัง
                {assetSummary.branchLabel ? ` (${assetSummary.branchLabel})` : ""}
              </CardTitle>
              <CardDescription className="mt-0.5 text-xs text-muted-foreground">
                แยกงบลงทุนครุภัณฑ์/ตกแต่งร้าน (CapEx) ออกจากสต๊อกน้ำยาและวัสดุสิ้นเปลืองที่หมุนเวียนรายเดือน
              </CardDescription>
            </div>
            <Link href="/inventory" className="shrink-0">
              <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs">
                จัดการคลังสินค้า <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            </Link>
          </CardHeader>
          <CardContent className="space-y-4 p-4">
            <div
              className={`grid gap-3 ${
                assetSummary.depositTotal > 0 ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"
              }`}
            >
              <div className="rounded-xl border border-border bg-muted/30 p-3.5">
                <p className="text-[11px] font-medium text-muted-foreground">
                  งบลงทุนเปิดร้าน (CapEx · ครุภัณฑ์/ตกแต่ง)
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums text-foreground">
                  ฿{assetSummary.capexTotal.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {assetSummary.capexCount.toLocaleString()} รายการทรัพย์สิน
                </p>
              </div>
              {assetSummary.depositTotal > 0 && (
                <div className="rounded-xl border border-indigo-200/80 bg-indigo-50/40 p-3.5 dark:border-indigo-900/60 dark:bg-indigo-950/20">
                  <p className="text-[11px] font-medium text-indigo-800 dark:text-indigo-300">
                    เงินมัดจำ/ประกันสถานที่ (ได้คืน)
                  </p>
                  <p className="mt-1 text-lg font-bold tabular-nums text-indigo-950 dark:text-indigo-200">
                    ฿{assetSummary.depositTotal.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                  </p>
                  <p className="mt-0.5 text-[11px] text-indigo-700/80 dark:text-indigo-300/75">
                    {assetSummary.depositCount.toLocaleString()} รายการ · ไม่นับรวมยอดคืนทุน
                  </p>
                </div>
              )}
              <div className="rounded-xl border border-border bg-muted/30 p-3.5">
                <p className="text-[11px] font-medium text-muted-foreground">
                  สต๊อกหมุนเวียน (น้ำยา / อุปกรณ์สิ้นเปลือง)
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums text-foreground">
                  ฿{assetSummary.consumableTotal.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                </p>
                <p className="mt-0.5 text-[11px] text-muted-foreground">
                  {assetSummary.consumableCount.toLocaleString()} รายการหมุนเวียน
                </p>
              </div>
              <div className="rounded-xl border border-[#D5E6DA] bg-[#EEF5F0]/60 p-3.5 dark:border-emerald-900/60 dark:bg-emerald-950/25">
                <p className="text-[11px] font-medium text-[#14532D] dark:text-emerald-300">
                  {assetSummary.depositTotal > 0 ? "รวมเงินลงทุน มัดจำ และสต๊อก" : "รวมมูลค่าคงคลังและทรัพย์สิน"}
                </p>
                <p className="mt-1 text-lg font-bold tabular-nums text-[#14532D] dark:text-emerald-300">
                  ฿
                  {(
                    assetSummary.capexTotal +
                    assetSummary.depositTotal +
                    assetSummary.consumableTotal
                  ).toLocaleString("th-TH", {
                    minimumFractionDigits: 2,
                  })}
                </p>
                <p className="mt-0.5 text-[11px] text-[#14532D]/80 dark:text-emerald-300/80">
                  คิดจากราคาทุนเฉลี่ยสุทธิในระบบ
                </p>
              </div>
            </div>

            {assetSummary.capexTotal > 0 && cumulativeBooks && (() => {
              const cumProfit = cumulativeBooks.netProfit;
              const rawPct = cumProfit > 0 ? (cumProfit / assetSummary.capexTotal) * 100 : 0;
              const clampedPct = Math.min(100, Math.max(0, rawPct));
              const remaining = assetSummary.capexTotal - cumProfit;
              const paidBack = remaining <= 0;

              return (
                <div className="rounded-xl border border-border bg-card p-3.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="text-xs font-semibold text-foreground">
                      ความคืบหน้าการคืนทุนงบลงทุนเปิดร้าน (เทียบกำไรสุทธิสะสมย้อนหลัง)
                    </span>
                    <span className="text-xs font-bold tabular-nums text-[#14532D] dark:text-emerald-400">
                      {paidBack ? "คืนทุนครบ 100%" : `คืนทุนแล้ว ${rawPct.toFixed(1)}%`}
                    </span>
                  </div>
                  <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-muted">
                    <div
                      className="h-full rounded-full bg-[#14532D] transition-all dark:bg-emerald-500"
                      style={{ width: `${clampedPct}%` }}
                    />
                  </div>
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
                    <span>
                      กำไรสุทธิสะสม:{" "}
                      <strong className="tabular-nums text-foreground">
                        {cumProfit >= 0 ? "" : "-"}฿
                        {Math.abs(cumProfit).toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                      </strong>
                    </span>
                    <span>
                      {paidBack ? (
                        <strong className="tabular-nums text-[#14532D] dark:text-emerald-400">
                          เกินจุดคุ้มทุนแล้ว +฿
                          {Math.abs(remaining).toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                        </strong>
                      ) : cumProfit > 0 ? (
                        <>
                          คงเหลืออีก{" "}
                          <strong className="tabular-nums text-foreground">
                            ฿{remaining.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                          </strong>
                        </>
                      ) : (
                        "เริ่มคำนวณอัตโนมัติทันทีที่มีกำไรสุทธิสะสม"
                      )}
                    </span>
                  </div>
                </div>
              );
            })()}
          </CardContent>
        </Card>
      )}

      {/* ── Recent Daily Sales for the Selected Period ── */}
      <Card className="border-border">
        <CardHeader className="flex flex-col gap-3 border-b border-border bg-muted/40 p-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Receipt className="h-4 w-4 text-muted-foreground" />
              บันทึกยอดขายล่าสุด ({filteredSales.length} วัน)
            </CardTitle>
            <CardDescription className="mt-0.5 text-xs text-muted-foreground">
              ยอดขายงานดูแลรองเท้า กระเป๋า หมวก บริการเสริม และช่องทางรับเงินในช่วงนี้
            </CardDescription>
          </div>
          <Link href="/pos/daily-entry" className="shrink-0">
            <Button size="sm" variant="outline" className="h-8 gap-1.5 text-xs">
              ดูและบันทึกเพิ่มเติม <ArrowRight className="h-3.5 w-3.5" />
            </Button>
          </Link>
        </CardHeader>
        <CardContent className="p-0">
          {/* Mobile Card View (< sm) */}
          <div className="divide-y divide-border sm:hidden">
            {filteredSales.slice(0, 15).map((sale) => {
              const pairs =
                Number(sale.size_s || 0) +
                Number(sale.size_m || 0) +
                Number(sale.size_l || 0) +
                Number(sale.size_xl || 0);
              const net = saleNet(sale);
              const extraPaid = paidBySaleKey[dashboardSaleKey(sale)] || 0;
              const totalPaid =
                Number(sale.amount_paid ?? Number(sale.transfer_amount || 0) + Number(sale.cash_amount || 0)) +
                extraPaid;
              const isPaid = totalPaid >= net;

              return (
                <div key={sale.id} className="space-y-1.5 p-3.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold tabular-nums text-foreground">{sale.date}</span>
                    {isPaid ? (
                      <Badge variant="outline" className="border-[#D5E6DA] bg-[#EEF5F0] text-[10px] text-[#14532D] dark:border-emerald-800/50 dark:bg-emerald-950/50 dark:text-emerald-300">
                        ชำระครบ
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="border-rose-300 bg-rose-50 text-[10px] font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                        ค้าง ฿{(net - totalPaid).toLocaleString()}
                      </Badge>
                    )}
                  </div>
                  <div className="flex items-baseline justify-between gap-2">
                    <span className="text-xs text-muted-foreground">
                      แพ็กเกจ {pairs} · โอน ฿{Number(sale.transfer_amount || 0).toLocaleString()} · สด ฿{Number(sale.cash_amount || 0).toLocaleString()}
                    </span>
                    <span className="text-sm font-semibold tabular-nums text-foreground">
                      ฿{net.toLocaleString()}
                    </span>
                  </div>
                </div>
              );
            })}
            {filteredSales.length === 0 && (
              <div className="px-4 py-10 text-center text-xs text-muted-foreground">
                ไม่พบข้อมูลยอดขายในช่วงเวลานี้
              </div>
            )}
          </div>

          {/* Desktop Table View (>= sm) */}
          <div className="hidden max-h-[400px] overflow-y-auto sm:block">
            <table className="w-full text-xs">
              <thead className="sticky top-0 z-10 border-b border-border bg-muted/80 backdrop-blur-xs text-[11px] font-semibold tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 text-left">วันที่</th>
                  <th className="px-3 py-2.5 text-center">แพ็กเกจหลัก</th>
                  <th className="px-3 py-2.5 text-right">เงินโอน</th>
                  <th className="px-3 py-2.5 text-right">เงินสด</th>
                  <th className="px-3 py-2.5 text-right">ยอดสุทธิ</th>
                  <th className="px-3 py-2.5 text-center">สถานะ</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredSales.slice(0, 15).map((sale) => {
                  const pairs =
                    Number(sale.size_s || 0) +
                    Number(sale.size_m || 0) +
                    Number(sale.size_l || 0) +
                    Number(sale.size_xl || 0);

                  const net = saleNet(sale);
                  const extraPaid = paidBySaleKey[dashboardSaleKey(sale)] || 0;
                  const totalPaid =
                    Number(sale.amount_paid ?? Number(sale.transfer_amount || 0) + Number(sale.cash_amount || 0)) +
                    extraPaid;
                  const isPaid = totalPaid >= net;

                  return (
                    <tr key={sale.id} className="transition-colors hover:bg-muted/50">
                      <td className="px-4 py-2.5 font-medium tabular-nums text-foreground">{sale.date}</td>
                      <td className="px-3 py-2.5 text-center tabular-nums text-muted-foreground">
                        {pairs} คู่/ชิ้น
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                        ฿{Number(sale.transfer_amount || 0).toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-muted-foreground">
                        ฿{Number(sale.cash_amount || 0).toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums font-semibold text-foreground">
                        ฿{net.toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        {isPaid ? (
                          <Badge variant="outline" className="border-[#D5E6DA] bg-[#EEF5F0] text-[10px] text-[#14532D] dark:border-emerald-800/50 dark:bg-emerald-950/50 dark:text-emerald-300">
                            ชำระครบ
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="border-rose-300 bg-rose-50 text-[10px] font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                            ค้างชำระ (฿{(net - totalPaid).toLocaleString()})
                          </Badge>
                        )}
                      </td>
                    </tr>
                  );
                })}

                {filteredSales.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                      ไม่พบข้อมูลยอดขายในช่วงเวลานี้
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
