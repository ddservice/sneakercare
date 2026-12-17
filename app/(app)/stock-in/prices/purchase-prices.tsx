"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Check, Download, Edit2, FileImage, Search, Trash2, X } from "lucide-react";
import {
  purchaseTotals,
  summarizePurchases,
  type PurchaseReceipt,
} from "@/lib/purchase-receipts";
import { deletePurchaseReceipt, updatePurchaseReceipt, uploadPurchaseSlip } from "@/app/actions/stock";
import { downloadJsonWorkbook } from "@/lib/spreadsheet";
import { ModalBackdrop } from "@/components/modal-shell";
import { SlipAttachmentField } from "@/components/slip-attachment-field";
import { toDisplayAssetUrl } from "@/lib/private-assets";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const num = (n: number) => n.toLocaleString("th-TH", { maximumFractionDigits: 4 });
const money = (n: number) =>
  n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const day = (d: string) =>
  new Date(`${d}T00:00:00+07:00`).toLocaleDateString("th-TH", {
    timeZone: "Asia/Bangkok",
    day: "numeric",
    month: "short",
    year: "numeric",
  });

export function PurchasePrices({
  rows: initialRows,
  isSuperAdmin = false,
}: {
  rows: PurchaseReceipt[];
  isSuperAdmin?: boolean;
}) {
  const [rows, setRows] = useState<PurchaseReceipt[]>(initialRows);
  const [viewMode, setViewMode] = useState<"compare" | "ledger">("compare");
  const [isPending, startTransition] = useTransition();

  // Compare mode state
  const key = (r: PurchaseReceipt) => `${r.item_id}:${r.base_unit}`;
  const items = useMemo(
    () => [...new Map(rows.map((r) => [key(r), r])).values()],
    [rows]
  );
  const [selection, setSelection] = useState("");
  const itemId = items.some((i) => key(i) === selection)
    ? selection
    : items[0]
      ? key(items[0])
      : "";
  const filtered = useMemo(() => rows.filter((r) => key(r) === itemId), [rows, itemId]);
  const summary = useMemo(() => summarizePurchases(filtered), [filtered]);
  const unit = filtered[0]?.base_unit || "หน่วย";
  const best = summary.best;

  // Ledger mode state
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [payerFilter, setPayerFilter] = useState("all");

  // Edit Modal state (Super Admin)
  const [editing, setEditing] = useState<PurchaseReceipt | null>(null);
  const [editDate, setEditDate] = useState("");
  const [editSupplier, setEditSupplier] = useState("");
  const [editPurchaseUnit, setEditPurchaseUnit] = useState("");
  const [editPackCount, setEditPackCount] = useState("1");
  const [editUnitsPerPack, setEditUnitsPerPack] = useState("1");
  const [editGoods, setEditGoods] = useState("0");
  const [editShipping, setEditShipping] = useState("0");
  const [editDiscount, setEditDiscount] = useState("0");
  const [editPaidBy, setEditPaidBy] = useState("");
  const [editReceiptUrl, setEditReceiptUrl] = useState("");
  const [editNote, setEditNote] = useState("");

  // Aggregate KPI totals across all receipts in range
  const totals = useMemo(() => {
    let goods = 0;
    let shipping = 0;
    let discount = 0;
    let paid = 0;
    let units = 0;
    const catMap = new Map<string, { category: string; count: number; goods: number; paid: number }>();
    const payerMap = new Map<string, { payer: string; count: number; paid: number }>();

    for (const r of rows) {
      goods += Number(r.goods_amount || 0);
      shipping += Number(r.shipping_amount || 0);
      discount += Number(r.discount_amount || 0);
      paid += Number(r.paid_amount || 0);
      units += Number(r.base_quantity || 0);
      const cat = r.item_category || "ทั่วไป";
      const cur = catMap.get(cat) ?? { category: cat, count: 0, goods: 0, paid: 0 };
      cur.count += 1;
      cur.goods += Number(r.goods_amount || 0);
      cur.paid += Number(r.paid_amount || 0);
      catMap.set(cat, cur);

      if (r.paid_by && r.paid_by.trim()) {
        const payerKey = r.paid_by.trim();
        const pCur = payerMap.get(payerKey) ?? { payer: payerKey, count: 0, paid: 0 };
        pCur.count += 1;
        pCur.paid += Number(r.paid_amount || 0);
        payerMap.set(payerKey, pCur);
      }
    }

    const netSaved = Math.round((goods - paid) * 100) / 100;
    const savedPct = goods > 0 ? (netSaved / goods) * 100 : 0;
    return {
      goods,
      shipping,
      discount,
      paid,
      units,
      netSaved,
      savedPct,
      categories: Array.from(catMap.values()).sort((a, b) => b.paid - a.paid),
      payers: Array.from(payerMap.values()).sort((a, b) => b.paid - a.paid),
    };
  }, [rows]);

  const ledgerRows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      const matchQ =
        !q ||
        r.item_name.toLowerCase().includes(q) ||
        r.supplier_name.toLowerCase().includes(q) ||
        (r.item_sku && r.item_sku.toLowerCase().includes(q)) ||
        (r.paid_by && r.paid_by.toLowerCase().includes(q)) ||
        (r.reference_note && r.reference_note.toLowerCase().includes(q));
      const matchCat = categoryFilter === "all" || (r.item_category || "ทั่วไป") === categoryFilter;
      const matchPayer = payerFilter === "all" || (r.paid_by || "").trim() === payerFilter;
      return matchQ && matchCat && matchPayer;
    });
  }, [rows, search, categoryFilter, payerFilter]);

  const ledgerPaidSum = useMemo(
    () => ledgerRows.reduce((acc, r) => acc + Number(r.paid_amount || 0), 0),
    [ledgerRows]
  );

  function openEditModal(r: PurchaseReceipt) {
    setEditing(r);
    setEditDate(r.purchase_date);
    setEditSupplier(r.supplier_name);
    setEditPurchaseUnit(r.purchase_unit);
    setEditPackCount(String(r.pack_count));
    setEditUnitsPerPack(String(r.units_per_pack));
    setEditGoods(String(r.goods_amount));
    setEditShipping(String(r.shipping_amount));
    setEditDiscount(String(r.discount_amount));
    setEditPaidBy(r.paid_by || "");
    setEditReceiptUrl(r.receipt_url || "");
    setEditNote(r.reference_note || "");
  }

  function handleSaveEdit(e: React.FormEvent) {
    e.preventDefault();
    if (!editing) return;
    const payload = {
      supplier_name: editSupplier.trim(),
      purchase_date: editDate,
      purchase_unit: editPurchaseUnit.trim(),
      pack_count: Number(editPackCount),
      units_per_pack: Number(editUnitsPerPack),
      goods_amount: Number(editGoods),
      shipping_amount: Number(editShipping),
      discount_amount: Number(editDiscount),
      paid_by: editPaidBy.trim(),
      receipt_url: editReceiptUrl.trim(),
      reference_note: editNote.trim(),
    };

    startTransition(async () => {
      const res = await updatePurchaseReceipt(editing.id, payload);
      if (!res.success || !res.receipt) {
        toast.error(res.error || "ไม่สามารถแก้ไขประวัติการซื้อได้");
        return;
      }
      setRows((prev) => prev.map((r) => (r.id === editing.id ? res.receipt! : r)));
      toast.success("อัปเดตประวัติการซื้อและคำนวณต้นทุนเฉลี่ยใหม่แล้ว");
      setEditing(null);
    });
  }

  function handleDeleteReceipt(r: PurchaseReceipt) {
    if (
      !confirm(
        `ยืนยันลบประวัติการซื้อ "${r.item_name}" (${r.supplier_name} · ฿${money(r.paid_amount)})?\nระบบจะหักยอดสต๊อกและคำนวณต้นทุนเฉลี่ยกลับให้อัตโนมัติ`
      )
    ) {
      return;
    }
    startTransition(async () => {
      const res = await deletePurchaseReceipt(r.id, "ลบโดย Super Admin");
      if (!res.success) {
        toast.error(res.error || "ไม่สามารถลบประวัติการซื้อได้");
        return;
      }
      setRows((prev) => prev.filter((item) => item.id !== r.id));
      toast.success("ลบรายการซื้อและปรับยอดสต๊อกเรียบร้อย");
    });
  }

  function exportLedger() {
    const data = ledgerRows.map((r, idx) => ({
      ลำดับ: idx + 1,
      วันที่ซื้อ: r.purchase_date,
      รหัสสินค้า: r.item_sku || "-",
      หมวดหมู่: r.item_category || "ทั่วไป",
      รายการสินค้า: r.item_name,
      "ร้านค้า / ผู้ขาย": r.supplier_name,
      จำนวนซื้อ: r.pack_count,
      หน่วยซื้อ: r.purchase_unit,
      หน่วยต่อแพ็ก: r.units_per_pack,
      จำนวนเข้าคลัง: r.base_quantity,
      หน่วยฐาน: r.base_unit,
      "ราคาป้าย (บาท)": r.goods_amount,
      "ค่าส่ง (บาท)": r.shipping_amount,
      "ส่วนลด (บาท)": r.discount_amount,
      "ยอดจ่ายสุทธิ (บาท)": r.paid_amount,
      "ต้นทุนสุทธิ/หน่วย (บาท)": Number((r.paid_amount / r.base_quantity).toFixed(4)),
      ผู้จ่าย: r.paid_by || "-",
      ลิงก์สลิป_ใบเสร็จ: r.receipt_url || "-",
      "เลขออเดอร์ / หมายเหตุ": r.reference_note,
    }));

    downloadJsonWorkbook(`DD-Care_Purchases_${new Date().toISOString().slice(0, 10)}.xlsx`, [
      { name: "ประวัติการสั่งซื้อ", rows: data },
    ]);
    toast.success("ดาวน์โหลดทะเบียนการสั่งซื้อเรียบร้อย");
  }

  const editPreview = purchaseTotals(
    Number(editPackCount) || 0,
    Number(editUnitsPerPack) || 0,
    Number(editGoods) || 0,
    Number(editShipping) || 0,
    Number(editDiscount) || 0
  );

  if (!rows.length) {
    return (
      <div className="space-y-3 rounded-xl border border-border bg-card p-6">
        <h2 className="font-semibold">ยังไม่มีประวัติซื้อในช่วงนี้</h2>
        <p className="text-sm text-muted-foreground">
          เริ่มบันทึกสินค้าเข้าคลังพร้อมระบุร้านค้า จำนวนต่อแพ็ก และยอดสุทธิ เพื่อติดตามต้นทุนเฉลี่ยและเปรียบเทียบราคา
        </p>
        <Link href="/stock-in" className="inline-flex min-h-11 items-center text-sm underline">
          บันทึกการซื้อครั้งแรก
        </Link>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Top 4-Card POS Purchase Summary Strip */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">รายการซื้อทั้งหมด</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
            {rows.length.toLocaleString("th-TH")} รายการ
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            รวม {num(totals.units)} หน่วย · {items.length} สินค้า
          </p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">ราคาป้ายรวม</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
            ฿{money(totals.goods)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            ค่าส่งรวม ฿{money(totals.shipping)}
          </p>
        </div>

        <div className="rounded-xl border border-[#14532D]/35 bg-card p-4 dark:border-emerald-700/50">
          <p className="text-xs text-muted-foreground">ยอดจ่ายสุทธิจริง</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-[#14532D] dark:text-emerald-400">
            ฿{money(totals.paid)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">ต้นทุนจริงเข้าคลัง</p>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs text-muted-foreground">ประหยัดส่วนลดสุทธิ</p>
          <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
            ฿{money(totals.netSaved)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground tabular-nums">
            ลดเฉลี่ย {totals.savedPct.toFixed(1)}% จากราคาป้าย
          </p>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setViewMode("compare")}
            className={`min-h-10 rounded-lg border px-3.5 text-sm font-medium transition-colors ${
              viewMode === "compare"
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            เทียบร้านค้าตามสินค้า
          </button>
          <button
            type="button"
            onClick={() => setViewMode("ledger")}
            className={`min-h-10 rounded-lg border px-3.5 text-sm font-medium transition-colors ${
              viewMode === "ledger"
                ? "border-foreground bg-foreground text-background"
                : "border-border bg-card text-muted-foreground hover:text-foreground"
            }`}
          >
            ทะเบียนบิลซื้อทั้งหมด ({rows.length})
          </button>
        </div>

        <Button type="button" variant="outline" size="sm" onClick={exportLedger} className="h-9 gap-1.5 text-xs">
          <Download className="h-3.5 w-3.5" /> ส่งออก Excel
        </Button>
      </div>

      {viewMode === "compare" ? (
        <div className="space-y-6">
          <div className="space-y-2">
            <label htmlFor="price-item" className="text-sm font-medium">
              เลือกสินค้าและรูปแบบที่ต้องการเทียบ
            </label>
            <select
              id="price-item"
              value={itemId}
              onChange={(e) => setSelection(e.target.value)}
              className="block h-11 w-full max-w-xl rounded-lg border border-border bg-card px-3 text-sm"
            >
              {items.map((i) => (
                <option key={key(i)} value={key(i)}>
                  {i.item_sku ? `[${i.item_sku}] ` : ""}
                  {i.item_name} · {i.base_unit}
                </option>
              ))}
            </select>
          </div>

          {best && (
            <section
              className="space-y-2 rounded-xl border border-border bg-muted/40 p-5"
              aria-label="ร้านที่ราคาซื้อล่าสุดต่ำสุด"
            >
              <p className="text-sm text-muted-foreground">ร้านที่ราคาซื้อล่าสุดต่ำสุดในช่วงที่เลือก</p>
              <h2 className="text-xl font-semibold">
                {best.name} · <span className="tabular-nums">{num(best.latestPrice)}</span> บาท/{unit}
              </h2>
              <p className="text-sm">
                ซื้อเมื่อ {day(best.latest.purchase_date)} จำนวน {num(best.latest.base_quantity)} {unit} · มีประวัติ{" "}
                {best.count} ครั้ง
              </p>
              <p className="text-xs text-muted-foreground">
                เป็นราคาที่เคยซื้อจริง รวมค่าส่งและส่วนลด ควรสอบถามราคาใหม่สำหรับจำนวนที่จะสั่ง และพิจารณาคุณภาพก่อนซื้อ · ไม่นำรายการได้ฟรีมาแนะนำ
              </p>
            </section>
          )}

          <section className="space-y-3">
            <h2 className="font-semibold">เทียบร้านค้า · บาท/{unit}</h2>
            <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
              {summary.suppliers.map((s) => (
                <article key={s.name} className="space-y-2 rounded-xl border border-border bg-card p-4 text-sm tabular-nums">
                  <h3 className="font-semibold">{s.name}</h3>
                  <p>
                    ครั้งล่าสุด <strong>{num(s.latestPrice)}</strong> บาท/{unit}
                  </p>
                  <p>
                    เฉลี่ยถ่วงตามจำนวน <strong>{num(s.average)}</strong> บาท/{unit}
                  </p>
                  <p className="text-muted-foreground">
                    {s.count} ครั้ง · {num(s.quantity)} {unit} · {money(s.paid)} บาท
                  </p>
                  <p className="text-xs text-muted-foreground">
                    ล่าสุด {day(s.latest.purchase_date)} · {num(s.latest.base_quantity)} {unit}
                  </p>
                </article>
              ))}
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="font-semibold">ราคาแต่ละเดือน · บาท/{unit}</h2>
            <p className="text-sm text-muted-foreground">
              ค่าเฉลี่ย = ยอดสุทธิทั้งหมด ÷ จำนวน{unit}ทั้งหมดในเดือนนั้น
            </p>
            <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
              {summary.months.map((m) => (
                <article key={m.month} className="space-y-1 rounded-xl border border-border bg-card p-4 text-sm tabular-nums">
                  <h3 className="font-medium">
                    {new Date(`${m.month}-01T00:00:00+07:00`).toLocaleDateString("th-TH", {
                      timeZone: "Asia/Bangkok",
                      month: "long",
                      year: "numeric",
                    })}
                  </h3>
                  <p>
                    เฉลี่ย <strong>{num(m.paid / m.quantity)}</strong>
                  </p>
                  <p className="text-muted-foreground">
                    ต่ำสุด {num(m.min)} · สูงสุด {num(m.max)}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {m.count} ครั้ง · {num(m.quantity)} {unit}
                  </p>
                </article>
              ))}
            </div>
          </section>

          <section className="space-y-3">
            <h2 className="font-semibold">ประวัติซื้อ {filtered.length} ครั้ง</h2>
            <div className="grid gap-3 lg:grid-cols-2">
              {filtered.map((r) => (
                <article key={r.id} className="space-y-2 rounded-xl border border-border bg-card p-4 text-sm tabular-nums">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <h3 className="font-semibold">{r.supplier_name}</h3>
                      <span className="text-xs text-muted-foreground">{day(r.purchase_date)}</span>
                    </div>
                    {isSuperAdmin && (
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openEditModal(r)}
                          className="h-8 gap-1 px-2.5 text-xs"
                        >
                          <Edit2 className="h-3.5 w-3.5" /> แก้ไข
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteReceipt(r)}
                          disabled={isPending}
                          className="h-8 w-8 p-0 text-muted-foreground hover:text-rose-600"
                          title="ลบรายการซื้อ"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    )}
                  </div>
                  <p>
                    {num(r.pack_count)} {r.purchase_unit} × {num(r.units_per_pack)} {unit} ={" "}
                    <strong>
                      {num(r.base_quantity)} {unit}
                    </strong>
                  </p>
                  <p>
                    สินค้า {money(r.goods_amount)} + ส่ง {money(r.shipping_amount)} − ลด {money(r.discount_amount)} ={" "}
                    <strong>{money(r.paid_amount)} บาท</strong>
                  </p>
                  <p>
                    ราคา{" "}
                    <strong>
                      {num(r.paid_amount / r.base_quantity)} บาท/{unit}
                    </strong>
                  </p>
                  {r.reference_note && <p className="break-words text-xs text-muted-foreground">{r.reference_note}</p>}
                </article>
              ))}
            </div>
          </section>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Ledger Filters */}
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative min-w-[12rem] flex-1">
              <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <Input
                type="text"
                placeholder="ค้นหารหัส SKU, ชื่อสินค้า, ร้านค้า หรือเลขพัสดุ"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="h-10 bg-card pl-9"
              />
            </div>

            {totals.categories.length > 1 && (
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value)}
                className="h-10 rounded-lg border border-border bg-card px-3 text-sm text-foreground"
              >
                <option value="all">ทุกหมวดหมู่</option>
                {totals.categories.map((c) => (
                  <option key={c.category} value={c.category}>
                    {c.category} ({c.count})
                  </option>
                ))}
              </select>
            )}
            {totals.payers.length > 0 && (
              <select
                value={payerFilter}
                onChange={(e) => setPayerFilter(e.target.value)}
                className="h-10 rounded-lg border border-border bg-card px-3 text-sm text-foreground"
              >
                <option value="all">ผู้จ่ายทั้งหมด</option>
                {totals.payers.map((p) => (
                  <option key={p.payer} value={p.payer}>
                    ผู้จ่าย: {p.payer} (฿{Math.round(p.paid).toLocaleString("th-TH")})
                  </option>
                ))}
              </select>
            )}
          </div>

          {totals.payers.length > 0 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="font-medium text-muted-foreground">สรุปตามผู้จ่าย:</span>
              {totals.payers.map((p) => {
                const active = payerFilter === p.payer;
                return (
                  <button
                    key={p.payer}
                    type="button"
                    onClick={() => setPayerFilter(active ? "all" : p.payer)}
                    className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 font-medium tabular-nums transition-colors ${
                      active
                        ? "border-[#14532D] bg-[#EEF5F0] text-[#14532D] dark:border-emerald-500 dark:bg-emerald-950/50 dark:text-emerald-300"
                        : "border-border bg-card text-foreground hover:bg-muted/50"
                    }`}
                  >
                    <span>{p.payer}</span>
                    <span className="font-semibold text-[#14532D] dark:text-emerald-400">฿{money(p.paid)}</span>
                    <span className="text-[11px] text-muted-foreground">({p.count})</span>
                  </button>
                );
              })}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-muted/30 px-3.5 py-2 text-xs text-muted-foreground tabular-nums">
            <span>
              แสดง {ledgerRows.length} รายการ · ยอดจ่ายสุทธิรวม{" "}
              <strong className="text-foreground">฿{money(ledgerPaidSum)}</strong>
            </span>
            {(search || categoryFilter !== "all" || payerFilter !== "all") && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  setCategoryFilter("all");
                  setPayerFilter("all");
                }}
                className="font-medium text-foreground underline-offset-2 hover:underline"
              >
                ล้างตัวกรอง
              </button>
            )}
          </div>

          <div className="overflow-hidden rounded-xl border border-border bg-card">
            {/* Mobile Cards (< sm) */}
            <div className="divide-y divide-border sm:hidden">
              {ledgerRows.map((r) => (
                <div key={r.id} className="space-y-2 p-4 text-sm">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-1.5">
                        {r.item_sku && (
                          <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium">
                            {r.item_sku}
                          </span>
                        )}
                        <span className="text-xs text-muted-foreground">{day(r.purchase_date)}</span>
                      </div>
                        <p className="mt-1 font-semibold leading-snug text-foreground">{r.item_name}</p>
                        <p className="text-xs text-muted-foreground">
                          {r.supplier_name}
                          {r.paid_by ? ` · ผู้จ่าย: ${r.paid_by}` : ""}
                        </p>
                      </div>
                      <div className="shrink-0 text-right tabular-nums">
                        <p className="font-semibold text-foreground">฿{money(r.paid_amount)}</p>
                        <p className="text-[11px] text-muted-foreground">
                          {num(r.base_quantity)} {r.base_unit}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-muted/40 px-2.5 py-1.5 text-xs text-muted-foreground tabular-nums">
                      <span>
                        ป้าย ฿{money(r.goods_amount)} · ลด ฿{money(r.discount_amount)}
                      </span>
                      <span className="font-medium text-foreground">
                        ฿{num(r.paid_amount / r.base_quantity)}/{r.base_unit}
                      </span>
                    </div>

                    {r.reference_note && (
                      <p className="break-words text-xs text-muted-foreground">{r.reference_note}</p>
                    )}
                    {r.receipt_url && (
                      <a
                        href={toDisplayAssetUrl(r.receipt_url)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 rounded-md border border-border bg-background px-2 py-1 text-xs font-medium text-[#14532D] hover:bg-muted dark:text-emerald-400"
                      >
                        <FileImage className="h-3.5 w-3.5" /> ดูสลิป / ใบเสร็จ
                      </a>
                    )}

                    {isSuperAdmin && (
                      <div className="flex items-center justify-end gap-1.5 pt-1">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() => openEditModal(r)}
                          className="h-9 gap-1 px-3 text-xs"
                        >
                          <Edit2 className="h-3.5 w-3.5" /> แก้ไขบิล
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => handleDeleteReceipt(r)}
                          disabled={isPending}
                          className="h-9 w-9 p-0 text-muted-foreground hover:text-rose-600"
                          title="ลบรายการซื้อ"
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </div>
              ))}
              {ledgerRows.length === 0 && (
                <div className="px-4 py-12 text-center text-sm text-muted-foreground">
                  ไม่พบรายการสั่งซื้อตามตัวกรอง
                </div>
              )}
            </div>

            {/* Desktop Table (>= sm) */}
            <div className="hidden overflow-x-auto sm:block">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-border bg-muted/40 text-left text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                    <th className="px-3.5 py-3">วันที่</th>
                    <th className="px-3 py-3">รหัส / สินค้า</th>
                    <th className="px-3 py-3">ร้านค้า / เลขอ้างอิง</th>
                    <th className="px-3 py-3 text-right">จำนวนเข้าคลัง</th>
                    <th className="px-3 py-3 text-right">ราคาป้าย</th>
                    <th className="px-3 py-3 text-right">ยอดจ่ายสุทธิ</th>
                    <th className="px-3 py-3 text-right">ต้นทุน/หน่วย</th>
                    {isSuperAdmin && <th className="px-3.5 py-3 text-right">จัดการ</th>}
                  </tr>
                </thead>
                <tbody className="divide-y divide-border tabular-nums">
                  {ledgerRows.map((r) => (
                    <tr key={r.id} className="transition-colors hover:bg-muted/35">
                      <td className="px-3.5 py-3 whitespace-nowrap text-xs text-muted-foreground">
                        {day(r.purchase_date)}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-start gap-2">
                          {r.item_sku && (
                            <span className="mt-0.5 shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[11px] font-medium">
                              {r.item_sku}
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="font-medium text-foreground">{r.item_name}</div>
                            {r.item_category && (
                              <div className="text-xs text-muted-foreground">{r.item_category}</div>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-medium text-foreground">{r.supplier_name}</span>
                          {r.paid_by && (
                            <span className="rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium text-foreground">
                              ผู้จ่าย: {r.paid_by}
                            </span>
                          )}
                        </div>
                        {r.reference_note && (
                          <div className="mt-0.5 break-all text-xs text-muted-foreground">
                            {r.reference_note}
                          </div>
                        )}
                        {r.receipt_url && (
                          <a
                            href={toDisplayAssetUrl(r.receipt_url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-[#14532D] hover:underline dark:text-emerald-400"
                          >
                            <FileImage className="h-3 w-3" /> ดูสลิป / ใบเสร็จ
                          </a>
                        )}
                      </td>
                        <td className="px-3 py-3 text-right whitespace-nowrap">
                          <div className="font-medium text-foreground">
                            {num(r.base_quantity)} {r.base_unit}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            {num(r.pack_count)} {r.purchase_unit} × {num(r.units_per_pack)}
                          </div>
                        </td>
                        <td className="px-3 py-3 text-right text-muted-foreground">
                          {money(r.goods_amount)}
                        </td>
                        <td className="px-3 py-3 text-right font-semibold text-foreground">
                          {money(r.paid_amount)}
                          {r.discount_amount > 0 && (
                            <div className="text-[11px] font-normal text-[#14532D] dark:text-emerald-400">
                              ลด {money(r.discount_amount)}
                            </div>
                          )}
                          {r.shipping_amount > 0 && (
                            <div className="text-[11px] font-normal text-muted-foreground">
                              +ส่ง {money(r.shipping_amount)}
                            </div>
                          )}
                        </td>
                        <td className="px-3 py-3 text-right text-muted-foreground">
                          {num(r.paid_amount / r.base_quantity)}
                        </td>
                        {isSuperAdmin && (
                          <td className="px-3.5 py-3 text-right whitespace-nowrap">
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => openEditModal(r)}
                                className="h-8 gap-1 px-2 text-xs text-muted-foreground hover:text-foreground"
                              >
                                <Edit2 className="h-3.5 w-3.5" /> แก้ไข
                              </Button>
                              <Button
                                type="button"
                                variant="ghost"
                                size="sm"
                                onClick={() => handleDeleteReceipt(r)}
                                disabled={isPending}
                                className="h-8 w-8 p-0 text-muted-foreground hover:text-rose-600"
                                title="ลบรายการซื้อ"
                              >
                                <Trash2 className="h-4 w-4" />
                              </Button>
                            </div>
                          </td>
                        )}
                      </tr>
                  ))}
                  {ledgerRows.length === 0 && (
                    <tr>
                      <td colSpan={isSuperAdmin ? 8 : 7} className="px-4 py-12 text-center text-muted-foreground">
                        ไม่พบรายการสั่งซื้อตามตัวกรอง
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* Super Admin Edit Purchase Receipt Modal */}
      {editing && (
        <ModalBackdrop
          onClose={() => setEditing(null)}
          dismissOnBackdrop={false}
          className="bg-black/50 backdrop-blur-xs"
        >
          <div className="my-auto w-full max-w-lg space-y-4 rounded-2xl border border-border bg-card p-5 shadow-xl sm:p-6">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h3 className="text-base font-semibold text-foreground">แก้ไขประวัติการสั่งซื้อ</h3>
                <p className="mt-0.5 truncate text-xs text-muted-foreground">
                  {editing.item_sku ? `${editing.item_sku} · ` : ""}
                  {editing.item_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setEditing(null)}
                className="rounded-full p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSaveEdit} className="space-y-3.5">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground">วันที่สั่งซื้อ *</Label>
                  <Input
                    type="date"
                    value={editDate}
                    onChange={(e) => setEditDate(e.target.value)}
                    required
                    className="h-10 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground">ร้านค้า / ผู้ขาย *</Label>
                  <Input
                    type="text"
                    value={editSupplier}
                    onChange={(e) => setEditSupplier(e.target.value)}
                    required
                    className="h-10 text-sm"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground">หน่วยซื้อ *</Label>
                  <Input
                    type="text"
                    value={editPurchaseUnit}
                    onChange={(e) => setEditPurchaseUnit(e.target.value)}
                    required
                    className="h-10 text-sm"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground">จำนวนซื้อ *</Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="0.001"
                    min="0.001"
                    value={editPackCount}
                    onChange={(e) => setEditPackCount(e.target.value)}
                    required
                    className="h-10 text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground">
                    {editing.base_unit}/หน่วยซื้อ *
                  </Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="0.001"
                    min="0.001"
                    value={editUnitsPerPack}
                    onChange={(e) => setEditUnitsPerPack(e.target.value)}
                    required
                    className="h-10 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div className="space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground">ราคาป้าย (฿)</Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={editGoods}
                    onChange={(e) => setEditGoods(e.target.value)}
                    required
                    className="h-10 text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground">ค่าส่ง (฿)</Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={editShipping}
                    onChange={(e) => setEditShipping(e.target.value)}
                    required
                    className="h-10 text-sm tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-medium text-muted-foreground">ส่วนลด (฿)</Label>
                  <Input
                    type="number"
                    inputMode="decimal"
                    step="0.01"
                    min="0"
                    value={editDiscount}
                    onChange={(e) => setEditDiscount(e.target.value)}
                    required
                    className="h-10 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div className="rounded-xl border border-border bg-muted/40 p-3 text-xs tabular-nums">
                <div className="flex items-center justify-between">
                  <span className="text-muted-foreground">เข้าคลังสุทธิ</span>
                  <strong className="text-foreground">
                    {num(editPreview.baseQuantity)} {editing.base_unit}
                  </strong>
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-muted-foreground">ยอดจ่ายสุทธิใหม่</span>
                  <strong className="text-[#14532D] dark:text-emerald-400">฿{money(editPreview.paid)}</strong>
                </div>
                <div className="mt-1 flex items-center justify-between">
                  <span className="text-muted-foreground">ต้นทุนเฉลี่ยต่อหน่วย</span>
                  <strong className="text-foreground">
                    ฿{num(editPreview.unitPrice)}/{editing.base_unit}
                  </strong>
                </div>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">ผู้จ่าย</Label>
                  <Input
                    type="text"
                    maxLength={80}
                    value={editPaidBy}
                    onChange={(e) => setEditPaidBy(e.target.value)}
                    placeholder="เช่น เอ็ม, บัญชีร้าน"
                    className="h-10 text-sm"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label className="text-xs font-medium text-muted-foreground">เลขออเดอร์ / เลขใบกำกับภาษี / หมายเหตุ</Label>
                  <Input
                    type="text"
                    value={editNote}
                    onChange={(e) => setEditNote(e.target.value)}
                    placeholder="เช่น เลขที่ใบกำกับภาษี หรือเลขพัสดุ"
                    className="h-10 text-sm"
                  />
                </div>
              </div>

              <SlipAttachmentField
                value={editReceiptUrl}
                onChange={setEditReceiptUrl}
                onUpload={uploadPurchaseSlip}
                disabled={isPending}
              />

              <p className="text-[11px] text-muted-foreground">
                การบันทึกจะปรับยอดสต๊อกคงเหลือและคำนวณต้นทุนเฉลี่ยของสินค้ารายการนี้ใหม่อัตโนมัติพร้อมบันทึก Audit Log
              </p>

              <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
                <Button type="button" variant="outline" onClick={() => setEditing(null)} className="h-10">
                  ยกเลิก
                </Button>
                <Button type="submit" disabled={isPending || editPreview.paid < 0} className="h-10 gap-1.5">
                  {isPending ? (
                    "กำลังบันทึก..."
                  ) : (
                    <>
                      <Check className="h-4 w-4" /> บันทึกการแก้ไข
                    </>
                  )}
                </Button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}
    </div>
  );
}
