"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { updateOrderDueDate, updateOrderStatus } from "@/app/actions/pos";
import type { ShopProfile } from "@/app/actions/shop-settings";
import { PageHeader } from "@/components/page-header";
import { PosNav } from "@/components/pos-nav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { ModalBackdrop } from "@/components/modal-shell";
import { OrderPhotosModal } from "@/components/order-photos-modal";
import {
  PosReceiptPrintModal,
  type PrintFormat,
  type PrintableOrderServiceLine,
} from "@/components/pos-receipt-print";
import {
  addDaysYmd,
  compareOrdersByPriority,
  formatThaiFullDate,
  formatThaiShortDate,
  orderUrgency,
} from "@/lib/order-urgency";
import { parseItemModel } from "@/lib/service-categories";
import { errorMessage } from "@/lib/errors";
import { toast } from "sonner";
import {
  Calendar,
  Camera,
  Check,
  CheckCircle2,
  ClipboardList,
  Copy,
  ExternalLink,
  PackageCheck,
  Phone,
  Plus,
  Printer,
  Search,
  Share2,
  X,
} from "lucide-react";

export type QueueOrderItem = {
  id: string;
  order_no: string;
  public_token: string | null;
  customer_name: string;
  customer_phone: string;
  shoe_brand: string | null;
  shoe_model: string | null;
  shoe_color: string | null;
  shoe_size: string | null;
  status: "received" | "in_progress" | "ready" | "delivered" | "cancelled";
  payment_method: "cash" | "transfer" | "credit" | "unpaid";
  gross_amount: number;
  discount_amount: number;
  net_amount: number;
  received_at: string;
  due_date: string | null;
  notes: string | null;
  before_photos: string[];
  after_photos: string[];
  services: PrintableOrderServiceLine[];
};

const STATUS_LABEL: Record<QueueOrderItem["status"], string> = {
  received: "รับงานแล้ว",
  in_progress: "กำลังดำเนินการ",
  ready: "พร้อมส่งมอบ",
  delivered: "ส่งมอบแล้ว",
  cancelled: "ยกเลิก",
};

const STATUS_BADGE: Record<QueueOrderItem["status"], string> = {
  received: "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/60 dark:bg-sky-950/40 dark:text-sky-300",
  in_progress: "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-800/60 dark:bg-amber-950/40 dark:text-amber-300",
  ready: "border-[#D5E6DA] bg-[#EEF5F0] text-[#14532D] dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300",
  delivered: "border-border bg-muted text-muted-foreground",
  cancelled: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300",
};

const PAYMENT_LABEL: Record<QueueOrderItem["payment_method"], string> = {
  cash: "เงินสด",
  transfer: "โอนเงิน",
  credit: "บัตรเครดิต",
  unpaid: "จ่ายตอนรับ",
};

type StatusTab = "active" | "received" | "in_progress" | "ready" | "delivered" | "all";
type UrgencyFilter = "all" | "red" | "yellow" | "green" | "ready";

