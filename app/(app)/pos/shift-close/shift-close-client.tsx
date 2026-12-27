"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  createCashShiftClose,
  createPettyCashOut,
  deletePettyCashOut,
  uploadPettyCashSlip,
  type CashShiftRow,
  type PettyCashOutRow,
} from "@/app/actions/cash-shifts";
import { PageHeader } from "@/components/page-header";
import { PosNav } from "@/components/pos-nav";
import { CashierPinBar } from "@/components/cashier-pin-bar";
import type { CashierPinOption } from "@/app/actions/cashier-pins";
import { SlipAttachmentField } from "@/components/slip-attachment-field";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatThaiFullDate } from "@/lib/order-urgency";
import { toDisplayAssetUrl } from "@/lib/private-assets";
import { toast } from "sonner";
import {
  AlertTriangle,
  Banknote,
  Calculator,
  Calendar,
  CheckCircle2,
  FileImage,
  History,
  Plus,
  ReceiptText,
  Trash2,
  Wallet,
} from "lucide-react";

const DENOMS = [1000, 500, 100, 50, 20] as const;

const PETTY_CATEGORIES = [
  { key: "cleaning_supplies", label: "ซื้อของ/น้ำยา/อุปกรณ์หน้าร้าน" },
  { key: "shipping_delivery", label: "ค่าส่งพัสดุ / แฟลช / ขนส่ง" },
  { key: "utilities_misc", label: "ค่าน้ำแข็ง / น้ำดื่ม / จิปาถะ" },
  { key: "fuel_travel", label: "ค่าน้ำมันรถ / เดินทาง" },
  { key: "repair_maintenance", label: "ซ่อมบำรุงหน้าร้าน" },
  { key: "customer_refund", label: "คืนเงินลูกค้า" },
  { key: "admin_general", label: "รายจ่ายเงินสดอื่นๆ" },
] as const;

const PETTY_CATEGORY_LABEL: Record<string, string> = Object.fromEntries(
  PETTY_CATEGORIES.map((c) => [c.key, c.label])
);

