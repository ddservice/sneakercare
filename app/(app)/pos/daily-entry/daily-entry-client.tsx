"use client";

import { useState, useTransition, useMemo, useRef } from "react";
import { newRequestId } from "@/lib/idempotency";
import {
  fetchRecentDailySales,
  saveDailySale,
  deleteDailySale,
  recordArPayment,
  deleteArPayment,
  type DailySaleInput,
  type DailySaleWithPayments,
} from "@/app/actions/daily-sales";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { toast } from "sonner";
import {
  Footprints,
  Calendar,
  Wallet,
  Smartphone,
  Plus,
  Trash2,
  Edit2,
  CheckCircle2,
  Clock,
  AlertCircle,
  Sparkles,
  Zap,
  TrendingUp,
  RotateCcw,
  Search,
  Check,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  X,
  DollarSign,
  CalendarRange,
  BarChart3,
} from "lucide-react";
import Link from "next/link";
import type { ShopService } from "@/app/actions/services";
import { ModalBackdrop } from "@/components/modal-shell";
import { PageHeader } from "@/components/page-header";
import { PosNav } from "@/components/pos-nav";
import { DAILY_QUICK_CARE_TEMPLATES, categoryLabel } from "@/lib/service-categories";

function sizePricesFromServices(services: ShopService[], allowLegacy: boolean) {
  const pick = (...codes: string[]) => {
    const found = services.find(
      (s) => s.isActive && codes.includes(s.code.toLowerCase())
    );
    return found ? found.basePrice : null;
  };
  const s = pick("s", "pkg_s");
  const m = pick("m", "pkg_m");
  const l = pick("l", "pkg_l");
  const xl = pick("xl", "pkg_xl");
  const hasOwn = s != null || m != null || l != null || xl != null;
  if (hasOwn) {
    return { hasOwn: true, s: s ?? 0, m: m ?? 0, l: l ?? 0, xl: xl ?? 0 };
  }
  if (allowLegacy) {
    return { hasOwn: true, s: 200, m: 400, l: 600, xl: 800 };
  }
  return { hasOwn: false, s: 0, m: 0, l: 0, xl: 0 };
}

type ExtraLine = {
  id: string;
  name: string;
  price: number;
  qty: number;
};

type ViewPeriod = "all" | "day" | "week" | "month" | "custom";

type CollectMethod = "โอน" | "เงินสด" | "อื่นๆ";

