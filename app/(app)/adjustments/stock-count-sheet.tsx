"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  submitStockCountSession,
  type StockCountSessionRow,
} from "@/app/actions/stock";
import {
  formatThaiDateTimeBangkok,
  LastStockCountBanner,
} from "@/components/last-stock-count-banner";
import { AdjustmentForm } from "./adjustment-form";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { downloadJsonWorkbook } from "@/lib/spreadsheet";
import {
  Check,
  CheckCheck,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  Download,
  History,
  Search,
  SlidersHorizontal,
} from "lucide-react";

export type StockCountItemRow = {
  id: string;
  sku: string | null;
  name: string;
  category: string;
  base_unit: string;
  item_type: string;
  current_qty: number;
};

type ScopeFilter = "all" | "consumable" | "asset";

const ASSET_CATEGORY_RE = /ครุภัณฑ์|เครื่องใช้ไฟฟ้า|ตกแต่ง|ก่อสร้าง|มัดจำ|ประกัน|เฟอร์นิเจอร์/i;

function isAssetRow(item: StockCountItemRow): boolean {
  return ASSET_CATEGORY_RE.test(item.category);
}

function defaultCountNote(): string {
  const now = new Date();
  const bkk = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  const m = bkk.getUTCMonth() + 1;
  const d = bkk.getUTCDate();
  const yTh = bkk.getUTCFullYear() + 543;
  if (m === 12 && d >= 25) return `ตรวจนับสต๊อกสิ้นปี ${yTh}`;
  return `ตรวจนับสต๊อกประจำรอบ (${String(m).padStart(2, "0")}/${yTh})`;
}

