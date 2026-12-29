"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowDownLeft,
  ArrowUpRight,
  Banknote,
  Download,
  Edit2,
  FileImage,
  Landmark,
  Plus,
  Search,
  Trash2,
  Wallet,
  X,
} from "lucide-react";
import { InventoryShell } from "@/components/inventory-shell";
import { ModalBackdrop } from "@/components/modal-shell";
import { SlipAttachmentField } from "@/components/slip-attachment-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  CAPITAL_CATEGORIES,
  FUNDING_SOURCES,
  IN_CATEGORIES,
  OUT_CATEGORIES,
  summarizeCapitalLedger,
  type CapitalCategory,
  type CapitalDirection,
  type CapitalFundingSource,
  type CapitalMovementRow,
} from "@/lib/capital-ledger";
import {
  createCapitalMovement,
  deleteCapitalMovement,
  updateCapitalMovement,
  uploadCapitalSlip,
} from "@/app/actions/capital";
import { toDisplayAssetUrl } from "@/lib/private-assets";
import { downloadJsonWorkbook } from "@/lib/spreadsheet";
import { bangkokToday } from "@/lib/purchase-receipts";
import type { ModulePermissionMap, Role } from "@/lib/permissions";

const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
] as const;

function formatThaiYmd(ymd: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return ymd;
  const [y, m, d] = ymd.split("-").map(Number);
  return `${d} ${THAI_MONTHS_SHORT[m - 1] ?? ""} ${String((y + 543) % 100).padStart(2, "0")}`;
}

