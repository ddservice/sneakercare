"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { PosNav } from "@/components/pos-nav";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { parseItemModel } from "@/lib/service-categories";
import { downloadJsonWorkbook } from "@/lib/spreadsheet";
import { toast } from "sonner";
import {
  Search,
  Phone,
  Users,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Plus,
  Crown,
  Clock,
  Globe,
  MessageCircle,
  Copy,
  Download,
} from "lucide-react";

export type CustomerOrderSummary = {
  id: string;
  order_no: string;
  public_token: string | null;
  shoe_brand: string | null;
  shoe_model: string | null;
  shoe_size: string | null;
  status: string;
  payment_method: string;
  net_amount: number;
  received_at: string;
};

export type CustomerDirectoryEntry = {
  key: string;
  name: string;
  phone: string;
  orderCount: number;
  lifetimeSpend: number;
  lastVisitAt: string | null;
  daysSinceLastVisit: number | null;
  customerTag: string | null;
  preferredLang: "th" | "en";
  orders: CustomerOrderSummary[];
};

const STATUS_LABEL: Record<string, string> = {
  received: "รับงานแล้ว",
  in_progress: "กำลังดำเนินการ",
  ready: "พร้อมส่งมอบ",
  delivered: "ส่งมอบแล้ว",
  cancelled: "ยกเลิก",
};

const STATUS_TONE: Record<string, string> = {
  received: "border-sky-200 bg-sky-50 text-sky-800 dark:border-sky-800/50 dark:bg-sky-950/40 dark:text-sky-300",
  in_progress: "border-amber-200 bg-amber-50 text-amber-800 dark:border-amber-800/50 dark:bg-amber-950/40 dark:text-amber-300",
  ready: "border-[#D5E6DA] bg-[#EEF5F0] text-[#14532D] dark:border-emerald-800/50 dark:bg-emerald-950/40 dark:text-emerald-300",
  delivered: "border-border bg-muted text-muted-foreground",
  cancelled: "border-rose-200 bg-rose-50 text-rose-700 dark:border-rose-800/50 dark:bg-rose-950/40 dark:text-rose-300",
};

type SortKey = "recent" | "spend" | "visits" | "inactive";
type SegmentFilter =
  | "all"
  | "vip"
  | "vip_churn"
  | "due30_60"
  | "churn60"
  | "repeat"
  | "foreign"
  | "b2b";

function buildWinbackMessage(c: CustomerDirectoryEntry): string {
  const days = c.daysSinceLastVisit ?? 0;
  if (c.preferredLang === "en") {
    if (c.orderCount >= 5) {
      return `Hi ${c.name}! As one of our VIP SneakerCare members (${c.orderCount} visits), we'd love to offer you complimentary waterproof protection on your next shoe cleaning. Reply anytime to book!`;
    }
    if (days >= 30 && days < 60) {
      return `Hi ${c.name}! It's been about a month since your last sneaker refresh at SneakerCare. Ready to keep your favorite pairs spotless? Message us anytime for quick pickup or drop-off!`;
    }
    return `Hi ${c.name}! We miss your sneakers at SneakerCare. As one of our valued returning customers (${c.orderCount} visits), enjoy a special welcome-back perk on your next cleaning. Reply anytime to book!`;
  }
  if (c.orderCount >= 5) {
    return `สวัสดีครับ ${c.name} ในฐานะลูกค้า VIP ของ SneakerCare (${c.orderCount} ครั้ง) ทางร้านขอเชิญรับสิทธิ์เคลือบกันน้ำฟรีเมื่อนำรองเท้ามาซักรอบถัดไปครับ ทักจองคิวหรือส่งมาได้เลยนะครับ`;
  }
  if (days >= 30 && days < 60) {
    return `สวัสดีครับ ${c.name} ครบประมาณ 1 เดือนจากรอบซักครั้งก่อนแล้ว มีรองเท้าคู่โปรดอยากนำมาดูแลทำความสะอาดหรือซักด่วนไหมครับ ทักแชตแจ้งได้เลยนะครับ`;
  }
  return `สวัสดีครับ ${c.name} ทางร้าน SneakerCare คิดถึงนะครับ ขอบคุณที่เป็นลูกค้าประจำกับเรามาแล้ว ${c.orderCount} ครั้ง หากมีรองเท้าคู่โปรดอยากนำมาดูแลทำความสะอาด ทักแชตจองคิวหรือส่งมาได้เลยนะครับ`;
}

function formatThaiDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString("th-TH", { day: "numeric", month: "short", year: "2-digit" });
}

export function CustomersClient({
  customers,
  showDailyEntry = true,
}: {
  customers: CustomerDirectoryEntry[];
  showDailyEntry?: boolean;
}) {
  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<SortKey>("spend");
  const [segment, setSegment] = useState<SegmentFilter>("all");
  const [expandedKey, setExpandedKey] = useState<string | null>(null);
  const [visibleCount, setVisibleCount] = useState(60);

  const summary = useMemo(() => {
    let repeatCount = 0;
    let vipCount = 0;
    let vipChurnCount = 0;
    let due30_60Count = 0;
    let churn60Count = 0;
    let foreignCount = 0;
    let b2bCount = 0;
    let totalSpend = 0;
    for (const c of customers) {
      const days = c.daysSinceLastVisit ?? -1;
      if (c.orderCount >= 2) repeatCount += 1;
      if (c.orderCount >= 5) vipCount += 1;
      if (c.orderCount >= 5 && days >= 45) vipChurnCount += 1;
      if (days >= 30 && days < 60) due30_60Count += 1;
      if (c.orderCount >= 2 && days >= 60) churn60Count += 1;
      if (c.preferredLang === "en") foreignCount += 1;
      if (c.customerTag === "b2b") b2bCount += 1;
      totalSpend += c.lifetimeSpend;
    }
    return {
      totalCustomers: customers.length,
      repeatCount,
      vipCount,
      vipChurnCount,
      due30_60Count,
      churn60Count,
      foreignCount,
      b2bCount,
      totalSpend,
    };
  }, [customers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = customers.filter((c) => {
      const days = c.daysSinceLastVisit ?? -1;
      if (segment === "vip" && c.orderCount < 5) return false;
      if (segment === "vip_churn" && !(c.orderCount >= 5 && days >= 45)) return false;
      if (segment === "due30_60" && !(days >= 30 && days < 60)) return false;
      if (segment === "repeat" && c.orderCount < 2) return false;
      if (segment === "churn60" && !(c.orderCount >= 2 && days >= 60)) return false;
      if (segment === "foreign" && c.preferredLang !== "en") return false;
      if (segment === "b2b" && c.customerTag !== "b2b") return false;
      if (!q) return true;
      return (
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.orders.some(
          (o) =>
            o.order_no.toLowerCase().includes(q) ||
            (o.shoe_brand && o.shoe_brand.toLowerCase().includes(q)) ||
            (o.shoe_model && o.shoe_model.toLowerCase().includes(q))
        )
      );
    });

    return [...list].sort((a, b) => {
      if (sortBy === "spend") return b.lifetimeSpend - a.lifetimeSpend;
      if (sortBy === "visits") return b.orderCount - a.orderCount || b.lifetimeSpend - a.lifetimeSpend;
      if (sortBy === "inactive") return (b.daysSinceLastVisit ?? -1) - (a.daysSinceLastVisit ?? -1);
      return (b.lastVisitAt || "").localeCompare(a.lastVisitAt || "");
    });
  }, [customers, search, sortBy, segment]);

  async function copyWinbackMessage(c: CustomerDirectoryEntry) {
    const msg = buildWinbackMessage(c);
    try {
      await navigator.clipboard.writeText(msg);
      toast.success(`คัดลอกข้อความทัก ${c.name} แล้ว — วางส่งใน LINE/WhatsApp ได้ทันที`);
    } catch {
      toast.error("ไม่สามารถคัดลอกข้อความได้");
    }
  }

  function exportSegmentExcel() {
    if (filtered.length === 0) {
      toast.error("ไม่มีรายชื่อลูกค้าในกลุ่มที่เลือก");
      return;
    }
    const rows = filtered.map((c, i) => ({
      ลำดับ: i + 1,
      ชื่อลูกค้า: c.name,
      เบอร์โทร: c.phone,
      ภาษา: c.preferredLang === "en" ? "EN" : "TH",
      จำนวนครั้ง: c.orderCount,
      ยอดสะสม_บาท: c.lifetimeSpend,
      มาล่าสุด: c.lastVisitAt ? c.lastVisitAt.slice(0, 10) : "-",
      ห่างกี่วัน: c.daysSinceLastVisit ?? "-",
      ข้อความทักพร้อมส่ง: buildWinbackMessage(c),
    }));
    downloadJsonWorkbook(
      `SneakerCare_CRM_${segment}_${new Date().toISOString().slice(0, 10)}.xlsx`,
      [{ name: "CRM_Winback", rows }]
    );
    toast.success(`ส่งออกรายชื่อ ${filtered.length} คน พร้อมข้อความทักแล้ว`);
  }

  return (
    <div className="space-y-5">
      <PageHeader
        title="ลูกค้าประจำ & CRM"
        description="ฐานข้อมูลลูกค้าทั้งหมด ประวัติการใช้บริการ ยอดสะสม ป้าย VIP และกลุ่มลูกค้าประจำที่หายไปเกิน 60 วัน"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={exportSegmentExcel}
              className="h-9 gap-1.5 rounded-lg bg-card text-xs font-medium"
            >
              <Download className="h-3.5 w-3.5" /> ส่งออกกลุ่มนี้ ({filtered.length})
            </Button>
            <Link href="/pos">
              <Button size="sm" className="h-9 gap-1.5 rounded-lg bg-[#14532D] px-3.5 text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]">
                <Plus className="h-3.5 w-3.5" /> รับงานใหม่
              </Button>
            </Link>
          </div>
        }
      />
      <PosNav showDailyEntry={showDailyEntry} />

      {/* 4-column CRM KPI Strip */}
      <div className="grid grid-cols-2 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card lg:grid-cols-4 lg:divide-x lg:divide-y-0">
        <div className="p-3.5 sm:p-4">
          <p className="text-[11px] font-medium text-muted-foreground">ลูกค้าทั้งหมด</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-foreground sm:text-xl">
            {summary.totalCustomers.toLocaleString()}
          </p>
          <p className="text-[10px] text-muted-foreground">
            ต่างชาติ (EN) {summary.foreignCount.toLocaleString()} ราย
          </p>
        </div>
        <div className="p-3.5 sm:p-4">
          <p className="text-[11px] font-medium text-muted-foreground">ลูกค้าประจำ (2+ ครั้ง) / VIP (5+)</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-[#14532D] dark:text-emerald-400 sm:text-xl">
            {summary.repeatCount.toLocaleString()}{" "}
            <span className="text-xs font-semibold text-amber-600 dark:text-amber-400">
              ({summary.vipCount} VIP)
            </span>
          </p>
          <p className="text-[10px] text-muted-foreground">
            {summary.totalCustomers > 0
              ? `${((summary.repeatCount / summary.totalCustomers) * 100).toFixed(1)}% กลับมาซักซ้ำ`
              : "—"}
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setSegment(segment === "churn60" ? "all" : "churn60");
            setSortBy("spend");
            setVisibleCount(60);
          }}
          className={`p-3.5 text-left transition-colors sm:p-4 ${
            segment === "churn60"
              ? "bg-amber-50 dark:bg-amber-950/40"
              : "hover:bg-muted/35"
          }`}
        >
          <p className="flex items-center gap-1 text-[11px] font-semibold text-amber-800 dark:text-amber-300">
            <Clock className="h-3.5 w-3.5" /> ขาประจำหายไป &gt; 60 วัน
          </p>
          <p className="mt-1 text-lg font-bold tabular-nums text-amber-700 dark:text-amber-400 sm:text-xl">
            {summary.churn60Count.toLocaleString()} คน
          </p>
          <p className="text-[10px] text-muted-foreground">แตะเพื่อกรองและทักดึงกลับมา</p>
        </button>
        <div className="p-3.5 sm:p-4">
          <p className="text-[11px] font-medium text-muted-foreground">ยอดใช้บริการสะสมรวม</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-foreground sm:text-xl">
            ฿{summary.totalSpend.toLocaleString("th-TH", { maximumFractionDigits: 0 })}
          </p>
          <p className="text-[10px] text-muted-foreground">รวมประวัติ POS + ออเดอร์ปัจจุบัน</p>
        </div>
      </div>

      {/* Segment Tabs + Search & Sort */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: "all", label: `ทั้งหมด (${summary.totalCustomers})` },
              { id: "vip_churn", label: `VIP หายไป > 45 วัน (${summary.vipChurnCount})` },
              { id: "due30_60", label: `ถึงรอบซัก 30–60 วัน (${summary.due30_60Count})` },
              { id: "churn60", label: `ขาประจำหายไป > 60 วัน (${summary.churn60Count})` },
              { id: "vip", label: `VIP 5+ ครั้ง (${summary.vipCount})` },
              { id: "repeat", label: `ขาประจำ 2+ ครั้ง (${summary.repeatCount})` },
              { id: "foreign", label: `ต่างชาติ EN (${summary.foreignCount})` },
              ...(summary.b2bCount > 0 ? [{ id: "b2b" as const, label: `B2B / จุดรับฝาก (${summary.b2bCount})` }] : []),
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => {
                setSegment(t.id);
                setVisibleCount(60);
              }}
              className={`h-8 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                segment === t.id
                  ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                  : "border-border bg-card text-muted-foreground hover:text-foreground"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-muted-foreground" />
            <Input
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setVisibleCount(60);
              }}
              placeholder="ค้นหาชื่อลูกค้า เบอร์โทร เลขบิล หรือแบรนด์..."
              className="h-9 bg-card pl-9 text-xs"
            />
          </div>
          <div className="flex items-center gap-1.5 text-xs">
            <span className="text-muted-foreground">เรียงตาม:</span>
            {(
              [
                { id: "spend", label: "ยอดสะสม" },
                { id: "visits", label: "จำนวนครั้ง" },
                { id: "recent", label: "มาล่าสุด" },
                { id: "inactive", label: "หายไปนานสุด" },
              ] as const
            ).map((opt) => (
              <button
                key={opt.id}
                type="button"
                onClick={() => setSortBy(opt.id)}
                className={`h-8 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
                  sortBy === opt.id
                    ? "border-foreground bg-foreground text-background"
                    : "border-border bg-card text-muted-foreground hover:text-foreground"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Customer List */}
      {filtered.length === 0 ? (
        <Card className="border-border">
          <CardContent className="flex flex-col items-center justify-center py-14 text-center">
            <Users className="h-9 w-9 text-muted-foreground/40" />
            <p className="mt-2 text-sm font-medium text-foreground">ไม่พบรายชื่อลูกค้าในเงื่อนไขนี้</p>
            <p className="mt-1 text-xs text-muted-foreground">ลองล้างตัวกรองหรือค้นหาด้วยเบอร์โทร</p>
          </CardContent>
        </Card>
      ) : (
        <div className="space-y-2.5">
          {filtered.slice(0, visibleCount).map((c) => {
            const expanded = expandedKey === c.key;
            const isVip = c.orderCount >= 5;
            const isChurn60 = c.orderCount >= 2 && (c.daysSinceLastVisit ?? 0) >= 60;
            return (
              <Card key={c.key} className="overflow-hidden border-border">
                <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 sm:p-4">
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-sm font-semibold text-foreground">{c.name}</span>
                      {isVip && (
                        <span className="inline-flex items-center gap-0.5 rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[10px] font-bold text-amber-800 dark:border-amber-700 dark:bg-amber-950/50 dark:text-amber-300">
                          <Crown className="h-2.5 w-2.5" /> VIP
                        </span>
                      )}
                      {c.preferredLang === "en" && (
                        <span className="inline-flex items-center gap-0.5 rounded-full border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-[10px] font-semibold text-sky-800 dark:border-sky-800 dark:bg-sky-950/40 dark:text-sky-300">
                          <Globe className="h-2.5 w-2.5" /> EN
                        </span>
                      )}
                      {c.customerTag === "b2b" && (
                        <span className="rounded-full border border-purple-200 bg-purple-50 px-1.5 py-0.5 text-[10px] font-semibold text-purple-800 dark:border-purple-800 dark:bg-purple-950/40 dark:text-purple-300">
                          B2B
                        </span>
                      )}
                      {isChurn60 && (
                        <span className="rounded-full border border-rose-200 bg-rose-50 px-2 py-0.5 text-[10px] font-semibold text-rose-700 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-300">
                          ห่างหาย {c.daysSinceLastVisit} วัน
                        </span>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-3 text-xs text-muted-foreground">
                      {c.phone && (
                        <a
                          href={`tel:${c.phone.replace(/[^0-9+]/g, "")}`}
                          className="inline-flex items-center gap-1 tabular-nums hover:text-[#14532D]"
                        >
                          <Phone className="h-3 w-3" /> {c.phone}
                        </a>
                      )}
                      <span>
                        ล่าสุด: <strong className="text-foreground">{formatThaiDate(c.lastVisitAt)}</strong>
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 sm:gap-3">
                    <div className="text-right tabular-nums">
                      <div className="text-sm font-bold text-[#14532D] dark:text-emerald-400">
                        ฿{c.lifetimeSpend.toLocaleString("th-TH", { maximumFractionDigits: 0 })}
                      </div>
                      <div className="text-[11px] text-muted-foreground">{c.orderCount} ครั้ง</div>
                    </div>

                    {c.orderCount >= 2 && (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => copyWinbackMessage(c)}
                        className="h-8 gap-1 px-2.5 text-[11px]"
                        title="คัดลอกข้อความทัก LINE"
                      >
                        <MessageCircle className="h-3.5 w-3.5 text-[#14532D] dark:text-emerald-400" />
                        <span className="hidden sm:inline">ทัก LINE</span>
                        <Copy className="h-3 w-3 sm:hidden" />
                      </Button>
                    )}

                    {c.orders.length > 0 && (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        onClick={() => setExpandedKey(expanded ? null : c.key)}
                        className="h-8 gap-1 px-2 text-xs text-muted-foreground"
                      >
                        บิล ({c.orders.length})
                        {expanded ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                      </Button>
                    )}
                  </div>
                </div>

                {expanded && c.orders.length > 0 && (
                  <div className="divide-y divide-border border-t border-border bg-muted/25">
                    {c.orders.slice(0, 15).map((o) => {
                      const parsed = parseItemModel(o.shoe_model);
                      return (
                        <div key={o.id} className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5 text-xs">
                          <div className="min-w-0 space-y-0.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-mono font-semibold text-foreground">{o.order_no}</span>
                              <span className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${STATUS_TONE[o.status] ?? ""}`}>
                                {STATUS_LABEL[o.status] ?? o.status}
                              </span>
                              <span className="text-[11px] text-muted-foreground">{formatThaiDate(o.received_at)}</span>
                            </div>
                            <div className="text-[11px] text-muted-foreground">
                              {parsed.typeLabel} · {[o.shoe_brand, parsed.cleanModel].filter(Boolean).join(" ") || "-"}
                            </div>
                          </div>
                          <div className="flex items-center gap-2">
                            <span className="font-semibold tabular-nums text-foreground">
                              ฿{o.net_amount.toLocaleString("th-TH")}
                            </span>
                            {o.public_token && (
                              <Link
                                href={`/track/${o.public_token}`}
                                target="_blank"
                                className="inline-flex h-7 items-center gap-1 rounded border border-border bg-card px-2 text-[11px] text-muted-foreground hover:text-foreground"
                              >
                                <ExternalLink className="h-3 w-3" /> ติดตาม
                              </Link>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </Card>
            );
          })}

          {filtered.length > visibleCount && (
            <div className="pt-2 text-center">
              <Button
                type="button"
                variant="outline"
                onClick={() => setVisibleCount((n) => n + 100)}
                className="h-9 text-xs"
              >
                โหลดเพิ่มอีก ({(filtered.length - visibleCount).toLocaleString()} รายชื่อ)
              </Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
