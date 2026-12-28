"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import {
  AlertTriangle,
  Calculator,
  CheckCircle2,
  Clock,
  Loader2,
  Settings,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  executeFormulaStockOut,
  previewFormulaStockOut,
  type FormulaStockOutPreviewLine,
  type FormulaStockOutRunRecord,
} from "@/app/actions/service-usage";
import { bangkokToday } from "@/lib/purchase-receipts";

function shiftDays(ymd: string, delta: number): string {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function FormulaStockOutForm({ branchId }: { branchId: string }) {
  const today = bangkokToday();
  const [fromDate, setFromDate] = useState(today);
  const [toDate, setToDate] = useState(today);
  const [note, setNote] = useState("");
  const [loading, startLoad] = useTransition();
  const [submitting, startSubmit] = useTransition();

  const [ordersCount, setOrdersCount] = useState(0);
  const [matchedUnits, setMatchedUnits] = useState(0);
  const [unmatchedUnits, setUnmatchedUnits] = useState(0);
  const [approvedCount, setApprovedCount] = useState(0);
  const [overlappingRuns, setOverlappingRuns] = useState<FormulaStockOutRunRecord[]>([]);
  const [recentRuns, setRecentRuns] = useState<FormulaStockOutRunRecord[]>([]);
  const [lines, setLines] = useState<
    Array<FormulaStockOutPreviewLine & { actualQty: string }>
  >([]);
  const [loadedOnce, setLoadedOnce] = useState(false);

  function loadPreview(fDate: string, tDate: string) {
    startLoad(async () => {
      const res = await previewFormulaStockOut({
        branchId,
        fromDate: fDate,
        toDate: tDate,
      });
      setLoadedOnce(true);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      setOrdersCount(res.ordersCount);
      setMatchedUnits(res.matchedServiceUnits);
      setUnmatchedUnits(res.unmatchedServiceUnits);
      setApprovedCount(res.approvedFormulaCount);
      setOverlappingRuns(res.overlappingRuns);
      setRecentRuns(res.recentRuns);
      setLines(
        res.lines.map((l) => ({
          ...l,
          actualQty: String(Math.min(l.recommendedQty, Math.max(0, l.currentQty))),
        }))
      );
    });
  }

  useEffect(() => {
    loadPreview(today, today);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [branchId]);

  function applyPreset(daysBack: number, singleDay = false) {
    const start = shiftDays(today, -daysBack);
    const end = singleDay ? start : today;
    setFromDate(start);
    setToDate(end);
    loadPreview(start, end);
  }

  function handleExecute() {
    const payloadLines = lines
      .map((l) => ({
        itemId: l.itemId,
        itemName: l.itemName,
        qty: Number(l.actualQty) || 0,
        recommendedQty: l.recommendedQty,
      }))
      .filter((l) => l.qty > 0);

    if (payloadLines.length === 0) {
      toast.error("ไม่มีรายการที่มีจำนวนเบิกมากกว่า 0");
      return;
    }

    if (
      overlappingRuns.length > 0 &&
      !confirm("ช่วงวันที่นี้เคยตัดเบิกตามสูตรไปแล้ว ยืนยันตัดเบิกซ้ำใช่หรือไม่?")
    ) {
      return;
    }

    startSubmit(async () => {
      const res = await executeFormulaStockOut({
        branchId,
        fromDate,
        toDate,
        ordersCount,
        note,
        lines: payloadLines,
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(
        `ตัดสต๊อกตามสูตรสำเร็จ ${res.itemsCount} รายการ (รวม ${res.totalQty} หน่วย)`
      );
      setNote("");
      loadPreview(fromDate, toDate);
    });
  }

  return (
    <div className="space-y-4 text-xs">
      {/* Date range selector */}
      <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold text-foreground">
            <Calculator className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
            <span>คำนวณวัสดุสิ้นเปลืองจากยอดรับงาน POS</span>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => applyPreset(0, true)}
              className="h-7 px-2.5 text-[11px]"
            >
              วันนี้
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => applyPreset(1, true)}
              className="h-7 px-2.5 text-[11px]"
            >
              เมื่อวาน
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => applyPreset(6, false)}
              className="h-7 px-2.5 text-[11px]"
            >
              7 วันล่าสุด
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="fso-from" className="text-[11px]">ตั้งแต่วันที่</Label>
            <Input
              id="fso-from"
              type="date"
              value={fromDate}
              onChange={(e) => setFromDate(e.target.value)}
              className="h-9 bg-background text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="fso-to" className="text-[11px]">ถึงวันที่</Label>
            <Input
              id="fso-to"
              type="date"
              value={toDate}
              onChange={(e) => setToDate(e.target.value)}
              className="h-9 bg-background text-xs"
            />
          </div>
          <div className="flex items-end">
            <Button
              type="button"
              variant="outline"
              disabled={loading}
              onClick={() => loadPreview(fromDate, toDate)}
              className="h-9 w-full gap-1.5 text-xs font-semibold"
            >
              {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
              คำนวณใหม่
            </Button>
          </div>
        </div>
      </div>

      {/* Warning if no formulas approved */}
      {loadedOnce && approvedCount === 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 p-3.5 text-amber-950 dark:border-amber-800 dark:bg-amber-950/35 dark:text-amber-200">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
            <div>
              <p className="font-semibold">ยังไม่มีสูตรใช้วัสดุที่อนุมัติไว้</p>
              <p className="text-[11px] opacity-90">
                ตั้งค่าสูตรว่าบริการแต่ละแบบใช้น้ำยา/ถุงกี่หน่วย แล้วกดอนุมัติในหน้าตั้งค่า จากนั้นกลับมาตัดสต๊อกที่นี่ใน 1 คลิกได้เลย
              </p>
            </div>
          </div>
          <Link
            href="/settings"
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-amber-400 bg-white px-3 text-xs font-semibold text-amber-900 hover:bg-amber-100/50 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
          >
            <Settings className="h-3.5 w-3.5" /> ไปตั้งสูตรที่หน้าตั้งค่า
          </Link>
        </div>
      )}

      {/* Warning if overlapping run already exists */}
      {overlappingRuns.length > 0 && (
        <div className="flex items-start gap-2 rounded-xl border border-rose-300 bg-rose-50 p-3 text-rose-900 dark:border-rose-800 dark:bg-rose-950/35 dark:text-rose-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
          <div>
            <p className="font-semibold">ช่วงวันที่นี้เคยตัดเบิกตามสูตรไปแล้ว ({overlappingRuns.length} ครั้ง)</p>
            <p className="text-[11px] opacity-90">
              ล่าสุด: {overlappingRuns[0].from_date} ถึง {overlappingRuns[0].to_date} · ตัดไป{" "}
              {overlappingRuns[0].items_count} รายการ โดย {overlappingRuns[0].performed_by_name}
            </p>
          </div>
        </div>
      )}

      {/* Summary bar */}
      {loadedOnce && (
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-lg border border-border bg-card p-2.5">
            <div className="text-[11px] text-muted-foreground">ใบงาน POS</div>
            <div className="mt-0.5 text-base font-bold tabular-nums text-foreground">{ordersCount}</div>
          </div>
          <div className="rounded-lg border border-border bg-card p-2.5">
            <div className="text-[11px] text-muted-foreground">จับคู่สูตรแล้ว</div>
            <div className="mt-0.5 text-base font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              {matchedUnits} รายการ
            </div>
          </div>
          <div className="rounded-lg border border-border bg-card p-2.5">
            <div className="text-[11px] text-muted-foreground">ยังไม่ผูกสูตร</div>
            <div className="mt-0.5 text-base font-bold tabular-nums text-muted-foreground">
              {unmatchedUnits} รายการ
            </div>
          </div>
        </div>
      )}

      {/* Editable deduction preview list */}
      {lines.length > 0 ? (
        <div className="space-y-3">
          <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {lines.map((line, idx) => {
              const overStock = (Number(line.actualQty) || 0) > line.currentQty;
              return (
                <div key={line.itemId} className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <div className="font-semibold text-foreground">{line.itemName}</div>
                    <div className="text-[11px] text-muted-foreground">
                      คงเหลือ{" "}
                      <span className="font-semibold text-foreground tabular-nums">
                        {line.currentQty} {line.baseUnit}
                      </span>{" "}
                      · แนะนำตามสูตร{" "}
                      <span className="font-semibold text-[#14532D] dark:text-emerald-400 tabular-nums">
                        {line.recommendedQty} {line.baseUnit}
                      </span>
                    </div>
                    <div className="text-[10px] text-muted-foreground">
                      {line.breakdown
                        .map((b) => `${b.serviceName} ×${b.count} (${b.qtyPerUnit}/หน่วย)`)
                        .join(" · ")}
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Input
                      type="number"
                      step="0.01"
                      min="0"
                      max={line.currentQty}
                      value={line.actualQty}
                      onChange={(e) => {
                        const v = e.target.value;
                        setLines((prev) =>
                          prev.map((row, i) => (i === idx ? { ...row, actualQty: v } : row))
                        );
                      }}
                      className={`h-9 w-24 text-right font-mono text-xs font-semibold ${
                        overStock ? "border-rose-500 text-rose-700" : ""
                      }`}
                    />
                    <span className="w-10 text-[11px] text-muted-foreground">{line.baseUnit}</span>
                  </div>
                </div>
              );
            })}
          </div>

          <div className="space-y-1">
            <Label htmlFor="fso-note" className="text-xs">หมายเหตุเพิ่มเติม (ไม่บังคับ)</Label>
            <Input
              id="fso-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="เช่น ตัดยอดปลายวัน / รอบสัปดาห์"
              className="h-9 bg-background text-xs"
            />
          </div>

          <Button
            type="button"
            disabled={submitting}
            onClick={handleExecute}
            className="h-11 w-full gap-1.5 bg-[#14532D] text-sm font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
          >
            {submitting ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <CheckCircle2 className="h-4 w-4" />
            )}
            {submitting
              ? "กำลังตัดสต๊อกตามสูตร..."
              : `ยืนยันตัดสต๊อกตามสูตร (${lines.length} รายการ)`}
          </Button>
        </div>
      ) : (
        loadedOnce &&
        approvedCount > 0 && (
          <div className="rounded-xl border border-border bg-card p-6 text-center text-muted-foreground">
            ไม่พบใบงาน POS ที่ตรงกับสูตรที่อนุมัติในช่วงวันที่เลือก
          </div>
        )
      )}

      {/* Recent formula stock-out history */}
      {recentRuns.length > 0 && (
        <div className="space-y-2 border-t border-border pt-3">
          <div className="flex items-center gap-1.5 text-[11px] font-semibold text-muted-foreground">
            <Clock className="h-3.5 w-3.5" />
            <span>ประวัติการตัดเบิกตามสูตรล่าสุด</span>
          </div>
          <div className="divide-y divide-border rounded-lg border border-border bg-card">
            {recentRuns.slice(0, 5).map((r) => (
              <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-[11px]">
                <div>
                  <span className="font-semibold text-foreground">
                    {r.from_date === r.to_date ? r.from_date : `${r.from_date} – ${r.to_date}`}
                  </span>
                  <span className="ml-2 text-muted-foreground">
                    ({r.orders_count} งาน · {r.items_count} สินค้า · {r.total_qty} หน่วย)
                  </span>
                </div>
                <span className="text-muted-foreground">{r.performed_by_name}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
