"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { createCashShiftClose, type CashShiftRow } from "@/app/actions/cash-shifts";
import { PageHeader } from "@/components/page-header";
import { PosNav } from "@/components/pos-nav";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatThaiFullDate } from "@/lib/order-urgency";
import { toast } from "sonner";
import { Banknote, Calculator, CheckCircle2, AlertTriangle, Calendar, History } from "lucide-react";

const DENOMS = [1000, 500, 100, 50, 20] as const;

function fmtBaht(n: number) {
  return n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function ShiftCloseClient({
  branchId,
  shiftDate,
  systemCashSales,
  systemTransferSales,
  initialHistory,
  canEdit,
  showDailyEntry = true,
}: {
  branchId: string;
  shiftDate: string;
  systemCashSales: number;
  systemTransferSales: number;
  initialHistory: CashShiftRow[];
  canEdit: boolean;
  showDailyEntry?: boolean;
}) {
  const router = useRouter();
  const [history, setHistory] = useState<CashShiftRow[]>(initialHistory);
  const [openingFloat, setOpeningFloat] = useState<string>("1000");
  const [cashOut, setCashOut] = useState<string>("0");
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

  const openingNum = Math.max(0, Number(openingFloat) || 0);
  const cashOutNum = Math.max(0, Number(cashOut) || 0);
  const expectedCash = Math.round((openingNum + systemCashSales - cashOutNum) * 100) / 100;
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
        cashOut: cashOutNum,
        actualCash: actualNum,
        note,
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
        description="กระทบยอดเงินสดในลิ้นชักจริงเทียบกับยอดรับเงินสด (CA) ในระบบประจำวัน"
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

      {/* System Totals Summary Strip */}
      <div className="grid grid-cols-1 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="p-4">
          <p className="text-xs font-medium text-muted-foreground">
            ยอดรับเงินสดในระบบ (CA) · {formatThaiFullDate(shiftDate)}
          </p>
          <p className="mt-1 text-xl font-bold tabular-nums text-[#14532D] dark:text-emerald-400">
            ฿{fmtBaht(systemCashSales)}
          </p>
          <p className="text-[11px] text-muted-foreground">รวมยอดขายเงินสด + รับชำระหนี้เงินสดวันนี้</p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-muted-foreground">ยอดรับเงินโอน/บัตรในระบบ (TR / CR)</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
            ฿{fmtBaht(systemTransferSales)}
          </p>
          <p className="text-[11px] text-muted-foreground">สำหรับตรวจสอบเทียบยอดเข้าบัญชีธนาคาร</p>
        </div>
        <div className="p-4">
          <p className="text-xs font-medium text-muted-foreground">รวมรายรับเงินเข้าวันนี้ทั้งหมด</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-foreground">
            ฿{fmtBaht(systemCashSales + systemTransferSales)}
          </p>
          <p className="text-[11px] text-muted-foreground">เงินสด + โอนเงิน/บัตรเครดิต</p>
        </div>
      </div>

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
                      เงินทอนตั้งต้นในลิ้นชัก (บาท)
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
                    <Label htmlFor="cash_out" className="text-xs">
                      เงินสดจ่ายออก / เบิกย่อยระหว่างวัน (บาท)
                    </Label>
                    <Input
                      id="cash_out"
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="0.01"
                      value={cashOut}
                      onChange={(e) => setCashOut(e.target.value)}
                      className="h-10 bg-background tabular-nums"
                    />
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
                    หมายเหตุปิดกะ (เช่น ค่าซื้อน้ำแข็ง, นำฝากธนาคาร)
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
                          <span className="block text-muted-foreground">ขายสด / โอน</span>
                          <strong className="text-foreground">
                            {Math.round(row.system_cash_sales).toLocaleString()} /{" "}
                            {Math.round(row.system_transfer_sales).toLocaleString()}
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