export function StockCountSheet({
  branchId,
  items,
  initialSessions,
  canEdit,
  requiresApproval,
}: {
  branchId: string;
  items: StockCountItemRow[];
  initialSessions: StockCountSessionRow[];
  canEdit: boolean;
  requiresApproval: boolean;
}) {
  const router = useRouter();
  const [mode, setMode] = useState<"sheet" | "single">("sheet");
  const [scopeFilter, setScopeFilter] = useState<ScopeFilter>("consumable");
  const [search, setSearch] = useState("");
  const [countedMap, setCountedMap] = useState<Record<string, string>>({});
  const [note, setNote] = useState<string>(defaultCountNote);
  const [sessions, setSessions] = useState<StockCountSessionRow[]>(initialSessions);
  const [expandedSessionId, setExpandedSessionId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const consumableCount = useMemo(
    () => items.filter((i) => !isAssetRow(i)).length,
    [items]
  );
  const assetCount = items.length - consumableCount;

  const visibleItems = useMemo(() => {
    const q = search.trim().toLowerCase();
    return items.filter((it) => {
      if (scopeFilter === "consumable" && isAssetRow(it)) return false;
      if (scopeFilter === "asset" && !isAssetRow(it)) return false;
      if (!q) return true;
      return (
        it.name.toLowerCase().includes(q) ||
        (it.sku && it.sku.toLowerCase().includes(q)) ||
        it.category.toLowerCase().includes(q)
      );
    });
  }, [items, scopeFilter, search]);

  // Compute live tally of counted entries across all items
  const tally = useMemo(() => {
    let checked = 0;
    let matched = 0;
    let adjusted = 0;
    const payload: Array<{ itemId: string; countedQty: number }> = [];
    for (const it of items) {
      const raw = countedMap[it.id];
      if (raw === undefined || raw.trim() === "") continue;
      const val = Number(raw);
      if (!Number.isFinite(val) || val < 0) continue;
      checked += 1;
      payload.push({ itemId: it.id, countedQty: val });
      if (Math.abs(val - it.current_qty) < 0.005) matched += 1;
      else adjusted += 1;
    }
    return { checked, matched, adjusted, payload };
  }, [items, countedMap]);

  function markVisibleAsMatched() {
    setCountedMap((prev) => {
      const next = { ...prev };
      for (const it of visibleItems) {
        if (next[it.id] === undefined || next[it.id].trim() === "") {
          next[it.id] = String(it.current_qty);
        }
      }
      return next;
    });
    toast.success(`ติ๊กตรงยอดในระบบให้รายการที่แสดง (${visibleItems.length} รายการ) แล้ว`);
  }

  function handleSubmitCount() {
    if (tally.payload.length === 0) {
      toast.error("กรุณากรอกจำนวนที่นับจริง หรือกด 'ตรงยอด' อย่างน้อย 1 รายการ");
      return;
    }
    const msg =
      tally.adjusted > 0
        ? `ยืนยันปิดรอบตรวจนับ ${tally.checked} รายการ (ตรงยอด ${tally.matched} · ปรับยอด ${tally.adjusted}) ใช่หรือไม่?`
        : `ยืนยันปิดรอบตรวจนับ ${tally.checked} รายการ (ยอดตรงระบบทั้งหมด) ใช่หรือไม่?`;
    if (!confirm(msg)) return;

    const sessionScope =
      scopeFilter === "consumable" && tally.checked === consumableCount
        ? "consumable"
        : tally.checked === items.length
          ? "all"
          : "custom";

    startTransition(async () => {
      const res = await submitStockCountSession({
        branchId,
        scope: sessionScope,
        note: note.trim(),
        items: tally.payload,
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      setSessions((prev) => [res.session, ...prev]);
      setCountedMap({});
      toast.success(
        `บันทึกปิดรอบตรวจนับ ${res.session.total_items_checked} รายการเรียบร้อยแล้ว (ปรับยอด ${res.session.adjusted_count} รายการ)`
      );
      router.refresh();
    });
  }

  function handleExportCurrentExcel() {
    const rows = visibleItems.map((it, idx) => {
      const raw = countedMap[it.id];
      const hasCount = raw !== undefined && raw.trim() !== "" && Number.isFinite(Number(raw));
      const counted = hasCount ? Number(raw) : it.current_qty;
      const delta = Math.round((counted - it.current_qty) * 100) / 100;
      return {
        ลำดับ: idx + 1,
        รหัสสินค้า: it.sku || "-",
        ชื่อสินค้า: it.name,
        หมวดหมู่: it.category,
        หน่วย: it.base_unit,
        ยอดในระบบ: it.current_qty,
        ยอดที่นับได้จริง: hasCount ? counted : "",
        ส่วนต่าง: hasCount ? delta : "",
        สถานะ: hasCount ? (Math.abs(delta) < 0.005 ? "ตรงยอด" : "ปรับยอด") : "ยังไม่นับ",
      };
    });
    downloadJsonWorkbook(
      `SneakerCare_StockCount_${new Date().toISOString().slice(0, 10)}.xlsx`,
      [{ name: "ใบตรวจนับสต๊อก", rows }]
    );
    toast.success("ส่งออกใบตรวจนับสต๊อก Excel เรียบร้อยแล้ว");
  }

  function handleExportSessionExcel(s: StockCountSessionRow) {
    const rows = s.summary_items.map((it, idx) => ({
      ลำดับ: idx + 1,
      รหัสสินค้า: it.sku || "-",
      ชื่อสินค้า: it.name,
      หมวดหมู่: it.category,
      หน่วย: it.unit,
      ยอดก่อนนับ: it.system_qty,
      ยอดนับได้จริง: it.counted_qty,
      ส่วนต่าง: it.delta,
      ผลตรวจ: Math.abs(it.delta) < 0.005 ? "ตรงยอด" : "ปรับยอด",
    }));
    downloadJsonWorkbook(
      `StockCount_${s.counted_at.slice(0, 10)}_${s.id.slice(0, 6)}.xlsx`,
      [{ name: "ผลตรวจนับสต๊อก", rows }]
    );
    toast.success("ส่งออกรายงานตรวจนับสต๊อกรอบนี้แล้ว");
  }

  const latestSession = sessions[0] ?? null;

  return (
    <div className="space-y-5">
      {/* ── Always-Visible Latest Stock Count Timestamp Banner ── */}
      <LastStockCountBanner
        lastCount={
          latestSession
            ? {
                countedAt: latestSession.counted_at,
                performedByName: latestSession.performed_by_name,
                totalItemsChecked: latestSession.total_items_checked,
                matchedCount: latestSession.matched_count,
                adjustedCount: latestSession.adjusted_count,
                pendingApprovalCount: latestSession.pending_approval_count,
                note: latestSession.note,
              }
            : null
        }
      />

      {/* ── Mode Switcher: Bulk Count Sheet vs Single-Item Adjust ── */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex rounded-xl border border-border bg-card p-1 text-xs">
          <button
            type="button"
            onClick={() => setMode("sheet")}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 font-semibold transition-colors ${
              mode === "sheet"
                ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <ClipboardCheck className="h-3.5 w-3.5" /> ตรวจนับสต๊อกยกชุด ({items.length})
          </button>
          <button
            type="button"
            onClick={() => setMode("single")}
            className={`inline-flex h-8 items-center gap-1.5 rounded-lg px-3 font-semibold transition-colors ${
              mode === "single"
                ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                : "text-muted-foreground hover:text-foreground"
            }`}
          >
            <SlidersHorizontal className="h-3.5 w-3.5" /> ปรับยอดรายชิ้น
          </button>
        </div>

        {mode === "sheet" && (
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportCurrentExcel}
            className="h-9 gap-1.5 bg-card text-xs font-medium"
          >
            <Download className="h-3.5 w-3.5" /> ส่งออกใบตรวจนับ (Excel)
          </Button>
        )}
      </div>

      {mode === "single" ? (
        <div className="rounded-2xl border border-border bg-card p-5 shadow-xs">
          {canEdit ? (
            <AdjustmentForm
              items={items.map((i) => ({ id: i.id, name: i.name, base_unit: i.base_unit }))}
              branchId={branchId}
              requiresApproval={requiresApproval}
            />
          ) : (
            <p className="text-sm text-muted-foreground">บัญชีนี้ไม่มีสิทธิ์ปรับปรุงสต๊อก</p>
          )}
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
          {/* Controls bar */}
          <div className="space-y-3 border-b border-border bg-muted/30 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {(
                  [
                    { id: "consumable", label: `ของสิ้นเปลือง/น้ำยา (${consumableCount})` },
                    { id: "all", label: `ทั้งหมด (${items.length})` },
                    ...(assetCount > 0
                      ? [{ id: "asset" as const, label: `ครุภัณฑ์/ตกแต่ง (${assetCount})` }]
                      : []),
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setScopeFilter(tab.id)}
                    className={`h-8 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                      scopeFilter === tab.id
                        ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="relative w-full sm:w-56">
                  <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
                  <Input
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="ค้นหาชื่อสินค้า หรือรหัส SKU..."
                    className="h-8 bg-card pl-8 text-xs"
                  />
                </div>
                {canEdit && (
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={markVisibleAsMatched}
                    className="h-8 gap-1.5 bg-card text-xs font-medium text-[#14532D] dark:text-emerald-300"
                  >
                    <CheckCheck className="h-3.5 w-3.5" /> ติ๊กตรงยอดทั้งหมดที่เหลือ
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Checklist Rows */}
          <div className="max-h-[520px] divide-y divide-border overflow-y-auto">
            {visibleItems.length === 0 ? (
              <div className="px-4 py-12 text-center text-xs text-muted-foreground">
                ไม่พบรายการสินค้าในหมวดหรือคำค้นนี้
              </div>
            ) : (
              visibleItems.map((it) => {
                const raw = countedMap[it.id] ?? "";
                const hasVal = raw.trim() !== "" && Number.isFinite(Number(raw));
                const numVal = hasVal ? Number(raw) : NaN;
                const delta = hasVal ? Math.round((numVal - it.current_qty) * 100) / 100 : 0;
                const isMatched = hasVal && Math.abs(delta) < 0.005;

                return (
                  <div
                    key={it.id}
                    className={`flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-xs transition-colors ${
                      isMatched
                        ? "bg-[#EEF5F0]/45 dark:bg-emerald-950/15"
                        : hasVal
                          ? "bg-amber-50/50 dark:bg-amber-950/15"
                          : "hover:bg-muted/25"
                    }`}
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {it.sku && (
                          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] font-semibold text-muted-foreground">
                            {it.sku}
                          </span>
                        )}
                        <span className="font-semibold text-foreground">{it.name}</span>
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {it.category} · ในระบบ:{" "}
                        <strong className="tabular-nums text-foreground">
                          {it.current_qty} {it.base_unit}
                        </strong>
                      </div>
                    </div>

                    <div className="flex items-center gap-2">
                      {canEdit ? (
                        <>
                          <div className="flex items-center gap-1">
                            <Input
                              type="number"
                              inputMode="decimal"
                              min="0"
                              step="0.01"
                              aria-label={`ยอดนับจริงของ ${it.name}`}
                              value={raw}
                              onChange={(e) =>
                                setCountedMap((prev) => ({ ...prev, [it.id]: e.target.value }))
                              }
                              placeholder={String(it.current_qty)}
                              className="h-9 w-24 bg-background text-right text-xs font-semibold tabular-nums"
                            />
                            <span className="w-10 truncate text-[11px] text-muted-foreground">
                              {it.base_unit}
                            </span>
                          </div>

                          <Button
                            type="button"
                            size="sm"
                            variant={isMatched ? "default" : "outline"}
                            onClick={() =>
                              setCountedMap((prev) => ({
                                ...prev,
                                [it.id]: String(it.current_qty),
                              }))
                            }
                            className={`h-9 gap-1 px-2.5 text-xs ${
                              isMatched
                                ? "bg-[#14532D] text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                                : ""
                            }`}
                          >
                            <Check className="h-3.5 w-3.5" /> ตรง
                          </Button>
                        </>
                      ) : (
                        <span className="font-semibold tabular-nums text-foreground">
                          {it.current_qty} {it.base_unit}
                        </span>
                      )}

                      <div className="w-16 text-right text-[11px] font-bold tabular-nums">
                        {!hasVal ? (
                          <span className="font-normal text-muted-foreground">ยังไม่นับ</span>
                        ) : isMatched ? (
                          <span className="text-[#14532D] dark:text-emerald-400">ตรงยอด</span>
                        ) : delta > 0 ? (
                          <span className="text-sky-700 dark:text-sky-400">+{delta}</span>
                        ) : (
                          <span className="text-rose-700 dark:text-rose-400">{delta}</span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Bottom Commit Bar */}
          {canEdit && (
            <div className="space-y-3 border-t border-border bg-muted/35 p-4">
              {requiresApproval && tally.adjusted > 0 && (
                <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                  รายการที่ปรับยอด {tally.adjusted} รายการจะส่งไปรอ Admin อนุมัติก่อนมีผลกับยอดคงเหลือ
                </p>
              )}
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:items-center">
                  <Input
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="หมายเหตุรอบตรวจนับ เช่น ตรวจนับสต๊อกสิ้นปี 2569"
                    className="h-10 bg-card text-xs sm:max-w-xs"
                  />
                  <div className="text-xs text-muted-foreground tabular-nums">
                    นับแล้ว <strong className="text-foreground">{tally.checked}</strong> รายการ ·
                    ตรงยอด <strong className="text-[#14532D] dark:text-emerald-400">{tally.matched}</strong> ·
                    ปรับยอด <strong className="text-amber-700 dark:text-amber-400">{tally.adjusted}</strong>
                  </div>
                </div>
                <Button
                  type="button"
                  disabled={isPending || tally.checked === 0}
                  onClick={handleSubmitCount}
                  className="h-10 gap-1.5 bg-[#14532D] px-5 text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                >
                  <ClipboardCheck className="h-4 w-4" />
                  {isPending ? "กำลังบันทึกผลตรวจนับ..." : "ยืนยันปิดรอบตรวจนับสต๊อก"}
                </Button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ── History of Past Stock Count Sessions ── */}
      <div className="overflow-hidden rounded-2xl border border-border bg-card shadow-xs">
        <div className="border-b border-border bg-muted/30 px-4 py-3">
          <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
            <History className="h-4 w-4 text-muted-foreground" />
            ประวัติการตรวจนับสต๊อกล่าสุด ({sessions.length} รอบ)
          </h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            เก็บหลักฐานวัน-เวลา-ชื่อผู้ตรวจนับ และรายละเอียดรายการที่ปรับยอดทุกรอบ
          </p>
        </div>

        {sessions.length === 0 ? (
          <div className="px-4 py-10 text-center text-xs text-muted-foreground">
            ยังไม่มีประวัติการปิดรอบตรวจนับสต๊อกของสาขานี้
          </div>
        ) : (
          <div className="divide-y divide-border">
            {sessions.map((s) => {
              const expanded = expandedSessionId === s.id;
              const diffs = s.summary_items.filter((i) => Math.abs(i.delta) >= 0.005);
              return (
                <div key={s.id} className="p-4 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="space-y-0.5">
                      <div className="font-semibold text-foreground">
                        {formatThaiDateTimeBangkok(s.counted_at)}{" "}
                        <span className="font-normal text-muted-foreground">
                          โดย {s.performed_by_name || "-"}
                        </span>
                      </div>
                      <div className="text-[11px] text-muted-foreground">
                        {s.note || "ตรวจนับสต๊อก"} · ตรวจ{" "}
                        <strong className="tabular-nums text-foreground">{s.total_items_checked}</strong> รายการ
                        (ตรง {s.matched_count} · ปรับยอด {s.adjusted_count})
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => handleExportSessionExcel(s)}
                        className="h-8 gap-1 px-2.5 text-[11px]"
                      >
                        <Download className="h-3 w-3" /> Excel
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setExpandedSessionId(expanded ? null : s.id)}
                        className="h-8 gap-1 px-2 text-[11px] text-muted-foreground"
                      >
                        รายละเอียด ({diffs.length} ต่าง)
                        {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </Button>
                    </div>
                  </div>

                  {expanded && (
                    <div className="mt-3 overflow-x-auto rounded-xl border border-border bg-muted/25">
                      <table className="w-full text-[11px] tabular-nums">
                        <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                          <tr>
                            <th className="px-3 py-2 text-left">สินค้า</th>
                            <th className="px-3 py-2 text-right">ก่อนนับ</th>
                            <th className="px-3 py-2 text-right">นับได้จริง</th>
                            <th className="px-3 py-2 text-right">ส่วนต่าง</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border/60">
                          {(diffs.length > 0 ? diffs : s.summary_items.slice(0, 20)).map((it) => (
                            <tr key={it.item_id}>
                              <td className="px-3 py-1.5 font-medium text-foreground">{it.name}</td>
                              <td className="px-3 py-1.5 text-right text-muted-foreground">
                                {it.system_qty} {it.unit}
                              </td>
                              <td className="px-3 py-1.5 text-right font-semibold text-foreground">
                                {it.counted_qty} {it.unit}
                              </td>
                              <td
                                className={`px-3 py-1.5 text-right font-bold ${
                                  Math.abs(it.delta) < 0.005
                                    ? "text-[#14532D] dark:text-emerald-400"
                                    : it.delta > 0
                                      ? "text-sky-700 dark:text-sky-400"
                                      : "text-rose-700 dark:text-rose-400"
                                }`}
                              >
                                {Math.abs(it.delta) < 0.005
                                  ? "ตรงยอด"
                                  : `${it.delta > 0 ? "+" : ""}${it.delta}`}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
