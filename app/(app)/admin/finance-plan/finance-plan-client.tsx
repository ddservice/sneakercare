"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertCircle,
  ArrowLeft,
  Calculator,
  CheckCircle2,
  ChevronDown,
  Download,
  Lock,
  Plus,
  Trash2,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { downloadJsonWorkbook } from "@/lib/spreadsheet";
import type { CapitalLedgerSummary } from "@/lib/capital-ledger";

export type PayerSummary = {
  payer: string;
  count: number;
  totalValue: number;
  capexValue: number;
  depositValue: number;
  consumableValue: number;
};

export type FinancePlanItem = {
  sku: string;
  name: string;
  category: string;
  bucket: "deposit" | "capex" | "consumable";
  qty: number;
  unit: string;
  unitCost: number;
  totalValue: number;
  paidBy: string;
  purchaseDate: string;
  supplier: string;
  referenceNote: string;
};

type PartnerRow = {
  id: string;
  name: string;
  sharePct: number;
};

type SavedPlan = {
  monthlyRent: number;
  utilities: number;
  payroll: number;
  accountingFee: number;
  otherFixed: number;
  pendingPayable: number;
  grossMarginPct: number;
  avgTicket: number;
  openDaysPerMonth: number;
  targetOrdersPerDay: number;
  paidUpCapital: number;
  settlementMode: "reimburse" | "net";
  includeDepositInPayback: boolean;
  partners: PartnerRow[];
};

const VAT_THRESHOLD_YEARLY = 1_800_000;