function fmtMoney(n: number): string {
  return n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function LedgerClient({
  branchId,
  branchName,
  bankInfo,
  initialMovements,
  inventoryPayers,
  canEdit,
  role,
  permissions,
}: {
  branchId: string;
  branchName: string;
  bankInfo: {
    bankName: string;
    bankBranch: string;
    bankAccountNo: string;
    bankAccountName: string;
  };
  initialMovements: CapitalMovementRow[];
  inventoryPayers: { payer: string; count: number; totalValue: number }[];
  canEdit: boolean;
  role: Role;
  permissions?: ModulePermissionMap;
}) {
  const [movements, setMovements] = useState<CapitalMovementRow[]>(initialMovements);
  const [dirFilter, setDirFilter] = useState<"all" | "in" | "out">("all");
  const [sourceFilter, setSourceFilter] = useState<"all" | CapitalFundingSource>("all");
  const [partnerFilter, setPartnerFilter] = useState<string>("all");
  const [search, setSearch] = useState("");
  const [isPending, startTransition] = useTransition();

  // Add / Edit Modal State
  const [modalOpen, setModalOpen] = useState(false);
  const [editingRow, setEditingRow] = useState<CapitalMovementRow | null>(null);
  const [direction, setDirection] = useState<CapitalDirection>("in");
  const [fundingSource, setFundingSource] = useState<CapitalFundingSource>("bank");
  const [category, setCategory] = useState<CapitalCategory>("capital_in");
  const [movementDate, setMovementDate] = useState(bangkokToday);
  const [counterparty, setCounterparty] = useState("");
  const [forPartner, setForPartner] = useState("");
  const [viaAccount, setViaAccount] = useState("");
  const [amount, setAmount] = useState("");
  const [title, setTitle] = useState("");
  const [note, setNote] = useState("");
  const [slipUrl, setSlipUrl] = useState("");

  const summary = useMemo(
    () => summarizeCapitalLedger(movements, inventoryPayers),
    [movements, inventoryPayers]
  );

  const partnerSuggestions = useMemo(() => {
    const names = new Set<string>();
    for (const p of summary.partners) {
      if (p.partner) names.add(p.partner);
    }
    for (const m of movements) {
      if (m.counterparty.trim()) names.add(m.counterparty.trim());
    }
    return Array.from(names);
  }, [summary.partners, movements]);

  const filteredMovements = useMemo(() => {
    const q = search.trim().toLowerCase();
    return movements.filter((m) => {
      if (dirFilter !== "all" && m.direction !== dirFilter) return false;
      if (sourceFilter !== "all" && m.funding_source !== sourceFilter) return false;
      if (partnerFilter !== "all") {
        const pf = partnerFilter.toLowerCase();
        const hitCounterparty = m.counterparty.trim().toLowerCase() === pf;
        const hitForPartner = (m.for_partner ?? "").trim().toLowerCase() === pf;
        if (!hitCounterparty && !hitForPartner) return false;
      }
      if (q) {
        const hay = `${m.title} ${m.counterparty} ${m.for_partner ?? ""} ${m.via_account ?? ""} ${m.note} ${CAPITAL_CATEGORIES[m.category]?.label ?? ""} ${FUNDING_SOURCES[m.funding_source]?.label ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [movements, dirFilter, sourceFilter, partnerFilter, search]);

  function openCreateModal(
    presetDir: CapitalDirection = "in",
    presetSource: CapitalFundingSource = "bank"
  ) {
    setEditingRow(null);
    setDirection(presetDir);
    setFundingSource(presetSource);
    setCategory(presetDir === "in" ? "capital_in" : "reimburse_partner");
    setMovementDate(bangkokToday());
    setCounterparty("");
    setForPartner("");
    setViaAccount("");
    setAmount("");
    setTitle("");
    setNote("");
    setSlipUrl("");
    setModalOpen(true);
  }

  function openEditModal(row: CapitalMovementRow) {
    setEditingRow(row);
    setDirection(row.direction);
    setFundingSource(row.funding_source);
    setCategory(row.category);
    setMovementDate(row.movement_date);
    setCounterparty(row.counterparty);
    setForPartner(row.for_partner ?? "");
    setViaAccount(row.via_account ?? "");
    setAmount(String(row.amount));
    setTitle(row.title);
    setNote(row.note);
    setSlipUrl(row.slip_url ?? "");
    setModalOpen(true);
  }

  function switchDirection(next: CapitalDirection) {
    setDirection(next);
    const allowed = next === "in" ? IN_CATEGORIES : OUT_CATEGORIES;
    if (!allowed.includes(category)) {
      setCategory(allowed[0]);
    }
    if (next === "in") {
      setForPartner("");
    }
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    const numericAmount = parseFloat(amount);
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) {
      toast.error("กรุณาระบุจำนวนเงินมากกว่า 0");
      return;
    }
    if (!counterparty.trim()) {
      toast.error(direction === "in" ? "กรุณาระบุชื่อผู้โอนเข้า" : "กรุณาระบุชื่อผู้รับเงิน");
      return;
    }
    if (!title.trim()) {
      toast.error("กรุณาระบุรายละเอียดรายการ");
      return;
    }

    const payload = {
      branchId,
      movementDate,
      direction,
      fundingSource,
      category,
      counterparty: counterparty.trim(),
      forPartner: forPartner.trim() ? forPartner.trim() : null,
      viaAccount: viaAccount.trim() ? viaAccount.trim() : null,
      amount: numericAmount,
      title: title.trim(),
      note: note.trim(),
      slipUrl: slipUrl.trim() || null,
    };

    startTransition(async () => {
      const res = editingRow
        ? await updateCapitalMovement(editingRow.id, payload)
        : await createCapitalMovement(payload);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      if (editingRow) {
        setMovements((prev) =>
          prev
            .map((m) => (m.id === editingRow.id ? res.row : m))
            .sort((a, b) => b.movement_date.localeCompare(a.movement_date) || b.created_at.localeCompare(a.created_at))
        );
        toast.success("แก้ไขรายการโอนเรียบร้อยแล้ว");
      } else {
        setMovements((prev) =>
          [res.row, ...prev].sort(
            (a, b) => b.movement_date.localeCompare(a.movement_date) || b.created_at.localeCompare(a.created_at)
          )
        );
        toast.success("บันทึกรายการโอนเรียบร้อยแล้ว");
      }
      setModalOpen(false);
    });
  }

  function handleDelete(row: CapitalMovementRow) {
    if (!confirm(`ยืนยันลบรายการ "${row.title}" (฿${fmtMoney(row.amount)}) ใช่หรือไม่?`)) return;
    startTransition(async () => {
      const res = await deleteCapitalMovement(row.id, branchId);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      setMovements((prev) => prev.filter((m) => m.id !== row.id));
      toast.success("ลบรายการเรียบร้อยแล้ว");
    });
  }

  function handleExportExcel() {
    const ledgerSheet = filteredMovements.map((m, idx) => ({
      ลำดับ: idx + 1,
      วันที่: m.movement_date,
      แหล่งเงิน: FUNDING_SOURCES[m.funding_source]?.label ?? m.funding_source,
      ทิศทาง: m.direction === "in" ? "เข้าบริษัท" : "ออกจากบริษัท",
      ประเภท: CAPITAL_CATEGORIES[m.category]?.label ?? m.category,
      ผู้โอนเข้า_ผู้รับเงิน: m.counterparty,
      หักยอด_เจ้าของรายการ: m.for_partner || (m.category === "reimburse_partner" ? m.counterparty : "-"),
      โอนผ่านบัญชี: m.via_account || "-",
      รายการ: m.title,
      "เงินเข้า (บาท)": m.direction === "in" ? m.amount : 0,
      "เงินออก (บาท)": m.direction === "out" ? m.amount : 0,
      หมายเหตุ: m.note || "-",
      มีสลิปแนบ: m.slip_url ? "มี" : "-",
    }));

    const partnerSheet = summary.partners.map((p) => ({
      ชื่อ: p.partner,
      "สำรองจ่ายในคลัง (บาท)": p.spentInInventory,
      "โอนเข้า บช. บริษัทแล้ว (บาท)": p.capitalTransferredIn,
      "เบิกคืน/จ่ายแทนแล้ว (บาท)": p.reimbursedOut,
      "สำรองจ่ายคงค้างรอเบิกคืน (บาท)": p.unreimbursedBalance,
      "ค้างคืนเงินยืม บช.ธนาคาร (บาท)": p.outstandingLoanBank,
      "ค้างคืนเงินยืม เงินสดบริษัท (บาท)": p.outstandingLoanCash,
      "เงินยืมกรรมการคงค้างรวม (บาท)": p.outstandingLoan,
      "ลงเงินสุทธิรวม (บาท)": p.netContributed,
    }));

    downloadJsonWorkbook(
      `DD-Care_CapitalLedger_${new Date().toISOString().slice(0, 10)}.xlsx`,
      [
        { name: "รายการโอนเข้า-ออก", rows: ledgerSheet },
        { name: "สรุปสถานะรายคน", rows: partnerSheet },
      ]
    );
    toast.success("ส่งออก Excel สมุดเงินทุนเรียบร้อยแล้ว");
  }

  const categoryChoices = direction === "in" ? IN_CATEGORIES : OUT_CATEGORIES;

  return (
    <InventoryShell
      title="เงินทุน / โอนเข้า-ออกบัญชีบริษัท"
      description={`ติดตามเงินที่โอนเข้าบัญชีบริษัท การโอนออกจ่ายบิล/เบิกคืน พร้อมสลิปและยอดคงเหลือของ ${branchName}`}
      role={role}
      permissions={permissions}
      actions={
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={handleExportExcel}
            className="h-9 gap-1.5 bg-card text-xs font-medium"
          >
            <Download className="h-3.5 w-3.5" /> ส่งออก Excel
          </Button>
          {canEdit && (
            <Button
              type="button"
              size="sm"
              onClick={() => openCreateModal("in")}
              className="h-9 gap-1.5 bg-[#14532D] text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
            >
              <Plus className="h-3.5 w-3.5" /> บันทึกโอนเข้า / โอนออก
            </Button>
          )}
        </div>
      }
    >
      {/* ── Bank Account Info Banner (if configured in /settings) ── */}
      {(bankInfo.bankAccountNo || bankInfo.bankAccountName) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-card px-4 py-2.5 text-xs">
          <div className="flex flex-wrap items-center gap-2 text-muted-foreground">
            <Landmark className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
            <span className="font-semibold text-foreground">{bankInfo.bankAccountName || branchName}</span>
            {bankInfo.bankName && <span>· {bankInfo.bankName}</span>}
            {bankInfo.bankAccountNo && (
              <span className="rounded bg-muted px-1.5 py-0.5 font-mono font-semibold text-foreground tabular-nums">
                {bankInfo.bankAccountNo}
              </span>
            )}
            {bankInfo.bankBranch && <span className="hidden sm:inline">({bankInfo.bankBranch})</span>}
          </div>
          {canEdit && (
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openCreateModal("in")}
                className="h-7 gap-1 px-2.5 text-[11px] text-[#14532D] dark:text-emerald-300"
              >
                <ArrowDownLeft className="h-3 w-3" /> โอนเข้า
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => openCreateModal("out")}
                className="h-7 gap-1 px-2.5 text-[11px] text-rose-700 dark:text-rose-300"
              >
                <ArrowUpRight className="h-3 w-3" /> โอนออก
              </Button>
            </div>
          )}
        </div>
      )}

      {/* ── Executive KPI Cards (Bank vs Company Cash separated) ── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>โอนเข้า บช. ธนาคาร</span>
            <ArrowDownLeft className="h-4 w-4 text-emerald-600" />
          </div>
          <div className="mt-1.5 text-lg font-bold tabular-nums text-emerald-700 dark:text-emerald-400 sm:text-xl">
            ฿{fmtMoney(summary.bankIn)}
          </div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">
            {movements.filter((m) => m.direction === "in" && m.funding_source !== "cash").length} รายการ
          </div>
        </div>

        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>โอนออก บช. ธนาคาร</span>
            <ArrowUpRight className="h-4 w-4 text-rose-600" />
          </div>
          <div className="mt-1.5 text-lg font-bold tabular-nums text-rose-700 dark:text-rose-400 sm:text-xl">
            ฿{fmtMoney(summary.bankOut)}
          </div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">
            {movements.filter((m) => m.direction === "out" && m.funding_source !== "cash").length} รายการ
          </div>
        </div>

        <div className="rounded-xl border border-[#14532D]/30 bg-[#F7FAF8] p-4 dark:border-emerald-800 dark:bg-emerald-950/25">
          <div className="flex items-center justify-between text-xs font-semibold text-[#14532D] dark:text-emerald-300">
            <span>คงเหลือ บช. ธนาคาร</span>
            <Wallet className="h-4 w-4" />
          </div>
          <div
            className={`mt-1.5 text-lg font-bold tabular-nums sm:text-xl ${
              summary.bankBalance < 0
                ? "text-rose-700 dark:text-rose-400"
                : "text-[#14532D] dark:text-emerald-300"
            }`}
          >
            ฿{fmtMoney(summary.bankBalance)}
          </div>
          <div className="mt-0.5 text-[11px] text-muted-foreground">เฉพาะบัญชีธนาคาร (ไม่รวมเงินสด)</div>
        </div>

        <div className="rounded-xl border border-amber-300/70 bg-amber-50/50 p-4 dark:border-amber-800/60 dark:bg-amber-950/20">
          <div className="flex items-center justify-between text-xs font-semibold text-amber-900 dark:text-amber-300">
            <span>เงินสดบริษัท (สุทธิ)</span>
            <Banknote className="h-4 w-4 text-amber-600 dark:text-amber-400" />
          </div>
          <div
            className={`mt-1.5 text-lg font-bold tabular-nums sm:text-xl ${
              summary.cashBalance < 0
                ? "text-rose-700 dark:text-rose-400"
                : "text-amber-900 dark:text-amber-200"
            }`}
          >
            ฿{fmtMoney(summary.cashBalance)}
          </div>
          <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
            เข้า ฿{fmtMoney(summary.cashIn)} · ออก ฿{fmtMoney(summary.cashOut)}
          </div>
        </div>

        <div className="col-span-2 rounded-xl border border-border bg-card p-4 sm:col-span-1">
          <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
            <span>สำรองจ่ายรอเบิกคืน</span>
            <Landmark className="h-4 w-4 text-amber-600" />
          </div>
          <div className="mt-1.5 text-lg font-bold tabular-nums text-foreground sm:text-xl">
            ฿{fmtMoney(summary.totalUnreimbursed)}
          </div>
          <div className="mt-0.5 text-[11px] text-muted-foreground tabular-nums">
            คลัง ฿{fmtMoney(summary.totalInventorySpent)} · คืนแล้ว ฿{fmtMoney(summary.totalReimbursed)}
          </div>
        </div>
      </div>

      {/* ── Director Loan Year-End Alert Banner ── */}
      {summary.totalOutstandingLoans > 0 && (
        <div className="flex flex-wrap items-start justify-between gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/70 dark:bg-amber-950/35 dark:text-amber-200">
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                มียอดเงินยืมกรรมการคงค้างคืนให้บริษัท ฿{fmtMoney(summary.totalOutstandingLoans)}
                {(summary.totalOutstandingLoansBank > 0 || summary.totalOutstandingLoansCash > 0) && (
                  <span className="ml-1.5 font-normal text-amber-900/90 dark:text-amber-200/90">
                    (บัญชีธนาคาร ฿{fmtMoney(summary.totalOutstandingLoansBank)} · เงินสดบริษัท ฿
                    {fmtMoney(summary.totalOutstandingLoansCash)})
                  </span>
                )}
              </p>
              <p className="text-[11px] opacity-90">
                ควรโอนคืนเข้าบัญชีบริษัท หรือทำใบสำคัญหักกลบกับยอดเงินสำรองจ่ายกรรมการให้จบก่อนปิดงบวันที่ 31 ธ.ค. เพื่อลดความเสี่ยงการประเมินดอกเบี้ยรับและภาษีธุรกิจเฉพาะ (3.3%)
              </p>
            </div>
          </div>
          {canEdit && (
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                openCreateModal("in", "bank");
                setCategory("director_loan_repay");
              }}
              className="h-8 border-amber-400 bg-white/80 text-xs font-semibold text-amber-900 hover:bg-white dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200"
            >
              + บันทึกคืนเงินยืม
            </Button>
          )}
        </div>
      )}

      {/* ── Partner Transparent Summary (Synced with Inventory & Movements) ── */}
      {summary.partners.length > 0 && (
        <section className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
            <div>
              <h2 className="text-sm font-semibold text-foreground">
                สรุปยอดลงเงินและสำรองจ่ายรายคน (เชื่อมจากคลังสินค้าอัตโนมัติ)
              </h2>
              <p className="text-[11px] text-muted-foreground">
                แตะที่ชื่อเพื่อกรองดูเฉพาะรายการโอนของคนนั้น · ยอดเบิกคืนและยอดจ่ายผ่านบริษัทเกี่ยวข้องกันจะหักลดยอดคงค้างให้อัตโนมัติ
              </p>
            </div>
            {partnerFilter !== "all" && (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => setPartnerFilter("all")}
                className="h-7 px-2 text-xs text-muted-foreground"
              >
                ล้างตัวกรอง ({partnerFilter})
              </Button>
            )}
          </div>

          {/* Mobile cards */}
          <div className="divide-y divide-border sm:hidden">
            {summary.partners.map((p) => {
              const active = partnerFilter.toLowerCase() === p.partner.toLowerCase();
              return (
                <button
                  key={p.partner}
                  type="button"
                  onClick={() => setPartnerFilter(active ? "all" : p.partner)}
                  className={`block w-full p-3.5 text-left transition-colors ${
                    active ? "bg-[#EEF5F0]/70 dark:bg-emerald-950/30" : "hover:bg-muted/30"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-foreground">{p.partner}</span>
                    <span className="text-sm font-bold tabular-nums text-[#14532D] dark:text-emerald-400">
                      ลงเงินสุทธิ ฿{fmtMoney(p.netContributed)}
                    </span>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-x-3 gap-y-1 text-[11px] tabular-nums text-muted-foreground">
                    <div>สำรองจ่ายคลัง ({p.inventoryCount}): <span className="font-medium text-foreground">฿{fmtMoney(p.spentInInventory)}</span></div>
                    <div>โอนเข้า บช. บริษัท: <span className="font-medium text-emerald-700 dark:text-emerald-400">฿{fmtMoney(p.capitalTransferredIn)}</span></div>
                    <div>เบิกคืน/จ่ายแทนแล้ว: <span className="font-medium text-foreground">฿{fmtMoney(p.reimbursedOut)}</span></div>
                    <div>คงค้างรอเบิกคืน: <span className="font-medium text-amber-700 dark:text-amber-400">฿{fmtMoney(p.unreimbursedBalance)}</span></div>
                    {p.outstandingLoan > 0 && (
                      <div className="col-span-2 text-rose-700 dark:text-rose-400">
                        ค้างคืนเงินยืมบริษัท: <span className="font-bold">฿{fmtMoney(p.outstandingLoan)}</span>
                        {(p.outstandingLoanBank > 0 || p.outstandingLoanCash > 0) && (
                          <span className="ml-1 text-[10px] opacity-85">
                            (บช. ฿{fmtMoney(p.outstandingLoanBank)} · สด ฿{fmtMoney(p.outstandingLoanCash)})
                          </span>
                        )}
                      </div>
                    )}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Desktop table */}
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full text-xs">
              <thead className="border-b border-border bg-muted/40 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 text-left font-semibold">ชื่อผู้โอน / ผู้สำรองจ่าย</th>
                  <th className="px-3 py-2.5 text-right font-semibold">สำรองจ่ายในคลัง</th>
                  <th className="px-3 py-2.5 text-right font-semibold">โอนเข้า บช. บริษัทแล้ว</th>
                  <th className="px-3 py-2.5 text-right font-semibold">เบิกคืน / จ่ายแทนแล้ว</th>
                  <th className="px-3 py-2.5 text-right font-semibold">คงค้างรอเบิกคืน</th>
                  <th className="px-3 py-2.5 text-right font-semibold">ค้างคืนเงินยืม กก.</th>
                  <th className="px-4 py-2.5 text-right font-semibold">ลงเงินสุทธิรวม</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border tabular-nums">
                {summary.partners.map((p) => {
                  const active = partnerFilter.toLowerCase() === p.partner.toLowerCase();
                  return (
                    <tr
                      key={p.partner}
                      onClick={() => setPartnerFilter(active ? "all" : p.partner)}
                      className={`cursor-pointer transition-colors ${
                        active ? "bg-[#EEF5F0]/75 dark:bg-emerald-950/30" : "hover:bg-muted/35"
                      }`}
                    >
                      <td className="px-4 py-2.5 font-semibold text-foreground">
                        {p.partner}
                        <span className="ml-1.5 text-[11px] font-normal text-muted-foreground">
                          ({p.inventoryCount} รายการในคลัง)
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right text-foreground">฿{fmtMoney(p.spentInInventory)}</td>
                      <td className="px-3 py-2.5 text-right font-medium text-emerald-700 dark:text-emerald-400">
                        ฿{fmtMoney(p.capitalTransferredIn)}
                      </td>
                      <td className="px-3 py-2.5 text-right text-muted-foreground">฿{fmtMoney(p.reimbursedOut)}</td>
                      <td className="px-3 py-2.5 text-right font-medium text-amber-700 dark:text-amber-400">
                        ฿{fmtMoney(p.unreimbursedBalance)}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-semibold ${
                          p.outstandingLoan > 0
                            ? "text-rose-700 dark:text-rose-400"
                            : "text-muted-foreground"
                        }`}
                      >
                        {p.outstandingLoan > 0 ? (
                          <div>
                            <div>฿{fmtMoney(p.outstandingLoan)}</div>
                            {(p.outstandingLoanBank > 0 || p.outstandingLoanCash > 0) && (
                              <div className="text-[10px] font-normal text-muted-foreground">
                                บช. ฿{fmtMoney(p.outstandingLoanBank)} · สด ฿{fmtMoney(p.outstandingLoanCash)}
                              </div>
                            )}
                          </div>
                        ) : (
                          "—"
                        )}
                      </td>
                      <td className="px-4 py-2.5 text-right font-bold text-[#14532D] dark:text-emerald-300">
                        ฿{fmtMoney(p.netContributed)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* ── Movements Table / Cards ── */}
      <section className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-col gap-2.5 border-b border-border p-3.5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: "all", label: `ทั้งหมด (${movements.length})` },
                { id: "in", label: `เข้า (${movements.filter((m) => m.direction === "in").length})` },
                { id: "out", label: `ออก (${movements.filter((m) => m.direction === "out").length})` },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setDirFilter(tab.id)}
                className={`h-8 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  dirFilter === tab.id
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            ))}

            <span className="mx-0.5 hidden h-5 w-px bg-border sm:inline-block" />

            {(
              [
                { id: "all", label: "ทุกแหล่งเงิน" },
                { id: "bank", label: "บัญชีธนาคาร" },
                { id: "cash", label: "เงินสดบริษัท" },
              ] as const
            ).map((src) => (
              <button
                key={src.id}
                type="button"
                onClick={() => setSourceFilter(src.id)}
                className={`h-8 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  sourceFilter === src.id
                    ? src.id === "cash"
                      ? "border-[#B45309] bg-[#B45309] text-white"
                      : src.id === "bank"
                        ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                        : "border-foreground bg-foreground text-background"
                    : "border-border bg-background text-muted-foreground hover:text-foreground"
                }`}
              >
                {src.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="pointer-events-none absolute top-1/2 left-2.5 h-3.5 w-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="ค้นหารายการ ชื่อ หรือหมายเหตุ..."
              className="h-8 bg-background pl-8 text-xs"
            />
          </div>
        </div>

        {/* Mobile Cards */}
        <div className="divide-y divide-border sm:hidden">
          {filteredMovements.map((row) => {
            const catMeta = CAPITAL_CATEGORIES[row.category];
            const isIn = row.direction === "in";
            return (
              <div key={row.id} className="space-y-2 p-3.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                          isIn
                            ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                            : "bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                        }`}
                      >
                        {isIn ? <ArrowDownLeft className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
                        {catMeta?.shortLabel ?? row.category}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-semibold ${
                          row.funding_source === "cash"
                            ? "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300"
                            : "bg-blue-50 text-[#1D4ED8] dark:bg-blue-950/60 dark:text-blue-300"
                        }`}
                      >
                        {row.funding_source === "cash" ? (
                          <Banknote className="h-2.5 w-2.5" />
                        ) : (
                          <Landmark className="h-2.5 w-2.5" />
                        )}
                        {FUNDING_SOURCES[row.funding_source]?.shortLabel ?? "บัญชีธนาคาร"}
                      </span>
                      <span className="text-[11px] tabular-nums text-muted-foreground">
                        {formatThaiYmd(row.movement_date)}
                      </span>
                    </div>
                    <div className="text-sm font-semibold text-foreground">{row.title}</div>
                    <div className="text-xs text-muted-foreground">
                      {isIn ? "ผู้โอนเข้า:" : "โอนให้:"}{" "}
                      <span className="font-medium text-foreground">{row.counterparty}</span>
                      {row.for_partner && (
                        <span className="ml-1.5 rounded bg-muted px-1.5 py-0.5 text-[10px]">
                          เจ้าของรายการ: {row.for_partner}
                        </span>
                      )}
                      {row.via_account && (
                        <span className="ml-1.5 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
                          โอนผ่าน: {row.via_account}
                        </span>
                      )}
                    </div>
                    {row.note && <div className="text-[11px] text-muted-foreground">{row.note}</div>}
                  </div>
                  <div
                    className={`shrink-0 text-right text-sm font-bold tabular-nums ${
                      isIn
                        ? "text-emerald-700 dark:text-emerald-400"
                        : "text-rose-700 dark:text-rose-400"
                    }`}
                  >
                    {isIn ? "+" : "-"}฿{fmtMoney(row.amount)}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-end gap-1.5 pt-1">
                  {row.slip_url && (
                    <a
                      href={toDisplayAssetUrl(row.slip_url)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex h-8 items-center gap-1 rounded-md border border-border px-2.5 text-xs font-medium text-[#14532D] hover:bg-muted dark:text-emerald-400"
                    >
                      <FileImage className="h-3.5 w-3.5" /> ดูสลิป
                    </a>
                  )}
                  {canEdit && (
                    <>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => openEditModal(row)}
                        className="h-8 gap-1 px-2 text-xs text-muted-foreground"
                      >
                        <Edit2 className="h-3.5 w-3.5" /> แก้ไข
                      </Button>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => handleDelete(row)}
                        className="h-8 gap-1 px-2 text-xs text-muted-foreground hover:bg-rose-50 hover:text-rose-600"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> ลบ
                      </Button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
          {filteredMovements.length === 0 && (
            <div className="px-4 py-10 text-center text-xs text-muted-foreground">
              ยังไม่มีรายการโอนเข้า-ออกในเงื่อนไขที่เลือก
            </div>
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden overflow-x-auto sm:block">
          <table className="w-full text-xs">
            <thead className="border-b border-border bg-muted/40 text-muted-foreground">
              <tr>
                <th className="px-4 py-2.5 text-left font-semibold">วันที่</th>
                <th className="px-3 py-2.5 text-left font-semibold">ประเภท</th>
                <th className="px-3 py-2.5 text-left font-semibold">รายการ / หมายเหตุ</th>
                <th className="px-3 py-2.5 text-left font-semibold">ผู้โอนเข้า / ผู้รับเงิน</th>
                <th className="px-4 py-2.5 text-right font-semibold">จำนวนเงิน (บาท)</th>
                <th className="px-3 py-2.5 text-center font-semibold">สลิป / จัดการ</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {filteredMovements.map((row) => {
                const catMeta = CAPITAL_CATEGORIES[row.category];
                const isIn = row.direction === "in";
                return (
                  <tr key={row.id} className="transition-colors hover:bg-muted/30">
                    <td className="px-4 py-2.5 whitespace-nowrap tabular-nums text-muted-foreground">
                      {formatThaiYmd(row.movement_date)}
                    </td>
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <div className="flex flex-col items-start gap-1">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-semibold ${
                            isIn
                              ? "bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300"
                              : "bg-rose-50 text-rose-800 dark:bg-rose-950/50 dark:text-rose-300"
                          }`}
                        >
                          {isIn ? <ArrowDownLeft className="h-3 w-3" /> : <ArrowUpRight className="h-3 w-3" />}
                          {catMeta?.shortLabel ?? row.category}
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                            row.funding_source === "cash"
                              ? "bg-amber-100 text-amber-900 dark:bg-amber-950/60 dark:text-amber-300"
                              : "bg-blue-50 text-[#1D4ED8] dark:bg-blue-950/60 dark:text-blue-300"
                          }`}
                        >
                          {row.funding_source === "cash" ? (
                            <Banknote className="h-2.5 w-2.5" />
                          ) : (
                            <Landmark className="h-2.5 w-2.5" />
                          )}
                          {FUNDING_SOURCES[row.funding_source]?.shortLabel ?? "บัญชีธนาคาร"}
                        </span>
                      </div>
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-semibold text-foreground">{row.title}</div>
                      {row.note && <div className="mt-0.5 text-[11px] text-muted-foreground">{row.note}</div>}
                    </td>
                    <td className="px-3 py-2.5">
                      <div className="font-medium text-foreground">{row.counterparty}</div>
                      {row.for_partner && (
                        <div className="mt-0.5 text-[10px] text-muted-foreground">
                          เจ้าของรายการ / หักยอด: <span className="font-medium text-foreground">{row.for_partner}</span>
                        </div>
                      )}
                      {row.via_account && (
                        <div className="mt-0.5 text-[10px] text-amber-800 dark:text-amber-300">
                          โอนผ่านบัญชี: <span className="font-medium">{row.via_account}</span>
                        </div>
                      )}
                    </td>
                    <td
                      className={`px-4 py-2.5 text-right font-bold whitespace-nowrap tabular-nums ${
                        isIn
                          ? "text-emerald-700 dark:text-emerald-400"
                          : "text-rose-700 dark:text-rose-400"
                      }`}
                    >
                      {isIn ? "+" : "-"}฿{fmtMoney(row.amount)}
                    </td>
                    <td className="px-3 py-2.5 text-center whitespace-nowrap">
                      <div className="inline-flex items-center justify-center gap-0.5">
                        {row.slip_url && (
                          <a
                            href={toDisplayAssetUrl(row.slip_url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-[#14532D] hover:bg-emerald-50 dark:text-emerald-400 dark:hover:bg-emerald-950/50"
                            title="ดูสลิปโอนเงิน"
                          >
                            <FileImage className="h-3.5 w-3.5" /> สลิป
                          </a>
                        )}
                        {canEdit && (
                          <>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => openEditModal(row)}
                              className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                              title="แก้ไขรายการ"
                            >
                              <Edit2 className="h-3.5 w-3.5" />
                            </Button>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              onClick={() => handleDelete(row)}
                              className="h-8 w-8 p-0 text-muted-foreground hover:bg-rose-50 hover:text-rose-600"
                              title="ลบรายการ"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {filteredMovements.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-muted-foreground">
                    ยังไม่มีรายการโอนเข้า-ออกในเงื่อนไขที่เลือก
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* ── Add / Edit Capital Movement Modal ── */}
      {modalOpen && (
        <ModalBackdrop onClose={() => setModalOpen(false)} labelledBy="capital-modal-title">
          <div className="my-auto w-full max-w-lg overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h3 id="capital-modal-title" className="text-base font-semibold text-foreground">
                {editingRow ? "แก้ไขรายการโอนเข้า-ออกบัญชีบริษัท" : "บันทึกรายการโอนเข้า-ออกบัญชีบริษัท"}
              </h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                aria-label="ปิด"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleSave} className="space-y-4 p-5 text-xs">
              {/* Direction toggle */}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => switchDirection("in")}
                  className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border font-semibold transition-colors ${
                    direction === "in"
                      ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <ArrowDownLeft className="h-4 w-4" />
                  {fundingSource === "cash" ? "รับเข้าเงินสดบริษัท" : "โอนเข้าบัญชีบริษัท"}
                </button>
                <button
                  type="button"
                  onClick={() => switchDirection("out")}
                  className={`flex h-10 items-center justify-center gap-1.5 rounded-xl border font-semibold transition-colors ${
                    direction === "out"
                      ? "border-rose-700 bg-rose-700 text-white dark:border-rose-500 dark:bg-rose-500 dark:text-white"
                      : "border-border bg-background text-muted-foreground hover:text-foreground"
                  }`}
                >
                  <ArrowUpRight className="h-4 w-4" />
                  {fundingSource === "cash" ? "จ่าย / ยืมจากเงินสดบริษัท" : "โอนออกจากบัญชีบริษัท"}
                </button>
              </div>

              {/* Funding source toggle */}
              <div className="space-y-1">
                <Label className="text-xs font-medium text-foreground">แหล่งเงิน *</Label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setFundingSource("bank")}
                    className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                      fundingSource === "bank"
                        ? "border-[#1D4ED8] bg-[#1D4ED8] text-white"
                        : "border-border bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Landmark className="h-3.5 w-3.5" /> บัญชีธนาคารบริษัท
                  </button>
                  <button
                    type="button"
                    onClick={() => setFundingSource("cash")}
                    className={`flex h-9 items-center justify-center gap-1.5 rounded-lg border text-xs font-semibold transition-colors ${
                      fundingSource === "cash"
                        ? "border-[#B45309] bg-[#B45309] text-white"
                        : "border-border bg-background text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Banknote className="h-3.5 w-3.5" /> เงินสดของบริษัท
                  </button>
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="cap-date" className="text-xs font-medium text-foreground">
                    วันที่โอน *
                  </Label>
                  <Input
                    id="cap-date"
                    type="date"
                    value={movementDate}
                    onChange={(e) => setMovementDate(e.target.value)}
                    className="h-9 bg-background text-xs"
                    required
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="cap-amount" className="text-xs font-medium text-foreground">
                    จำนวนเงิน (บาท) *
                  </Label>
                  <Input
                    id="cap-amount"
                    type="number"
                    step="0.01"
                    min="0.01"
                    value={amount}
                    onChange={(e) => setAmount(e.target.value)}
                    placeholder="0.00"
                    className="h-9 bg-background font-mono text-sm font-semibold"
                    required
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="cap-category" className="text-xs font-medium text-foreground">
                  ประเภทการโอน *
                </Label>
                <select
                  id="cap-category"
                  value={category}
                  onChange={(e) => setCategory(e.target.value as CapitalCategory)}
                  className="h-9 w-full rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground"
                >
                  {categoryChoices.map((k) => (
                    <option key={k} value={k}>
                      {CAPITAL_CATEGORIES[k].label}
                    </option>
                  ))}
                </select>
                <p className="text-[11px] text-muted-foreground">
                  {CAPITAL_CATEGORIES[category]?.description}
                </p>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="cap-counterparty" className="text-xs font-medium text-foreground">
                    {direction === "in" ? "ชื่อผู้โอนเข้า *" : "โอนให้ (ผู้รับเงิน / บริษัท) *"}
                  </Label>
                  <Input
                    id="cap-counterparty"
                    list="capital-partner-suggestions"
                    value={counterparty}
                    onChange={(e) => setCounterparty(e.target.value)}
                    placeholder={
                      direction === "in"
                        ? "เช่น รุ้ง, เอ็ม"
                        : category === "intercompany_pay"
                          ? "เช่น บจก. ดีดีเซอร์วิส2015 จำกัด"
                          : "เช่น เอ็ม, รุ้ง, ผู้ให้เช่า"
                    }
                    className="h-9 bg-background text-xs"
                    required
                  />
                  <datalist id="capital-partner-suggestions">
                    {partnerSuggestions.map((n) => (
                      <option key={n} value={n} />
                    ))}
                    <option value="บจก. ดีดีเซอร์วิส2015 จำกัด" />
                  </datalist>
                </div>

                <div className="space-y-1">
                  <Label htmlFor="cap-for-partner" className="text-xs font-medium text-foreground">
                    {category === "director_loan_out" || category === "director_loan_repay"
                      ? "ชื่อกรรมการผู้ยืม/คืนจริง (ไม่บังคับ)"
                      : direction === "in"
                        ? "นับเป็นยอดของหุ้นส่วน (ไม่บังคับ)"
                        : "หักยอดสำรองจ่ายของ (ไม่บังคับ)"}
                  </Label>
                  <Input
                    id="cap-for-partner"
                    list="capital-partner-suggestions"
                    value={forPartner}
                    onChange={(e) => setForPartner(e.target.value)}
                    placeholder={
                      category === "director_loan_out" || category === "director_loan_repay"
                        ? "เช่น เอ็ม (ถ้าชื่อผู้โอน/รับเป็นบัญชีคนอื่น)"
                        : category === "intercompany_pay"
                          ? "เช่น เอ็ม (หักยอดเบิกคืนเอ็ม)"
                          : "เว้นว่างถ้าตรงกับชื่อผู้โอน/ผู้รับ"
                    }
                    className="h-9 bg-background text-xs"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <Label htmlFor="cap-via-account" className="text-xs font-medium text-foreground">
                  โอนผ่านบัญชีบุคคลอื่น / ช่องทางพิเศษ (ไม่บังคับ)
                </Label>
                <Input
                  id="cap-via-account"
                  value={viaAccount}
                  onChange={(e) => setViaAccount(e.target.value)}
                  placeholder="เช่น โอนผ่านบัญชีไมโล (SCB X0710) — ช่วยให้นักบัญชีลงบัญชีไม่ผิดคน"
                  className="h-9 bg-background text-xs"
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="cap-title" className="text-xs font-medium text-foreground">
                  รายละเอียดรายการ *
                </Label>
                <Input
                  id="cap-title"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder={
                    direction === "in"
                      ? "เช่น โอนเงินทุนเข้าบัญชีบริษัท (งวดที่ 1)"
                      : "เช่น โอนค่าสินค้าตามใบกำกับภาษี / เบิกคืนเงินทดรองจ่ายงวดที่ 1"
                  }
                  className="h-9 bg-background text-xs"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label htmlFor="cap-note" className="text-xs font-medium text-foreground">
                  หมายเหตุ / เลขอ้างอิง (ไม่บังคับ)
                </Label>
                <Input
                  id="cap-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="เช่น เลขใบกำกับภาษี เลขรายการสลิป หรือข้อความช่วยจำ"
                  className="h-9 bg-background text-xs"
                />
              </div>

              <SlipAttachmentField
                value={slipUrl}
                onChange={setSlipUrl}
                onUpload={uploadCapitalSlip}
                label="แนบรูปสลิปโอนเงิน (ไม่บังคับ)"
              />

              <div className="flex items-center justify-end gap-2 border-t border-border pt-3">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setModalOpen(false)}
                  className="h-9 text-xs"
                >
                  ยกเลิก
                </Button>
                <Button
                  type="submit"
                  disabled={isPending}
                  className="h-9 bg-[#14532D] px-5 text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                >
                  {isPending ? "กำลังบันทึก..." : editingRow ? "บันทึกการแก้ไข" : "บันทึกรายการ"}
                </Button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}
    </InventoryShell>
  );
}