export function QueueClient({
  initialOrders,
  shopProfile,
  todayYmd,
  canEdit,
}: {
  initialOrders: QueueOrderItem[];
  shopProfile: ShopProfile;
  todayYmd: string;
  canEdit: boolean;
}) {
  const [orders, setOrders] = useState<QueueOrderItem[]>(initialOrders);
  const [statusTab, setStatusTab] = useState<StatusTab>("active");
  const [urgencyFilter, setUrgencyFilter] = useState<UrgencyFilter>("all");
  const [search, setSearch] = useState("");
  const [isPending, startTransition] = useTransition();

  // Modals
  const [photoModal, setPhotoModal] = useState<{
    orderId: string;
    stage: "before" | "after";
  } | null>(null);
  const [printModal, setPrintModal] = useState<{
    order: QueueOrderItem;
    format: PrintFormat;
  } | null>(null);
  const [dueEditOrder, setDueEditOrder] = useState<QueueOrderItem | null>(null);
  const [dueEditValue, setDueEditValue] = useState<string>("");
  const [shareOrder, setShareOrder] = useState<QueueOrderItem | null>(null);
  const [shareQr, setShareQr] = useState<{ token: string; url: string } | null>(null);
  const [copiedMode, setCopiedMode] = useState<"link" | "msg" | null>(null);

  useEffect(() => {
    const token = shareOrder?.public_token;
    if (!token || typeof window === "undefined") return;
    let active = true;
    const url = `${window.location.origin}/track/${token}`;
    QRCode.toDataURL(url, {
      width: 220,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#1C1B18", light: "#FFFFFF" },
    })
      .then((dataUrl) => {
        if (active) setShareQr({ token, url: dataUrl });
      })
      .catch(() => {
        if (active) setShareQr(null);
      });
    return () => {
      active = false;
    };
  }, [shareOrder?.public_token]);

  const shareQrUrl = shareQr && shareOrder?.public_token === shareQr.token ? shareQr.url : null;

  // Urgency counts across unfinished work + ready count
  const counts = useMemo(() => {
    let red = 0;
    let yellow = 0;
    let green = 0;
    let ready = 0;
    let activeTotal = 0;
    for (const o of orders) {
      if (o.status === "received" || o.status === "in_progress") {
        activeTotal += 1;
        const u = orderUrgency(o.due_date, o.status, todayYmd);
        if (u.tier === "red") red += 1;
        else if (u.tier === "yellow") yellow += 1;
        else if (u.tier === "green") green += 1;
      } else if (o.status === "ready") {
        ready += 1;
        activeTotal += 1;
      }
    }
    return { red, yellow, green, ready, activeTotal };
  }, [orders, todayYmd]);

  const visibleOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = orders.filter((o) => {
      if (urgencyFilter === "ready") {
        if (o.status !== "ready") return false;
      } else if (urgencyFilter !== "all") {
        if (o.status !== "received" && o.status !== "in_progress") return false;
        const u = orderUrgency(o.due_date, o.status, todayYmd);
        if (u.tier !== urgencyFilter) return false;
      } else {
        if (statusTab === "active") {
          if (o.status !== "received" && o.status !== "in_progress") return false;
        } else if (statusTab !== "all" && o.status !== statusTab) {
          return false;
        }
      }

      if (!q) return true;
      return (
        o.order_no.toLowerCase().includes(q) ||
        o.customer_name.toLowerCase().includes(q) ||
        o.customer_phone.toLowerCase().includes(q) ||
        (o.shoe_brand && o.shoe_brand.toLowerCase().includes(q)) ||
        (o.shoe_model && o.shoe_model.toLowerCase().includes(q)) ||
        o.services.some((s) => s.name.toLowerCase().includes(q))
      );
    });

    return [...list].sort((a, b) => compareOrdersByPriority(a, b, todayYmd));
  }, [orders, statusTab, urgencyFilter, search, todayYmd]);

  const activePhotoOrder = photoModal
    ? orders.find((o) => o.id === photoModal.orderId) ?? null
    : null;

  function handleStatusChange(
    orderId: string,
    nextStatus: "received" | "in_progress" | "ready" | "delivered"
  ) {
    startTransition(async () => {
      try {
        await updateOrderStatus(orderId, nextStatus);
        setOrders((prev) =>
          prev.map((o) => (o.id === orderId ? { ...o, status: nextStatus } : o))
        );
        toast.success(`อัปเดตสถานะเป็น «${STATUS_LABEL[nextStatus]}» แล้ว`);
      } catch (err) {
        toast.error(errorMessage(err, "อัปเดตสถานะไม่สำเร็จ"));
      }
    });
  }

  function handleSaveDueDate(orderId: string, nextDate: string | null) {
    startTransition(async () => {
      const res = await updateOrderDueDate(orderId, nextDate);
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      setOrders((prev) =>
        prev.map((o) => (o.id === orderId ? { ...o, due_date: res.dueDate } : o))
      );
      setDueEditOrder(null);
      toast.success(
        res.dueDate
          ? `อัปเดตวันนัดรับเป็น ${formatThaiFullDate(res.dueDate)} แล้ว`
          : "ล้างวันนัดรับแล้ว"
      );
    });
  }

  async function copyTracking(order: QueueOrderItem, mode: "link" | "msg") {
    if (!order.public_token || typeof window === "undefined") return;
    const url = `${window.location.origin}/track/${order.public_token}`;
    const dueLine = order.due_date ? `\nกำหนดรับโดยประมาณ: ${formatThaiFullDate(order.due_date)}` : "";
    const textToCopy =
      mode === "link"
        ? url
        : `ใบรับงานเลขที่ ${order.order_no} (${order.customer_name})${dueLine}\nตรวจสอบสถานะงานและภาพก่อน-หลังได้ที่ลิงก์นี้ครับ:\n${url}`;
    try {
      await navigator.clipboard.writeText(textToCopy);
      setCopiedMode(mode);
      toast.success(mode === "link" ? "คัดลอกลิงก์ติดตามแล้ว" : "คัดลอกข้อความส่งลูกค้าแล้ว");
      setTimeout(() => setCopiedMode(null), 2000);
    } catch {
      toast.error("ไม่สามารถคัดลอกได้ กรุณาคัดลอกด้วยตนเอง");
    }
  }

  return (
    <div className="space-y-4">
      <PageHeader
        title="คิวงานตามวันนัดรับ"
        description="เรียงงานด่วนขึ้นด้านบนอัตโนมัติ (แดง ≤ 1 วัน · เหลือง 2 วัน · เขียว ≥ 3 วัน) — แตะอัปรูปก่อน-หลังและพิมพ์ใบเสร็จได้ทันที"
        actions={
          <Link href="/pos">
            <Button
              size="sm"
              className="h-9 gap-1.5 rounded-lg bg-[#14532D] px-3.5 text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
            >
              <Plus className="h-4 w-4" /> รับงานใหม่ (POS)
            </Button>
          </Link>
        }
      />
      <PosNav activeQueueCount={counts.activeTotal} />

      {/* ── Urgency Summary Strip (4 Clickable Filters) ── */}
      <div className="grid grid-cols-2 gap-2.5 lg:grid-cols-4">
        {(
          [
            {
              key: "red" as const,
              title: "ด่วนมาก / พรุ่งนี้",
              sub: "เลยกำหนด · วันนี้ · พรุ่งนี้",
              count: counts.red,
              dot: "bg-rose-600",
              activeClass: "border-rose-500 bg-rose-50/70 ring-1 ring-rose-500/30 dark:bg-rose-950/35",
              numClass: counts.red > 0 ? "text-rose-700 dark:text-rose-400" : "text-foreground",
            },
            {
              key: "yellow" as const,
              title: "ใกล้ถึงกำหนด",
              sub: "อีก 2 วันต้องเสร็จ",
              count: counts.yellow,
              dot: "bg-amber-500",
              activeClass: "border-amber-500 bg-amber-50/70 ring-1 ring-amber-500/30 dark:bg-amber-950/35",
              numClass: counts.yellow > 0 ? "text-amber-700 dark:text-amber-400" : "text-foreground",
            },
            {
              key: "green" as const,
              title: "ตามรอบปกติ",
              sub: "อีก 3 วันขึ้นไป",
              count: counts.green,
              dot: "bg-emerald-600",
              activeClass: "border-emerald-600 bg-emerald-50/70 ring-1 ring-emerald-600/30 dark:bg-emerald-950/35",
              numClass: "text-foreground",
            },
            {
              key: "ready" as const,
              title: "พร้อมส่งมอบ",
              sub: "เสร็จแล้ว รอลูกค้ารับ",
              count: counts.ready,
              dot: "bg-[#14532D] dark:bg-emerald-400",
              activeClass: "border-[#14532D] bg-[#EEF5F0] ring-1 ring-[#14532D]/30 dark:bg-emerald-950/40",
              numClass: "text-[#14532D] dark:text-emerald-400",
            },
          ] as const
        ).map((card) => {
          const active = urgencyFilter === card.key;
          return (
            <button
              key={card.key}
              type="button"
              onClick={() => setUrgencyFilter(active ? "all" : card.key)}
              className={`rounded-xl border p-3.5 text-left transition-colors ${
                active ? card.activeClass : "border-border bg-card hover:bg-muted/40"
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-foreground">
                  <span className={`h-2.5 w-2.5 shrink-0 rounded-full ${card.dot}`} />
                  {card.title}
                </span>
                <span className={`text-xl font-bold tabular-nums ${card.numClass}`}>
                  {card.count}
                </span>
              </div>
              <p className="mt-1 text-[11px] text-muted-foreground">{card.sub}</p>
            </button>
          );
        })}
      </div>

      {/* ── Filter Bar + Search ── */}
      <div className="flex flex-col gap-2.5 md:flex-row md:items-center md:justify-between">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "active", label: "กำลังทำ / รอทำ" },
              { id: "received", label: "รับงานแล้ว" },
              { id: "in_progress", label: "กำลังดำเนินการ" },
              { id: "ready", label: "พร้อมส่งมอบ" },
              { id: "delivered", label: "ส่งมอบแล้ว" },
              { id: "all", label: "ทั้งหมด" },
            ] as const
          ).map((tab) => {
            const active = urgencyFilter === "all" && statusTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => {
                  setUrgencyFilter("all");
                  setStatusTab(tab.id);
                }}
                className={`h-9 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                  active
                    ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative md:w-72">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            placeholder="ค้นหาเลขบิล, ชื่อ, เบอร์, แบรนด์..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 bg-card pl-9 text-xs"
          />
        </div>
      </div>

      {/* ── Queue Cards ── */}
      {visibleOrders.length === 0 ? (
        <Card className="border-border">
          <CardContent className="px-4 py-14 text-center text-sm text-muted-foreground">
            <ClipboardList className="mx-auto mb-2.5 h-9 w-9 text-muted-foreground/40" />
            <p className="font-medium text-foreground">ไม่มีใบงานในเงื่อนไขนี้</p>
            <p className="mt-1 text-xs text-muted-foreground">
              เลือกตัวกรองอื่นด้านบน หรือกดปุ่ม «รับงานใหม่ (POS)» เพื่อเปิดใบงาน
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {visibleOrders.map((order) => {
            const urgency = orderUrgency(order.due_date, order.status, todayYmd);
            const parsed = parseItemModel(order.shoe_model);
            const photoCount = order.before_photos.length + order.after_photos.length;

            return (
              <Card
                key={order.id}
                className={`overflow-hidden border-border ${urgency.barClass}`}
              >
                <CardContent className="space-y-3 p-4">
                  {/* Top Header Row */}
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0 space-y-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-sm font-bold text-[#14532D] dark:text-emerald-400">
                          {order.order_no}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-semibold ${urgency.badgeClass}`}
                        >
                          {urgency.label}
                          {order.due_date ? ` · ${formatThaiShortDate(order.due_date)}` : ""}
                        </span>
                        <span
                          className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[11px] font-medium ${STATUS_BADGE[order.status]}`}
                        >
                          {STATUS_LABEL[order.status]}
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-2 text-sm font-semibold text-foreground">
                        <span>{order.customer_name}</span>
                        {order.customer_phone && (
                          <a
                            href={`tel:${order.customer_phone.replace(/[^0-9+]/g, "")}`}
                            className="inline-flex items-center gap-1 text-xs font-normal tabular-nums text-muted-foreground hover:text-[#14532D]"
                          >
                            <Phone className="h-3 w-3" /> {order.customer_phone}
                          </a>
                        )}
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="text-base font-bold tabular-nums text-foreground">
                        ฿{order.net_amount.toLocaleString("th-TH")}
                      </div>
                      <div
                        className={`text-[11px] font-medium ${
                          order.payment_method === "unpaid"
                            ? "text-amber-700 dark:text-amber-400"
                            : "text-muted-foreground"
                        }`}
                      >
                        {PAYMENT_LABEL[order.payment_method]}
                      </div>
                    </div>
                  </div>

                  {/* Item + Services Box */}
                  <div className="space-y-1.5 rounded-xl bg-muted/45 px-3 py-2.5 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-foreground">
                        {parsed.typeLabel} ·{" "}
                        {[order.shoe_brand, parsed.cleanModel, order.shoe_color]
                          .filter(Boolean)
                          .join(" ") || "-"}
                        {order.shoe_size ? ` (${order.shoe_size})` : ""}
                      </span>
                      <span className="text-[11px] tabular-nums text-muted-foreground">
                        รับเมื่อ {formatThaiShortDate(order.received_at, true)}
                      </span>
                    </div>
                    {order.services.length > 0 && (
                      <div className="flex flex-wrap gap-1 pt-0.5">
                        {order.services.map((s, idx) => (
                          <span
                            key={`${s.name}-${idx}`}
                            className="rounded-md border border-border bg-card px-2 py-0.5 text-[11px] text-foreground"
                          >
                            {s.name}
                            {(s.quantity ?? 1) > 1 ? ` ×${s.quantity}` : ""}
                          </span>
                        ))}
                      </div>
                    )}
                    {order.notes && (
                      <div className="pt-0.5 text-[11px] text-amber-800 dark:text-amber-300">
                        หมายเหตุ: {order.notes}
                      </div>
                    )}
                  </div>

                  {/* Quick Thumbnail Preview Strip (if photos exist) */}
                  {photoCount > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5">
                      {order.before_photos.slice(0, 4).map((url) => (
                        <button
                          key={url}
                          type="button"
                          onClick={() => setPhotoModal({ orderId: order.id, stage: "before" })}
                          className="relative h-12 w-12 overflow-hidden rounded-lg border border-border bg-muted"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={url} alt="ก่อนทำ" className="h-full w-full object-cover" />
                          <span className="absolute right-0 bottom-0 left-0 bg-black/60 text-center text-[9px] font-medium text-white">
                            ก่อน
                          </span>
                        </button>
                      ))}
                      {order.after_photos.slice(0, 4).map((url) => (
                        <button
                          key={url}
                          type="button"
                          onClick={() => setPhotoModal({ orderId: order.id, stage: "after" })}
                          className="relative h-12 w-12 overflow-hidden rounded-lg border border-[#14532D]/40 bg-muted"
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img src={url} alt="หลังทำ" className="h-full w-full object-cover" />
                          <span className="absolute right-0 bottom-0 left-0 bg-[#14532D]/85 text-center text-[9px] font-medium text-white">
                            หลัง
                          </span>
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Action Bar (44px touch targets) */}
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-2.5">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {canEdit && order.status === "received" && (
                        <Button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleStatusChange(order.id, "in_progress")}
                          className="h-10 bg-amber-600 px-3.5 text-xs font-semibold text-white hover:bg-amber-700"
                        >
                          เริ่มดำเนินการ
                        </Button>
                      )}
                      {canEdit && order.status === "in_progress" && (
                        <Button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleStatusChange(order.id, "ready")}
                          className="h-10 gap-1.5 bg-[#14532D] px-3.5 text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                        >
                          <CheckCircle2 className="h-4 w-4" /> เสร็จแล้ว (พร้อมส่งมอบ)
                        </Button>
                      )}
                      {canEdit && order.status === "ready" && (
                        <Button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleStatusChange(order.id, "delivered")}
                          className="h-10 gap-1.5 bg-[#14532D] px-3.5 text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                        >
                          <PackageCheck className="h-4 w-4" /> ส่งมอบแล้ว
                        </Button>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        onClick={() =>
                          setPhotoModal({
                            orderId: order.id,
                            stage: order.status === "received" ? "before" : "after",
                          })
                        }
                        className="h-10 gap-1.5 px-3 text-xs font-medium"
                      >
                        <Camera className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                        รูป ({order.before_photos.length}/{order.after_photos.length})
                      </Button>

                      {canEdit && order.status !== "delivered" && order.status !== "cancelled" && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            setDueEditOrder(order);
                            setDueEditValue(order.due_date || "");
                          }}
                          title="เปลี่ยนวันนัดรับ"
                          className="h-10 gap-1 px-2.5 text-xs font-medium"
                        >
                          <Calendar className="h-3.5 w-3.5" /> นัดรับ
                        </Button>
                      )}

                      <Button
                        type="button"
                        variant="outline"
                        onClick={() => setPrintModal({ order, format: "slip58" })}
                        title="พิมพ์สลิป 58mm / แท็ก / ใบเสร็จ A4"
                        className="h-10 gap-1 px-2.5 text-xs font-medium"
                      >
                        <Printer className="h-3.5 w-3.5" /> พิมพ์
                      </Button>

                      {order.public_token && (
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => setShareOrder(order)}
                          title="QR และลิงก์ติดตามงาน"
                          className="h-10 w-10 p-0"
                        >
                          <Share2 className="h-3.5 w-3.5" />
                        </Button>
                      )}
                    </div>
                  </div>
                </CardContent>
              </Card>
            );
          })}
        </div>
      )}

      {/* ── Multi-Photo Before/After Modal ── */}
      {activePhotoOrder && photoModal && (
        <OrderPhotosModal
          order={activePhotoOrder}
          initialStage={photoModal.stage}
          canEdit={canEdit}
          onClose={() => setPhotoModal(null)}
          onPhotosChange={(orderId, stage, photos) => {
            setOrders((prev) =>
              prev.map((o) =>
                o.id === orderId
                  ? stage === "before"
                    ? { ...o, before_photos: photos }
                    : { ...o, after_photos: photos }
                  : o
              )
            );
          }}
        />
      )}

      {/* ── Print Modal (58mm / Tag / A4) ── */}
      {printModal && (
        <PosReceiptPrintModal
          order={printModal.order}
          shopProfile={shopProfile}
          initialFormat={printModal.format}
          onClose={() => setPrintModal(null)}
        />
      )}

      {/* ── Edit Due Date Modal ── */}
      {dueEditOrder && (
        <ModalBackdrop onClose={() => setDueEditOrder(null)}>
          <div className="my-auto w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-foreground">กำหนดวันนัดรับ</h3>
                <p className="text-xs text-muted-foreground">
                  {dueEditOrder.order_no} · {dueEditOrder.customer_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDueEditOrder(null)}
                aria-label="ปิด"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-4">
              <div className="flex flex-wrap gap-1.5">
                {[
                  { days: 0, label: "วันนี้" },
                  { days: 1, label: "พรุ่งนี้" },
                  { days: 2, label: "อีก 2 วัน" },
                  { days: 3, label: "อีก 3 วัน" },
                  { days: 5, label: "อีก 5 วัน" },
                  { days: 7, label: "อีก 7 วัน" },
                ].map((p) => {
                  const target = addDaysYmd(todayYmd, p.days);
                  return (
                    <button
                      key={p.days}
                      type="button"
                      onClick={() => setDueEditValue(target)}
                      className={`h-8 rounded-lg border px-2.5 text-xs font-medium ${
                        dueEditValue === target
                          ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                          : "border-border bg-background text-foreground hover:bg-muted"
                      }`}
                    >
                      {p.label}
                    </button>
                  );
                })}
              </div>

              <Input
                type="date"
                value={dueEditValue}
                onChange={(e) => setDueEditValue(e.target.value)}
                className="h-10 bg-background text-sm"
              />

              <div className="flex items-center justify-between gap-2">
                <Button
                  type="button"
                  variant="ghost"
                  disabled={isPending}
                  onClick={() => handleSaveDueDate(dueEditOrder.id, null)}
                  className="h-10 text-xs text-muted-foreground"
                >
                  ล้างวันนัดรับ
                </Button>
                <Button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleSaveDueDate(dueEditOrder.id, dueEditValue || null)}
                  className="h-10 bg-[#14532D] px-5 text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                >
                  บันทึกวันนัดรับ
                </Button>
              </div>
            </div>
          </div>
        </ModalBackdrop>
      )}

      {/* ── Share Tracking Link & QR Modal ── */}
      {shareOrder && shareOrder.public_token && (
        <ModalBackdrop onClose={() => setShareOrder(null)}>
          <div className="my-auto w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
            <div className="flex items-center justify-between border-b border-border px-4 py-3">
              <div>
                <h3 className="text-sm font-semibold text-foreground">ลิงก์ติดตามงานสำหรับลูกค้า</h3>
                <p className="text-xs text-muted-foreground">
                  {shareOrder.order_no} · {shareOrder.customer_name}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareOrder(null)}
                aria-label="ปิดหน้าต่างแชร์"
                className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-4 p-5 text-center">
              {shareQrUrl && (
                <div className="mx-auto inline-block rounded-xl border border-border bg-white p-2.5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={shareQrUrl} alt="QR ลิงก์ติดตามสถานะ" className="h-44 w-44" />
                </div>
              )}
              <div className="space-y-2">
                <Button
                  type="button"
                  onClick={() => copyTracking(shareOrder, "msg")}
                  className="h-10 w-full gap-1.5 bg-[#14532D] text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
                >
                  {copiedMode === "msg" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                  คัดลอกข้อความ + ลิงก์ส่งใน LINE
                </Button>
                <div className="grid grid-cols-2 gap-2">
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => copyTracking(shareOrder, "link")}
                    className="h-9 gap-1.5 text-xs"
                  >
                    {copiedMode === "link" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    คัดลอกลิงก์
                  </Button>
                  <a
                    href={`/track/${shareOrder.public_token}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center justify-center gap-1.5 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground hover:bg-muted"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> เปิดดูหน้าจริง
                  </a>
                </div>
              </div>
            </div>
          </div>
        </ModalBackdrop>
      )}
    </div>
  );
}