export function DailyEntryClient({
  initialRecords,
  services,
  allowLegacyPackagePrices = false,
}: {
  initialRecords: DailySaleWithPayments[];
  services: ShopService[];
  allowLegacyPackagePrices?: boolean;
}) {
  const SIZE_PRICES = sizePricesFromServices(services, allowLegacyPackagePrices);
  const [presetCategory, setPresetCategory] = useState<string>("all");

  const PRESET_OPTIONS = useMemo(() => {
    const packageCodes = new Set(["s", "m", "l", "xl", "pkg_s", "pkg_m", "pkg_l", "pkg_xl"]);
    const shopExtras = services
      .filter((s) => s.isActive && !packageCodes.has(s.code.toLowerCase()) && s.category !== "package")
      .map((s) => ({
        id: s.id,
        name: s.name,
        price: s.basePrice,
        category: s.category || "addon",
        tag: `+${s.basePrice.toLocaleString()}฿`,
      }));

    const hasCareExtras = shopExtras.some((s) =>
      ["bag_spa", "bag_repair", "hat_care", "brandname"].includes(s.category)
    );

    if (hasCareExtras) return shopExtras;

    const templates = DAILY_QUICK_CARE_TEMPLATES.map((tpl) => ({
      id: tpl.id,
      name: tpl.name,
      price: tpl.price,
      category: tpl.category,
      tag: `+${tpl.price.toLocaleString()}฿`,
    }));
    return [...templates, ...shopExtras];
  }, [services]);

  const presetCategories = useMemo(() => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const p of PRESET_OPTIONS) {
      if (!seen.has(p.category)) {
        seen.add(p.category);
        out.push(p.category);
      }
    }
    return out;
  }, [PRESET_OPTIONS]);

  const visiblePresets =
    presetCategory === "all"
      ? PRESET_OPTIONS
      : PRESET_OPTIONS.filter((p) => p.category === presetCategory);
  const [records, setRecords] = useState<DailySaleWithPayments[]>(initialRecords);
  const [isPending, startTransition] = useTransition();
  const saleRequestIdRef = useRef(newRequestId());
  const paymentRequestIdRef = useRef(newRequestId());

  // Form State
  const [editingId, setEditingId] = useState<number | null>(null);
  const [editingVersion, setEditingVersion] = useState<number | undefined>();
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [sizeS, setSizeS] = useState<number>(0);
  const [sizeM, setSizeM] = useState<number>(0);
  const [sizeL, setSizeL] = useState<number>(0);
  const [sizeXL, setSizeXL] = useState<number>(0);

  // Extra add-on services list
  const [extraLines, setExtraLines] = useState<ExtraLine[]>([]);
  const [customExtraName, setCustomExtraName] = useState("");
  const [customExtraPrice, setCustomExtraPrice] = useState<number | "">("");

  // Payment Breakdown
  const [transferAmount, setTransferAmount] = useState<number>(0);
  const [cashAmount, setCashAmount] = useState<number>(0);
  const [discount, setDiscount] = useState<number>(0);
  const [paymentStatusManual, setPaymentStatusManual] = useState<"ชำระครบ" | "ค้างชำระ" | null>(null);

  // AR Payment Modal State
  const [collectTarget, setCollectTarget] = useState<DailySaleWithPayments | null>(null);
  const [collectDate, setCollectDate] = useState(new Date().toISOString().slice(0, 10));
  const [collectAmount, setCollectAmount] = useState<number>(0);
  const [collectMethod, setCollectMethod] = useState<CollectMethod>("โอน");
  const [collectNotes, setCollectNotes] = useState("");

  // View Period & Filters State
  const [viewPeriod, setViewPeriod] = useState<ViewPeriod>("month");
  const [filterDate, setFilterDate] = useState(new Date().toISOString().slice(0, 10));
  // lazy initializer: คำนวณครั้งเดียวตอน mount ไม่ใช่ทุก render
  const [customStartDate, setCustomStartDate] = useState(() =>
    new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10)
  );
  const [customEndDate, setCustomEndDate] = useState(new Date().toISOString().slice(0, 10));
  const [searchTerm, setSearchTerm] = useState("");
  const [statusTab, setStatusTab] = useState<"all" | "outstanding" | "completed">("all");
  const [expandedRecordId, setExpandedRecordId] = useState<number | null>(null);

  // Calculations for Form
  const totalPairs = Number(sizeS || 0) + Number(sizeM || 0) + Number(sizeL || 0) + Number(sizeXL || 0);
  const sizeGross =
    Number(sizeS || 0) * SIZE_PRICES.s +
    Number(sizeM || 0) * SIZE_PRICES.m +
    Number(sizeL || 0) * SIZE_PRICES.l +
    Number(sizeXL || 0) * SIZE_PRICES.xl;

  const extraServicesTotal = extraLines.reduce((sum, line) => sum + line.price * line.qty, 0);
  const grossTotal = sizeGross + extraServicesTotal;
  const netTotal = Math.max(0, grossTotal - Number(discount || 0));

  const actualReceived = Number(transferAmount || 0) + Number(cashAmount || 0);
  const outstandingAmount = Math.max(0, netTotal - actualReceived);

  // Auto payment status (Strictly 2 states: 'ชำระครบ' vs 'ค้างชำระ')
  const currentPaymentStatus: "ชำระครบ" | "ค้างชำระ" = useMemo(() => {
    if (paymentStatusManual) return paymentStatusManual;
    if (actualReceived >= netTotal && netTotal > 0) return "ชำระครบ";
    if (netTotal === 0 && actualReceived === 0) return "ชำระครบ";
    return "ค้างชำระ";
  }, [paymentStatusManual, actualReceived, netTotal]);

  // Adjust size count
  function adjustSize(size: "s" | "m" | "l" | "xl", delta: number) {
    if (size === "s") setSizeS((prev) => Math.max(0, prev + delta));
    if (size === "m") setSizeM((prev) => Math.max(0, prev + delta));
    if (size === "l") setSizeL((prev) => Math.max(0, prev + delta));
    if (size === "xl") setSizeXL((prev) => Math.max(0, prev + delta));
  }

  // Quick Preset Add-on
  function addPresetOption(preset: (typeof PRESET_OPTIONS)[0]) {
    setExtraLines((prev) => {
      const existing = prev.find((item) => item.name === preset.name);
      if (existing) {
        return prev.map((item) =>
          item.name === preset.name ? { ...item, qty: item.qty + 1 } : item
        );
      }
      return [...prev, { id: `preset-${Date.now()}-${Math.random()}`, name: preset.name, price: preset.price, qty: 1 }];
    });
    toast.success(`เพิ่มบริการเสริม: ${preset.name} (+${preset.price}฿)`);
  }

  // Add Custom Service
  function addCustomExtra() {
    if (!customExtraName.trim()) {
      toast.error("กรุณาระบุชื่อบริการเสริม");
      return;
    }
    const priceNum = Number(customExtraPrice) || 0;
    if (priceNum <= 0) {
      toast.error("กรุณาระบุราคาบริการ");
      return;
    }

    setExtraLines((prev) => [
      ...prev,
      {
        id: `custom-${Date.now()}`,
        name: customExtraName.trim(),
        price: priceNum,
        qty: 1,
      },
    ]);
    setCustomExtraName("");
    setCustomExtraPrice("");
    toast.success(`เพิ่มรายการ: ${customExtraName.trim()} (+${priceNum}฿)`);
  }

  function removeExtraLine(id: string) {
    setExtraLines((prev) => prev.filter((item) => item.id !== id));
  }

  function updateExtraQty(id: string, delta: number) {
    setExtraLines((prev) =>
      prev
        .map((item) => (item.id === id ? { ...item, qty: Math.max(0, item.qty + delta) } : item))
        .filter((item) => item.qty > 0)
    );
  }

  // Payment quick helpers
  function autoFillTransferAll() {
    setTransferAmount(netTotal);
    setCashAmount(0);
    setPaymentStatusManual("ชำระครบ");
    toast.info("ตั้งค่ายอดโอนเต็มจำนวนเรียบร้อย");
  }

  function autoFillCashAll() {
    setCashAmount(netTotal);
    setTransferAmount(0);
    setPaymentStatusManual("ชำระครบ");
    toast.info("ตั้งค่ายอดเงินสดเต็มจำนวนเรียบร้อย");
  }

  function autoFillHalfSplit() {
    const half = Math.round((netTotal / 2) * 100) / 100;
    setTransferAmount(half);
    setCashAmount(netTotal - half);
    setPaymentStatusManual("ชำระครบ");
    toast.info("แบ่งยอดเงินโอนและเงินสด 50/50 เรียบร้อย");
  }

  function autoFillPendingAll() {
    setTransferAmount(0);
    setCashAmount(0);
    setPaymentStatusManual("ค้างชำระ");
    toast.warning("ตั้งค่าเป็นยอดค้างชำระทั้งหมด");
  }

  // Open AR Collect Payment Modal
  function openCollectModal(record: DailySaleWithPayments) {
    setCollectTarget(record);
    setCollectDate(new Date().toISOString().slice(0, 10));
    setCollectAmount(record.outstanding > 0 ? record.outstanding : 0);
    setCollectMethod("โอน");
    setCollectNotes("");
  }

  function closeCollectModal() {
    setCollectTarget(null);
  }

  async function reloadRecords() {
    try { setRecords(await fetchRecentDailySales()); }
    catch { toast.error("บันทึกแล้ว แต่โหลดรายการใหม่ไม่สำเร็จ กรุณาโหลดหน้าใหม่"); }
  }

  async function handleCollectSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!collectTarget) return;
    if (collectTarget.legacy_unallocated > 0) { toast.error("มีเงินรับเก่าที่ยังไม่จับคู่ กรุณากระทบยอดก่อนรับเพิ่ม"); return; }
    startTransition(async () => {
      const res = await recordArPayment({ sale_id: collectTarget.id,received_date:collectDate,amount:collectAmount,pay_method:collectMethod,notes:collectNotes,clientRequestId:paymentRequestIdRef.current });
      if (res.success) {
        paymentRequestIdRef.current = newRequestId();
        toast.success("บันทึกรับชำระแล้ว"); await reloadRecords(); closeCollectModal();
      } else toast.error(res.error || "บันทึกไม่สำเร็จ");
    });
  }

  async function handleDeleteArPayment(paymentId: number, saleDate: string, amount: number) {
    if (!confirm(`ลบรายการรับชำระ ${amount.toLocaleString()} บาทหรือไม่?`)) return;
    startTransition(async () => {
      const res = await deleteArPayment(paymentId,saleDate);
      if (res.success) { toast.success("ลบรายการรับชำระแล้ว"); await reloadRecords(); }
      else toast.error(res.error || "ลบไม่สำเร็จ");
    });
  }

  // Edit record
  function handleEdit(record: DailySaleWithPayments) {
    if (record.service_order_id) { toast.error("ยอดนี้มาจากใบรับงาน กรุณาตรวจจากหน้ารับงานเพื่อไม่ให้ยอดแยกกัน"); return; }
    setEditingId(record.id);
    setEditingVersion(record.version);
    saleRequestIdRef.current = newRequestId();
    setDate(record.date);
    setSizeS(Number(record.size_s || 0));
    setSizeM(Number(record.size_m || 0));
    setSizeL(Number(record.size_l || 0));
    setSizeXL(Number(record.size_xl || 0));
    setTransferAmount(Number(record.transfer_amount || 0));
    setCashAmount(Number(record.cash_amount || 0));
    setDiscount(Number(record.discount || 0));
    setPaymentStatusManual(record.outstanding > 0 ? "ค้างชำระ" : "ชำระครบ");

    if (record.extra_items && record.extra_items.trim()) {
      try {
        if (record.extra_items.startsWith("[")) {
          setExtraLines(JSON.parse(record.extra_items));
        } else {
          setExtraLines([
            {
              id: `parsed-${Date.now()}`,
              name: record.extra_items,
              price: 0,
              qty: 1,
            },
          ]);
        }
      } catch {
        setExtraLines([]);
      }
    } else {
      setExtraLines([]);
    }

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  // Reset form
  function handleReset() {
    setEditingId(null);
    setEditingVersion(undefined);
    setDate(new Date().toISOString().slice(0, 10));
    setSizeS(0);
    setSizeM(0);
    setSizeL(0);
    setSizeXL(0);
    setExtraLines([]);
    setCustomExtraName("");
    setCustomExtraPrice("");
    setTransferAmount(0);
    setCashAmount(0);
    setDiscount(0);
    setPaymentStatusManual(null);
  }

  // Submit Handler
  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();

    if (totalPairs === 0 && grossTotal === 0 && actualReceived === 0) {
      toast.error("กรุณาระบุจำนวนแพ็กเกจ รายการสปากระเป๋า/หมวก/เสริม หรือยอดเงินที่รับชำระ");
      return;
    }

    const extraSummaryStr = extraLines.length > 0
      ? extraLines.map((item) => `${item.name} x${item.qty} (${item.price * item.qty}฿)`).join(", ")
      : "";

    startTransition(async () => {
      const payload: DailySaleInput = {
        id: editingId || undefined,
        version: editingVersion,
        date,
        size_s: sizeS,
        size_m: sizeM,
        size_l: sizeL,
        size_xl: sizeXL,
        transfer_amount: transferAmount,
        cash_amount: cashAmount,
        amount_paid: actualReceived,
        discount,
        gross_amount: grossTotal,
        grand_total: netTotal,
        payment_status: currentPaymentStatus,
        extra_items: extraSummaryStr,
        clientRequestId: saleRequestIdRef.current,
      };

      const res = await saveDailySale(payload);
      if (res.success) {
        saleRequestIdRef.current = newRequestId();
        toast.success(editingId ? "แก้ไขยอดขายแล้ว" : "บันทึกยอดขายแล้ว");
        handleReset(); await reloadRecords();
      } else toast.error(res.error || "บันทึกไม่สำเร็จ");
    });
  }

  // Delete record
  async function handleDelete(id: number) {
    if (!confirm("คุณต้องการลบบันทึกยอดขายของวันนี้ใช่หรือไม่?")) return;

    startTransition(async () => {
      const res = await deleteDailySale(id, records.find(r => r.id === id)?.version ?? 0);
      if (res.success) {
        toast.success("ลบบันทึกยอดขายเรียบร้อย");
        await reloadRecords();
      } else {
        toast.error(res.error || "ไม่สามารถลบรายการได้");
      }
    });
  }

  // Period Date Navigation
  function shiftPeriod(delta: number) {
    const cur = new Date(filterDate);
    if (viewPeriod === "day") {
      cur.setDate(cur.getDate() + delta);
      setFilterDate(cur.toISOString().slice(0, 10));
    } else if (viewPeriod === "week") {
      cur.setDate(cur.getDate() + delta * 7);
      setFilterDate(cur.toISOString().slice(0, 10));
    } else if (viewPeriod === "month") {
      cur.setMonth(cur.getMonth() + delta);
      setFilterDate(cur.toISOString().slice(0, 10));
    }
  }

  // Filter records by Period, Status, and Search
  const filteredRecords = useMemo(() => {
    const baseDate = new Date(filterDate);

    // Week boundaries (Monday to Sunday)
    const dayOfWeek = baseDate.getDay();
    const diffToMonday = (dayOfWeek + 6) % 7;
    const monday = new Date(baseDate);
    monday.setDate(baseDate.getDate() - diffToMonday);
    const sunday = new Date(monday);
    sunday.setDate(monday.getDate() + 6);
    const monStr = monday.toISOString().slice(0, 10);
    const sunStr = sunday.toISOString().slice(0, 10);

    // Month boundary (YYYY-MM)
    const monthPrefix = filterDate.slice(0, 7);

    return records.filter((r) => {
      // 1. Period Match
      let matchesPeriod = true;
      if (viewPeriod === "day") {
        matchesPeriod = r.date === filterDate;
      } else if (viewPeriod === "week") {
        matchesPeriod = r.date >= monStr && r.date <= sunStr;
      } else if (viewPeriod === "month") {
        matchesPeriod = r.date.startsWith(monthPrefix);
      } else if (viewPeriod === "custom") {
        matchesPeriod = r.date >= customStartDate && r.date <= customEndDate;
      }

      // 2. Status Match (Strictly 2: ชำระครบ vs ค้างชำระ)
      let matchesStatus = true;
      if (statusTab === "outstanding") {
        matchesStatus = r.outstanding > 0 || r.payment_status === "ค้างชำระ";
      } else if (statusTab === "completed") {
        matchesStatus = r.outstanding === 0 && r.payment_status === "ชำระครบ";
      }

      // 3. Search Match
      const matchesSearch =
        r.date.includes(searchTerm) ||
        (r.extra_items && r.extra_items.toLowerCase().includes(searchTerm.toLowerCase())) ||
        (r.recorded_by && r.recorded_by.toLowerCase().includes(searchTerm.toLowerCase()));

      return matchesPeriod && matchesStatus && matchesSearch;
    });
  }, [records, viewPeriod, filterDate, customStartDate, customEndDate, statusTab, searchTerm]);

  // Statistics for the CURRENT SELECTED VIEW
  const viewStats = useMemo(() => {
    return filteredRecords.reduce(
      (acc, r) => {
        acc.pairs += (r.size_s || 0) + (r.size_m || 0) + (r.size_l || 0) + (r.size_xl || 0);
        acc.revenue += Number(r.total_revenue || r.grand_total || 0);
        acc.transfer += Number(r.transfer_amount || 0);
        acc.cash += Number(r.cash_amount || 0);
        acc.arPaid += Number(r.total_ar_paid || 0);
        acc.totalPaid += Number(r.total_paid || 0);
        acc.outstanding += Number(r.outstanding || 0);
        if (r.outstanding > 0) acc.outstandingCount += 1;
        return acc;
      },
      { pairs: 0, revenue: 0, transfer: 0, cash: 0, arPaid: 0, totalPaid: 0, outstanding: 0, outstandingCount: 0 }
    );
  }, [filteredRecords]);

  // Format header period label
  const periodDisplayLabel = useMemo(() => {
    if (viewPeriod === "all") return "ภาพรวมทั้งหมด (ย้อนหลังทั้งหมด)";
    if (viewPeriod === "day") return `รายวัน: ${filterDate}`;
    if (viewPeriod === "week") {
      const baseDate = new Date(filterDate);
      const diffToMonday = (baseDate.getDay() + 6) % 7;
      const mon = new Date(baseDate);
      mon.setDate(baseDate.getDate() - diffToMonday);
      const sun = new Date(mon);
      sun.setDate(mon.getDate() + 6);
      return `รายสัปดาห์: ${mon.toISOString().slice(0, 10)} ถึง ${sun.toISOString().slice(0, 10)}`;
    }
    if (viewPeriod === "month") {
      const [y, m] = filterDate.slice(0, 7).split("-");
      const monthNames = ["มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน", "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"];
      return `รายเดือน: ${monthNames[parseInt(m) - 1]} ${parseInt(y) + 543} (${filterDate.slice(0, 7)})`;
    }
    if (viewPeriod === "custom") return `ช่วงวันที่: ${customStartDate} ถึง ${customEndDate}`;
    return "";
  }, [viewPeriod, filterDate, customStartDate, customEndDate]);

  return (
    <div className="space-y-6">
      <PageHeader
        className="print:hidden"
        title="ยอดขายรายวัน"
        description="บันทึกแพ็กเกจหลัก สปากระเป๋า ซ่อมกระเป๋า หมวก บริการเสริม เงินสด/โอน และยอดค้างชำระ"
        actions={
          <>
            <Link href="/statistics">
              <Button variant="outline" size="sm" className="h-9 text-xs gap-1.5">
                <TrendingUp className="h-4 w-4" /> สถิติ
              </Button>
            </Link>
            <Link href="/reports">
              <Button variant="outline" size="sm" className="h-9 text-xs gap-1.5">
                <BarChart3 className="h-4 w-4" /> รายงาน
              </Button>
            </Link>
          </>
        }
      />
      <PosNav />

      {/* ── Period Selector & View Toolbar ── */}
      <Card className="border-border bg-card">
        <CardContent className="p-4 space-y-3">
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            {/* Period Buttons */}
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="mr-1 flex items-center gap-1 text-xs font-semibold text-muted-foreground">
                <CalendarRange className="h-3.5 w-3.5" /> ช่วงเวลา
              </span>
              {(
                [
                  ["day", "รายวัน"],
                  ["week", "สัปดาห์"],
                  ["month", "เดือน"],
                  ["all", "ทั้งหมด"],
                  ["custom", "กำหนดเอง"],
                ] as const
              ).map(([value, label]) => (
                <Button
                  key={value}
                  type="button"
                  size="sm"
                  variant={viewPeriod === value ? "default" : "outline"}
                  onClick={() => setViewPeriod(value)}
                  className={`h-8 rounded-lg px-3 text-xs font-medium ${
                    viewPeriod === value
                      ? "bg-[#14532D] text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                      : "border-border bg-background text-muted-foreground hover:bg-muted hover:text-foreground"
                  }`}
                >
                  {label}
                </Button>
              ))}
            </div>

            {/* Date Navigator for Day / Week / Month — ไม่ตัดตัวเลขปี */}
            {viewPeriod !== "all" && viewPeriod !== "custom" && (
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
                  type={viewPeriod === "month" ? "month" : "date"}
                  value={viewPeriod === "month" ? filterDate.slice(0, 7) : filterDate}
                  onChange={(e) => {
                    if (!e.target.value) return;
                    if (viewPeriod === "month") {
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
                  onClick={() => setFilterDate(new Date().toISOString().slice(0, 10))}
                  className="h-8 shrink-0 rounded-md border-border px-2.5 text-[11px] font-medium text-foreground hover:bg-muted"
                >
                  งวดปัจจุบัน
                </Button>
              </div>
            )}

            {/* Custom Date Range Picker */}
            {viewPeriod === "custom" && (
              <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-background p-1.5 text-xs">
                <span className="pl-1 font-medium text-muted-foreground">ตั้งแต่</span>
                <Input
                  type="date"
                  value={customStartDate}
                  onChange={(e) => setCustomStartDate(e.target.value)}
                  className="h-8 min-w-[9.5rem] flex-1 text-xs sm:w-36 sm:flex-none"
                />
                <span className="font-medium text-muted-foreground">ถึง</span>
                <Input
                  type="date"
                  value={customEndDate}
                  onChange={(e) => setCustomEndDate(e.target.value)}
                  className="h-8 min-w-[9.5rem] flex-1 text-xs sm:w-36 sm:flex-none"
                />
              </div>
            )}
          </div>

          {/* Active Period Label */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5 text-xs text-muted-foreground">
            <span>
              กำลังแสดง:{" "}
              <span className="font-semibold text-[#14532D] dark:text-emerald-400">
                {periodDisplayLabel}
              </span>
            </span>
            <span className="tabular-nums">พบข้อมูล {filteredRecords.length} รายการ</span>
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* ── LEFT COLUMN: Input Form (6 Cols) ── */}
        <div className="lg:col-span-6 space-y-6">
          <Card className="border-border">
            <CardHeader className="border-b border-border bg-muted/40 p-4 sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <CardTitle className="flex items-center gap-2 text-base font-semibold text-foreground">
                  <Sparkles className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
                  {editingId ? "แก้ไขบันทึกยอดขายรายวัน" : "บันทึกยอดขายงานบริการรายวัน"}
                </CardTitle>
                {editingId && (
                  <Badge variant="outline" className="bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/50 dark:text-amber-300">
                    กำลังแก้ไข #{editingId}
                  </Badge>
                )}
              </div>
              <CardDescription className="text-xs text-muted-foreground">
                กรอกจำนวนแพ็กเกจหลัก แตะเพิ่มงานสปากระเป๋า/ซ่อม/หมวก/เสริม และระบุยอดโอนหรือเงินสด
              </CardDescription>
            </CardHeader>

            <CardContent className="p-4 sm:p-5 space-y-5">
              <form onSubmit={handleSubmit} className="space-y-5">
                {/* 1. Date */}
                <div className="space-y-1.5">
                  <Label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                    <Calendar className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" /> วันที่ใช้บริการ / บันทึกยอดขาย
                  </Label>
                  <Input
                    type="date"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                    className="h-10 bg-background text-xs font-medium"
                    required
                  />
                </div>

                {/* 2. Package S/M/L/XL Counters — Craft Atelier Clean Surface */}
                <div className="space-y-3 rounded-xl border border-border bg-muted/35 p-3.5 sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Footprints className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" /> แพ็กเกจหลัก (S / M / L / XL)
                    </Label>
                    <span className="rounded-full border border-[#D5E6DA] bg-[#EEF5F0] px-2.5 py-0.5 text-xs font-semibold tabular-nums text-[#14532D] dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300">
                      รวม {totalPairs} คู่/ชิ้น · ฿{sizeGross.toLocaleString()}
                    </span>
                  </div>
                  {!SIZE_PRICES.hasOwn && (
                    <p className="rounded-lg border border-amber-200 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-800 dark:border-amber-800/50 dark:bg-amber-950/30 dark:text-amber-300">
                      กิจการนี้ยังไม่ได้ตั้งรหัสแพ็กเกจ pkg_s / pkg_m / pkg_l / pkg_xl ที่หน้างานบริการ — ยังไม่ดึงราคาจากสาขาแรก จึงคิดเป็น 0 จนกว่าจะตั้งเอง
                    </p>
                  )}

                  <div className="grid grid-cols-2 gap-2.5 pt-0.5">
                    {(
                      [
                        { key: "s", label: "Package S", count: sizeS, set: setSizeS, price: SIZE_PRICES.s },
                        { key: "m", label: "Package M", count: sizeM, set: setSizeM, price: SIZE_PRICES.m },
                        { key: "l", label: "Package L", count: sizeL, set: setSizeL, price: SIZE_PRICES.l },
                        { key: "xl", label: "Package XL", count: sizeXL, set: setSizeXL, price: SIZE_PRICES.xl },
                      ] as const
                    ).map((pkg) => {
                      const active = Number(pkg.count || 0) > 0;
                      return (
                        <div
                          key={pkg.key}
                          className={`space-y-2.5 rounded-xl border p-3 transition-colors ${
                            active
                              ? "border-[#14532D]/40 bg-card shadow-2xs dark:border-emerald-500/40"
                              : "border-border bg-card/80"
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="text-xs font-semibold text-foreground">{pkg.label}</span>
                            <span className="rounded-md bg-muted px-1.5 py-0.5 text-[10px] font-semibold tabular-nums text-muted-foreground">
                              ฿{pkg.price.toLocaleString()}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-9 w-9 shrink-0 p-0 text-sm font-semibold"
                              onClick={() => adjustSize(pkg.key, -1)}
                            >
                              −
                            </Button>
                            <Input
                              type="number"
                              inputMode="numeric"
                              min="0"
                              value={pkg.count}
                              onChange={(e) => pkg.set(Math.max(0, parseInt(e.target.value) || 0))}
                              className="h-9 bg-background text-center text-sm font-semibold tabular-nums"
                            />
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              className="h-9 w-9 shrink-0 p-0 text-sm font-semibold"
                              onClick={() => adjustSize(pkg.key, 1)}
                            >
                              +
                            </Button>
                          </div>
                          <div className="border-t border-border pt-1.5 text-right text-[11px] font-semibold tabular-nums text-[#14532D] dark:text-emerald-400">
                            = ฿{(Number(pkg.count || 0) * pkg.price).toLocaleString()}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Multi-Category Services: Bag Spa, Bag Repair, Hats, Brandname & Add-ons */}
                <div className="space-y-3 rounded-xl border border-border bg-muted/35 p-3.5 sm:p-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <Label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Zap className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400" /> สปากระเป๋า · ซ่อมกระเป๋า · หมวก · บริการเสริม
                    </Label>
                    <span className="text-xs font-semibold tabular-nums text-[#14532D] dark:text-emerald-400">
                      รวม ฿{extraServicesTotal.toLocaleString()}
                    </span>
                  </div>

                  {/* Category Filter Pills */}
                  {presetCategories.length > 1 && (
                    <div className="flex flex-wrap gap-1">
                      <button
                        type="button"
                        onClick={() => setPresetCategory("all")}
                        className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                          presetCategory === "all"
                            ? "bg-foreground text-background"
                            : "border border-border bg-card text-muted-foreground hover:text-foreground"
                        }`}
                      >
                        ทั้งหมด
                      </button>
                      {presetCategories.map((cat) => (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setPresetCategory(cat)}
                          className={`rounded-full px-2.5 py-1 text-[11px] font-medium transition-colors ${
                            presetCategory === cat
                              ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                              : "border border-border bg-card text-muted-foreground hover:text-foreground"
                          }`}
                        >
                          {categoryLabel(cat)}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Quick-tap preset buttons */}
                  <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                    {visiblePresets.map((preset) => (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => addPresetOption(preset)}
                        className="flex items-center justify-between gap-2 rounded-lg border border-border bg-card px-3 py-2 text-left text-xs font-medium text-foreground transition-colors hover:border-[#14532D]/40 hover:bg-[#EEF5F0]/50 active:scale-[0.99] dark:hover:bg-emerald-950/30"
                      >
                        <span className="truncate">{preset.name}</span>
                        <span className="shrink-0 font-semibold tabular-nums text-[#14532D] dark:text-emerald-400 text-[11px]">
                          {preset.tag}
                        </span>
                      </button>
                    ))}
                  </div>

                  {/* Custom Extra Input */}
                  <div className="flex flex-wrap items-center gap-2 pt-1 sm:flex-nowrap">
                    <Input
                      type="text"
                      placeholder="พิมพ์รายการอื่น (เช่น ซ่อมซิปกระเป๋า, สปาเข็มขัด)..."
                      value={customExtraName}
                      onChange={(e) => setCustomExtraName(e.target.value)}
                      className="h-9 flex-1 bg-card text-xs"
                    />
                    <div className="flex w-full gap-2 sm:w-auto">
                      <Input
                        type="number"
                        inputMode="decimal"
                        placeholder="ราคา (฿)"
                        value={customExtraPrice}
                        onChange={(e) => setCustomExtraPrice(e.target.value ? Number(e.target.value) : "")}
                        className="h-9 flex-1 bg-card text-xs tabular-nums sm:w-24 sm:flex-none"
                      />
                      <Button
                        type="button"
                        size="sm"
                        onClick={addCustomExtra}
                        className="h-9 shrink-0 gap-1 bg-[#14532D] px-3 text-xs text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                      >
                        <Plus className="h-3.5 w-3.5" /> เพิ่ม
                      </Button>
                    </div>
                  </div>

                  {/* Added Extra Lines Table */}
                  {extraLines.length > 0 && (
                    <div className="mt-2 overflow-x-auto rounded-lg border border-border bg-card">
                      <table className="w-full min-w-[300px] text-xs">
                        <thead className="bg-amber-100/60 text-amber-900 font-semibold border-b border-amber-200">
                          <tr>
                            <th className="px-2.5 py-1.5 text-left">รายการบริการเสริม</th>
                            <th className="px-2 py-1.5 text-center w-24">จำนวน</th>
                            <th className="px-2.5 py-1.5 text-right w-24">รวม (฿)</th>
                            <th className="px-2 py-1.5 w-8"></th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-amber-100">
                          {extraLines.map((line) => (
                            <tr key={line.id} className="hover:bg-amber-50/50">
                              <td className="px-2.5 py-1.5 font-medium text-slate-800">{line.name}</td>
                              <td className="px-2 py-1.5 text-center">
                                <div className="inline-flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => updateExtraQty(line.id, -1)}
                                    className="h-5 w-5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold"
                                  >
                                    -
                                  </button>
                                  <span className="font-mono font-bold w-5 text-center">{line.qty}</span>
                                  <button
                                    type="button"
                                    onClick={() => updateExtraQty(line.id, 1)}
                                    className="h-5 w-5 rounded bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center font-bold"
                                  >
                                    +
                                  </button>
                                </div>
                              </td>
                              <td className="px-2.5 py-1.5 text-right font-bold text-amber-900">
                                {(line.price * line.qty).toLocaleString()} ฿
                              </td>
                              <td className="px-1.5 py-1.5 text-center">
                                <button
                                  type="button"
                                  onClick={() => removeExtraLine(line.id)}
                                  className="text-rose-500 hover:text-rose-700 p-1"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* 4. Financial Breakdown & Payment Split (Transfer & Cash) */}
                <div className="space-y-3.5 rounded-xl border border-border bg-muted/35 p-4">
                  <div className="flex items-center justify-between border-b border-border pb-2">
                    <Label className="flex items-center gap-1.5 text-xs font-semibold text-foreground">
                      <Wallet className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" /> สรุปยอดเงินและวิธีชำระ
                    </Label>
                  </div>

                  {/* Summary Totals Bar */}
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg border border-border bg-card p-2.5">
                      <div className="text-[11px] font-medium text-muted-foreground">ยอดก่อนลด</div>
                      <div className="mt-0.5 text-xs font-semibold tabular-nums text-foreground sm:text-sm">
                        ฿{grossTotal.toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-lg border border-border bg-card p-2.5">
                      <div className="text-[11px] font-medium text-amber-700 dark:text-amber-400">ส่วนลด</div>
                      <div className="mt-0.5 text-xs font-semibold tabular-nums text-amber-700 dark:text-amber-400 sm:text-sm">
                        −฿{(Number(discount || 0)).toLocaleString()}
                      </div>
                    </div>
                    <div className="rounded-lg bg-[#14532D] p-2.5 text-white dark:bg-emerald-600">
                      <div className="text-[11px] font-medium text-white/80">ยอดสุทธิ</div>
                      <div className="mt-0.5 text-xs font-bold tabular-nums text-white sm:text-sm">
                        ฿{netTotal.toLocaleString()}
                      </div>
                    </div>
                  </div>

                  {/* Discount Input */}
                  <div className="space-y-1">
                    <Label className="text-xs font-medium text-muted-foreground">ส่วนลดรวม (บาท)</Label>
                    <Input
                      type="number"
                      inputMode="decimal"
                      min="0"
                      step="any"
                      value={discount || ""}
                      placeholder="0.00"
                      onChange={(e) => setDiscount(parseFloat(e.target.value) || 0)}
                      className="h-9 bg-card text-xs tabular-nums"
                    />
                  </div>

                  {/* Transfer & Cash Inputs */}
                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div className="space-y-1.5">
                      <Label className="flex items-center gap-1 text-xs font-semibold text-sky-800 dark:text-sky-300">
                        <Smartphone className="h-3.5 w-3.5" /> ยอดเงินโอน (บาท)
                      </Label>
                      <Input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={transferAmount || ""}
                        placeholder="0.00"
                        onChange={(e) => {
                          setTransferAmount(parseFloat(e.target.value) || 0);
                          setPaymentStatusManual(null);
                        }}
                        className="h-10 bg-card text-sm font-semibold tabular-nums"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <Label className="flex items-center gap-1 text-xs font-semibold text-[#14532D] dark:text-emerald-300">
                        <Wallet className="h-3.5 w-3.5" /> ยอดเงินสด (บาท)
                      </Label>
                      <Input
                        type="number"
                        inputMode="decimal"
                        min="0"
                        step="any"
                        value={cashAmount || ""}
                        placeholder="0.00"
                        onChange={(e) => {
                          setCashAmount(parseFloat(e.target.value) || 0);
                          setPaymentStatusManual(null);
                        }}
                        className="h-10 bg-card text-sm font-semibold tabular-nums"
                      />
                    </div>
                  </div>

                  {/* Quick Fill Buttons */}
                  <div className="flex flex-wrap items-center gap-1.5 pt-1">
                    <span className="mr-1 text-[11px] font-medium text-muted-foreground">กรอกด่วน:</span>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={autoFillTransferAll}
                      className="h-8 rounded-lg px-2.5 text-xs"
                    >
                      โอนทั้งหมด (฿{netTotal.toLocaleString()})
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={autoFillCashAll}
                      className="h-8 rounded-lg px-2.5 text-xs"
                    >
                      เงินสดทั้งหมด
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={autoFillHalfSplit}
                      className="h-8 rounded-lg px-2.5 text-xs"
                    >
                      แบ่ง 50/50
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={autoFillPendingAll}
                      className="h-8 rounded-lg border-rose-200 bg-rose-50/70 px-2.5 text-xs text-rose-700 hover:bg-rose-100 dark:border-rose-800 dark:bg-rose-950/30 dark:text-rose-300"
                    >
                      ค้างชำระ
                    </Button>
                  </div>

                  {/* Actual Received & Outstanding Card */}
                  <div className="space-y-2 rounded-xl border border-border bg-card p-3.5">
                    <div className="flex items-center justify-between text-xs">
                      <span className="flex items-center gap-1.5 font-medium text-muted-foreground">
                        <CheckCircle2 className="h-4 w-4 text-[#14532D] dark:text-emerald-400" /> ยอดที่ได้รับจริง
                      </span>
                      <span className="text-sm font-bold tabular-nums text-foreground">
                        ฿{actualReceived.toLocaleString()}
                      </span>
                    </div>

                    {outstandingAmount > 0 ? (
                      <div className="flex items-center justify-between border-t border-border pt-2 text-xs text-rose-700 dark:text-rose-400">
                        <span className="flex items-center gap-1.5 font-semibold">
                          <AlertCircle className="h-4 w-4" /> ยอดค้างชำระ
                        </span>
                        <span className="text-sm font-bold tabular-nums">
                          ฿{outstandingAmount.toLocaleString()}
                        </span>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5 border-t border-border pt-1.5 text-[11px] font-medium text-[#14532D] dark:text-emerald-400">
                        <CheckCircle2 className="h-3.5 w-3.5" /> รับชำระครบถ้วน ไม่มียอดค้างชำระ
                      </div>
                    )}
                  </div>

                  {/* Payment Status Selector (Strictly 2 States: ชำระครบ vs ค้างชำระ) */}
                  <div className="space-y-1.5 pt-1">
                    <Label className="text-xs font-semibold text-foreground">สถานะการชำระเงิน</Label>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => setPaymentStatusManual("ชำระครบ")}
                        className={`h-10 rounded-lg border px-3 text-xs font-semibold text-center transition-colors ${
                          currentPaymentStatus === "ชำระครบ"
                            ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                            : "border-border bg-card text-muted-foreground hover:bg-muted"
                        }`}
                      >
                        ชำระครบ
                      </button>
                      <button
                        type="button"
                        onClick={() => setPaymentStatusManual("ค้างชำระ")}
                        className={`h-10 rounded-lg border px-3 text-xs font-semibold text-center transition-colors ${
                          currentPaymentStatus === "ค้างชำระ"
                            ? "border-rose-600 bg-rose-600 text-white"
                            : "border-border bg-card text-muted-foreground hover:bg-muted"
                        }`}
                      >
                        ค้างชำระ
                      </button>
                    </div>
                  </div>
                </div>

                {/* Form Action Buttons */}
                <div className="flex items-center gap-3 pt-1">
                  {editingId && (
                    <Button
                      type="button"
                      variant="outline"
                      onClick={handleReset}
                      className="h-11 text-xs font-semibold"
                    >
                      <RotateCcw className="mr-1 h-3.5 w-3.5" /> ยกเลิกแก้ไข
                    </Button>
                  )}
                  <Button
                    type="submit"
                    disabled={isPending}
                    className="h-11 flex-1 gap-2 rounded-xl bg-[#14532D] text-sm font-semibold text-white shadow-xs hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610] dark:hover:bg-emerald-400"
                  >
                    {isPending ? (
                      "กำลังบันทึกข้อมูล..."
                    ) : (
                      <>
                        <CheckCircle2 className="h-4 w-4" />
                        {editingId ? "บันทึกการแก้ไขยอดขาย" : "บันทึกยอดขายประจำวัน"}
                      </>
                    )}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>

        {/* ── RIGHT COLUMN: Historical Log, AR & View Analytics (6 Cols) ── */}
        <div className="lg:col-span-6 space-y-5">
          {records.some(record => record.legacy_unallocated > 0) && (
            <p role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200">
              มีเงินรับเก่าที่ยังจับคู่ยอดขายไม่ได้ ระบบจะกันรับเพิ่มในวันที่เกี่ยวข้องไว้ก่อน กรุณาส่งชุดสำนักงานบัญชีจากหน้ารายงานเพื่อตรวจหลักฐาน
            </p>
          )}
          <Card className="border-border">
            <CardHeader className="space-y-3 border-b border-border bg-muted/40 p-4">
              <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
                <div>
                  <CardTitle className="flex items-center gap-1.5 text-sm font-semibold text-foreground">
                    <BarChart3 className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
                    สรุปยอดขาย ({filteredRecords.length} รายการ)
                  </CardTitle>
                  <CardDescription className="mt-0.5 text-xs tabular-nums text-muted-foreground">
                    แพ็กเกจ {viewStats.pairs} · ยอดรวม ฿{viewStats.revenue.toLocaleString()} · ค้าง ฿{viewStats.outstanding.toLocaleString()}
                  </CardDescription>
                </div>

                <div className="relative w-full sm:w-48">
                  <Search className="pointer-events-none absolute left-2.5 top-2.5 h-3.5 w-3.5 text-muted-foreground" />
                  <Input
                    type="text"
                    placeholder="ค้นหาวันที่ / บริการ..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                    className="h-9 bg-card pl-8 text-xs"
                  />
                </div>
              </div>

              {/* Filter Tabs */}
              <div className="flex flex-wrap items-center gap-1.5 border-t border-border pt-2.5">
                <button
                  type="button"
                  onClick={() => setStatusTab("all")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    statusTab === "all"
                      ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                      : "border border-border bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  ทั้งหมด ({filteredRecords.length})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusTab("outstanding")}
                  className={`flex items-center gap-1 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    statusTab === "outstanding"
                      ? "bg-rose-600 text-white"
                      : "border border-rose-200 bg-card text-rose-700 hover:bg-rose-50 dark:border-rose-900 dark:text-rose-300"
                  }`}
                >
                  <Clock className="h-3.5 w-3.5" /> ค้างชำระ ({viewStats.outstandingCount})
                </button>
                <button
                  type="button"
                  onClick={() => setStatusTab("completed")}
                  className={`rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors ${
                    statusTab === "completed"
                      ? "bg-foreground text-background"
                      : "border border-border bg-card text-muted-foreground hover:text-foreground"
                  }`}
                >
                  ชำระครบแล้ว
                </button>
              </div>
            </CardHeader>

            <CardContent className="space-y-4 p-4">
              {/* Stat Summary Cards for Current View */}
              <div className="grid grid-cols-2 gap-2 text-xs sm:grid-cols-4">
                <div className="rounded-xl border border-border bg-background p-2.5">
                  <div className="text-[11px] font-medium text-muted-foreground">เงินโอน</div>
                  <div className="mt-0.5 text-sm font-semibold tabular-nums text-sky-700 dark:text-sky-400">
                    ฿{viewStats.transfer.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-background p-2.5">
                  <div className="text-[11px] font-medium text-muted-foreground">เงินสด</div>
                  <div className="mt-0.5 text-sm font-semibold tabular-nums text-[#14532D] dark:text-emerald-400">
                    ฿{viewStats.cash.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-background p-2.5">
                  <div className="text-[11px] font-medium text-muted-foreground">รับชำระจริง</div>
                  <div className="mt-0.5 text-sm font-semibold tabular-nums text-foreground">
                    ฿{viewStats.totalPaid.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl border border-border bg-background p-2.5">
                  <div className="text-[11px] font-medium text-muted-foreground">ค้างชำระ</div>
                  <div className={`mt-0.5 text-sm font-semibold tabular-nums ${viewStats.outstanding > 0 ? "text-rose-600 dark:text-rose-400" : "text-foreground"}`}>
                    ฿{viewStats.outstanding.toLocaleString()}
                  </div>
                </div>
              </div>

              {/* Mobile Card View (< sm) */}
              <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card sm:hidden">
                {filteredRecords.map((record) => {
                  const recPairs =
                    (record.size_s || 0) +
                    (record.size_m || 0) +
                    (record.size_l || 0) +
                    (record.size_xl || 0);
                  const hasPayments = (record.payments || []).length > 0;
                  const isExpanded = expandedRecordId === record.id;
                  const isPendingRow = record.outstanding > 0 || record.payment_status === "ค้างชำระ";

                  return (
                    <div
                      key={record.id}
                      className={`space-y-2.5 p-3.5 ${isPendingRow ? "bg-rose-50/30 dark:bg-rose-950/15" : ""}`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-sm font-semibold tabular-nums text-foreground">{record.date}</span>
                            {hasPayments && (
                              <button
                                type="button"
                                onClick={() => setExpandedRecordId(isExpanded ? null : record.id)}
                                className="rounded p-1 text-muted-foreground hover:text-foreground"
                                title="ดูประวัติรับชำระเพิ่ม"
                              >
                                {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                              </button>
                            )}
                          </div>
                          <div className="text-xs text-muted-foreground tabular-nums">
                            แพ็กเกจ {recPairs} (S:{record.size_s || 0} M:{record.size_m || 0} L:{record.size_l || 0} XL:{record.size_xl || 0})
                          </div>
                        </div>
                        <div className="shrink-0 text-right">
                          <div className="text-sm font-semibold tabular-nums text-foreground">
                            ฿{record.total_paid.toLocaleString()}
                          </div>
                          {record.outstanding > 0 ? (
                            <Badge variant="outline" className="mt-0.5 border-rose-300 bg-rose-50 text-[11px] font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                              ค้าง ฿{record.outstanding.toLocaleString()}
                            </Badge>
                          ) : (
                            <Badge variant="outline" className="mt-0.5 border-[#D5E6DA] bg-[#EEF5F0] text-[11px] text-[#14532D] dark:border-emerald-800/50 dark:bg-emerald-950/50 dark:text-emerald-300">
                              ชำระครบ
                            </Badge>
                          )}
                        </div>
                      </div>

                      {record.extra_items && (
                        <div className="rounded-lg bg-muted/50 px-2.5 py-1.5 text-xs text-foreground/90">
                          {record.extra_items}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground tabular-nums">
                        <span>
                          โอน ฿{Number(record.transfer_amount || 0).toLocaleString()} · สด ฿{Number(record.cash_amount || 0).toLocaleString()}
                          {record.total_ar_paid > 0 ? ` · รับเพิ่ม +฿${record.total_ar_paid.toLocaleString()}` : ""}
                        </span>
                        <div className="flex items-center gap-1">
                          {record.outstanding > 0 && (
                            <Button
                              type="button"
                              size="sm"
                              onClick={() => openCollectModal(record)}
                              className="h-8 gap-1 bg-[#14532D] px-2.5 text-xs text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                            >
                              <DollarSign className="h-3.5 w-3.5" /> รับชำระ
                            </Button>
                          )}
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            onClick={() => handleEdit(record)}
                            className="h-8 w-8 p-0"
                            title="แก้ไข"
                          >
                            <Edit2 className="h-3.5 w-3.5" />
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            onClick={() => handleDelete(record.id)}
                            className="h-8 w-8 p-0 text-muted-foreground hover:text-rose-600"
                            title="ลบ"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </div>
                      </div>

                      {isExpanded && hasPayments && (
                        <div className="space-y-1 rounded-lg border border-border bg-background p-2.5 text-xs">
                          <div className="font-semibold text-foreground">ประวัติรับชำระภายหลัง</div>
                          {record.payments.map((p) => (
                            <div key={p.id} className="flex items-center justify-between border-t border-border pt-1">
                              <span className="tabular-nums text-muted-foreground">
                                {p.received_date}: <strong className="text-foreground">฿{Number(p.amount).toLocaleString()}</strong> ({p.pay_method})
                              </span>
                              <button
                                type="button"
                                onClick={() => handleDeleteArPayment(p.id, record.date, Number(p.amount))}
                                className="p-1 text-rose-600 hover:text-rose-700"
                                title="ลบรายการรับเงินนี้"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
                {filteredRecords.length === 0 && (
                  <div className="px-4 py-10 text-center text-xs text-muted-foreground">
                    ไม่พบรายการยอดขายในช่วงเวลาที่เลือก
                  </div>
                )}
              </div>

              {/* Desktop Records Table (>= sm) */}
              <div className="hidden overflow-hidden rounded-xl border border-border bg-card sm:block">
                <div className="max-h-[580px] overflow-auto">
                  <table className="w-full text-xs">
                    <thead className="sticky top-0 z-10 border-b border-border bg-muted/80 backdrop-blur-xs font-semibold text-muted-foreground">
                      <tr>
                        <th className="px-3 py-2.5 text-left">วันที่ / รายการ</th>
                        <th className="px-2 py-2.5 text-center">แพ็กเกจ</th>
                        <th className="px-2.5 py-2.5 text-right">ยอดรับ</th>
                        <th className="px-2.5 py-2.5 text-center">สถานะ</th>
                        <th className="px-2 py-2.5 text-center">จัดการ</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {filteredRecords.map((record) => {
                        const recPairs =
                          (record.size_s || 0) +
                          (record.size_m || 0) +
                          (record.size_l || 0) +
                          (record.size_xl || 0);

                        const hasPayments = (record.payments || []).length > 0;
                        const isExpanded = expandedRecordId === record.id;
                        const isPendingRow = record.outstanding > 0 || record.payment_status === "ค้างชำระ";

                        return (
                          <tr
                            key={record.id}
                            className={`transition-colors ${
                              isPendingRow ? "bg-rose-50/30 hover:bg-rose-50/60 dark:bg-rose-950/15" : "hover:bg-muted/40"
                            }`}
                          >
                            <td className="px-3 py-2.5 font-semibold text-foreground whitespace-nowrap">
                              <div className="flex items-center gap-1.5 tabular-nums">
                                <span>{record.date}</span>
                                {hasPayments && (
                                  <button
                                    type="button"
                                    onClick={() => setExpandedRecordId(isExpanded ? null : record.id)}
                                    className="rounded p-0.5 text-muted-foreground hover:text-foreground"
                                    title="ดูประวัติการรับชำระเงิน"
                                  >
                                    {isExpanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                                  </button>
                                )}
                              </div>
                              {record.extra_items && (
                                <div className="max-w-[160px] truncate text-[11px] font-normal text-muted-foreground" title={record.extra_items}>
                                  + {record.extra_items}
                                </div>
                              )}
                              {isExpanded && hasPayments && (
                                <div className="mt-2 space-y-1 rounded-lg border border-border bg-background p-2 text-[11px] font-normal text-muted-foreground">
                                  <div className="font-semibold text-foreground">ประวัติรับชำระภายหลัง:</div>
                                  {record.payments.map((p) => (
                                    <div key={p.id} className="flex items-center justify-between border-t border-border pt-1">
                                      <span className="tabular-nums">
                                        {p.received_date}: <strong className="text-foreground">฿{Number(p.amount).toLocaleString()}</strong> ({p.pay_method})
                                      </span>
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteArPayment(p.id, record.date, Number(p.amount))}
                                        className="text-rose-600 hover:text-rose-700"
                                        title="ลบรายการรับเงินนี้"
                                      >
                                        <Trash2 className="h-3 w-3" />
                                      </button>
                                    </div>
                                  ))}
                                </div>
                              )}
                            </td>

                            <td className="px-2 py-2.5 text-center tabular-nums">
                              <div className="font-semibold text-foreground">{recPairs} คู่/ชิ้น</div>
                              <div className="text-[11px] text-muted-foreground">
                                S:{record.size_s || 0} M:{record.size_m || 0} L:{record.size_l || 0} XL:{record.size_xl || 0}
                              </div>
                            </td>

                            <td className="px-2.5 py-2.5 text-right tabular-nums whitespace-nowrap">
                              <div className="font-semibold text-foreground">฿{record.total_paid.toLocaleString()}</div>
                              <div className="text-[11px] text-sky-700 dark:text-sky-400">
                                โอน ฿{Number(record.transfer_amount || 0).toLocaleString()}
                              </div>
                              <div className="text-[11px] text-[#14532D] dark:text-emerald-400">
                                สด ฿{Number(record.cash_amount || 0).toLocaleString()}
                              </div>
                              {record.total_ar_paid > 0 && (
                                <div className="text-[11px] font-medium text-muted-foreground">
                                  รับเพิ่ม +฿{record.total_ar_paid.toLocaleString()}
                                </div>
                              )}
                            </td>

                            <td className="px-2.5 py-2.5 text-center whitespace-nowrap">
                              {record.outstanding > 0 ? (
                                <div className="space-y-1">
                                  <Badge variant="outline" className="border-rose-300 bg-rose-50 text-[11px] font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/50 dark:text-rose-300">
                                    ค้าง ฿{record.outstanding.toLocaleString()}
                                  </Badge>
                                  <div>
                                    <Button
                                      type="button"
                                      size="sm"
                                      onClick={() => openCollectModal(record)}
                                      className="h-7 gap-1 bg-[#14532D] px-2 text-[11px] font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                                    >
                                      <DollarSign className="h-3 w-3" /> รับชำระ
                                    </Button>
                                  </div>
                                </div>
                              ) : (
                                <Badge variant="outline" className="border-[#D5E6DA] bg-[#EEF5F0] text-[11px] text-[#14532D] dark:border-emerald-800/50 dark:bg-emerald-950/50 dark:text-emerald-300">
                                  ชำระครบ
                                </Badge>
                              )}
                            </td>

                            <td className="px-2 py-2.5 text-center whitespace-nowrap">
                              <div className="flex items-center justify-center gap-1">
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleEdit(record)}
                                  className="h-8 w-8 p-0 text-muted-foreground hover:text-foreground"
                                >
                                  <Edit2 className="h-3.5 w-3.5" />
                                </Button>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  onClick={() => handleDelete(record.id)}
                                  className="h-8 w-8 p-0 text-muted-foreground hover:text-rose-600"
                                >
                                  <Trash2 className="h-3.5 w-3.5" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}

                      {filteredRecords.length === 0 && (
                        <tr>
                          <td colSpan={5} className="px-4 py-10 text-center text-muted-foreground">
                            ไม่พบรายการยอดขายในช่วงเวลาที่เลือก
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* ── AR Collect Payment Modal ── */}
      {collectTarget && (
        <ModalBackdrop
          onClose={() => closeCollectModal()}
          dismissOnBackdrop={false}
          className="bg-black/50 backdrop-blur-xs"
        >
          <div className="my-auto w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl space-y-4 animate-in fade-in zoom-in-95 duration-150">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div className="flex items-center gap-2">
                <div className="h-8 w-8 rounded-full bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <DollarSign className="h-4 w-4" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900">บันทึกรับชำระยอดค้าง (AR)</h3>
                  <p className="text-xs text-slate-500">บิลวันที่ {collectTarget.date}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closeCollectModal}
                className="rounded-full p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="rounded-xl bg-slate-50 p-3.5 border border-slate-200 space-y-1.5 text-xs">
              <div className="flex justify-between text-slate-600">
                <span>ยอดสุทธิของบิล:</span>
                <span className="font-bold">{collectTarget.total_revenue.toLocaleString()} บาท</span>
              </div>
              <div className="flex justify-between text-slate-600">
                <span>ชำระไปแล้วก่อนหน้า:</span>
                <span className="font-bold text-emerald-700">{collectTarget.total_paid.toLocaleString()} บาท</span>
              </div>
              <div className="flex justify-between border-t border-slate-200 pt-1.5 text-rose-900 font-bold">
                <span>ยอดคงค้างชำระ:</span>
                <span className="font-black text-rose-600 font-mono text-sm">
                  {collectTarget.outstanding.toLocaleString()} บาท
                </span>
              </div>
            </div>

            <form onSubmit={handleCollectSubmit} className="space-y-3.5">
              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-700">วันที่รับเงิน</Label>
                <Input
                  type="date"
                  value={collectDate}
                  onChange={(e) => setCollectDate(e.target.value)}
                  className="h-9 text-xs"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-700">จำนวนเงินที่รับชำระ (บาท)</Label>
                <Input
                  type="number"
                  min="0.01"
                  step="0.01"
                  max={collectTarget.outstanding || undefined}
                  value={collectAmount || ""}
                  onChange={(e) => setCollectAmount(parseFloat(e.target.value) || 0)}
                  className="h-9 text-xs font-mono font-bold text-emerald-800"
                  required
                />
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-bold text-slate-700">ช่องทางการรับเงิน</Label>
                <select
                  value={collectMethod}
                  onChange={(e) => setCollectMethod(e.target.value as CollectMethod)}
                  className="w-full h-9 rounded-md border border-slate-300 bg-white px-3 text-xs font-medium focus:border-teal-600 focus:outline-none"
                >
                  <option value="โอน">โอนเงินเข้าบัญชี (Transfer)</option>
                  <option value="เงินสด">เงินสด (Cash)</option>
                  <option value="อื่นๆ">อื่นๆ</option>
                </select>
              </div>

              <div className="space-y-1">
                <Label className="text-xs font-semibold text-slate-700">หมายเหตุ / อ้างอิงสลิป</Label>
                <Input
                  type="text"
                  placeholder="เช่น โอนผ่าน PromptPay ธ.กสิกรไทย"
                  value={collectNotes}
                  onChange={(e) => setCollectNotes(e.target.value)}
                  className="h-9 text-xs"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={closeCollectModal}
                  className="text-xs h-9"
                >
                  ยกเลิก
                </Button>
                <Button
                  type="submit"
                  disabled={isPending}
                  size="sm"
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-9 px-4 gap-1.5"
                >
                  {isPending ? "กำลังบันทึก..." : <><Check className="h-4 w-4" /> ยืนยันรับชำระเงิน</>}
                </Button>
              </div>
            </form>
          </div>
        </ModalBackdrop>
      )}
    </div>
  );
}
