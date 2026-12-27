"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import {
  AlertTriangle,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Download,
  ExternalLink,
  Handshake,
  Pencil,
  Plus,
  Receipt,
  Trash2,
  X,
  Zap,
} from "lucide-react";
import {
  deletePartnerPayout,
  fetchPartnerMonthlyReport,
  recordPartnerPayout,
  saveDropoffPartner,
  uploadPartnerPayoutSlip,
  type PartnerMonthlyReportPayload,
} from "@/app/actions/partners";
import {
  DROPOFF_COMMISSION_LABELS,
  formatCommissionRate,
  type DropoffCommissionType,
  type DropoffPartner,
  type PartnerMonthlySummary,
} from "@/lib/dropoff-partners";
import { PageHeader } from "@/components/page-header";
import { PosNav } from "@/components/pos-nav";
import { ModalBackdrop } from "@/components/modal-shell";
import { SlipAttachmentField } from "@/components/slip-attachment-field";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { newRequestId } from "@/lib/idempotency";
import { toDisplayAssetUrl } from "@/lib/private-assets";
import { localYmd } from "@/lib/local-date";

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

function formatMoney(n: number): string {
  return `฿${n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

function formatShortDate(iso: string): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
}

export function PartnersClient({
  initialReport,
  canManagePartners,
  canRecordPayout,
}: {
  initialReport: PartnerMonthlyReportPayload;
  canManagePartners: boolean;
  canRecordPayout: boolean;
}) {
  const router = useRouter();
  const [report, setReport] = useState<PartnerMonthlyReportPayload>(initialReport);
  const [isPending, startTransition] = useTransition();
  const [expandedPartnerId, setExpandedPartnerId] = useState<string | null>(null);
  const [showExpressDetail, setShowExpressDetail] = useState(false);

  // Add/Edit Partner Modal
  const [partnerModalOpen, setPartnerModalOpen] = useState(false);
  const [editingPartner, setEditingPartner] = useState<DropoffPartner | null>(null);
  const [pName, setPName] = useState("");
  const [pType, setPType] = useState<DropoffCommissionType>("percent");
  const [pRate, setPRate] = useState("5");
  const [pContact, setPContact] = useState("");
  const [pPhone, setPPhone] = useState("");
  const [pNote, setPNote] = useState("");
  const [pActive, setPActive] = useState(true);

  // Record Payout Modal
  const [payoutTarget, setPayoutTarget] = useState<PartnerMonthlySummary | null>(null);
  const [payoutAmount, setPayoutAmount] = useState("");
  const [payoutDate, setPayoutDate] = useState(() => localYmd());
  const [payoutMethod, setPayoutMethod] = useState("เงินสด");
  const [payoutNote, setPayoutNote] = useState("");
  const [payoutSlipUrl, setPayoutSlipUrl] = useState("");
  const [payoutPostToExpenses, setPayoutPostToExpenses] = useState(true);

  const monthOptions = useMemo(() => {
    const now = new Date();
    const list: { ym: string; label: string }[] = [];
    for (let i = 0; i < 18; i++) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const ym = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
      list.push({ ym, label: formatYmThai(ym) });
    }
    return list;
  }, []);

  function loadMonth(nextYm: string) {
    startTransition(async () => {
      const next = await fetchPartnerMonthlyReport(nextYm);
      setReport(next);
      router.replace(`/pos/partners?ym=${nextYm}`, { scroll: false });
    });
  }

  function openNewPartner() {
    setEditingPartner(null);
    setPName("");
    setPType("percent");
    setPRate("5");
    setPContact("");
    setPPhone("");
    setPNote("");
    setPActive(true);
    setPartnerModalOpen(true);
  }

  function openEditPartner(partner: DropoffPartner) {
    setEditingPartner(partner);
    setPName(partner.name);
    setPType(partner.commission_type);
    setPRate(String(partner.commission_rate));
    setPContact(partner.contact_name);
    setPPhone(partner.phone);
    setPNote(partner.note);
    setPActive(partner.is_active);
    setPartnerModalOpen(true);
  }

  function handleSavePartner(e: React.FormEvent) {
    e.preventDefault();
    if (!pName.trim()) {
      toast.error("กรุณาระบุชื่อจุดฝากรับ");
      return;
    }
    startTransition(async () => {
      const res = await saveDropoffPartner({
        id: editingPartner?.id,
        name: pName.trim(),
        commissionType: pType,
        commissionRate: Number(pRate) || 0,
        contactName: pContact.trim(),
        phone: pPhone.trim(),
        note: pNote.trim(),
        isActive: pActive,
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(editingPartner ? "อัปเดตข้อมูลจุดฝากรับแล้ว" : "เพิ่มจุดฝากรับเรียบร้อยแล้ว");
      setPartnerModalOpen(false);
      const refreshed = await fetchPartnerMonthlyReport(report.periodYm);
      setReport(refreshed);
    });
  }

  function openPayoutModal(row: PartnerMonthlySummary) {
    setPayoutTarget(row);
    setPayoutAmount(
      String(row.payout ? row.payout.commission_amount : row.calculatedCommission)
    );
    setPayoutDate(row.payout?.paid_date || localYmd());
    setPayoutMethod(row.payout?.pay_method || "เงินสด");
    setPayoutNote(row.payout?.note || "");
    setPayoutSlipUrl(row.payout?.slip_url || "");
    setPayoutPostToExpenses(!row.payout?.opex_id);
  }

  function handleSavePayout(e: React.FormEvent) {
    e.preventDefault();
    if (!payoutTarget) return;
    const amt = Number(payoutAmount) || 0;
    if (amt <= 0) {
      toast.error("กรุณาระบุยอดค่าคอมมิชชันที่จ่าย");
      return;
    }
    startTransition(async () => {
      const res = await recordPartnerPayout({
        partnerId: payoutTarget.partner.id,
        periodYm: report.periodYm,
        grossSales: payoutTarget.grossSales,
        orderCount: payoutTarget.orderCount,
        commissionAmount: amt,
        paidDate: payoutDate,
        payMethod: payoutMethod,
        slipUrl: payoutSlipUrl || null,
        note: payoutNote.trim(),
        postToExpenses: payoutPostToExpenses,
        requestId: newRequestId(),
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success(
        payoutPostToExpenses
          ? `บันทึกจ่ายค่าคอม ${payoutTarget.partner.name} และลงหน้ารายจ่ายเรียบร้อย`
          : `บันทึกจ่ายค่าคอม ${payoutTarget.partner.name} เรียบร้อย`
      );
      setPayoutTarget(null);
      const refreshed = await fetchPartnerMonthlyReport(report.periodYm);
      setReport(refreshed);
    });
  }

  function handleDeletePayout(payoutId: string, partnerName: string) {
    if (!window.confirm(`ต้องการยกเลิกสถานะจ่ายค่าคอมของ ${partnerName} งวดนี้หรือไม่?`)) {
      return;
    }
    startTransition(async () => {
      const res = await deletePartnerPayout(payoutId);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      toast.success("ยกเลิกบันทึกการจ่ายค่าคอมแล้ว");
      const refreshed = await fetchPartnerMonthlyReport(report.periodYm);
      setReport(refreshed);
    });
  }

  async function handleExportExcel() {
    try {
      const XLSX = await import("xlsx");
      const summaryRows = report.items.map((item) => ({
        "จุดฝากรับ (Partner)": item.partner.name,
        "รูปแบบค่าคอม": formatCommissionRate(
          item.partner.commission_type,
          item.partner.commission_rate
        ),
        "จำนวนบิล": item.orderCount,
        "ยอดขายรวม (บาท)": item.grossSales,
        "ค่าคอมคำนวณ (บาท)": item.calculatedCommission,
        "สถานะการจ่าย": item.payout ? "จ่ายแล้ว" : "รอจ่าย",
        "ยอดจ่ายจริง (บาท)": item.payout ? item.payout.commission_amount : 0,
        "วันที่จ่าย": item.payout ? item.payout.paid_date : "-",
      }));

      const orderRows = report.items.flatMap((item) =>
        item.orders.map((o) => ({
          "จุดฝากรับ": item.partner.name,
          "วันที่รับงาน": formatShortDate(o.received_at),
          "เลขที่บิล": o.order_no,
          "ลูกค้า": o.customer_name,
          "ยอดสุทธิ (บาท)": o.net_amount,
          "ค่าคอมต่อบิล (บาท)": o.dropoff_commission_amount,
          "สถานะชำระ": o.payment_status === "paid" ? "ชำระแล้ว" : "รอชำระ",
        }))
      );

      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(summaryRows.length ? summaryRows : [{ ข้อมูล: "ยังไม่มีรายการ" }]),
        "สรุปค่าคอม"
      );
      XLSX.utils.book_append_sheet(
        wb,
        XLSX.utils.json_to_sheet(orderRows.length ? orderRows : [{ ข้อมูล: "ยังไม่มีรายการ" }]),
        "รายการบิลรายวัน"
      );
      XLSX.writeFile(wb, `dropoff-commission-${report.periodYm}.xlsx`);
      toast.success("ส่งออกไฟล์ Excel เรียบร้อย");
    } catch {
      toast.error("ส่งออก Excel ไม่สำเร็จ");
    }
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="จุดฝากรับ (Drop-off) & งานซักด่วน"
        description="สรุปยอดขายและค่าคอมมิชชันจุดฝากรับรายเดือน พร้อมสรุปยอดค่าคอมซักด่วนอัตโนมัติจากหน้า POS"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleExportExcel}
              className="h-9 gap-1.5 text-xs"
            >
              <Download className="h-3.5 w-3.5" />
              ส่งออก Excel
            </Button>
            {canManagePartners && (
              <Button
                type="button"
                size="sm"
                onClick={openNewPartner}
                className="h-9 gap-1.5 bg-[#14532D] text-xs text-white hover:bg-[#14532D]/90 dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                <Plus className="h-3.5 w-3.5" />
                เพิ่มจุดฝากรับ
              </Button>
            )}
          </div>
        }
      />

      <PosNav />

      {/* Month Picker Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3">
        <div className="flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            size="icon"
            disabled={isPending}
            aria-label="เดือนก่อนหน้า"
            onClick={() => loadMonth(shiftYm(report.periodYm, -1))}
            className="h-9 w-9"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <select
            aria-label="เลือกเดือน"
            value={report.periodYm}
            disabled={isPending}
            onChange={(e) => loadMonth(e.target.value)}
            className="h-9 rounded-lg border border-input bg-background px-3 text-sm font-semibold text-foreground"
          >
            {!monthOptions.some((o) => o.ym === report.periodYm) && (
              <option value={report.periodYm}>{formatYmThai(report.periodYm)}</option>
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
            disabled={isPending}
            aria-label="เดือนถัดไป"
            onClick={() => loadMonth(shiftYm(report.periodYm, 1))}
            className="h-9 w-9"
          >
            <ChevronRight className="h-4 w-4" />
          </Button>
        </div>
        <span className="text-xs text-muted-foreground">
          งวด {formatYmThai(report.periodYm)} · จุดฝากรับที่ใช้งาน {report.partners.filter((p) => p.is_active).length} แห่ง
        </span>
      </div>

      {/* KPI Strip */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">ยอดขายผ่านจุดฝากรับ</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
            {formatMoney(report.totalGrossSales)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            ทั้งหมด {report.totalOrderCount.toLocaleString("th-TH")} บิลในงวดนี้
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">ค่าคอม Drop-off รวม</p>
          <p className="mt-1 text-2xl font-bold tabular-nums text-[#14532D] dark:text-emerald-400">
            {formatMoney(report.totalCommissionDue)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            จ่ายแล้ว {formatMoney(report.totalCommissionPaid)}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <p className="text-xs font-medium text-muted-foreground">ค่าคอม Drop-off ค้างจ่าย</p>
          <p
            className={`mt-1 text-2xl font-bold tabular-nums ${
              report.totalCommissionPending > 0
                ? "text-amber-600 dark:text-amber-400"
                : "text-emerald-700 dark:text-emerald-400"
            }`}
          >
            {formatMoney(report.totalCommissionPending)}
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {report.totalCommissionPending > 0 ? "กดปุ่มบันทึกจ่ายเมื่อโอน/จ่ายสด" : "เคลียร์ครบทุกเจ้าแล้ว"}
          </p>
        </div>
        <div className="rounded-xl border border-border bg-card p-4">
          <div className="flex items-center justify-between gap-1">
            <p className="flex items-center gap-1 text-xs font-medium text-muted-foreground">
              <Zap className="h-3.5 w-3.5 text-amber-500" />
              งานซักด่วนประจำเดือน
            </p>
            {report.express.lines.length > 0 && (
              <button
                type="button"
                onClick={() => setShowExpressDetail((v) => !v)}
                className="text-[11px] font-medium text-[#14532D] hover:underline dark:text-emerald-400"
              >
                {showExpressDetail ? "ซ่อน" : "ดูรายการ"}
              </button>
            )}
          </div>
          <p className="mt-1 text-2xl font-bold tabular-nums text-foreground">
            {report.express.totalQty.toLocaleString("th-TH")} คู่/ชิ้น
          </p>
          <p className="mt-0.5 text-xs text-muted-foreground">
            ค่าคอมซักด่วนรวม <strong className="text-foreground">{formatMoney(report.express.totalCommission)}</strong>
          </p>
        </div>
      </div>

      {/* Express Wash Drilldown */}
      {showExpressDetail && report.express.lines.length > 0 && (
        <div className="overflow-hidden rounded-xl border border-border bg-card">
          <div className="flex items-center justify-between border-b border-border bg-muted/30 px-4 py-2.5">
            <h2 className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
              <Zap className="h-4 w-4 text-amber-500" />
              รายละเอียดงานซักด่วน งวด {formatYmThai(report.periodYm)}
            </h2>
            <span className="text-xs font-medium tabular-nums text-muted-foreground">
              รวม {report.express.totalQty} คู่ · {formatMoney(report.express.totalCommission)}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-border bg-muted/20 text-muted-foreground">
                <tr>
                  <th className="px-4 py-2.5 font-medium">วันที่</th>
                  <th className="px-4 py-2.5 font-medium">เลขที่บิล</th>
                  <th className="px-4 py-2.5 font-medium">ลูกค้า</th>
                  <th className="px-4 py-2.5 font-medium">รายการบริการ</th>
                  <th className="px-4 py-2.5 text-right font-medium">จำนวน</th>
                  <th className="px-4 py-2.5 text-right font-medium">ค่าคอมรวม</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {report.express.lines.map((line, idx) => (
                  <tr key={`${line.orderId}-${idx}`}>
                    <td className="px-4 py-2 tabular-nums">{formatShortDate(line.receivedAt)}</td>
                    <td className="px-4 py-2 font-mono font-medium">{line.orderNo}</td>
                    <td className="px-4 py-2">{line.customerName}</td>
                    <td className="px-4 py-2">{line.serviceName}</td>
                    <td className="px-4 py-2 text-right tabular-nums">{line.qty}</td>
                    <td className="px-4 py-2 text-right font-semibold tabular-nums">
                      {formatMoney(line.totalCommission)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Drop-off Partners Table */}
      <div className="overflow-hidden rounded-xl border border-border bg-card">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div>
            <h2 className="flex items-center gap-2 text-sm font-semibold text-foreground">
              <Handshake className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
              สรุปค่าคอมจุดฝากรับรายเจ้า ({formatYmThai(report.periodYm)})
            </h2>
            <p className="text-xs text-muted-foreground">
              เลือกจุดฝากรับจากหน้า POS ตอนรับงาน ยอดขายและค่าคอมจะมารวมที่นี่อัตโนมัติ
            </p>
          </div>
        </div>

        {report.items.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <Handshake className="mx-auto h-9 w-9 text-muted-foreground/50" />
            <p className="mt-2 text-sm font-medium text-foreground">ยังไม่มีจุดฝากรับ (Drop-off Partner)</p>
            <p className="mt-1 text-xs text-muted-foreground">
              กด &ldquo;เพิ่มจุดฝากรับ&rdquo; เพื่อเพิ่มพาร์ตเนอร์ เช่น Lion Fitness (5%) หรือ Wash Happens (เหมาจ่ายรายเดือน)
            </p>
            {canManagePartners && (
              <Button
                type="button"
                size="sm"
                onClick={openNewPartner}
                className="mt-4 bg-[#14532D] text-white hover:bg-[#14532D]/90"
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" />
                เพิ่มจุดฝากรับแรก
              </Button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-border">
            {report.items.map((item) => {
              const expanded = expandedPartnerId === item.partner.id;
              return (
                <div key={item.partner.id} className="p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-foreground">
                          {item.partner.name}
                        </span>
                        <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] font-medium tabular-nums text-foreground">
                          {formatCommissionRate(
                            item.partner.commission_type,
                            item.partner.commission_rate
                          )}
                        </span>
                        {!item.partner.is_active && (
                          <span className="rounded-md bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
                            ปิดใช้งาน
                          </span>
                        )}
                        {item.payout ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-0.5 text-[11px] font-medium text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300">
                            <CheckCircle2 className="h-3 w-3" />
                            จ่ายแล้ว ({formatShortDate(item.payout.paid_date)})
                          </span>
                        ) : (
                          <span className="rounded-md bg-amber-50 px-2 py-0.5 text-[11px] font-medium text-amber-700 dark:bg-amber-950/40 dark:text-amber-300">
                            รอจ่าย
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
                        <span>
                          บิลในงวด: <strong className="tabular-nums text-foreground">{item.orderCount}</strong>
                        </span>
                        <span>
                          ยอดขายรวม:{" "}
                          <strong className="tabular-nums text-foreground">
                            {formatMoney(item.grossSales)}
                          </strong>
                        </span>
                        <span>
                          ค่าคอมงวดนี้:{" "}
                          <strong className="tabular-nums text-[#14532D] dark:text-emerald-400">
                            {formatMoney(
                              item.payout ? item.payout.commission_amount : item.calculatedCommission
                            )}
                          </strong>
                        </span>
                        {item.payout?.slip_url && (
                          <a
                            href={toDisplayAssetUrl(item.payout.slip_url)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 font-medium text-[#14532D] hover:underline dark:text-emerald-400"
                          >
                            <ExternalLink className="h-3 w-3" />
                            ดูสลิป
                          </a>
                        )}
                      </div>
                      {item.needsWhtWarning && (
                        <p className="mt-1.5 inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          ยอดจ่ายตั้งแต่ ฿1,000 ขึ้นไป — อย่าลืมหัก ณ ที่จ่ายค่านายหน้า 3% (ภ.ง.ด.3 / ภ.ง.ด.53)
                        </p>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      {item.orders.length > 0 && (
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          onClick={() =>
                            setExpandedPartnerId(expanded ? null : item.partner.id)
                          }
                          className="h-8 gap-1 text-xs"
                        >
                          {expanded ? (
                            <>
                              ซ่อนบิล <ChevronUp className="h-3.5 w-3.5" />
                            </>
                          ) : (
                            <>
                              ดูบิล ({item.orders.length}) <ChevronDown className="h-3.5 w-3.5" />
                            </>
                          )}
                        </Button>
                      )}
                      {canRecordPayout && (
                        <Button
                          type="button"
                          size="sm"
                          variant={item.payout ? "outline" : "default"}
                          onClick={() => openPayoutModal(item)}
                          className={
                            item.payout
                              ? "h-8 gap-1 text-xs"
                              : "h-8 gap-1 bg-[#14532D] text-xs text-white hover:bg-[#14532D]/90 dark:bg-emerald-600 dark:hover:bg-emerald-500"
                          }
                        >
                          <Receipt className="h-3.5 w-3.5" />
                          {item.payout ? "แก้ไขจ่ายคอม" : "บันทึกจ่ายค่าคอม"}
                        </Button>
                      )}
                      {canRecordPayout && item.payout && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label="ลบประวัติจ่ายค่าคอม"
                          onClick={() => handleDeletePayout(item.payout!.id, item.partner.name)}
                          className="h-8 w-8 text-muted-foreground hover:text-rose-600"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                      {canManagePartners && (
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          aria-label={`แก้ไข ${item.partner.name}`}
                          onClick={() => openEditPartner(item.partner)}
                          className="h-8 w-8 text-muted-foreground hover:text-foreground"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>

                  {expanded && item.orders.length > 0 && (
                    <div className="mt-3 overflow-x-auto rounded-lg border border-border">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-border bg-muted/30 text-muted-foreground">
                          <tr>
                            <th className="px-3 py-2 font-medium">วันที่</th>
                            <th className="px-3 py-2 font-medium">เลขที่บิล</th>
                            <th className="px-3 py-2 font-medium">ลูกค้า</th>
                            <th className="px-3 py-2 text-right font-medium">ยอดสุทธิ</th>
                            <th className="px-3 py-2 text-right font-medium">ค่าคอมบิลนี้</th>
                            <th className="px-3 py-2 font-medium">สถานะชำระ</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {item.orders.map((o) => (
                            <tr key={o.id}>
                              <td className="px-3 py-2 tabular-nums">{formatShortDate(o.received_at)}</td>
                              <td className="px-3 py-2 font-mono font-medium">{o.order_no}</td>
                              <td className="px-3 py-2">{o.customer_name}</td>
                              <td className="px-3 py-2 text-right tabular-nums">{formatMoney(o.net_amount)}</td>
                              <td className="px-3 py-2 text-right font-medium tabular-nums">
                                {formatMoney(o.dropoff_commission_amount)}
                              </td>
                              <td className="px-3 py-2">
                                {o.payment_status === "paid" ? "ชำระแล้ว" : "รอชำระ"}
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

      {/* Add/Edit Partner Modal */}
      {partnerModalOpen && (
        <ModalBackdrop onClose={() => setPartnerModalOpen(false)}>
          <div className="my-auto w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <h3 className="text-base font-semibold text-foreground">
                {editingPartner ? "แก้ไขจุดฝากรับ (Drop-off)" : "เพิ่มจุดฝากรับใหม่"}
              </h3>
              <button
                type="button"
                aria-label="ปิดหน้าต่าง"
                onClick={() => setPartnerModalOpen(false)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSavePartner} className="mt-4 space-y-3.5">
              <div className="space-y-1">
                <Label htmlFor="dp-name" className="text-xs">
                  ชื่อจุดฝากรับ / Partner *
                </Label>
                <Input
                  id="dp-name"
                  value={pName}
                  onChange={(e) => setPName(e.target.value)}
                  placeholder="เช่น Lion Fitness, Wash Happens"
                  required
                  className="h-10"
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="dp-type" className="text-xs">
                    รูปแบบค่าคอม
                  </Label>
                  <select
                    id="dp-type"
                    value={pType}
                    onChange={(e) => setPType(e.target.value as DropoffCommissionType)}
                    className="h-10 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                  >
                    {(Object.keys(DROPOFF_COMMISSION_LABELS) as DropoffCommissionType[]).map(
                      (k) => (
                        <option key={k} value={k}>
                          {DROPOFF_COMMISSION_LABELS[k].label}
                        </option>
                      )
                    )}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="dp-rate" className="text-xs">
                    อัตรา ({DROPOFF_COMMISSION_LABELS[pType].rateUnit})
                  </Label>
                  <Input
                    id="dp-rate"
                    type="number"
                    step="0.01"
                    min={0}
                    value={pRate}
                    onChange={(e) => setPRate(e.target.value)}
                    required
                    className="h-10 tabular-nums"
                  />
                </div>
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="dp-contact" className="text-xs">
                    ผู้ติดต่อ (ไม่บังคับ)
                  </Label>
                  <Input
                    id="dp-contact"
                    value={pContact}
                    onChange={(e) => setPContact(e.target.value)}
                    placeholder="ชื่อผู้ประสานงาน"
                    className="h-10"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="dp-phone" className="text-xs">
                    เบอร์โทร (ไม่บังคับ)
                  </Label>
                  <Input
                    id="dp-phone"
                    value={pPhone}
                    onChange={(e) => setPPhone(e.target.value)}
                    placeholder="08x-xxx-xxxx"
                    className="h-10"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="dp-note" className="text-xs">
                  หมายเหตุ
                </Label>
                <Input
                  id="dp-note"
                  value={pNote}
                  onChange={(e) => setPNote(e.target.value)}
                  placeholder="เช่น จ่ายเงินสดทุกสิ้นเดือน / เก็บรอบวันจันทร์-พฤหัส"
                  className="h-10"
                />
              </div>
              {editingPartner && (
                <label className="flex cursor-pointer items-center gap-2 text-xs text-foreground">
                  <input
                    type="checkbox"
                    checked={pActive}
                    onChange={(e) => setPActive(e.target.checked)}
                    className="h-4 w-4 rounded accent-[#14532D]"
                  />
                  เปิดใช้งานบนหน้า POS
                </label>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPartnerModalOpen(false)}
                >
                  ยกเลิก
                </Button>
                <Button
                  type="submit"
                  disabled={isPending}
                  className="bg-[#14532D] text-white hover:bg-[#14532D]/90"
                >
                  {editingPartner ? "บันทึกการแก้ไข" : "เพิ่มจุดฝากรับ"}
                </Button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}

      {/* Record Payout Modal */}
      {payoutTarget && (
        <ModalBackdrop onClose={() => setPayoutTarget(null)}>
          <div className="my-auto w-full max-w-md rounded-2xl border border-border bg-card p-5 shadow-xl">
            <div className="flex items-center justify-between border-b border-border pb-3">
              <div>
                <h3 className="text-base font-semibold text-foreground">
                  บันทึกจ่ายค่าคอม: {payoutTarget.partner.name}
                </h3>
                <p className="text-xs text-muted-foreground">
                  งวด {formatYmThai(report.periodYm)} · ยอดขาย {formatMoney(payoutTarget.grossSales)} ({payoutTarget.orderCount} บิล)
                </p>
              </div>
              <button
                type="button"
                aria-label="ปิดหน้าต่าง"
                onClick={() => setPayoutTarget(null)}
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <form onSubmit={handleSavePayout} className="mt-4 space-y-3.5">
              <div className="grid gap-3 sm:grid-cols-2">
                <div className="space-y-1">
                  <Label htmlFor="po-amt" className="text-xs">
                    ยอดจ่ายจริง (บาท) *
                  </Label>
                  <Input
                    id="po-amt"
                    type="number"
                    step="0.01"
                    min={0}
                    value={payoutAmount}
                    onChange={(e) => setPayoutAmount(e.target.value)}
                    required
                    className="h-10 font-semibold tabular-nums"
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="po-date" className="text-xs">
                    วันที่จ่าย *
                  </Label>
                  <Input
                    id="po-date"
                    type="date"
                    value={payoutDate}
                    onChange={(e) => setPayoutDate(e.target.value)}
                    required
                    className="h-10"
                  />
                </div>
              </div>
              <div className="space-y-1">
                <Label htmlFor="po-method" className="text-xs">
                  วิธีชำระ
                </Label>
                <select
                  id="po-method"
                  value={payoutMethod}
                  onChange={(e) => setPayoutMethod(e.target.value)}
                  className="h-10 w-full rounded-lg border border-input bg-background px-2.5 text-xs text-foreground"
                >
                  <option value="เงินสด">เงินสด</option>
                  <option value="โอนบัญชีบริษัท">โอนบัญชีบริษัท</option>
                  <option value="โอนบัญชีส่วนตัว">โอนบัญชีส่วนตัว</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="po-note" className="text-xs">
                  หมายเหตุ
                </Label>
                <Input
                  id="po-note"
                  value={payoutNote}
                  onChange={(e) => setPayoutNote(e.target.value)}
                  placeholder="เช่น จ่ายสดให้หน้าร้าน / โอนพร้อมเพย์"
                  className="h-10"
                />
              </div>

              <SlipAttachmentField
                value={payoutSlipUrl}
                onChange={setPayoutSlipUrl}
                onUpload={uploadPartnerPayoutSlip}
                label="แนบสลิปการจ่าย (ไม่บังคับ)"
              />

              <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-border bg-muted/30 p-3 text-xs text-foreground">
                <input
                  type="checkbox"
                  checked={payoutPostToExpenses}
                  onChange={(e) => setPayoutPostToExpenses(e.target.checked)}
                  className="mt-0.5 h-4 w-4 rounded accent-[#14532D]"
                />
                <span>
                  <strong>ลงเป็นรายจ่ายในหน้าค่าใช้จ่าย (/expenses) อัตโนมัติ</strong>
                  <span className="block text-[11px] text-muted-foreground">
                    ลดการกรอกซ้ำ 2 รอบ (ถ้าลงไว้ในหน้ารายจ่ายแล้วให้เอาติ๊กนี้ออก)
                  </span>
                </span>
              </label>

              {Number(payoutAmount) >= 1000 && (
                <div className="flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900 dark:border-amber-700/60 dark:bg-amber-950/40 dark:text-amber-200">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  <span>
                    ยอดค่านายหน้าตั้งแต่ ฿1,000 ขึ้นไป มีหน้าที่หัก ณ ที่จ่าย 3% — แนะนำออก 50 ทวิในหน้าค่าใช้จ่าย/ภาษีเพิ่มเติมครับ
                  </span>
                </div>
              )}

              <div className="flex justify-end gap-2 pt-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setPayoutTarget(null)}
                >
                  ยกเลิก
                </Button>
                <Button
                  type="submit"
                  disabled={isPending}
                  className="bg-[#14532D] text-white hover:bg-[#14532D]/90"
                >
                  บันทึกการจ่ายค่าคอม
                </Button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}
    </div>
  );
}