function money(n: number) {
  return n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function money0(n: number) {
  return Math.round(n).toLocaleString("th-TH");
}

function bucketLabel(bucket: "deposit" | "capex" | "consumable") {
  if (bucket === "deposit") return "เงินประกันสถานที่ (ได้คืน)";
  if (bucket === "capex") return "งบลงทุน (CapEx)";
  return "สต๊อกหมุนเวียน / ค่าใช้จ่ายเริ่มต้น";
}

function buildDefaultPartners(payers: PayerSummary[]): PartnerRow[] {
  const realPayers = payers.filter((p) => p.payer !== "ไม่ระบุผู้จ่าย" && p.payer !== "บัญชีร้าน");
  if (realPayers.length === 0) {
    return [
      { id: "p-1", name: "ผู้ถือหุ้น 1", sharePct: 50 },
      { id: "p-2", name: "ผู้ถือหุ้น 2", sharePct: 50 },
    ];
  }
  if (realPayers.length === 1) {
    return [{ id: "p-1", name: realPayers[0].payer, sharePct: 100 }];
  }
  const even = Math.floor((100 / realPayers.length) * 100) / 100;
  return realPayers.map((p, idx) => ({
    id: `p-${idx + 1}`,
    name: p.payer,
    sharePct:
      idx === realPayers.length - 1
        ? Math.round((100 - even * (realPayers.length - 1)) * 100) / 100
        : even,
  }));
}

export function FinancePlanClient({
  branchId,
  branchName,
  capexTotal,
  depositTotal,
  consumableTotal,
  grandTotal,
  payers,
  lineItems,
  capitalLedger,
  defaultPendingPayable,
  defaultMonthlyRent,
}: {
  branchId: string;
  branchName: string;
  capexTotal: number;
  depositTotal: number;
  consumableTotal: number;
  grandTotal: number;
  payers: PayerSummary[];
  lineItems: FinancePlanItem[];
  capitalLedger: CapitalLedgerSummary;
  defaultPendingPayable: number;
  defaultMonthlyRent: number;
}) {
  const storageKey = `ddcare_finance_plan_v1_${branchId}`;

  const [monthlyRent, setMonthlyRent] = useState(defaultMonthlyRent);
  const [utilities, setUtilities] = useState(3000);
  const [payroll, setPayroll] = useState(0);
  const [accountingFee, setAccountingFee] = useState(3500);
  const [otherFixed, setOtherFixed] = useState(0);
  const [pendingPayable, setPendingPayable] = useState(defaultPendingPayable);
  const [grossMarginPct, setGrossMarginPct] = useState(80);
  const [avgTicket, setAvgTicket] = useState(300);
  const [openDaysPerMonth, setOpenDaysPerMonth] = useState(26);
  const [targetOrdersPerDay, setTargetOrdersPerDay] = useState(5);
  const [paidUpCapital, setPaidUpCapital] = useState(200000);
  const [settlementMode, setSettlementMode] = useState<"reimburse" | "net">("reimburse");
  const [includeDepositInPayback, setIncludeDepositInPayback] = useState(false);
  const [partners, setPartners] = useState<PartnerRow[]>(() => buildDefaultPartners(payers));
  const [hydrated, setHydrated] = useState(false);

  // Load saved assumptions per branch after hydration (avoids SSR mismatch & sync setState in effect)
  useEffect(() => {
    const raf = window.requestAnimationFrame(() => {
      try {
        const raw = window.localStorage.getItem(storageKey);
        if (raw) {
          const parsed = JSON.parse(raw) as Partial<SavedPlan>;
          if (typeof parsed.monthlyRent === "number") setMonthlyRent(parsed.monthlyRent);
          if (typeof parsed.utilities === "number") setUtilities(parsed.utilities);
          if (typeof parsed.payroll === "number") setPayroll(parsed.payroll);
          if (typeof parsed.accountingFee === "number") setAccountingFee(parsed.accountingFee);
          if (typeof parsed.otherFixed === "number") setOtherFixed(parsed.otherFixed);
          if (typeof parsed.pendingPayable === "number") setPendingPayable(parsed.pendingPayable);
          if (typeof parsed.grossMarginPct === "number") setGrossMarginPct(parsed.grossMarginPct);
          if (typeof parsed.avgTicket === "number") setAvgTicket(parsed.avgTicket);
          if (typeof parsed.openDaysPerMonth === "number") setOpenDaysPerMonth(parsed.openDaysPerMonth);
          if (typeof parsed.targetOrdersPerDay === "number") setTargetOrdersPerDay(parsed.targetOrdersPerDay);
          if (typeof parsed.paidUpCapital === "number") setPaidUpCapital(parsed.paidUpCapital);
          if (parsed.settlementMode === "reimburse" || parsed.settlementMode === "net") {
            setSettlementMode(parsed.settlementMode);
          }
          if (typeof parsed.includeDepositInPayback === "boolean") {
            setIncludeDepositInPayback(parsed.includeDepositInPayback);
          }
          if (Array.isArray(parsed.partners) && parsed.partners.length > 0) {
            setPartners(parsed.partners);
          }
        }
      } catch {
        // Ignore storage errors
      } finally {
        setHydrated(true);
      }
    });
    return () => window.cancelAnimationFrame(raf);
  }, [storageKey]);

  // Persist assumptions per branch
  useEffect(() => {
    if (!hydrated) return;
    try {
      const payload: SavedPlan = {
        monthlyRent,
        utilities,
        payroll,
        accountingFee,
        otherFixed,
        pendingPayable,
        grossMarginPct,
        avgTicket,
        openDaysPerMonth,
        targetOrdersPerDay,
        paidUpCapital,
        settlementMode,
        includeDepositInPayback,
        partners,
      };
      window.localStorage.setItem(storageKey, JSON.stringify(payload));
    } catch {
      // Ignore storage quota errors
    }
  }, [
    hydrated,
    storageKey,
    monthlyRent,
    utilities,
    payroll,
    accountingFee,
    otherFixed,
    pendingPayable,
    grossMarginPct,
    avgTicket,
    openDaysPerMonth,
    targetOrdersPerDay,
    paidUpCapital,
    settlementMode,
    includeDepositInPayback,
    partners,
  ]);

  // ── Calculations ──
  const fixedCostPerMonth =
    Math.max(0, monthlyRent) +
    Math.max(0, utilities) +
    Math.max(0, payroll) +
    Math.max(0, accountingFee) +
    Math.max(0, otherFixed);

  const marginRatio = Math.max(0.05, Math.min(1, grossMarginPct / 100));
  const safeDays = Math.max(1, openDaysPerMonth);
  const safeTicket = Math.max(1, avgTicket);

  const breakEvenSalesMonth = fixedCostPerMonth / marginRatio;
  const breakEvenSalesDay = breakEvenSalesMonth / safeDays;
  const breakEvenOrdersMonth = Math.ceil(breakEvenSalesMonth / safeTicket);
  const breakEvenOrdersDay = breakEvenOrdersMonth / safeDays;

  const projectedOrdersMonth = Math.max(0, targetOrdersPerDay) * safeDays;
  const projectedSalesMonth = projectedOrdersMonth * safeTicket;
  const projectedSalesYear = projectedSalesMonth * 12;
  const projectedGrossProfit = projectedSalesMonth * marginRatio;
  const projectedNetProfitMonth = projectedGrossProfit - fixedCostPerMonth;

  const totalInvestmentWithPending = Math.round((grandTotal + Math.max(0, pendingPayable)) * 100) / 100;
  const paybackTarget = includeDepositInPayback
    ? totalInvestmentWithPending
    : Math.max(0, Math.round((totalInvestmentWithPending - depositTotal) * 100) / 100);
  const paybackMonths = projectedNetProfitMonth > 0 ? paybackTarget / projectedNetProfitMonth : null;

  const vatPct = Math.min(150, (projectedSalesYear / VAT_THRESHOLD_YEARLY) * 100);
  const recommendedReserve3m = fixedCostPerMonth * 3;
  const recommendedCapital = Math.ceil((totalInvestmentWithPending + recommendedReserve3m) / 10000) * 10000;

  // Withholding tax on rent (5%)
  const rentWht5 = Math.round(Math.max(0, monthlyRent) * 0.05 * 100) / 100;
  const rentNetTransfer = Math.round((Math.max(0, monthlyRent) - rentWht5) * 100) / 100;

  // Partner lookup from live DB payers & capital movements ledger
  const payerValueMap = useMemo(() => {
    const m = new Map<string, PayerSummary>();
    for (const p of payers) {
      m.set(p.payer.trim().toLowerCase(), p);
    }
    return m;
  }, [payers]);

  const ledgerPartnerMap = useMemo(() => {
    const m = new Map<string, CapitalLedgerSummary["partners"][number]>();
    for (const p of capitalLedger.partners) {
      m.set(p.partner.trim().toLowerCase(), p);
    }
    return m;
  }, [capitalLedger.partners]);

  const totalSharePct = Math.round(partners.reduce((s, p) => s + (Number(p.sharePct) || 0), 0) * 100) / 100;
  const shareValid = Math.abs(totalSharePct - 100) < 0.01;

  const partnerRows = useMemo(() => {
    return partners.map((p) => {
      const key = p.name.trim().toLowerCase();
      const matched = payerValueMap.get(key);
      const ledgerRow = ledgerPartnerMap.get(key);
      const advanced = matched?.totalValue ?? 0;
      const capitalPaidIn = ledgerRow?.capitalTransferredIn ?? 0;
      const reimbursed = ledgerRow?.reimbursedOut ?? 0;
      const equityDue = Math.round(Math.max(0, paidUpCapital) * ((Number(p.sharePct) || 0) / 100) * 100) / 100;
      const remainingEquityToTransfer = Math.round(Math.max(0, equityDue - capitalPaidIn) * 100) / 100;
      const remainingReimburse = Math.round(Math.max(0, advanced - reimbursed) * 100) / 100;
      const netTransfer = Math.round(((equityDue - capitalPaidIn) - (advanced - reimbursed)) * 100) / 100;
      return {
        ...p,
        advanced,
        capitalPaidIn,
        reimbursed,
        remainingEquityToTransfer,
        remainingReimburse,
        itemCount: matched?.count ?? 0,
        equityDue,
        netTransfer,
      };
    });
  }, [partners, payerValueMap, ledgerPartnerMap, paidUpCapital]);

  const totalAdvancedByPartners = Math.round(partnerRows.reduce((s, r) => s + r.advanced, 0) * 100) / 100;
  const totalRemainingEquity = Math.round(partnerRows.reduce((s, r) => s + r.remainingEquityToTransfer, 0) * 100) / 100;
  const totalRemainingReimburse = Math.round(partnerRows.reduce((s, r) => s + r.remainingReimburse, 0) * 100) / 100;
  const cashLeftAfterReimburse = Math.round((paidUpCapital - totalAdvancedByPartners) * 100) / 100;
  const cashLeftAfterPending = Math.round((cashLeftAfterReimburse - Math.max(0, pendingPayable)) * 100) / 100;
  const runwayMonths = fixedCostPerMonth > 0 ? cashLeftAfterPending / fixedCostPerMonth : null;

  function addPartner() {
    setPartners((prev) => [
      ...prev,
      { id: `p-${Date.now()}`, name: `ผู้ถือหุ้น ${prev.length + 1}`, sharePct: 0 },
    ]);
  }

  function removePartner(id: string) {
    setPartners((prev) => (prev.length <= 1 ? prev : prev.filter((p) => p.id !== id)));
  }

  function updatePartner(id: string, patch: Partial<PartnerRow>) {
    setPartners((prev) => prev.map((p) => (p.id === id ? { ...p, ...patch } : p)));
  }

  function applyTwoPartnerSplit(firstPct: number) {
    if (partners.length !== 2) return;
    setPartners([
      { ...partners[0], sharePct: firstPct },
      { ...partners[1], sharePct: 100 - firstPct },
    ]);
  }

  function handleExportAccountantExcel() {
    const summarySheet = [
      { หัวข้อ: "สาขา", ค่า: branchName, หน่วย: "" },
      { หัวข้อ: "งบลงทุนเปิดร้าน (CapEx)", ค่า: capexTotal, หน่วย: "บาท" },
      { หัวข้อ: "เงินประกันสถานที่ (ได้คืนเมื่อครบสัญญา)", ค่า: depositTotal, หน่วย: "บาท" },
      { หัวข้อ: "สต๊อกหมุนเวียน / ค่าใช้จ่ายเริ่มต้น", ค่า: consumableTotal, หน่วย: "บาท" },
      { หัวข้อ: "รวมจ่ายไปแล้วจริงในระบบ", ค่า: grandTotal, หน่วย: "บาท" },
      { หัวข้อ: "ยอดค้างจ่ายที่รอชำระเพิ่ม", ค่า: pendingPayable, หน่วย: "บาท" },
      { หัวข้อ: "รวมงบลงทุนทั้งหมด", ค่า: totalInvestmentWithPending, หน่วย: "บาท" },
      { หัวข้อ: "ค่าใช้จ่ายคงที่รวมต่อเดือน (Fixed Cost)", ค่า: fixedCostPerMonth, หน่วย: "บาท/เดือน" },
      { หัวข้อ: "อัตรากำไรขั้นต้น (Gross Margin)", ค่า: grossMarginPct, หน่วย: "%" },
      { หัวข้อ: "จุดคุ้มทุนยอดขายต่อเดือน", ค่า: Math.round(breakEvenSalesMonth), หน่วย: "บาท/เดือน" },
      { หัวข้อ: "จุดคุ้มทุนจำนวนคู่/เดือน", ค่า: breakEvenOrdersMonth, หน่วย: "คู่/เดือน" },
      { หัวข้อ: "ทุนจดทะเบียนชำระแล้วที่ตั้งไว้", ค่า: paidUpCapital, หน่วย: "บาท" },
      { หัวข้อ: "โอนเข้า บช. บริษัทแล้วจริง (สมุดเงินทุน)", ค่า: capitalLedger.totalIn, หน่วย: "บาท" },
      { หัวข้อ: "โอนออกจาก บช. บริษัทแล้วจริง (สมุดเงินทุน)", ค่า: capitalLedger.totalOut, หน่วย: "บาท" },
      { หัวข้อ: "เงินสดคงเหลือใน บช. บริษัทปัจจุบัน", ค่า: capitalLedger.bankBalance, หน่วย: "บาท" },
      { หัวข้อ: "เงินสดคงเหลือหลังคืนเงินทดรองจ่าย", ค่า: cashLeftAfterReimburse, หน่วย: "บาท" },
      { หัวข้อ: "เงินสดคงเหลือหลังหักยอดค้างจ่าย", ค่า: cashLeftAfterPending, หน่วย: "บาท" },
      { หัวข้อ: "หัก ณ ที่จ่ายค่าเช่า 5% (ภ.ง.ด.3)", ค่า: rentWht5, หน่วย: "บาท/เดือน" },
    ];

    const partnerSheet = partnerRows.map((p) => ({
      ชื่อผู้ถือหุ้น: p.name,
      "สัดส่วนหุ้น (%)": p.sharePct,
      "ค่าหุ้นที่ต้องชำระ (บาท)": p.equityDue,
      "โอนเข้า บช. บริษัทแล้ว (บาท)": p.capitalPaidIn,
      "จำนวนรายการที่จ่ายสำรอง": p.itemCount,
      "ยอดจ่ายสำรองไปแล้ว (บาท)": p.advanced,
      "เบิกคืน/จ่ายแทนแล้ว (บาท)": p.reimbursed,
      "เหลือโอนเข้าบัญชีบริษัท (วิธีแนะนำ - บาท)": p.remainingEquityToTransfer,
      "เหลือเบิกคืนจากบริษัท (วิธีแนะนำ - บาท)": p.remainingReimburse,
      "ส่วนต่างสุทธิคงเหลือ (บวก=โอนเพิ่ม / ลบ=รับคืน)": p.netTransfer,
    }));

    const detailSheet = lineItems.map((item, idx) => ({
      ลำดับ: idx + 1,
      วันที่: item.purchaseDate || "-",
      รหัสSKU: item.sku,
      ผู้จ่าย: item.paidBy,
      ประเภทบัญชี: bucketLabel(item.bucket),
      หมวดหมู่: item.category,
      รายการ: item.name,
      ร้านค้า: item.supplier || "-",
      จำนวน: item.qty,
      หน่วย: item.unit,
      "ราคาต่อหน่วย (บาท)": item.unitCost,
      "ยอดรวมสุทธิ (บาท)": item.totalValue,
      เลขอ้างอิง_หมายเหตุ: item.referenceNote || "-",
    }));

    downloadJsonWorkbook(
      `DD-Care_FinancePlan_${new Date().toISOString().slice(0, 10)}.xlsx`,
      [
        { name: "สรุปแผนลงทุนและคุ้มทุน", rows: summarySheet },
        { name: "สรุปหุ้นส่วนและเบิกคืน", rows: partnerSheet },
        { name: "รายการต้นทุนทั้งหมด", rows: detailSheet },
      ]
    );
    toast.success("ดาวน์โหลดไฟล์ Excel สำหรับส่งสำนักงานบัญชีแล้ว");
  }

  return (
    <div className="space-y-5">
      {/* Top Action Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-border bg-card px-4 py-2.5">
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="inline-flex items-center gap-1 rounded-full border border-[#C5DFCE] bg-[#EEF5F0] px-2.5 py-0.5 font-semibold text-[#14532D] dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <Lock className="h-3 w-3" /> Super Admin เท่านั้น
          </span>
          <span className="hidden sm:inline">ตัวเลขการจำลองจะถูกบันทึกไว้ในเครื่องอัตโนมัติ (ไม่กระทบข้อมูลบัญชีจริง)</span>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Link href="/inventory">
            <Button variant="outline" size="sm" className="h-9 gap-1.5 text-xs">
              <ArrowLeft className="h-3.5 w-3.5" /> กลับหน้าคลัง
            </Button>
          </Link>
          <Button
            size="sm"
            onClick={handleExportAccountantExcel}
            className="h-9 gap-1.5 bg-[#14532D] text-xs text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
          >
            <Download className="h-3.5 w-3.5" /> ส่งออก Excel (สนง.บัญชี)
          </Button>
        </div>
      </div>

      {/* 1. Live Investment Overview */}
      <section className="grid grid-cols-2 overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_2px_rgba(28,25,23,0.04)] divide-y divide-border/80 sm:divide-y-0 sm:divide-x lg:grid-cols-4">
        <div className="col-span-2 px-4 py-4 sm:col-span-1 sm:px-5">
          <p className="text-xs font-medium text-muted-foreground">จ่ายไปแล้วจริงในระบบ</p>
          <p className="mt-1 text-xl font-bold tracking-tight tabular-nums text-foreground sm:text-2xl">
            ฿{money(grandTotal)}
          </p>
          <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
            {lineItems.length} รายการ
            {pendingPayable > 0 && ` · รอจ่ายเพิ่ม ฿${money0(pendingPayable)}`}
          </p>
        </div>
        <div className="px-4 py-4 sm:px-5">
          <p className="text-xs font-medium text-muted-foreground">งบที่ต้องถอนทุน (ไม่รวมประกัน)</p>
          <p className="mt-1 text-lg font-bold tracking-tight tabular-nums text-foreground sm:text-xl">
            ฿{money(Math.max(0, totalInvestmentWithPending - depositTotal))}
          </p>
          <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
            CapEx ฿{money0(capexTotal)} + สต๊อก ฿{money0(consumableTotal)}
          </p>
        </div>
        <div className="border-l border-border/80 px-4 py-4 sm:border-l-0 sm:px-5">
          <p className="text-xs font-medium text-muted-foreground">เงินประกันสถานที่ (ได้คืน)</p>
          <p className="mt-1 text-lg font-bold tracking-tight tabular-nums text-foreground sm:text-xl">
            ฿{money(depositTotal)}
          </p>
          <p className="mt-1 text-[11px] text-muted-foreground">ได้คืนเมื่อครบสัญญาเช่า</p>
        </div>
        <div className="col-span-2 border-t border-border/80 bg-[#EEF5F0]/40 px-4 py-4 sm:col-span-1 sm:border-t-0 sm:px-5 dark:bg-emerald-950/20">
          <p className="text-xs font-medium text-[#14532D] dark:text-emerald-300">ทุนจดทะเบียนที่แนะนำ</p>
          <p className="mt-1 text-lg font-bold tracking-tight tabular-nums text-[#14532D] sm:text-xl dark:text-emerald-300">
            ฿{money0(recommendedCapital)}
          </p>
          <p className="mt-1 text-[11px] tabular-nums text-muted-foreground">
            รวมเงินสำรอง 3 เดือน (฿{money0(recommendedReserve3m)})
          </p>
        </div>
      </section>

      {/* 2. Break-Even & Payback Simulator */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
        <div className="flex items-center gap-2 border-b border-border bg-muted/30 px-4 py-3 sm:px-5">
          <Calculator className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
          <h2 className="text-sm font-bold text-foreground">
            1. เครื่องคำนวณจุดคุ้มทุน &amp; ระยะเวลาคืนทุน
          </h2>
        </div>

        <div className="grid gap-6 p-4 sm:p-5 lg:grid-cols-12">
          {/* Left Inputs (7 cols) */}
          <div className="space-y-4 lg:col-span-7">
            <div>
              <p className="mb-2.5 text-xs font-semibold text-foreground">
                ค่าใช้จ่ายคงที่รายเดือน (Fixed Cost)
              </p>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 md:grid-cols-3">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">ค่าเช่าเต็มเดือน (฿)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={monthlyRent}
                    onChange={(e) => setMonthlyRent(Number(e.target.value) || 0)}
                    className="h-9 bg-background text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">ค่าน้ำ / ไฟ / เน็ต (฿)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={utilities}
                    onChange={(e) => setUtilities(Number(e.target.value) || 0)}
                    className="h-9 bg-background text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">เงินเดือนพนักงานรวม (฿)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={payroll}
                    onChange={(e) => setPayroll(Number(e.target.value) || 0)}
                    className="h-9 bg-background text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">ค่าทำบัญชี/สอบบัญชี (฿)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={accountingFee}
                    onChange={(e) => setAccountingFee(Number(e.target.value) || 0)}
                    className="h-9 bg-background text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">คงที่อื่นๆ / โฆษณา (฿)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={otherFixed}
                    onChange={(e) => setOtherFixed(Number(e.target.value) || 0)}
                    className="h-9 bg-background text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">ยอดค้างจ่ายรอชำระ (฿)</Label>
                  <Input
                    type="number"
                    min={0}
                    value={pendingPayable}
                    onChange={(e) => setPendingPayable(Number(e.target.value) || 0)}
                    className="h-9 bg-background text-sm tabular-nums"
                  />
                </div>
              </div>
            </div>

            <div className="border-t border-border/80 pt-4">
              <p className="mb-2.5 text-xs font-semibold text-foreground">
                สมมติฐานการขายและกำไรขั้นต้น
              </p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">กำไรขั้นต้น (%)</Label>
                  <Input
                    type="number"
                    min={10}
                    max={100}
                    value={grossMarginPct}
                    onChange={(e) => setGrossMarginPct(Math.max(10, Math.min(100, Number(e.target.value) || 10)))}
                    className="h-9 bg-background text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">ราคาเฉลี่ย/คู่ (฿)</Label>
                  <Input
                    type="number"
                    min={1}
                    value={avgTicket}
                    onChange={(e) => setAvgTicket(Number(e.target.value) || 1)}
                    className="h-9 bg-background text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">วันเปิด/เดือน</Label>
                  <Input
                    type="number"
                    min={1}
                    max={31}
                    value={openDaysPerMonth}
                    onChange={(e) => setOpenDaysPerMonth(Math.max(1, Math.min(31, Number(e.target.value) || 1)))}
                    className="h-9 bg-background text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs text-muted-foreground">เป้าขาย (คู่/วัน)</Label>
                  <Input
                    type="number"
                    min={0}
                    step="0.5"
                    value={targetOrdersPerDay}
                    onChange={(e) => setTargetOrdersPerDay(Number(e.target.value) || 0)}
                    className="h-9 bg-background text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="mt-3 flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] text-muted-foreground">กำไรขั้นต้นเร็ว:</span>
                {[70, 75, 80, 85].map((pct) => (
                  <button
                    key={pct}
                    type="button"
                    onClick={() => setGrossMarginPct(pct)}
                    className={`rounded-md border px-2 py-0.5 text-[11px] font-medium tabular-nums transition-colors ${
                      grossMarginPct === pct
                        ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                        : "border-border bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {pct}%
                  </button>
                ))}
                <label className="ml-auto flex cursor-pointer items-center gap-1.5 text-[11px] text-muted-foreground">
                  <input
                    type="checkbox"
                    checked={includeDepositInPayback}
                    onChange={(e) => setIncludeDepositInPayback(e.target.checked)}
                    className="h-3.5 w-3.5 accent-[#14532D]"
                  />
                  นับรวมเงินประกันในยอดคืนทุน
                </label>
              </div>
            </div>
          </div>

          {/* Right Live Output (5 cols) */}
          <div className="space-y-3 rounded-xl border border-border bg-muted/25 p-4 lg:col-span-5">
            <div className="flex items-baseline justify-between border-b border-border/80 pb-2.5 text-xs">
              <span className="text-muted-foreground">ค่าใช้จ่ายคงที่รวม / เดือน</span>
              <span className="text-base font-bold tabular-nums text-foreground">
                ฿{money0(fixedCostPerMonth)}
              </span>
            </div>

            <div className="rounded-xl border border-[#C5DFCE] bg-card p-3.5 dark:border-emerald-800">
              <p className="text-xs font-semibold text-[#14532D] dark:text-emerald-300">
                จุดคุ้มทุน (ไม่ขาดทุนรายเดือน)
              </p>
              <p className="mt-1 text-2xl font-bold tracking-tight tabular-nums text-foreground">
                ฿{money0(breakEvenSalesMonth)}
                <span className="ml-1 text-xs font-normal text-muted-foreground">/ เดือน</span>
              </p>
              <p className="mt-1 text-xs tabular-nums text-muted-foreground">
                ≈ <strong className="text-foreground">฿{money0(breakEvenSalesDay)} / วัน</strong> ·{" "}
                <strong className="text-foreground">
                  {breakEvenOrdersDay.toFixed(1)} คู่ / วัน
                </strong>{" "}
                ({breakEvenOrdersMonth} คู่/เดือน)
              </p>
            </div>

            <div className="rounded-xl border border-border bg-card p-3.5 space-y-2 text-xs tabular-nums">
              <div className="flex items-center justify-between">
                <span className="font-semibold text-foreground">
                  จำลองเป้า {targetOrdersPerDay} คู่/วัน ({projectedOrdersMonth} คู่/เดือน)
                </span>
              </div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span>ยอดขายคาดการณ์/เดือน</span>
                <span className="font-medium text-foreground">฿{money0(projectedSalesMonth)}</span>
              </div>
              <div className="flex items-center justify-between text-muted-foreground">
                <span>กำไรขั้นต้น ({grossMarginPct}%)</span>
                <span className="font-medium text-foreground">฿{money0(projectedGrossProfit)}</span>
              </div>
              <div className="flex items-center justify-between border-t border-border/70 pt-2">
                <span className="font-semibold text-foreground">กำไรสุทธิคงเหลือ/เดือน</span>
                <span
                  className={`text-sm font-bold ${
                    projectedNetProfitMonth >= 0
                      ? "text-[#14532D] dark:text-emerald-400"
                      : "text-rose-600 dark:text-rose-400"
                  }`}
                >
                  {projectedNetProfitMonth >= 0 ? "+" : ""}฿{money0(projectedNetProfitMonth)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="font-semibold text-foreground">
                  ระยะเวลาคืนทุน (เป้า ฿{money0(paybackTarget)})
                </span>
                <span className="text-sm font-bold text-foreground">
                  {paybackMonths !== null ? `${paybackMonths.toFixed(1)} เดือน` : "ยังไม่คุ้มทุน"}
                </span>
              </div>
            </div>

            {/* VAT 1.8M Threshold Gauge */}
            <div className="space-y-1.5 text-[11px] tabular-nums">
              <div className="flex items-center justify-between text-muted-foreground">
                <span>เทียบเพดานจด VAT (1.8 ลบ./ปี)</span>
                <span className="font-semibold text-foreground">
                  ฿{money0(projectedSalesYear)} ({vatPct.toFixed(0)}%)
                </span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                <div
                  style={{ width: `${Math.min(100, vatPct)}%` }}
                  className={`h-full rounded-full transition-all ${
                    vatPct >= 100
                      ? "bg-rose-600"
                      : vatPct >= 80
                        ? "bg-amber-500"
                        : "bg-[#14532D] dark:bg-emerald-500"
                  }`}
                />
              </div>
              <p className="text-muted-foreground">
                {vatPct >= 100
                  ? "เกินเพดาน 1.8 ล้านบาท/ปี — ต้องเตรียมจดทะเบียน VAT 7% ภายใน 30 วัน"
                  : "ยังไม่ถึง 1.8 ล้านบาท/ปี — ยังไม่ต้องจด VAT 7% (ลงบิลซื้อเป็นต้นทุนเต็มยอดได้)"}
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* 3. Partner Equity & Corporate Account Transfer Plan */}
      <section className="overflow-hidden rounded-2xl border border-border bg-card shadow-[0_1px_2px_rgba(28,25,23,0.04)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/30 px-4 py-3 sm:px-5">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
            <h2 className="text-sm font-bold text-foreground">
              2. สรุปหุ้นส่วน &amp; แผนโอนเงินบัญชีนิติบุคคล
            </h2>
          </div>
          <div className="inline-flex rounded-lg border border-border bg-card p-0.5 text-xs">
            <button
              type="button"
              onClick={() => setSettlementMode("reimburse")}
              className={`h-7 rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                settlementMode === "reimburse"
                  ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              โอนเต็ม → เบิกคืน (แนะนำ)
            </button>
            <button
              type="button"
              onClick={() => setSettlementMode("net")}
              className={`h-7 rounded-md px-2.5 text-[11px] font-medium transition-colors ${
                settlementMode === "net"
                  ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                  : "text-muted-foreground hover:text-foreground"
              }`}
            >
              ดูส่วนต่างสุทธิ
            </button>
          </div>
        </div>

        <div className="space-y-4 p-4 sm:p-5">
          {/* Live Company Bank Ledger Sync Strip */}
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#D5E6DA] bg-[#F7FAF8] px-3.5 py-2.5 text-xs dark:border-emerald-900 dark:bg-emerald-950/25">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 tabular-nums">
              <span className="font-semibold text-[#14532D] dark:text-emerald-300">
                สมุดเงินทุน บช. บริษัทจริง:
              </span>
              <span className="text-muted-foreground">
                โอนเข้าแล้ว <strong className="text-emerald-700 dark:text-emerald-400">฿{money(capitalLedger.totalIn)}</strong>
              </span>
              <span className="text-muted-foreground">
                โอนออกแล้ว <strong className="text-rose-700 dark:text-rose-400">฿{money(capitalLedger.totalOut)}</strong>
              </span>
              <span className="text-muted-foreground">
                คงเหลือใน บช. <strong className="text-foreground">฿{money(capitalLedger.bankBalance)}</strong>
              </span>
            </div>
            <Link
              href="/inventory/ledger"
              className="text-xs font-semibold text-[#14532D] underline-offset-2 hover:underline dark:text-emerald-300"
            >
              เปิดสมุดเงินทุน / โอนเข้า-ออก →
            </Link>
          </div>

          {/* Paid-up capital input + quick presets */}
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div className="flex flex-wrap items-end gap-2">
              <div className="w-48 space-y-1">
                <Label className="text-xs text-muted-foreground">ทุนจดทะเบียนชำระแล้วรวม (฿)</Label>
                <Input
                  type="number"
                  min={0}
                  step={10000}
                  value={paidUpCapital}
                  onChange={(e) => setPaidUpCapital(Number(e.target.value) || 0)}
                  className="h-9 bg-background text-sm font-semibold tabular-nums"
                />
              </div>
              <div className="flex flex-wrap items-center gap-1 pb-0.5">
                {[150000, 200000, 250000, 300000].map((cap) => (
                  <button
                    key={cap}
                    type="button"
                    onClick={() => setPaidUpCapital(cap)}
                    className={`h-8 rounded-lg border px-2.5 text-xs font-medium tabular-nums transition-colors ${
                      paidUpCapital === cap
                        ? "border-foreground bg-foreground text-background"
                        : "border-border bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {(cap / 1000).toFixed(0)}k
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {partners.length === 2 && (
                <>
                  <span className="text-[11px] text-muted-foreground">สัดส่วนเร็ว:</span>
                  {[50, 60, 70].map((pct) => (
                    <button
                      key={pct}
                      type="button"
                      onClick={() => applyTwoPartnerSplit(pct)}
                      className="h-8 rounded-lg border border-border bg-background px-2 text-xs font-medium text-muted-foreground hover:text-foreground"
                    >
                      {pct}/{100 - pct}
                    </button>
                  ))}
                </>
              )}
              <Button type="button" variant="outline" size="sm" onClick={addPartner} className="h-8 gap-1 text-xs">
                <Plus className="h-3.5 w-3.5" /> เพิ่มหุ้นส่วน
              </Button>
            </div>
          </div>

          {!shareValid && (
            <div className="flex items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3.5 py-2 text-xs font-medium text-amber-900 dark:border-amber-800 dark:bg-amber-950/50 dark:text-amber-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              สัดส่วนหุ้นรวมตอนนี้คือ {totalSharePct}% (ควรรวมให้ได้ 100%)
            </div>
          )}

          {/* Responsive Partner Table */}
          <div className="overflow-x-auto rounded-xl border border-border">
            <table className="w-full min-w-[620px] text-sm">
              <thead className="border-b border-border bg-muted/40 text-xs text-muted-foreground">
                <tr>
                  <th className="px-3.5 py-2.5 text-left font-semibold">ชื่อผู้ถือหุ้น (ให้ตรงกับชื่อผู้จ่าย)</th>
                  <th className="w-28 px-3 py-2.5 text-right font-semibold">สัดส่วน (%)</th>
                  <th className="px-3 py-2.5 text-right font-semibold">ค่าหุ้นที่ต้องลง</th>
                  <th className="px-3 py-2.5 text-right font-semibold">จ่ายสำรองไปแล้ว</th>
                  {settlementMode === "reimburse" ? (
                    <>
                      <th className="px-3 py-2.5 text-right font-semibold text-[#14532D] dark:text-emerald-300">
                        1) โอนเข้าบริษัท
                      </th>
                      <th className="px-3 py-2.5 text-right font-semibold text-amber-800 dark:text-amber-300">
                        2) บริษัทโอนคืน
                      </th>
                    </>
                  ) : (
                    <th className="px-3 py-2.5 text-right font-semibold">สุทธิ (โอนเพิ่ม / รับคืน)</th>
                  )}
                  <th className="w-10 px-2 py-2.5" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {partnerRows.map((p) => (
                  <tr key={p.id} className="bg-card">
                    <td className="px-3.5 py-2.5">
                      <Input
                        value={p.name}
                        onChange={(e) => updatePartner(p.id, { name: e.target.value })}
                        className="h-8 max-w-[180px] bg-background text-sm font-medium"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-right">
                      <Input
                        type="number"
                        min={0}
                        max={100}
                        step="0.5"
                        value={p.sharePct}
                        onChange={(e) => updatePartner(p.id, { sharePct: Number(e.target.value) || 0 })}
                        className="ml-auto h-8 w-20 bg-background text-right text-sm tabular-nums"
                      />
                    </td>
                    <td className="px-3 py-2.5 text-right font-medium text-foreground">
                      ฿{money(p.equityDue)}
                    </td>
                    <td className="px-3 py-2.5 text-right text-muted-foreground">
                      <div>฿{money(p.advanced)}</div>
                      <div className="text-[10px]">{p.itemCount} รายการ</div>
                    </td>
                    {settlementMode === "reimburse" ? (
                      <>
                        <td className="px-3 py-2.5 text-right font-semibold text-[#14532D] dark:text-emerald-400">
                          <div>฿{money(p.remainingEquityToTransfer)}</div>
                          {p.capitalPaidIn > 0 && (
                            <div className="text-[10px] font-normal text-muted-foreground">
                              โอนเข้าแล้ว ฿{money(p.capitalPaidIn)}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right font-semibold text-amber-800 dark:text-amber-300">
                          <div>฿{money(p.remainingReimburse)}</div>
                          {p.reimbursed > 0 && (
                            <div className="text-[10px] font-normal text-muted-foreground">
                              คืนแล้ว ฿{money(p.reimbursed)}
                            </div>
                          )}
                        </td>
                      </>
                    ) : (
                      <td className="px-3 py-2.5 text-right font-bold">
                        {p.netTransfer >= 0 ? (
                          <span className="text-[#14532D] dark:text-emerald-400">
                            เหลือโอนเพิ่ม ฿{money(p.netTransfer)}
                          </span>
                        ) : (
                          <span className="text-amber-800 dark:text-amber-300">
                            เหลือรับคืน ฿{money(Math.abs(p.netTransfer))}
                          </span>
                        )}
                        {(p.capitalPaidIn > 0 || p.reimbursed > 0) && (
                          <div className="text-[10px] font-normal text-muted-foreground">
                            {p.capitalPaidIn > 0 ? `โอนเข้าแล้ว ฿${money(p.capitalPaidIn)}` : ""}
                            {p.capitalPaidIn > 0 && p.reimbursed > 0 ? " · " : ""}
                            {p.reimbursed > 0 ? `คืนแล้ว ฿${money(p.reimbursed)}` : ""}
                          </div>
                        )}
                      </td>
                    )}
                    <td className="px-2 py-2.5 text-center">
                      {partners.length > 1 && (
                        <button
                          type="button"
                          onClick={() => removePartner(p.id)}
                          aria-label={`ลบ ${p.name}`}
                          className="rounded-md p-1 text-muted-foreground hover:bg-muted hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-border bg-muted/40 text-xs font-semibold tabular-nums">
                <tr>
                  <td className="px-3.5 py-2.5 text-foreground">รวมทั้งหมด</td>
                  <td className={`px-3 py-2.5 text-right ${shareValid ? "text-[#14532D] dark:text-emerald-400" : "text-rose-600"}`}>
                    {totalSharePct}%
                  </td>
                  <td className="px-3 py-2.5 text-right text-foreground">฿{money(paidUpCapital)}</td>
                  <td className="px-3 py-2.5 text-right text-foreground">฿{money(totalAdvancedByPartners)}</td>
                  {settlementMode === "reimburse" ? (
                    <>
                      <td className="px-3 py-2.5 text-right text-[#14532D] dark:text-emerald-400">
                        ฿{money(totalRemainingEquity)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-amber-800 dark:text-amber-300">
                        ฿{money(totalRemainingReimburse)}
                      </td>
                    </>
                  ) : (
                    <td className="px-3 py-2.5 text-right text-foreground">
                      คงเหลือ ฿{money(cashLeftAfterReimburse)}
                    </td>
                  )}
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>

          {/* Post-settlement cash buffer summary */}
          <div className="grid gap-3 rounded-xl border border-border bg-muted/25 p-3.5 text-xs tabular-nums sm:grid-cols-3">
            <div>
              <p className="text-muted-foreground">เงินสดเหลือหลังคืนเงินทดรองจ่าย</p>
              <p
                className={`mt-0.5 text-base font-bold ${
                  cashLeftAfterReimburse >= 0 ? "text-foreground" : "text-rose-600 dark:text-rose-400"
                }`}
              >
                ฿{money(cashLeftAfterReimburse)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">เหลือหลังจ่ายยอดค้างจ่าย (฿{money0(pendingPayable)})</p>
              <p
                className={`mt-0.5 text-base font-bold ${
                  cashLeftAfterPending >= 0
                    ? "text-[#14532D] dark:text-emerald-400"
                    : "text-rose-600 dark:text-rose-400"
                }`}
              >
                ฿{money(cashLeftAfterPending)}
              </p>
            </div>
            <div>
              <p className="text-muted-foreground">สำรองหมุนเวียน (Runway)</p>
              <p className="mt-0.5 text-base font-bold text-foreground">
                {runwayMonths !== null
                  ? runwayMonths >= 0
                    ? `${runwayMonths.toFixed(1)} เดือน`
                    : "เงินไม่พอ (ต้องเพิ่มทุน)"
                  : "—"}
              </p>
            </div>
          </div>

          <p className="text-[11px] leading-relaxed text-muted-foreground">
            <strong>หมายเหตุทางบัญชี:</strong>{" "}
            {settlementMode === "reimburse"
              ? "วิธีที่ปลอดภัยต่อสรรพากรที่สุดคือให้ผู้ถือหุ้นโอนค่าหุ้นเต็มจำนวนเข้าบัญชีนิติบุคคลก่อน 1 รอบ (เก็บสลิปค่าหุ้น) แล้วค่อยให้บัญชีบริษัทโอนคืนเงินทดรองจ่ายพร้อมแนบชุดบิล เพื่อไม่ให้เกิดลูกหนี้เงินกู้ยืมกรรมการ"
              : "การดูส่วนต่างสุทธิใช้เพื่อวางแผนเงินในกระเป๋า — แนะนำให้โอนจริงเป็น 2 ขา (โอนค่าหุ้นเข้า + เบิกคืนเงินทดรองออก) หรือปรึกษาสำนักงานบัญชีก่อนหักกลบ"}
          </p>
        </div>
      </section>

      {/* 4. Collapsible Tax & Corporate Checklist */}
      <details className="group overflow-hidden rounded-2xl border border-border bg-card">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-4 py-3 text-sm font-semibold text-foreground hover:bg-muted/30 sm:px-5">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
            เช็กลิสต์ภาษี &amp; หัก ณ ที่จ่ายสำหรับนิติบุคคล (อ้างอิงตัวเลขด้านบน)
          </span>
          <ChevronDown className="h-4 w-4 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-2 border-t border-border bg-muted/15 px-4 py-3.5 text-xs leading-relaxed text-muted-foreground sm:px-5">
          <p>
            • <strong className="text-foreground">ค่าเช่าสถานที่ ({money0(monthlyRent)} ฿/เดือน):</strong>{" "}
            เมื่อจ่ายในนามนิติบุคคลให้บุคคลธรรมดา ต้องหัก ณ ที่จ่าย <strong>5% = ฿{money(rentWht5)}</strong>{" "}
            (โอนผู้ให้เช่า <strong>฿{money(rentNetTransfer)}</strong>, นำส่ง ภ.ง.ด.3 ภายในวันที่ 7 หรือ 15 ของเดือนถัดไปถ้ายื่นออนไลน์ + ออก 50 ทวิ)
          </p>
          <p>
            • <strong className="text-foreground">ค่าจ้างทำของ / ค่าบริการตั้งแต่ ฿1,000 ขึ้นไป:</strong>{" "}
            เมื่อจ่ายในนามนิติบุคคลหลังเปิดบริษัท หัก ณ ที่จ่าย <strong>3%</strong> + ออก 50 ทวิ (เช่น ค่างวดช่างสแตนเลส ฿6,000 → หัก 3% = ฿180)
          </p>
          <p>
            • <strong className="text-foreground">ชื่อผู้ซื้อบนใบกำกับภาษี:</strong>{" "}
            บิลที่ซื้อหลังจากจดทะเบียนบริษัท ต้องออกชื่อ–ที่อยู่–เลขผู้เสียภาษีของนิติบุคคลใหม่ทุกใบ (หากไม่มีบิล ให้ใช้ใบสำคัญรับเงิน + สำเนาบัตรประชาชนผู้รับเงิน)
          </p>
          <p>
            • <strong className="text-foreground">แยกบัญชีส่วนตัวเด็ดขาด:</strong>{" "}
            รับเงินค่าบริการเข้า QR PromptPay ของนิติบุคคล และนำส่งเงินสดตามยอดปิดกะ `/pos/shift-close` ห้ามโอนจ่ายเรื่องส่วนตัวจากบัญชีบริษัท
          </p>
        </div>
      </details>
    </div>
  );
}