function fmtBaht(n: number) {
  return n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function ShiftCloseClient({
  branchId,
  shiftDate,
  systemCashSales,
  systemTransferSales,
  initialHistory,
  initialPettyOuts,
  previousActualCash,
  previousShiftDate,
  canEdit,
  showDailyEntry = true,
  cashierPins = [],
  initialActiveCashier = null,
  fallbackUserName = "Admin",
  isAdmin = false,
}: {
  branchId: string;
  shiftDate: string;
  systemCashSales: number;
  systemTransferSales: number;
  initialHistory: CashShiftRow[];
  initialPettyOuts: PettyCashOutRow[];
  previousActualCash: number | null;
  previousShiftDate: string | null;
  canEdit: boolean;
  showDailyEntry?: boolean;
  cashierPins?: CashierPinOption[];
  initialActiveCashier?: string | null;
  fallbackUserName?: string;
  isAdmin?: boolean;
}) {
  const router = useRouter();
  const [activeCashier, setActiveCashier] = useState<string | null>(initialActiveCashier);
  const [history, setHistory] = useState<CashShiftRow[]>(initialHistory);
  const [pettyOuts, setPettyOuts] = useState<PettyCashOutRow[]>(initialPettyOuts);
  const [openingFloat, setOpeningFloat] = useState<string>(
    previousActualCash !== null ? String(previousActualCash) : "1000"
  );
  const [extraCashOut, setExtraCashOut] = useState<string>("0");
  const [actualCash, setActualCash] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [counts, setCounts] = useState<Record<number, string>>({
    1000: "",
    500: "",
    100: "",
    50: "",
    20: "",
  });
  const [coinsTotal, setCoinsTotal] = useState<string>("");
  const [isPending, startTransition] = useTransition();

  // Petty Cash Out form state
  const [pettyCat, setPettyCat] = useState<string>("cleaning_supplies");
  const [pettyTitle, setPettyTitle] = useState<string>("");
  const [pettyAmount, setPettyAmount] = useState<string>("");
  const [pettySlip, setPettySlip] = useState<string>("");
  const [syncToExpenses, setSyncToExpenses] = useState<boolean>(true);
  const [isPettyPending, startPettyTransition] = useTransition();

  const pettyTotal = useMemo(
    () => Math.round(pettyOuts.reduce((s, r) => s + r.amount, 0) * 100) / 100,
    [pettyOuts]
  );

  const openingNum = Math.max(0, Number(openingFloat) || 0);
  const extraOutNum = Math.max(0, Number(extraCashOut) || 0);
  const totalCashOut = Math.round((pettyTotal + extraOutNum) * 100) / 100;
  const expectedCash = Math.round((openingNum + systemCashSales - totalCashOut) * 100) / 100;
  const actualNum = actualCash === "" ? NaN : Math.max(0, Number(actualCash) || 0);
  const hasActual = Number.isFinite(actualNum);
  const variance = hasActual ? Math.round((actualNum - expectedCash) * 100) / 100 : 0;

  function applyDenomHelper(nextCounts: Record<number, string>, nextCoins: string) {
    let total = 0;
    for (const d of DENOMS) {
      total += d * Math.max(0, Number(nextCounts[d]) || 0);
    }
    total += Math.max(0, Number(nextCoins) || 0);
    setActualCash(total > 0 ? String(total) : "");
  }

  function handleAddPettyOut(e: React.FormEvent) {
    e.preventDefault();
    const amt = Number(pettyAmount);
    if (!pettyTitle.trim()) {
      toast.error("กรุณาระบุรายละเอียดรายการจ่ายเงินสด");
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      toast.error("กรุณาระบุจำนวนเงินมากกว่า 0");
      return;
    }
    startPettyTransition(async () => {
      const res = await createPettyCashOut({
        branchId,
        outDate: shiftDate,
        categoryKey: pettyCat,
        title: pettyTitle.trim(),
        amount: amt,
        slipUrl: pettySlip.trim() || null,
        syncToExpenses,
        cashierName: activeCashier,
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      setPettyOuts((prev) => [res.row, ...prev]);
      setPettyTitle("");
      setPettyAmount("");
      setPettySlip("");
      toast.success(
        syncToExpenses
          ? "บันทึกจ่ายเงินสดย่อยและส่งลงหน้ารายจ่ายอัตโนมัติแล้ว"
          : "บันทึกจ่ายเงินสดย่อยเรียบร้อยแล้ว"
      );
    });
  }

  function handleDeletePettyOut(row: PettyCashOutRow) {
    if (!confirm(`ยืนยันลบรายการ "${row.title}" (฿${fmtBaht(row.amount)}) ใช่หรือไม่?`)) return;
    startPettyTransition(async () => {
      const res = await deletePettyCashOut(row.id, branchId);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      setPettyOuts((prev) => prev.filter((item) => item.id !== row.id));
      toast.success("ลบรายการจ่ายเงินสดย่อยแล้ว");
    });
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!hasActual) {
      toast.error("กรุณากรอกยอดเงินสดที่นับได้จริงในลิ้นชัก");
      return;
    }
    startTransition(async () => {
      const res = await createCashShiftClose({
        branchId,
        shiftDate,
        openingFloat: openingNum,
        systemCashSales,
        systemTransferSales,
        cashOut: totalCashOut,
        actualCash: actualNum,
        note,
        cashierName: activeCashier,
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      setHistory((prev) => [res.shift, ...prev]);
      setNote("");
      toast.success("บันทึกสรุปปิดกะเงินสดเรียบร้อยแล้ว");
    });
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="ปิดกะ / นับเงินสดในลิ้นชัก"
        description="กระทบยอดเงินสดในลิ้นชักจริงเทียบกับยอดรับเงินสด (CA) พร้อมบันทึกเงินสดจ่ายออกย่อยเชื่อมลงหน้ารายจ่ายอัตโนมัติ"
        actions={
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-muted-foreground" />
            <Input
              type="date"
              aria-label="เลือกวันที่ปิดกะ"
              value={shiftDate}
              onChange={(e) => {
                if (e.target.value) router.push(`/pos/shift-close?date=${e.target.value}`);
              }}
              className="h-9 w-40 bg-card text-xs font-medium"
            />
          </div>
        }
      />
      <PosNav showDailyEntry={showDailyEntry} />

      <CashierPinBar
        branchId={branchId}
        cashiers={cashierPins}
        activeCashier={activeCashier}
        fallbackUserName={fallbackUserName}
        isAdmin={isAdmin}
        onCashierChange={setActiveCashier}
      />

      {/* System Totals + Running Shop Cash Strip */}
      <div className="grid grid-cols-1 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card sm:grid-cols-2 lg:grid-cols-4 sm:divide-x sm:divide-y-0">
        <div className="p-4">
          <p className="text-xs font-medium text-muted-foreground">
            ยอดรับเงินสดในระบบ (CA) · {formatThaiFullDate(shiftDate)}
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums text-[#14532D] dark:text-emerald-400">
            ฿{fmtBaht(systemCashSales)}
          </p>
          <p className="text-[11px] text-muted-foreground">รวมยอดขายเงินสด + รับชำระหนี้วันนี้</p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-muted-foreground">ยอดรับเงินโอน/บัตรในระบบ (TR / CR)</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
            ฿{fmtBaht(systemTransferSales)}
          </p>
          <p className="text-[11px] text-muted-foreground">สำหรับกระทบยอดเข้าบัญชีบริษัท</p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-muted-foreground">เงินสดจ่ายออกย่อยวันนี้</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-rose-700 dark:text-rose-400">
            ฿{fmtBaht(totalCashOut)}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {pettyOuts.length} รายการย่อย (เชื่อมหน้ารายจ่ายอัตโนมัติ)
          </p>
        </div>
        <div className="bg-[#F7FAF8] p-4 dark:bg-emerald-950/20">
          <p className="flex items-center gap-1.5 text-xs font-semibold text-[#14532D] dark:text-emerald-300">
            <Wallet className="h-3.5 w-3.5" /> ยอดเงินสดสะสมควรมีในเก๊ะ
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums text-[#14532D] dark:text-emerald-300">
            ฿{fmtBaht(expectedCash)}
          </p>
          <p className="text-[11px] text-muted-foreground">
            {previousActualCash !== null && previousShiftDate
              ? `ยกยอดจากปิดกะ ${formatThaiFullDate(previousShiftDate)} (฿${fmtBaht(previousActualCash)})`
              : "ตั้งต้น + ขายสด − จ่ายออกย่อย"}
          </p>
        </div>
      </div>

      {/* Petty Cash Outflows Card (Linked to /expenses) */}
      <Card className="border-border">
        <CardHeader className="border-b border-border bg-muted/35 p-4">
          <CardTitle className="flex items-center gap-2 text-sm font-semibold">
            <ReceiptText className="h-4 w-4 text-rose-600 dark:text-rose-400" />
            รายการเงินสดจ่ายออกหน้าร้าน ({pettyOuts.length} รายการ · รวม ฿{fmtBaht(pettyTotal)})
          </CardTitle>
          <CardDescription className="text-xs">
            จ่ายซื้อของเข้าร้าน ค่าส่งแฟลช ค่าน้ำแข็ง หรือคืนเงินลูกค้าจากลิ้นชัก — ระบบจะหักจากเก๊ะและบันทึกลงหน้ารายจ่ายให้อัตโนมัติ ไม่ต้องกรอกซ้ำ
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 p-4">
          {canEdit && (
            <form onSubmit={handleAddPettyOut} className="space-y-3 rounded-xl border border-border bg-muted/20 p-3.5">
              <div className="grid gap-3 sm:grid-cols-12">
                <div className="space-y-1 sm:col-span-4">
                  <Label htmlFor="petty_cat" className="text-xs">
                    หมวดรายจ่าย
                  </Label>
                  <select
                    id="petty_cat"
                    value={pettyCat}
                    onChange={(e) => setPettyCat(e.target.value)}
                    className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground"
                  >
                    {PETTY_CATEGORIES.map((c) => (
                      <option key={c.key} value={c.key}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1 sm:col-span-5">
                  <Label htmlFor="petty_title" className="text-xs">
                    รายละเอียดรายการ *
                  </Label>
                  <Input
                    id="petty_title"
                    value={pettyTitle}
                    onChange={(e) => setPettyTitle(e.target.value)}
                    placeholder="เช่น ซื้อน้ำยาซัก, ส่งแฟลชลูกค้า, คืนเงินลูกค้า"
                    className="h-9 bg-background text-xs"
                  />
                </div>
                <div className="space-y-1 sm:col-span-3">
                  <Label htmlFor="petty_amount" className="text-xs">
                    จำนวนเงิน (บาท) *
                  </Label>
                  <Input
                    id="petty_amount"
                    type="number"
                    inputMode="decimal"
                    min="0.01"
                    step="0.01"
                    value={pettyAmount}
                    onChange={(e) => setPettyAmount(e.target.value)}
                    placeholder="0.00"
                    className="h-9 bg-background text-xs font-semibold tabular-nums"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-12 sm:items-end">
                <div className="sm:col-span-7">
                  <SlipAttachmentField
                    value={pettySlip}
                    onChange={setPettySlip}
                    onUpload={uploadPettyCashSlip}
                    label="แนบภาพบิล / สลิปจ่ายเงินสด (ไม่บังคับ)"
                  />
                </div>
                <div className="flex flex-col gap-2 sm:col-span-5 sm:items-end">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                    <input
                      type="checkbox"
                      checked={syncToExpenses}
                      onChange={(e) => setSyncToExpenses(e.target.checked)}
                      className="h-4 w-4 rounded border-border accent-[#14532D]"
                    />
                    <span>ส่งลงหน้ารายจ่ายอัตโนมัติ (ช่องทาง: เงินสดหน้าร้าน)</span>
                  </label>
                  <Button
                    type="submit"
                    disabled={isPettyPending}
                    size="sm"
                    className="h-9 gap-1.5 bg-rose-700 text-xs font-semibold text-white hover:bg-rose-800 dark:bg-rose-600"
                  >
                    <Plus className="h-3.5 w-3.5" />
                    {isPettyPending ? "กำลังบันทึก..." : "เพิ่มรายการจ่ายเงินสด"}
                  </Button>
                </div>
              </div>
            </form>
          )}

          {pettyOuts.length === 0 ? (
            <p className="py-2 text-center text-xs text-muted-foreground">
              ยังไม่มีรายการจ่ายเงินสดย่อยในวันที่ {formatThaiFullDate(shiftDate)}
            </p>
          ) : (
            <div className="divide-y divide-border overflow-hidden rounded-xl border border-border">
              {pettyOuts.map((row) => (
                <div
                  key={row.id}
                  className="flex flex-wrap items-center justify-between gap-2 bg-card px-3.5 py-2.5 text-xs"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-semibold text-foreground">{row.title}</span>
                      <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                        {PETTY_CATEGORY_LABEL[row.category_key] ?? row.category_key}
                      </span>
                      {row.expense_entry_id && (
                        <span className="rounded bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300">
                          ลงรายจ่ายแล้ว
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-muted-foreground">
                      บันทึกโดย {row.created_by_name || "-"}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-bold tabular-nums text-rose-700 dark:text-rose-400">
                      -฿{fmtBaht(row.amount)}
                    </span>
                    {row.slip_url && (
                      <a
                        href={toDisplayAssetUrl(row.slip_url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex h-7 items-center gap-1 rounded border border-border px-2 text-[11px] text-[#14532D] hover:bg-muted dark:text-emerald-400"
                      >
                        <FileImage className="h-3 w-3" /> บิล
                      </a>
                    )}
                    {canEdit && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        disabled={isPettyPending}
                        onClick={() => handleDeletePettyOut(row)}
                        className="h-7 w-7 p-0 text-muted-foreground hover:bg-rose-50 hover:text-rose-600"
                        title="ลบรายการ"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-5 lg:grid-cols-12">
        {/* Left: Cash Drawer Count Form */}
        <div className="lg:col-span-6">
          <Card className="border-border">
            <CardHeader className="border-b border-border bg-muted/35 p-4">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <Calculator className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
                นับเงินสดในลิ้นชักประจำวันที่ {formatThaiFullDate(shiftDate)}
              </CardTitle>
              <CardDescription className="text-xs">
                กรอกเงินทอนตั้งต้นและเงินสดที่นับได้จริง เพื่อตรวจสอบว่ายอดตรงกับระบบหรือไม่
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4">
              <form onSubmit={handleSave} className="space-y-4">
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="opening_float" className="text-xs">
                      เงินทอนตั้งต้น / ยกยอดมา (บาท)
                    </Label>
                    <Input
                      id="opening_float"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={openingFloat}
                      onChange={(e) => setOpeningFloat(e.target.value)}
                      className="h-10 bg-background tabular-nums"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="extra_cash_out" className="text-xs">
                      นำฝากแบงก์ / ดึงเงินสดออกเพิ่ม (บาท)
                    </Label>
                    <Input
                      id="extra_cash_out"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={extraCashOut}
                      onChange={(e) => setExtraCashOut(e.target.value)}
                      className="h-10 bg-background tabular-nums"
                    />
                    {pettyTotal > 0 && (
                      <p className="text-[11px] text-muted-foreground">
                        + จ่ายย่อยด้านบน ฿{fmtBaht(pettyTotal)} = รวมจ่ายออก ฿{fmtBaht(totalCashOut)}
                      </p>
                    )}
                  </div>
                </div>

                {/* Expected Cash Box */}
                <div className="flex items-center justify-between rounded-xl border border-border bg-muted/40 px-4 py-3 text-sm">
                  <span className="font-medium text-muted-foreground">
                    ยอดเงินสดที่ควรมีในลิ้นชัก (ตั้งต้น + ขายสด − จ่ายออก)
                  </span>
                  <span className="text-base font-bold tabular-nums text-foreground">
                    ฿{fmtBaht(expectedCash)}
                  </span>
                </div>

                {/* Optional Banknote Denomination Helper */}
                <details className="rounded-xl border border-border bg-background">
                  <summary className="cursor-pointer list-none px-3.5 py-2.5 text-xs font-semibold text-foreground select-none hover:bg-muted/35">
                    ตัวช่วยนับธนบัตรและเหรียญ (กดเพื่อกรอกจำนวนใบ)
                  </summary>
                  <div className="grid grid-cols-2 gap-2.5 border-t border-border p-3.5 sm:grid-cols-3">
                    {DENOMS.map((d) => (
                      <div key={d} className="space-y-1">
                        <Label className="text-[11px] text-muted-foreground">แบงก์ {d} (ใบ)</Label>
                        <Input
                          type="number"
                          inputMode="numeric"
                          min="0"
                          placeholder="0"
                          value={counts[d]}
                          onChange={(e) => {
                            const next = { ...counts, [d]: e.target.value };
                            setCounts(next);
                            applyDenomHelper(next, coinsTotal);
                          }}
                          className="h-9 bg-card text-sm tabular-nums"
                        />
                      </div>
                    ))}
                    <div className="space-y-1">
                      <Label className="text-[11px] text-muted-foreground">เหรียญรวม (บาท)</Label>
                      <Input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        placeholder="0"
                        value={coinsTotal}
                        onChange={(e) => {
                          setCoinsTotal(e.target.value);
                          applyDenomHelper(counts, e.target.value);
                        }}
                        className="h-9 bg-card text-sm tabular-nums"
                      />
                    </div>
                  </div>
                </details>

                <div className="space-y-1.5">
                  <Label htmlFor="actual_cash" className="text-xs font-semibold text-foreground">
                    ยอดเงินสดที่นับได้จริงในลิ้นชัก (บาท) <span className="text-rose-500">*</span>
                  </Label>
                  <div className="relative">
                    <Banknote className="pointer-events-none absolute top-3 left-3 h-4 w-4 text-muted-foreground" />
                    <Input
                      id="actual_cash"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      required
                      placeholder="กรอกยอดที่นับได้จริง"
                      value={actualCash}
                      onChange={(e) => setActualCash(e.target.value)}
                      className="h-11 bg-background pl-9 text-base font-bold tabular-nums"
                    />
                  </div>
                </div>

                {/* Live Variance Indicator */}
                {hasActual && (
                  <div
                    className={`flex items-center justify-between gap-2 rounded-xl border px-4 py-3 text-sm font-semibold ${
                      variance === 0
                        ? "border-[#D5E6DA] bg-[#EEF5F0] text-[#14532D] dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
                        : variance > 0
                          ? "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900 dark:bg-amber-950/35 dark:text-amber-300"
                          : "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900 dark:bg-rose-950/35 dark:text-rose-300"
                    }`}
                  >
                    <span className="flex items-center gap-2">
                      {variance === 0 ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0" />
                      ) : (
                        <AlertTriangle className="h-4 w-4 shrink-0" />
                      )}
                      {variance === 0
                        ? "ยอดเงินสดตรงตามระบบพอดี"
                        : variance > 0
                          ? "เงินสดเกินกว่ายอดระบบ"
                          : "เงินสดขาดจากยอดระบบ"}
                    </span>
                    <span className="tabular-nums">
                      {variance > 0 ? "+" : variance < 0 ? "-" : ""}฿{fmtBaht(Math.abs(variance))}
                    </span>
                  </div>
                )}

                <div className="space-y-1.5">
                  <Label htmlFor="shift_note" className="text-xs text-muted-foreground">
                    หมายเหตุปิดกะ (เช่น นำฝากเข้าบัญชีบริษัท)
                  </Label>
                  <Input
                    id="shift_note"
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="ระบุรายละเอียดเพิ่มเติม (ถ้ามี)"
                    className="h-10 bg-background text-sm"
                  />
                </div>

                {canEdit && (
                  <Button
                    type="submit"
                    disabled={isPending || !hasActual}
                    className="h-11 w-full bg-[#14532D] text-sm font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                  >
                    {isPending ? "กำลังบันทึกปิดกะ..." : "บันทึกปิดกะและสรุปเงินสด"}
                  </Button>
                )}
              </form>
            </CardContent>
          </Card>
        </div>

        {/* Right: Recent Shift Close History */}
        <div className="lg:col-span-6">
          <Card className="border-border">
            <CardHeader className="border-b border-border bg-muted/35 p-4">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <History className="h-4 w-4 text-muted-foreground" />
                ประวัติการปิดกะล่าสุด ({history.length})
              </CardTitle>
              <CardDescription className="text-xs">
                บันทึกการตรวจนับเงินสดในลิ้นชักย้อนหลังของสาขานี้
              </CardDescription>
            </CardHeader>
            <CardContent className="divide-y divide-border p-0">
              {history.length === 0 ? (
                <div className="px-4 py-12 text-center text-xs text-muted-foreground">
                  ยังไม่มีบันทึกปิดกะเงินสดของสาขานี้
                </div>
              ) : (
                history.map((row) => {
                  const isExact = Math.abs(row.variance) < 0.005;
                  return (
                    <div key={row.id} className="space-y-1.5 p-4 text-xs">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="font-semibold text-foreground">
                          {formatThaiFullDate(row.shift_date)}
                          {row.closed_by_name && (
                            <span className="ml-2 font-normal text-muted-foreground">
                              โดย {row.closed_by_name}
                            </span>
                          )}
                        </div>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold tabular-nums ${
                            isExact
                              ? "border-[#D5E6DA] bg-[#EEF5F0] text-[#14532D] dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                              : row.variance > 0
                                ? "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
                                : "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
                          }`}
                        >
                          {isExact
                            ? "ตรงเป๊ะ ฿0.00"
                            : row.variance > 0
                              ? `เกิน +฿${fmtBaht(row.variance)}`
                              : `ขาด -฿${fmtBaht(Math.abs(row.variance))}`}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-2 rounded-lg bg-muted/40 p-2 text-[11px] tabular-nums">
                        <div>
                          <span className="block text-muted-foreground">ควรมีในลิ้นชัก</span>
                          <strong className="text-foreground">฿{fmtBaht(row.expected_cash)}</strong>
                        </div>
                        <div>
                          <span className="block text-muted-foreground">นับได้จริง</span>
                          <strong className="text-foreground">฿{fmtBaht(row.actual_cash)}</strong>
                        </div>
                        <div>
                          <span className="block text-muted-foreground">ขายสด / จ่ายออก</span>
                          <strong className="text-foreground">
                            {Math.round(row.system_cash_sales).toLocaleString()} /{" "}
                            {Math.round(row.cash_out).toLocaleString()}
                          </strong>
                        </div>
                      </div>
                      {row.note && <p className="text-[11px] text-muted-foreground">หมายเหตุ: {row.note}</p>}
                    </div>
                  );
                })
              )}
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
