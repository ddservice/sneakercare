"use client";

import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  Building2,
  Calculator,
  CheckCircle2,
  Download,
  Plus,
  ShieldAlert,
  Trash2,
  TrendingUp,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { downloadJsonWorkbook } from "@/lib/spreadsheet";
import {
  VAT_THRESHOLD_THB,
  computeCashflowRunway30Days,
  type ConsolidatedBranchRow,
  type MonthlyFinancialPoint,
  type RunRateAndForecastResult,
  type ScheduledCashOutflow,
  type ServiceUnitEconRow,
} from "@/lib/cfo-forecast";

function fmt(n: number): string {
  return n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function fmt0(n: number): string {
  return Math.round(n).toLocaleString("th-TH");
}

type ForecastTab = "forecast" | "cashflow" | "unit_econ" | "consolidated";

const VERDICT_META: Record<
  ServiceUnitEconRow["verdict"],
  { label: string; cls: string }
> = {
  star: {
    label: "กำไรเด่น",
    cls: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300",
  },
  healthy: {
    label: "กำไรดี",
    cls: "bg-sky-100 text-sky-800 dark:bg-sky-950/60 dark:text-sky-300",
  },
  thin: {
    label: "กำไรบาง",
    cls: "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300",
  },
  loss: {
    label: "ควรปรับราคา",
    cls: "bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300",
  },
};

export function ForecastClient({
  branchId,
  branchName,
  todayYmd,
  monthlyPoints,
  forecast,
  defaultStartingBankBalance,
  defaultAvgDailyInflow,
  defaultOutflows,
  unitEconomics,
  fallbackMaterialCostPerPair,
  avgLaborCostPerPair,
  consolidated,
}: {
  branchId: string;
  branchName: string;
  todayYmd: string;
  monthlyPoints: MonthlyFinancialPoint[];
  forecast: RunRateAndForecastResult;
  defaultStartingBankBalance: number;
  defaultAvgDailyInflow: number;
  defaultOutflows: ScheduledCashOutflow[];
  unitEconomics: ServiceUnitEconRow[];
  fallbackMaterialCostPerPair: number;
  avgLaborCostPerPair: number;
  consolidated: ConsolidatedBranchRow[];
}) {
  const [tab, setTab] = useState<ForecastTab>("forecast");

  // Interactive Cashflow Runway state (persisted per branch in localStorage)
  const storageKey = `cfo_cashflow_v1_${branchId}`;
  const [startingBalance, setStartingBalance] = useState<string>(
    String(Math.round(defaultStartingBankBalance * 100) / 100)
  );
  const [dailyInflow, setDailyInflow] = useState<string>(
    String(Math.round(defaultAvgDailyInflow))
  );
  const [outflows, setOutflows] = useState<ScheduledCashOutflow[]>(defaultOutflows);
  const [newBillDay, setNewBillDay] = useState<string>("5");
  const [newBillLabel, setNewBillLabel] = useState<string>("");
  const [newBillAmount, setNewBillAmount] = useState<string>("");
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            startingBalance?: string;
            dailyInflow?: string;
            outflows?: ScheduledCashOutflow[];
          };
          if (parsed.startingBalance !== undefined) setStartingBalance(parsed.startingBalance);
          if (parsed.dailyInflow !== undefined) setDailyInflow(parsed.dailyInflow);
          if (Array.isArray(parsed.outflows) && parsed.outflows.length > 0) {
            setOutflows(parsed.outflows);
          }
        }
      } catch {
        // ignore storage errors
      }
      setHydrated(true);
    });
    return () => window.cancelAnimationFrame(raf);
  }, [storageKey]);

  useEffect(() => {
    if (!hydrated) return;
    try {
      window.localStorage.setItem(
        storageKey,
        JSON.stringify({ startingBalance, dailyInflow, outflows })
      );
    } catch {
      // ignore storage errors
    }
  }, [hydrated, storageKey, startingBalance, dailyInflow, outflows]);

  const runway = useMemo(
    () =>
      computeCashflowRunway30Days({
        startYmd: todayYmd,
        startingBalance: Number(startingBalance) || 0,
        avgDailyInflow: Number(dailyInflow) || 0,
        scheduledOutflows: outflows,
      }),
    [todayYmd, startingBalance, dailyInflow, outflows]
  );

  const consolidatedTotals = useMemo(() => {
    return consolidated.reduce(
      (acc, r) => ({
        curRev: acc.curRev + r.currentMonthRevenue,
        curExp: acc.curExp + r.currentMonthExpense,
        curProfit: acc.curProfit + r.currentMonthProfit,
        ytdRev: acc.ytdRev + r.ytdRevenue,
        stockVal: acc.stockVal + r.stockValuation,
        bankBal: acc.bankBal + r.capitalBankBalance,
        loans: acc.loans + r.outstandingDirectorLoan,
      }),
      { curRev: 0, curExp: 0, curProfit: 0, ytdRev: 0, stockVal: 0, bankBal: 0, loans: 0 }
    );
  }, [consolidated]);

  function addCustomOutflow() {
    const amt = Number(newBillAmount);
    const day = Math.max(1, Math.min(31, Math.round(Number(newBillDay) || 1)));
    if (!newBillLabel.trim() || !Number.isFinite(amt) || amt <= 0) {
      toast.error("กรุณาระบุชื่อรายการและจำนวนเงินมากกว่า 0");
      return;
    }
    setOutflows((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        dayOfMonth: day,
        label: newBillLabel.trim(),
        amount: amt,
        kind: "custom",
      },
    ]);
    setNewBillLabel("");
    setNewBillAmount("");
  }

  function handleExportCfoWorkbook() {
    downloadJsonWorkbook(`CFO_Forecast_${branchName}_${todayYmd}.xlsx`, [
      {
        name: "พยากรณ์_3_เดือน",
        rows: forecast.next3Months.map((m) => ({
          เดือน: m.label,
          "คาดการณ์ต่ำสุด (-12%)": m.lowRevenue,
          "คาดการณ์ฐาน (Base)": m.baseRevenue,
          "คาดการณ์สูงสุด (+12%)": m.highRevenue,
          รายจ่ายประมาณการ: m.expectedExpense,
          "กำไรฐาน (Base)": m.baseProfit,
        })),
      },
      {
        name: "กระแสเงินสด_30_วัน",
        rows: runway.days.map((d) => ({
          วันที่: d.ymd,
          เงินเข้าเฉลี่ย: d.inflow,
          รายจ่ายตามกำหนด: d.outflow,
          คงเหลือสิ้นวัน: d.endingBalance,
          รายการจ่าย: d.events.join(" | ") || "-",
        })),
      },
      {
        name: "กำไรต่อบริการ",
        rows: unitEconomics.map((u) => ({
          บริการ: u.name,
          ราคาขาย: u.price,
          ต้นทุนวัสดุ: u.materialCost,
          ที่มาต้นทุน: u.materialSource === "formula" ? "สูตรจริง" : "ประมาณการเฉลี่ย",
          "กำไรขั้นต้น (%)": u.grossMarginPct,
          ค่าแรงเฉลี่ยต่อคู่: u.laborAlloc,
          กำไรสุทธิต่อคู่: u.netContribution,
          "กำไรหลังคอม 5%": u.netWithDropoff,
        })),
      },
      {
        name: "ภาพรวมทุกสาขา",
        rows: consolidated.map((c) => ({
          สาขา: c.branchName,
          นิติบุคคล: c.legalEntityName,
          รายได้เดือนนี้: c.currentMonthRevenue,
          รายจ่ายเดือนนี้: c.currentMonthExpense,
          กำไรเดือนนี้: c.currentMonthProfit,
          รายได้สะสมทั้งปี: c.ytdRevenue,
          "เพดาน VAT 1.8M (%)": c.vatUsagePct,
          มูลค่าคลัง: c.stockValuation,
          เงินยืมกรรมการคงค้าง: c.outstandingDirectorLoan,
        })),
      },
    ]);
    toast.success("ส่งออกรายงาน CFO Forecast (Excel) เรียบร้อยแล้ว");
  }

  return (
    <div className="space-y-5">
      {/* Top tab bar + Export button */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              { id: "forecast", label: "พยากรณ์รายได้ & กำไร", icon: TrendingUp },
              { id: "cashflow", label: "กระแสเงินสด 30 วัน", icon: Wallet },
              { id: "unit_econ", label: "กำไรต่อบริการ", icon: Calculator },
              { id: "consolidated", label: `รวมทุกสาขา (${consolidated.length})`, icon: Building2 },
            ] as const
          ).map((t) => {
            const Icon = t.icon;
            const active = tab === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`inline-flex h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold transition-colors ${
                  active
                    ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>

        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={handleExportCfoWorkbook}
          className="h-9 gap-1.5 bg-card text-xs font-medium"
        >
          <Download className="h-3.5 w-3.5" /> ส่งออก Excel (CFO)
        </Button>
      </div>

      {/* ════════════════════════════════════════════════════════════════
          TAB 1: RUN-RATE & 3-MONTH FORECAST
         ════════════════════════════════════════════════════════════════ */}
      {tab === "forecast" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs font-medium text-muted-foreground">
                คาดการณ์ยอดขายปิดเดือนนี้
              </div>
              <div className="mt-1.5 text-lg font-bold tabular-nums text-[#14532D] dark:text-emerald-400 sm:text-xl">
                ฿{fmt0(forecast.projectedRevenue)}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                จริง {forecast.daysElapsed}/{forecast.daysInMonth} วัน: ฿{fmt0(forecast.actualRevenue)}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs font-medium text-muted-foreground">
                คาดการณ์กำไรสุทธิเดือนนี้
              </div>
              <div
                className={`mt-1.5 text-lg font-bold tabular-nums sm:text-xl ${
                  forecast.projectedProfit >= 0
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-rose-700 dark:text-rose-400"
                }`}
              >
                {forecast.projectedProfit >= 0 ? "+" : ""}฿{fmt0(forecast.projectedProfit)}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                รายจ่ายประมาณการ ฿{fmt0(forecast.projectedExpense)}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs font-medium text-muted-foreground">
                แนวโน้มเติบโตเฉลี่ย/เดือน
              </div>
              <div className="mt-1.5 text-lg font-bold tabular-nums text-foreground sm:text-xl">
                {forecast.avgMonthlyGrowthPct >= 0 ? "+" : ""}
                {forecast.avgMonthlyGrowthPct}%
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                ปรับลดความผันผวน (Conservative)
              </div>
            </div>

            <div
              className={`rounded-xl border p-4 ${
                forecast.vatStatus === "critical"
                  ? "border-rose-300 bg-rose-50/70 dark:border-rose-800 dark:bg-rose-950/30"
                  : forecast.vatStatus === "watch"
                    ? "border-amber-300 bg-amber-50/70 dark:border-amber-800 dark:bg-amber-950/30"
                    : "border-border bg-card"
              }`}
            >
              <div className="text-xs font-medium text-muted-foreground">
                ระยะห่างเพดาน VAT 1.8 ล้าน/ปี
              </div>
              <div className="mt-1.5 text-lg font-bold tabular-nums text-foreground sm:text-xl">
                {forecast.vatUsagePct}%
              </div>
              <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full ${
                    forecast.vatStatus === "critical"
                      ? "bg-rose-600"
                      : forecast.vatStatus === "watch"
                        ? "bg-amber-500"
                        : "bg-[#14532D] dark:bg-emerald-500"
                  }`}
                  style={{ width: `${Math.min(100, forecast.vatUsagePct)}%` }}
                />
              </div>
              <div className="mt-1 text-[11px] text-muted-foreground tabular-nums">
                สะสมปีนี้ ฿{fmt0(forecast.ytdRevenue)} / ฿{fmt0(VAT_THRESHOLD_THB)}
              </div>
            </div>
          </div>

          {/* 3-Month Forward Forecast Table */}
          <section className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold text-foreground">
                พยากรณ์รายได้และกำไรล่วงหน้า 3 เดือน ({branchName})
              </h2>
              <p className="text-[11px] text-muted-foreground">
                แสดง 3 ระดับความเสี่ยง: ต่ำสุด (−12%) · ฐาน (Base) · สูงสุด (+12%) เทียบรายจ่ายเฉลี่ยล่าสุด
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-semibold">เดือนคาดการณ์</th>
                    <th className="px-3 py-2.5 text-right font-semibold">ต่ำสุด (−12%)</th>
                    <th className="px-3 py-2.5 text-right font-semibold">คาดการณ์ฐาน (Base)</th>
                    <th className="px-3 py-2.5 text-right font-semibold">สูงสุด (+12%)</th>
                    <th className="px-3 py-2.5 text-right font-semibold">รายจ่ายคาดการณ์</th>
                    <th className="px-4 py-2.5 text-right font-semibold">กำไรสุทธิ (Base)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {forecast.next3Months.map((m) => (
                    <tr key={m.ym} className="hover:bg-muted/25">
                      <td className="px-4 py-2.5 font-semibold text-foreground">{m.label}</td>
                      <td className="px-3 py-2.5 text-right text-muted-foreground">
                        ฿{fmt0(m.lowRevenue)}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-[#14532D] dark:text-emerald-400">
                        ฿{fmt0(m.baseRevenue)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-muted-foreground">
                        ฿{fmt0(m.highRevenue)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-rose-700 dark:text-rose-400">
                        ฿{fmt0(m.expectedExpense)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-bold ${
                          m.baseProfit >= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-rose-700 dark:text-rose-400"
                        }`}
                      >
                        {m.baseProfit >= 0 ? "+" : ""}฿{fmt0(m.baseProfit)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Historical 12-month Actual P&L table */}
          <section className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold text-foreground">
                ผลประกอบการจริง 12 เดือนย้อนหลัง (รายรับแยกโอน/สด vs รายจ่าย)
              </h2>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-semibold">เดือน</th>
                    <th className="px-3 py-2.5 text-right font-semibold">โอนเข้าบัญชี</th>
                    <th className="px-3 py-2.5 text-right font-semibold">เงินสด</th>
                    <th className="px-3 py-2.5 text-right font-semibold">รายรับรวม</th>
                    <th className="px-3 py-2.5 text-right font-semibold">รายจ่ายรวม</th>
                    <th className="px-4 py-2.5 text-right font-semibold">กำไรสุทธิ</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {[...monthlyPoints].reverse().map((p) => {
                    const net = p.revenue - p.expense;
                    return (
                      <tr key={p.ym} className="hover:bg-muted/25">
                        <td className="px-4 py-2 font-medium text-foreground">{p.label}</td>
                        <td className="px-3 py-2 text-right text-muted-foreground">฿{fmt0(p.transferRevenue)}</td>
                        <td className="px-3 py-2 text-right text-muted-foreground">฿{fmt0(p.cashRevenue)}</td>
                        <td className="px-3 py-2 text-right font-semibold text-foreground">฿{fmt0(p.revenue)}</td>
                        <td className="px-3 py-2 text-right text-rose-700 dark:text-rose-400">฿{fmt0(p.expense)}</td>
                        <td
                          className={`px-4 py-2 text-right font-bold ${
                            net >= 0
                              ? "text-emerald-700 dark:text-emerald-400"
                              : "text-rose-700 dark:text-rose-400"
                          }`}
                        >
                          {net >= 0 ? "+" : ""}฿{fmt0(net)}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
          TAB 2: 30-DAY CASHFLOW RUNWAY
         ════════════════════════════════════════════════════════════════ */}
      {tab === "cashflow" && (
        <div className="space-y-4">
          {runway.hasShortfall ? (
            <div className="flex items-start gap-2.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-xs text-rose-950 dark:border-rose-800 dark:bg-rose-950/35 dark:text-rose-200">
              <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
              <div>
                <p className="font-semibold">
                  ⚠️ แจ้งเตือนเงินสดตึงตัวในอีก 30 วัน — ยอดต่ำสุดติดลบ ฿{fmt(runway.shortfallAmount)} (วันที่ {runway.minBalanceYmd})
                </p>
                <p className="mt-0.5 text-[11px] opacity-90">
                  แนะนำสำรองเงินหรือชะลอบิลที่ยังไม่เร่งด่วนอย่างน้อย ฿{fmt(runway.shortfallAmount + 10000)} เพื่อความปลอดภัย
                </p>
              </div>
            </div>
          ) : (
            <div className="flex items-start gap-2.5 rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-950 dark:border-emerald-800 dark:bg-emerald-950/35 dark:text-emerald-200">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" />
              <div>
                <p className="font-semibold">
                  กระแสเงินสด 30 วันปลอดภัย — จุดต่ำสุดยังเหลือ ฿{fmt(runway.minBalance)} (วันที่ {runway.minBalanceYmd})
                </p>
                <p className="mt-0.5 text-[11px] opacity-90">
                  คาดการณ์สิ้นสุด 30 วันคงเหลือ ฿{fmt(runway.endingBalance30d)} (เงินเข้า ฿{fmt0(runway.totalInflow30d)} − รายจ่าย ฿{fmt0(runway.totalOutflow30d)})
                </p>
              </div>
            </div>
          )}

          {/* Controls */}
          <div className="grid gap-4 lg:grid-cols-2">
            <div className="space-y-3 rounded-xl border border-border bg-card p-4 text-xs">
              <h3 className="text-sm font-semibold text-foreground">
                1) ตั้งต้นยอดเงินในบัญชีวันนี้ & เงินเข้าเฉลี่ย
              </h3>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="cf-start" className="text-xs">ยอดเงินคงเหลือในบัญชีวันนี้ (บาท)</Label>
                  <Input
                    id="cf-start"
                    type="number"
                    step="0.01"
                    value={startingBalance}
                    onChange={(e) => setStartingBalance(e.target.value)}
                    className="h-9 font-mono text-sm font-semibold"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    กรอกยอดจริงจาก K BIZ วันนี้ (บันทึกอัตโนมัติในเครื่องนี้)
                  </p>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="cf-inflow" className="text-xs">ยอดเงินโอนเข้าเฉลี่ยต่อวัน (บาท)</Label>
                  <Input
                    id="cf-inflow"
                    type="number"
                    step="1"
                    value={dailyInflow}
                    onChange={(e) => setDailyInflow(e.target.value)}
                    className="h-9 font-mono text-sm font-semibold"
                  />
                  <p className="text-[10px] text-muted-foreground">
                    ค่าเฉลี่ยจริง 60 วันล่าสุด: ฿{fmt0(defaultAvgDailyInflow)}/วัน
                  </p>
                </div>
              </div>
            </div>

            <div className="space-y-3 rounded-xl border border-border bg-card p-4 text-xs">
              <h3 className="text-sm font-semibold text-foreground">
                2) รายจ่ายบังคับ & บิลรอจ่ายใน 30 วันข้างหน้า
              </h3>
              <div className="divide-y divide-border rounded-lg border border-border">
                {outflows.map((o) => (
                  <div key={o.id} className="flex items-center justify-between gap-2 px-3 py-2">
                    <div className="min-w-0">
                      <span className="mr-1.5 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold">
                        วันที่ {o.dayOfMonth}
                      </span>
                      <span className="font-medium text-foreground">{o.label}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Input
                        type="number"
                        value={o.amount}
                        onChange={(e) => {
                          const v = Number(e.target.value) || 0;
                          setOutflows((prev) =>
                            prev.map((row) => (row.id === o.id ? { ...row, amount: v } : row))
                          );
                        }}
                        className="h-7 w-24 text-right font-mono text-xs"
                      />
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setOutflows((prev) => prev.filter((r) => r.id !== o.id))}
                        className="h-7 w-7 p-0 text-muted-foreground hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-12 gap-1.5">
                <Input
                  type="number"
                  min={1}
                  max={31}
                  value={newBillDay}
                  onChange={(e) => setNewBillDay(e.target.value)}
                  placeholder="วันที่"
                  className="col-span-2 h-8 text-center text-xs"
                />
                <Input
                  value={newBillLabel}
                  onChange={(e) => setNewBillLabel(e.target.value)}
                  placeholder="เพิ่มบิลรอจ่าย เช่น ค่าป้ายไฟ / บิลดีดี"
                  className="col-span-6 h-8 text-xs"
                />
                <Input
                  type="number"
                  value={newBillAmount}
                  onChange={(e) => setNewBillAmount(e.target.value)}
                  placeholder="บาท"
                  className="col-span-3 h-8 text-right font-mono text-xs"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={addCustomOutflow}
                  className="col-span-1 h-8 bg-[#14532D] p-0 text-white"
                >
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
            </div>
          </div>

          {/* 30-Day Daily Timeline */}
          <section className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-3">
              <h3 className="text-sm font-semibold text-foreground">
                ตารางกระแสเงินสดรายวัน (30 วันข้างหน้า)
              </h3>
            </div>
            <div className="max-h-96 overflow-auto">
              <table className="w-full text-xs">
                <thead className="sticky top-0 border-b border-border bg-muted/90 text-muted-foreground backdrop-blur">
                  <tr>
                    <th className="px-4 py-2 text-left font-semibold">วันที่</th>
                    <th className="px-3 py-2 text-right font-semibold">เงินเข้า</th>
                    <th className="px-3 py-2 text-right font-semibold">รายจ่าย</th>
                    <th className="px-3 py-2 text-left font-semibold">รายการครบกำหนด</th>
                    <th className="px-4 py-2 text-right font-semibold">คงเหลือสิ้นวัน</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {runway.days.map((d) => (
                    <tr
                      key={d.ymd}
                      className={
                        d.endingBalance < 0
                          ? "bg-rose-50/80 dark:bg-rose-950/30"
                          : d.outflow > 0
                            ? "bg-amber-50/40 dark:bg-amber-950/15"
                            : ""
                      }
                    >
                      <td className="px-4 py-2 whitespace-nowrap font-medium text-foreground">
                        {d.dayLabel}
                      </td>
                      <td className="px-3 py-2 text-right text-emerald-700 dark:text-emerald-400">
                        +฿{fmt0(d.inflow)}
                      </td>
                      <td className="px-3 py-2 text-right text-rose-700 dark:text-rose-400">
                        {d.outflow > 0 ? `-฿${fmt0(d.outflow)}` : "—"}
                      </td>
                      <td className="px-3 py-2 text-[11px] text-muted-foreground">
                        {d.events.length > 0 ? d.events.join(" · ") : "—"}
                      </td>
                      <td
                        className={`px-4 py-2 text-right font-bold ${
                          d.endingBalance < 0
                            ? "text-rose-700 dark:text-rose-400"
                            : "text-foreground"
                        }`}
                      >
                        ฿{fmt(d.endingBalance)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
          TAB 3: UNIT ECONOMICS (MARGIN PER SERVICE)
         ════════════════════════════════════════════════════════════════ */}
      {tab === "unit_econ" && (
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/25 px-4 py-3 text-xs">
            <div className="text-muted-foreground">
              สมมติฐานจากข้อมูลจริง 3 เดือนล่าสุด:{" "}
              <strong className="text-foreground">ค่าแรงเฉลี่ย ฿{fmt(avgLaborCostPerPair)}/คู่</strong>{" "}
              ·{" "}
              <strong className="text-foreground">
                ค่าน้ำยา/วัสดุเฉลี่ย ฿{fmt(fallbackMaterialCostPerPair)}/คู่
              </strong>{" "}
              *(หากตั้งสูตรใช้วัสดุในหน้าตั้งค่า ระบบจะดึงต้นทุนจริงตามสูตรทันที)*
            </div>
          </div>

          <section className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-semibold">บริการ</th>
                    <th className="px-3 py-2.5 text-right font-semibold">ราคาขาย</th>
                    <th className="px-3 py-2.5 text-right font-semibold">ค่าน้ำยา/วัสดุ</th>
                    <th className="px-3 py-2.5 text-right font-semibold">กำไรขั้นต้น</th>
                    <th className="px-3 py-2.5 text-right font-semibold">หักค่าแรงเฉลี่ย</th>
                    <th className="px-3 py-2.5 text-right font-semibold">ถ้าผ่าน Drop-off (−5%)</th>
                    <th className="px-4 py-2.5 text-center font-semibold">ประเมิน</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {unitEconomics.map((row) => {
                    const v = VERDICT_META[row.verdict];
                    return (
                      <tr key={row.serviceId} className="hover:bg-muted/25">
                        <td className="px-4 py-2.5">
                          <div className="font-semibold text-foreground">{row.name}</div>
                          <div className="text-[10px] text-muted-foreground">
                            {row.materialSource === "formula" ? "✓ ต้นทุนจากสูตรจริง" : "ประมาณการจากค่าเฉลี่ย"}
                          </div>
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-foreground">
                          ฿{fmt(row.price)}
                        </td>
                        <td className="px-3 py-2.5 text-right text-muted-foreground">
                          ฿{fmt(row.materialCost)}
                        </td>
                        <td className="px-3 py-2.5 text-right font-medium text-emerald-700 dark:text-emerald-400">
                          ฿{fmt(row.grossMargin)} ({row.grossMarginPct}%)
                        </td>
                        <td
                          className={`px-3 py-2.5 text-right font-bold ${
                            row.netContribution >= 0
                              ? "text-[#14532D] dark:text-emerald-300"
                              : "text-rose-700 dark:text-rose-400"
                          }`}
                        >
                          ฿{fmt(row.netContribution)} ({row.netContributionPct}%)
                        </td>
                        <td className="px-3 py-2.5 text-right text-muted-foreground">
                          ฿{fmt(row.netWithDropoff)}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <span className={`inline-block rounded-full px-2 py-0.5 text-[10px] font-semibold ${v.cls}`}>
                            {v.label}
                          </span>
                        </td>
                      </tr>
                    );
                  })}
                  {unitEconomics.length === 0 && (
                    <tr>
                      <td colSpan={7} className="px-4 py-8 text-center text-muted-foreground">
                        ยังไม่มีรายการบริการที่ตั้งราคาไว้ในสาขานี้
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}

      {/* ════════════════════════════════════════════════════════════════
          TAB 4: MULTI-BRANCH CONSOLIDATED VIEW
         ════════════════════════════════════════════════════════════════ */}
      {tab === "consolidated" && (
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs font-medium text-muted-foreground">รายได้รวมทุกสาขา (เดือนนี้)</div>
              <div className="mt-1.5 text-lg font-bold tabular-nums text-[#14532D] dark:text-emerald-400 sm:text-xl">
                ฿{fmt0(consolidatedTotals.curRev)}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                สะสมทั้งปี: ฿{fmt0(consolidatedTotals.ytdRev)}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs font-medium text-muted-foreground">กำไรสุทธิรวมทุกสาขา (เดือนนี้)</div>
              <div
                className={`mt-1.5 text-lg font-bold tabular-nums sm:text-xl ${
                  consolidatedTotals.curProfit >= 0
                    ? "text-emerald-700 dark:text-emerald-400"
                    : "text-rose-700 dark:text-rose-400"
                }`}
              >
                {consolidatedTotals.curProfit >= 0 ? "+" : ""}฿{fmt0(consolidatedTotals.curProfit)}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
                รายจ่ายรวม: ฿{fmt0(consolidatedTotals.curExp)}
              </div>
            </div>

            <div className="rounded-xl border border-border bg-card p-4">
              <div className="text-xs font-medium text-muted-foreground">มูลค่าคลัง + งบลงทุนรวม</div>
              <div className="mt-1.5 text-lg font-bold tabular-nums text-foreground sm:text-xl">
                ฿{fmt0(consolidatedTotals.stockVal)}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                จาก {consolidated.length} สาขาที่เปิดใช้งาน
              </div>
            </div>

            <div className="rounded-xl border border-amber-300/80 bg-amber-50/50 p-4 dark:border-amber-800/60 dark:bg-amber-950/20">
              <div className="flex items-center justify-between text-xs font-medium text-amber-900 dark:text-amber-300">
                <span>เงินยืมกรรมการคงค้างรวม</span>
                <AlertTriangle className="h-4 w-4 text-amber-600" />
              </div>
              <div className="mt-1.5 text-lg font-bold tabular-nums text-rose-700 dark:text-rose-400 sm:text-xl">
                ฿{fmt0(consolidatedTotals.loans)}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">รวมทุกนิติบุคคล</div>
            </div>
          </div>

          <section className="overflow-hidden rounded-xl border border-border bg-card">
            <div className="border-b border-border px-4 py-3">
              <h2 className="text-sm font-semibold text-foreground">
                เปรียบเทียบทุกสาขา & เพดาน VAT 1.8 ล้านบาท/ปี (แยกตามนิติบุคคล)
              </h2>
              <p className="text-[11px] text-muted-foreground">
                ตามกฎหมายไทย เพดาน VAT 1.8 ล้านบาทนับแยกตามแต่ละนิติบุคคล ไม่ได้นำมาบวกรวมข้ามบริษัท
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                  <tr>
                    <th className="px-4 py-2.5 text-left font-semibold">สาขา / นิติบุคคล</th>
                    <th className="px-3 py-2.5 text-right font-semibold">รายได้เดือนนี้</th>
                    <th className="px-3 py-2.5 text-right font-semibold">รายจ่ายเดือนนี้</th>
                    <th className="px-3 py-2.5 text-right font-semibold">กำไรเดือนนี้</th>
                    <th className="px-3 py-2.5 text-right font-semibold">รายได้ทั้งปี / VAT 1.8M</th>
                    <th className="px-3 py-2.5 text-right font-semibold">คงเหลือ บช. เงินทุน</th>
                    <th className="px-4 py-2.5 text-right font-semibold">เงินยืม กก. ค้าง</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {consolidated.map((c) => (
                    <tr key={c.branchId} className="hover:bg-muted/25">
                      <td className="px-4 py-2.5">
                        <div className="font-semibold text-foreground">{c.branchName}</div>
                        <div className="text-[10px] text-muted-foreground">{c.legalEntityName}</div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-foreground">
                        ฿{fmt0(c.currentMonthRevenue)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-rose-700 dark:text-rose-400">
                        ฿{fmt0(c.currentMonthExpense)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-bold ${
                          c.currentMonthProfit >= 0
                            ? "text-emerald-700 dark:text-emerald-400"
                            : "text-rose-700 dark:text-rose-400"
                        }`}
                      >
                        {c.currentMonthProfit >= 0 ? "+" : ""}฿{fmt0(c.currentMonthProfit)}
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        <div className="font-semibold text-foreground">
                          ฿{fmt0(c.ytdRevenue)}{" "}
                          <span
                            className={`text-[10px] ${
                              c.vatUsagePct >= 90
                                ? "text-rose-600"
                                : c.vatUsagePct >= 75
                                  ? "text-amber-600"
                                  : "text-emerald-700"
                            }`}
                          >
                            ({c.vatUsagePct}%)
                          </span>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right text-foreground">
                        ฿{fmt0(c.capitalBankBalance)}
                      </td>
                      <td
                        className={`px-4 py-2.5 text-right font-semibold ${
                          c.outstandingDirectorLoan > 0
                            ? "text-rose-700 dark:text-rose-400"
                            : "text-muted-foreground"
                        }`}
                      >
                        {c.outstandingDirectorLoan > 0 ? `฿${fmt0(c.outstandingDirectorLoan)}` : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
