"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { PosNav } from "@/components/pos-nav";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { parseItemModel } from "@/lib/service-categories";
import {
  Search,
  Phone,
  Users,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Plus,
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

type SortKey = "recent" | "spend" | "visits";

function formatThaiDate(iso: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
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
  const [sortBy, setSortBy] = useState<SortKey>("recent");
  const [repeatOnly, setRepeatOnly] = useState(false);
  const [expandedKey, setExpandedKey] = useState<string | null>(null);

  const summary = useMemo(() => {
    let repeatCount = 0;
    let totalSpend = 0;
    for (const c of customers) {
      if (c.orderCount >= 2) repeatCount += 1;
      totalSpend += c.lifetimeSpend;
    }
    return {
      totalCustomers: customers.length,
      repeatCount,
      totalSpend,
    };
  }, [customers]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = customers.filter((c) => {
      if (repeatOnly && c.orderCount < 2) return false;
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
      return (b.lastVisitAt || "").localeCompare(a.lastVisitAt || "");
    });
  }, [customers, search, sortBy, repeatOnly]);

  return (
    <div className="space-y-5">
      <PageHeader
        title="ลูกค้าประจำ"
        description="ประวัติการใช้บริการ ยอดสะสม และเบอร์โทรติดต่อลูกค้าจากใบรับงานในระบบ"
        actions={
          <Link href="/pos">
            <Button size="sm" className="h-9 gap-1.5 rounded-lg bg-[#14532D] px-3.5 text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]">
              <Plus className="h-3.5 w-3.5" /> รับงานใหม่
            </Button>
          </Link>
        }
      />
      <PosNav showDailyEntry={showDailyEntry} />

      {/* Unified 3-column POS Summary Strip */}
      <div className="grid grid-cols-1 divide-y divide-border overflow-hidden rounded-xl border border-border bg-card sm:grid-cols-3 sm:divide-x sm:divide-y-0">
        <div className="p-3.5 sm:p-4">
          <p className="text-[11px] font-medium text-muted-foreground">ลูกค้าทั้งหมด</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-foreground sm:text-xl">
            {summary.totalCustomers.toLocaleString()}
          </p>
          <p className="text-[10px] text-muted-foreground">รายชื่อในระบบ</p>
        </div>
        <div className="p-3.5 sm:p-4">
          <p className="text-[11px] font-medium text-muted-foreground">ลูกค้าประจำ (2+ ครั้ง)</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-[#14532D] dark:text-emerald-400 sm:text-xl">
            {summary.repeatCount.toLocaleString()}
          </p>
          <p className="text-[10px] text-muted-foreground">
            {summary.totalCustomers > 0
              ? `${((summary.repeatCount / summary.totalCustomers) * 100).toFixed(0)}% ของลูกค้าทั้งหมด`
              : "—"}
          </p>
        </div>
        <div className="p-3.5 sm:p-4">
          <p className="text-[11px] font-medium text-muted-foreground">ยอดใช้บริการสะสม</p>
          <p className="mt-1 text-lg font-bold tabular-nums text-foreground sm:text-xl">
            ฿{summary.totalSpend.toLocaleString("th-TH", { maximumFractionDigits: 0 })}
          </p>
          <p className="text-[10px] text-muted-foreground">ไม่รวมบิลยกเลิก</p>
        </div>
      </div>

      {/* Search & Sort Toolbar */}
      <div className="flex flex-col gap-2.5 sm:flex-row sm:items-center sm:justify-between">
        <div className="relative flex-1 sm:max-w-sm">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="ค้นหาชื่อ เบอร์โทร แบรนด์ หรือเลขใบงาน..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="h-9 bg-card pl-9 text-xs"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setRepeatOnly((v) => !v)}
            className={`h-8 rounded-lg border px-2.5 text-xs font-medium transition-colors ${
              repeatOnly
                ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                : "border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground"
            }`}
          >
            เฉพาะลูกค้าประจำ ({summary.repeatCount})
          </button>
          <div className="flex items-center rounded-lg border border-border bg-card p-0.5 text-xs">
            {(
              [
                ["recent", "ล่าสุด"],
                ["spend", "ยอดสูงสุด"],
                ["visits", "บ่อยสุด"],
              ] as const
            ).map(([k, label]) => (
              <button
                key={k}
                type="button"
                onClick={() => setSortBy(k)}
                className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors ${
                  sortBy === k
                    ? "bg-muted font-semibold text-foreground"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Customer List */}
      <Card className="border-border">
        <CardContent className="divide-y divide-border p-0">
          {filtered.length === 0 ? (
            <div className="p-10 text-center text-sm text-muted-foreground">
              <Users className="mx-auto mb-2.5 h-8 w-8 text-muted-foreground/40" />
              ยังไม่มีข้อมูลลูกค้าที่ตรงกับเงื่อนไข
            </div>
          ) : (
            filtered.map((customer) => {
              const isOpen = expandedKey === customer.key;
              return (
                <div key={customer.key} className="transition-colors hover:bg-muted/25">
                  <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <button
                      type="button"
                      onClick={() => setExpandedKey(isOpen ? null : customer.key)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-border bg-muted text-xs font-bold text-foreground">
                        {customer.name.slice(0, 1).toUpperCase()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="truncate text-sm font-semibold text-foreground">
                            {customer.name}
                          </span>
                          {customer.orderCount >= 2 && (
                            <span className="rounded-full border border-[#D5E6DA] bg-[#EEF5F0] px-2 py-0.5 text-[10px] font-semibold text-[#14532D] dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300">
                              ประจำ · {customer.orderCount} ครั้ง
                            </span>
                          )}
                        </div>
                        <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-muted-foreground">
                          <span className="tabular-nums">{customer.phone || "ไม่ระบุเบอร์"}</span>
                          <span>·</span>
                          <span>ล่าสุด {formatThaiDate(customer.lastVisitAt)}</span>
                        </div>
                      </div>
                    </button>

                    <div className="flex shrink-0 items-center gap-2.5">
                      <div className="text-right">
                        <p className="text-sm font-bold tabular-nums text-foreground">
                          ฿{customer.lifetimeSpend.toLocaleString("th-TH", { minimumFractionDigits: 0 })}
                        </p>
                        <p className="text-[11px] text-muted-foreground tabular-nums">
                          {customer.orderCount} บิล
                        </p>
                      </div>
                      {customer.phone && (
                        <a
                          href={`tel:${customer.phone.replace(/[^0-9+]/g, "")}`}
                          title={`โทรหา ${customer.name}`}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground transition-colors hover:border-[#14532D] hover:text-[#14532D]"
                        >
                          <Phone className="h-3.5 w-3.5" />
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedKey(isOpen ? null : customer.key)}
                        aria-label="ดูประวัติใบงาน"
                        className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-border bg-background text-muted-foreground hover:bg-muted"
                      >
                        {isOpen ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                      </button>
                    </div>
                  </div>

                  {isOpen && (
                    <div className="border-t border-border/60 bg-muted/30 px-4 py-3">
                      {customer.orders.length === 0 ? (
                        <p className="text-xs text-muted-foreground">ยังไม่มีใบงานบริการในสาขานี้</p>
                      ) : (
                        <div className="space-y-2">
                          <p className="text-[11px] font-semibold text-muted-foreground">
                            ประวัติใบรับงาน ({customer.orders.length} รายการ)
                          </p>
                          <div className="divide-y divide-border rounded-lg border border-border bg-card">
                            {customer.orders.map((order) => {
                              const parsed = parseItemModel(order.shoe_model);
                              return (
                                <div
                                  key={order.id}
                                  className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs"
                                >
                                  <div className="min-w-0 space-y-0.5">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-mono font-semibold text-[#14532D] dark:text-emerald-400">
                                        {order.order_no}
                                      </span>
                                      <span
                                        className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                          STATUS_TONE[order.status] ?? STATUS_TONE.delivered
                                        }`}
                                      >
                                        {STATUS_LABEL[order.status] ?? order.status}
                                      </span>
                                      <span className="text-[11px] text-muted-foreground tabular-nums">
                                        {formatThaiDate(order.received_at)}
                                      </span>
                                    </div>
                                    <p className="truncate text-muted-foreground">
                                      {parsed.typeLabel} · {[order.shoe_brand, parsed.cleanModel].filter(Boolean).join(" ") || "-"}
                                      {order.shoe_size ? ` (${order.shoe_size})` : ""}
                                    </p>
                                  </div>
                                  <div className="flex shrink-0 items-center gap-2">
                                    <span className="font-semibold tabular-nums text-foreground">
                                      ฿{order.net_amount.toLocaleString("th-TH")}
                                    </span>
                                    {order.public_token && (
                                      <a
                                        href={`/track/${order.public_token}`}
                                        target="_blank"
                                        rel="noreferrer"
                                        title="เปิดหน้าติดตามงาน"
                                        className="inline-flex h-7 items-center gap-1 rounded-md border border-border bg-background px-2 text-[11px] font-medium text-muted-foreground hover:text-foreground"
                                      >
                                        <ExternalLink className="h-3 w-3" /> ติดตาม
                                      </a>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </CardContent>
      </Card>
    </div>
  );
}
