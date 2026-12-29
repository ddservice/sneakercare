"use client";

import { useState, useMemo } from "react";
import type { AnalyticsDashboardData } from "@/app/actions/analytics";
import { TimeRangeFilterBar } from "@/components/time-range-filter";
import { PageHeader } from "@/components/page-header";
import { UnderlineNav } from "@/components/underline-nav";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Receipt,
  Footprints,
  Boxes,
  PieChart,
  BarChart3,
  CheckCircle2,
  AlertTriangle,
  ArrowUpRight,
  Wallet,
  CalendarDays,
  Clock,
  Users,
  TrendingUp,
} from "lucide-react";
import Link from "next/link";

export function StatisticsClient({
  initialData,
  canSeeForecast = false,
}: {
  initialData: AnalyticsDashboardData;
  canSeeForecast?: boolean;
}) {
  const [selectedRange, setSelectedRange] = useState("all");
  const [activeTab, setActiveTab] = useState<"sales" | "inventory">("sales");

  // Filter daily records based on selectedRange
  //
  // ⚠️ (แก้ 2026-09-02) เดิม "เดือนนี้"/"เดือนที่แล้ว"/"ปีนี้" hardcode เป็น "2026-08"/"2026-07"/
  // "2026" ตรงๆ — บั๊กคลาสเดียวกับที่เจอในหน้า /expenses (ดู CLAUDE.md) พอเดือนเปลี่ยนไปเรื่อยๆ
  // การ์ดสรุปยอดขายจะค้างแสดงข้อมูลสิงหาคมตลอดกาล ไม่ขยับตามวันที่จริงเลย แก้ให้คำนวณจากวันที่จริง
  // (ตัด || r.date.startsWith("2026-08-27") ที่เป็น fallback วันเดียวออกด้วย — เขียนไว้ตอนทดสอบ
  // วันที่ 27 ส.ค. ครั้งหนึ่ง ไม่มีประโยชน์อะไรอีกแล้วนอกจากทำให้งง)
  const now = new Date();
  const nowStr = now.toISOString().slice(0, 10);
  // อ้างเวลาจาก `now` ตัวเดียวกันทั้งบล็อก ไม่เรียก Date.now() ซ้ำ — ทุกช่วงเวลาจึงคิดจาก
  // จุดอ้างอิงเดียวกันเสมอ (เดิมเรียกแยกกัน ถ้าข้ามเที่ยงคืนพอดีจะได้วันคนละวันในหน้าจอเดียว)
  const yesterdayStr = new Date(now.getTime() - 86400000).toISOString().slice(0, 10);
  const sevenDaysAgoStr = new Date(now.getTime() - 7 * 86400000).toISOString().slice(0, 10);
  const thisMonthPrefix = nowStr.slice(0, 7); // "YYYY-MM"
  const lastMonthPrefix = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString().slice(0, 7);
  const thisYearPrefix = nowStr.slice(0, 4); // "YYYY"

  const filteredDaily = initialData.dailyRecords.filter((r) => {
    if (selectedRange === "all") return true;
    if (selectedRange === "today") return r.date === nowStr;
    if (selectedRange === "yesterday") return r.date === yesterdayStr;
    if (selectedRange === "this_week") return r.date >= sevenDaysAgoStr;
    if (selectedRange === "this_month") return r.date.startsWith(thisMonthPrefix);
    if (selectedRange === "last_month") return r.date.startsWith(lastMonthPrefix);
    if (selectedRange === "this_year") return r.date.startsWith(thisYearPrefix);
    if (selectedRange.includes("-")) return r.date.startsWith(selectedRange);
    return true;
  });

  const totalRevenue = filteredDaily.reduce((sum, r) => sum + r.totalRevenue, 0);
  const totalCash = filteredDaily.reduce((sum, r) => sum + r.cashAmount, 0);
  const totalTransfer = filteredDaily.reduce((sum, r) => sum + r.transferAmount, 0);
  const totalDiscount = filteredDaily.reduce((sum, r) => sum + r.discount, 0);
  const sizeS = filteredDaily.reduce((sum, r) => sum + r.sizeS, 0);
  const sizeM = filteredDaily.reduce((sum, r) => sum + r.sizeM, 0);
  const sizeL = filteredDaily.reduce((sum, r) => sum + r.sizeL, 0);
  const sizeXL = filteredDaily.reduce((sum, r) => sum + r.sizeXL, 0);
  const totalShoes = sizeS + sizeM + sizeL + sizeXL;
  const totalDays = filteredDaily.length;
  const dailyAvg = totalDays > 0 ? totalRevenue / totalDays : 0;
  const avgPerShoe = totalShoes > 0 ? totalRevenue / totalShoes : 0;

  // Max month revenue for bar scaling
  const maxMonthRevenue = Math.max(...initialData.monthlyTrends.map((m) => m.revenue), 1);

  // Statistics Inventory Tab Filter
  const [statInventoryFilter, setStatInventoryFilter] = useState<"all" | "low_stock">("all");
  const filteredStatInventoryItems = useMemo(() => {
    if (statInventoryFilter === "low_stock") {
      return initialData.inventory.items.filter(
        (it) => it.status === "LOW_STOCK" || it.status === "OUT_OF_STOCK" || it.currentQty <= it.minStock
      );
    }
    return initialData.inventory.items;
  }, [initialData.inventory.items, statInventoryFilter]);

  return (
    <div className="space-y-6">
      <PageHeader
        title="สถิติ"
        description="ยอดขาย จำนวนคู่ และสถานะคลัง ตามช่วงเวลาที่เลือก"
        actions={
          canSeeForecast ? (
            <Link href="/admin/forecast">
              <Button
                size="sm"
                className="h-9 gap-1.5 rounded-lg bg-[#14532D] px-3.5 text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
              >
                <TrendingUp className="h-3.5 w-3.5" /> พยากรณ์ & กระแสเงินสด (CFO)
              </Button>
            </Link>
          ) : undefined
        }
      />

      {/* ── Universal Time Filter Bar ── */}
      <TimeRangeFilterBar
        selectedRange={selectedRange}
        onSelectRange={(range) => setSelectedRange(range)}
      />

      <UnderlineNav
        aria-label="มุมมองสถิติ"
        value={activeTab}
        onChange={(id) => setActiveTab(id as "sales" | "inventory")}
        items={[
          { id: "sales", label: `ยอดขาย (${totalDays} วัน)`, icon: Receipt },
          { id: "inventory", label: `คลังสินค้า (${initialData.inventory.totalItemsCount})`, icon: Boxes },
        ]}
      />

      {activeTab === "sales" ? (
        <>
          {/* ── KPI Grid ── */}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <Card className="border-slate-200 dark:border-slate-700 shadow-sm">
              <CardContent className="p-5 flex items-center justify-between">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-slate-500">ยอดขายรวมสุทธิ</span>
                  <div className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100">
                    ฿{totalRevenue.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-[11px] text-slate-400">
                    เฉลี่ยวันละ ฿{dailyAvg.toLocaleString("th-TH", { maximumFractionDigits: 0 })}
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-900/20 p-3 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-700">
                  <Receipt className="h-6 w-6" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-slate-200 dark:border-slate-700 shadow-sm">
              <CardContent className="p-5 flex items-center justify-between">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-muted-foreground">ปริมาณงานแพ็กเกจหลักที่รับ</span>
                  <div className="text-2xl font-semibold tabular-nums text-slate-900">
                    {totalShoes.toLocaleString()} คู่
                  </div>
                  <div className="text-[11px] text-slate-400">
                    เฉลี่ยคู่ละ ฿{avgPerShoe.toLocaleString("th-TH", { maximumFractionDigits: 0 })}
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-900/20 p-3 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-700">
                  <Footprints className="h-6 w-6" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-slate-200 dark:border-slate-700 shadow-sm">
              <CardContent className="p-5 flex items-center justify-between">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-slate-500">ช่องทางการชำระ</span>
                  <div className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    โอนเงิน: <span className="text-teal-800 font-mono">฿{totalTransfer.toLocaleString()}</span>
                  </div>
                  <div className="text-xs text-slate-500">
                    เงินสด: <span className="font-mono">฿{totalCash.toLocaleString()}</span>
                  </div>
                </div>
                <div className="rounded-xl bg-slate-100 dark:bg-slate-800 p-3 text-slate-500 dark:text-slate-400 border border-slate-200 dark:border-slate-700 border border-slate-200">
                  <Wallet className="h-6 w-6" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-slate-200 dark:border-slate-700 shadow-sm">
              <CardContent className="p-5 flex items-center justify-between">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-slate-500">จำนวนวันที่มีรายการ</span>
                  <div className="text-2xl font-semibold tabular-nums text-slate-900">{totalDays} วัน</div>
                  <div className="text-[11px] text-slate-400">
                    ส่วนลดรวม ฿{totalDiscount.toLocaleString()}
                  </div>
                </div>
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-900/20 p-3 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-700 border border-emerald-100">
                  <CheckCircle2 className="h-6 w-6" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* ── Monthly Trend Bar Visualizer with Growth/Decline % ── */}
          <Card className="border-slate-200 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <CardHeader className="border-b border-slate-100 dark:border-slate-800 pb-3">
              <CardTitle className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-slate-100">
                <BarChart3 className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                แนวโน้มยอดขายย้อนหลังทุกเดือน & อัตราการเติบโต (Monthly Revenue & MoM Growth)
              </CardTitle>
              <CardDescription className="text-xs text-slate-500 dark:text-slate-400">
                เปรียบเทียบยอดขายรวมและอัตราการเติบโต/ลดลงเทียบเดือนก่อนหน้า (MoM Growth %)
              </CardDescription>
            </CardHeader>
            <CardContent className="p-5 space-y-3">
              {initialData.monthlyTrends.map((m, idx, arr) => {
                const pct = Math.round((m.revenue / maxMonthRevenue) * 100);
                const isSelected = selectedRange === m.month;

                // Calculate Month-over-Month Growth vs previous chronological month
                const prevMonth = idx < arr.length - 1 ? arr[idx + 1] : null;
                let growthPct: number | null = null;
                if (prevMonth && prevMonth.revenue > 0) {
                  growthPct = Math.round(((m.revenue - prevMonth.revenue) / prevMonth.revenue) * 1000) / 10;
                }

                return (
                  <div
                    key={m.month}
                    onClick={() => setSelectedRange(m.month)}
                    className={`cursor-pointer rounded-xl p-3 transition-all ${
                      isSelected
                        ? "bg-teal-50/90 border-2 border-teal-500 shadow-xs dark:bg-teal-950/40 dark:border-teal-400"
                        : "hover:bg-slate-50 border border-slate-200/60 dark:border-slate-800 dark:hover:bg-slate-800/60"
                    }`}
                  >
                    <div className="flex flex-wrap items-center justify-between text-xs font-bold gap-2 mb-1.5">
                      <div className="flex items-center gap-2">
                        <span className={isSelected ? "text-teal-950 dark:text-teal-200 font-extrabold" : "text-slate-800 dark:text-slate-200"}>
                          {m.label}
                        </span>
                        <span className="text-[11px] text-slate-400 font-normal">
                          ({m.daysCount} วัน · {m.totalShoes} คู่)
                        </span>

                        {/* Growth % Badge */}
                        {growthPct !== null ? (
                          <Badge
                            variant="outline"
                            className={`text-[10px] font-semibold tabular-nums px-1.5 py-0 ${
                              growthPct > 0
                                ? "bg-emerald-100 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-700"
                                : growthPct < 0
                                ? "bg-rose-100 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-700"
                                : "bg-slate-100 text-slate-700 border-slate-300"
                            }`}
                          >
                            {growthPct > 0 ? `▲ +${growthPct}%` : `▼ ${growthPct}%`}
                          </Badge>
                        ) : (
                          <Badge variant="outline" className="text-[10px] text-slate-400 border-slate-200">
                            งวดเริ่มต้น
                          </Badge>
                        )}
                      </div>

                      <span className="font-mono font-semibold tabular-nums text-sm text-teal-800 dark:text-teal-300">
                        ฿{m.revenue.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                      </span>
                    </div>

                    {/* Progress Visual Bar */}
                    <div className="h-2.5 w-full rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          isSelected ? "bg-teal-700 dark:bg-teal-400" : "bg-teal-500 dark:bg-teal-600"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </CardContent>
          </Card>

          {/* ── Peak Day of Week + Peak Hour Heatmap & CRM Summary ── */}
          <div className="grid gap-4 lg:grid-cols-12">
            <Card className="border-slate-200 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
              <CardHeader className="border-b border-slate-100 pb-3 dark:border-slate-800">
                <CardTitle className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <CalendarDays className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
                  วันพีคประจำสัปดาห์ (ช่วยจัดวันหยุดพนักงาน)
                </CardTitle>
                <CardDescription className="text-xs">
                  รายได้เฉลี่ยต่อวันแยกตามวันในสัปดาห์ — ควรจัดวันหยุดลงวันที่ยอดต่ำสุด
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2.5 p-4">
                {(() => {
                  const maxDowAvg = Math.max(
                    ...initialData.peakByDow.map((d) => (d.count > 0 ? d.revenue / d.count : 0)),
                    1
                  );
                  return initialData.peakByDow.map((d) => {
                    const avg = d.count > 0 ? d.revenue / d.count : 0;
                    const pct = Math.round((avg / maxDowAvg) * 100);
                    const isPeak = pct >= 85;
                    return (
                      <div key={d.key} className="space-y-1 text-xs">
                        <div className="flex items-center justify-between tabular-nums">
                          <span className="font-semibold text-foreground">
                            วัน{d.label}{" "}
                            <span className="font-normal text-muted-foreground">({d.count} วัน)</span>
                          </span>
                          <span className="font-bold text-foreground">
                            เฉลี่ย ฿{Math.round(avg).toLocaleString("th-TH")}/วัน
                          </span>
                        </div>
                        <div className="h-2 w-full overflow-hidden rounded-full bg-muted">
                          <div
                            className={`h-full rounded-full ${
                              isPeak ? "bg-[#14532D] dark:bg-emerald-400" : "bg-teal-600/70 dark:bg-teal-500/70"
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                      </div>
                    );
                  });
                })()}
              </CardContent>
            </Card>

            <Card className="border-slate-200 shadow-xs dark:border-slate-800 dark:bg-slate-900 lg:col-span-6">
              <CardHeader className="border-b border-slate-100 pb-3 dark:border-slate-800">
                <CardTitle className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
                  <Clock className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
                  ช่วงเวลาพีค &amp; ภาพรวมลูกค้าประจำ (CRM)
                </CardTitle>
                <CardDescription className="text-xs">
                  ความหนาแน่นออเดอร์ POS รายชั่วโมง (09:00–21:00) และสัดส่วนลูกค้าประจำ
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4 p-4">
                <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                  <div className="rounded-lg border border-border bg-muted/35 p-2.5 text-center">
                    <div className="text-[10px] text-muted-foreground">ลูกค้าในระบบ</div>
                    <div className="mt-0.5 text-base font-bold tabular-nums text-foreground">
                      {initialData.crmSummary.totalCustomers.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/35 p-2.5 text-center">
                    <div className="text-[10px] text-muted-foreground">ขาประจำ (2+)</div>
                    <div className="mt-0.5 text-base font-bold tabular-nums text-[#14532D] dark:text-emerald-400">
                      {initialData.crmSummary.repeatCustomers.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/35 p-2.5 text-center">
                    <div className="text-[10px] text-muted-foreground">VIP (5+ ครั้ง)</div>
                    <div className="mt-0.5 text-base font-bold tabular-nums text-amber-600 dark:text-amber-400">
                      {initialData.crmSummary.vipCustomers.toLocaleString()}
                    </div>
                  </div>
                  <div className="rounded-lg border border-border bg-muted/35 p-2.5 text-center">
                    <div className="text-[10px] text-muted-foreground">ต่างชาติ (EN)</div>
                    <div className="mt-0.5 text-base font-bold tabular-nums text-sky-700 dark:text-sky-400">
                      {initialData.crmSummary.foreignCustomers.toLocaleString()}
                    </div>
                  </div>
                </div>

                {(() => {
                  const totalHourly = initialData.peakByHour.reduce((s, h) => s + h.count, 0);
                  const maxHour = Math.max(...initialData.peakByHour.map((h) => h.count), 1);
                  if (totalHourly === 0) {
                    return (
                      <div className="rounded-xl border border-dashed border-border p-4 text-center text-xs text-muted-foreground">
                        <Users className="mx-auto mb-1.5 h-5 w-5 opacity-50" />
                        กราฟช่วงเวลาพีครายชั่วโมงจะอัปเดตอัตโนมัติเมื่อเริ่มรับงานผ่านหน้า POS ใหม่
                      </div>
                    );
                  }
                  return (
                    <div className="grid grid-cols-13 items-end gap-1 pt-2">
                      {initialData.peakByHour.map((h) => {
                        const pct = Math.max(8, Math.round((h.count / maxHour) * 100));
                        return (
                          <div key={h.key} className="flex flex-col items-center gap-1" title={`${h.label} · ${h.count} บิล · ฿${h.revenue.toLocaleString()}`}>
                            <div className="flex h-20 w-full items-end">
                              <div
                                className="w-full rounded-t bg-[#14532D] dark:bg-emerald-500"
                                style={{ height: `${pct}%` }}
                              />
                            </div>
                            <span className="text-[9px] tabular-nums text-muted-foreground">{h.key}</span>
                          </div>
                        );
                      })}
                    </div>
                  );
                })()}
              </CardContent>
            </Card>
          </div>

          {/* ── Package Distribution (Replaced Size with Package) ── */}
          <Card className="border-slate-200 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <CardHeader className="border-b border-slate-100 dark:border-slate-800 pb-3">
              <CardTitle className="text-sm font-bold flex items-center gap-2 text-slate-900 dark:text-slate-100">
                <PieChart className="h-4 w-4 text-teal-700 dark:text-teal-400" />
                สถิติสัดส่วนแพ็กเกจบริการ (Package Distribution)
              </CardTitle>
              <CardDescription className="text-xs text-slate-500 dark:text-slate-400">
                วิเคราะห์สัดส่วนแพ็กเกจบริการจาก {totalShoes.toLocaleString()} คู่ ในช่วงเวลาที่เลือก
              </CardDescription>
            </CardHeader>
            <CardContent className="p-5">
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                {[
                  { label: "Package S (200฿)", count: sizeS, desc: "ทำความสะอาดพื้นฐาน (Basic)" },
                  { label: "Package M (400฿)", count: sizeM, desc: "ทำความสะอาดมาตรฐาน (Standard)" },
                  { label: "Package L (600฿)", count: sizeL, desc: "สปาแบบพรีเมียม (Premium)" },
                  { label: "Package XL (800฿)", count: sizeXL, desc: "บูรณะฟูลเซ็ต (Full Restoration)" },
                ].map((s) => {
                  const pct = totalShoes > 0 ? Math.round((s.count / totalShoes) * 100) : 0;
                  return (
                    <div
                      key={s.label}
                      className="rounded-xl border border-slate-200 p-4 bg-slate-50/50 space-y-2 dark:border-slate-800 dark:bg-slate-800/50"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-xs text-slate-900 dark:text-slate-100">{s.label}</span>
                        <span className="text-xs font-mono font-bold text-teal-700 dark:text-teal-300">{pct}%</span>
                      </div>
                      <div className="text-2xl font-semibold tabular-nums font-mono text-slate-900 dark:text-slate-100">
                        {s.count.toLocaleString()} <span className="text-xs font-normal text-slate-500">คู่</span>
                      </div>
                      <div className="text-[11px] text-slate-400">{s.desc}</div>
                      <div className="h-1.5 w-full rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
                        <div className="h-full bg-teal-600 dark:bg-teal-400 rounded-full" style={{ width: `${pct}%` }} />
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>

          {/* ── Daily Sales Breakdown Table ── */}
          <Card className="border-slate-200 dark:border-slate-700 shadow-sm">
            <CardHeader className="border-b border-slate-100 pb-3 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  รายละเอียดรายรับประจำวัน (Daily Records)
                </CardTitle>
                <CardDescription className="text-xs">
                  แสดง {filteredDaily.length} วันที่บันทึก
                </CardDescription>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto max-h-[450px]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 sticky top-0">
                    <tr>
                      <th className="px-4 py-2.5">วันที่</th>
                      <th className="px-4 py-2.5 text-center">S</th>
                      <th className="px-4 py-2.5 text-center">M</th>
                      <th className="px-4 py-2.5 text-center">L</th>
                      <th className="px-4 py-2.5 text-center">XL</th>
                      <th className="px-4 py-2.5 text-center">รวม (คู่)</th>
                      <th className="px-4 py-2.5 text-right">เงินสด</th>
                      <th className="px-4 py-2.5 text-right">โอนเงิน</th>
                      <th className="px-4 py-2.5 text-right">ยอดรวมสุทธิ</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredDaily.map((d) => (
                      <tr key={d.id} className="hover:bg-slate-50/80">
                        <td className="px-4 py-2.5 font-mono font-bold text-slate-900 dark:text-slate-100">{d.date}</td>
                        <td className="px-4 py-2.5 text-center text-slate-600">{d.sizeS || "-"}</td>
                        <td className="px-4 py-2.5 text-center text-slate-600">{d.sizeM || "-"}</td>
                        <td className="px-4 py-2.5 text-center text-slate-600">{d.sizeL || "-"}</td>
                        <td className="px-4 py-2.5 text-center text-slate-600">{d.sizeXL || "-"}</td>
                        <td className="px-4 py-2.5 text-center font-bold text-emerald-600 dark:text-emerald-400">{d.totalShoes}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-600">฿{d.cashAmount.toLocaleString()}</td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-600">฿{d.transferAmount.toLocaleString()}</td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-teal-900">
                          ฿{d.grandTotal.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </>
      ) : (
        /* ── Full Inventory Stock Status View ── */
        <div className="space-y-6">
          {/* Inventory KPI Summary */}
          <div className="grid gap-4 sm:grid-cols-3">
            <Card
              onClick={() => setStatInventoryFilter("all")}
              className={`border-slate-200 shadow-xs cursor-pointer transition-all ${
                statInventoryFilter === "all"
                  ? "ring-2 ring-teal-500 bg-teal-50/40 border-teal-300"
                  : "hover:border-teal-300"
              }`}
              title="คลิกเพื่อดูสินค้าทั้งหมด"
            >
              <CardContent className="p-5 flex items-center justify-between">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-slate-500">จำนวนรายการสินค้าทั้งหมด</span>
                  <div className="text-2xl font-semibold tabular-nums text-slate-900">
                    {initialData.inventory.totalItemsCount} รายการ
                  </div>
                  <div className="text-[11px] text-slate-400">ครอบคลุมน้ำยาและอุปกรณ์</div>
                </div>
                <div className="rounded-xl bg-emerald-50 dark:bg-emerald-900/20 p-3 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-700">
                  <Boxes className="h-6 w-6" />
                </div>
              </CardContent>
            </Card>

            <Card
              onClick={() => setStatInventoryFilter(statInventoryFilter === "low_stock" ? "all" : "low_stock")}
              className={`border-slate-200 shadow-xs cursor-pointer transition-all ${
                statInventoryFilter === "low_stock"
                  ? "ring-2 ring-rose-500 bg-rose-50/50 border-rose-300 shadow-md"
                  : "hover:border-rose-300"
              }`}
              title={statInventoryFilter === "low_stock" ? "คลิกเพื่อยกเลิกการกรอง" : "คลิกเพื่อดูเฉพาะรายการใกล้หมด"}
            >
              <CardContent className="p-5 flex items-center justify-between">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-slate-500 flex items-center gap-1">
                    สินค้าใกล้หมด / วิกฤต
                    {statInventoryFilter === "low_stock" && (
                      <Badge variant="outline" className="text-[10px] bg-rose-600 text-white font-bold px-1.5 py-0">
                        กำลังกรอง
                      </Badge>
                    )}
                  </span>
                  <div className="text-2xl font-semibold tabular-nums text-rose-600">
                    {initialData.inventory.lowStockCount} รายการ
                  </div>
                  <div className="text-[11px] text-rose-600 font-semibold">
                    {statInventoryFilter === "low_stock" ? "คลิกเพื่อดูทั้งหมด" : "คลิกเพื่อกรองเฉพาะใกล้หมด"}
                  </div>
                </div>
                <div className="rounded-xl bg-rose-50 dark:bg-rose-900/20 p-3 text-rose-600 dark:text-rose-400 border border-rose-200 dark:border-rose-700 border border-rose-100">
                  <AlertTriangle className="h-6 w-6" />
                </div>
              </CardContent>
            </Card>

            <Card className="border-slate-200 dark:border-slate-700 shadow-sm">
              <CardContent className="p-5 flex items-center justify-between">
                <div className="space-y-1">
                  <span className="text-xs font-semibold text-slate-500">มูลค่าสต๊อกคงเหลือรวม</span>
                  <div className="text-2xl font-semibold tabular-nums text-slate-900 dark:text-slate-100 font-mono">
                    ฿{initialData.inventory.totalStockValuation.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                  </div>
                  <div className="text-[11px] text-slate-400">คำนวณตาม Moving Average Cost</div>
                </div>
                <div className="rounded-xl bg-slate-50 p-3 text-slate-700 border border-slate-200">
                  <Wallet className="h-6 w-6" />
                </div>
              </CardContent>
            </Card>
          </div>

          {/* Full Items Table */}
          <Card className="border-slate-200 dark:border-slate-700 shadow-sm">
            <CardHeader className="border-b border-slate-100 pb-3 flex flex-row items-center justify-between">
              <div>
                <CardTitle className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {statInventoryFilter === "low_stock"
                    ? `รายการสินค้าใกล้หมด / ต่ำกว่า Min Alert (${filteredStatInventoryItems.length} รายการ)`
                    : `ตารางแสดงสต๊อกสินค้าทั้งหมด (${initialData.inventory.totalItemsCount} รายการ)`}
                </CardTitle>
                <CardDescription className="text-xs">
                  {statInventoryFilter === "low_stock"
                    ? "กรองเฉพาะสินค้าที่ต้องสั่งซื้อเพิ่มเร่งด่วน"
                    : "รายการน้ำยา สี กาว และอุปกรณ์ในระบบ DD Care Studio"}
                </CardDescription>
              </div>
              <div className="flex items-center gap-2">
                {statInventoryFilter === "low_stock" && (
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => setStatInventoryFilter("all")}
                    className="text-xs h-8 text-rose-700 border-rose-300 bg-rose-50 hover:bg-rose-100 font-bold"
                  >
                    ✕ แสดงทั้งหมด
                  </Button>
                )}
                <Link href="/inventory">
                  <Button size="sm" className="bg-teal-700 hover:bg-emerald-600 text-white text-xs h-8 gap-1">
                    จัดการคลังสินค้า <ArrowUpRight className="h-3.5 w-3.5" />
                  </Button>
                </Link>
              </div>
            </CardHeader>
            <CardContent className="p-0">
              <div className="overflow-x-auto max-h-[500px]">
                <table className="w-full text-left text-xs">
                  <thead className="border-b border-slate-200 bg-slate-50 font-semibold text-slate-600 sticky top-0">
                    <tr>
                      <th className="px-4 py-2.5">ชื่อสินค้า / น้ำยา</th>
                      <th className="px-4 py-2.5">หมวดหมู่</th>
                      <th className="px-4 py-2.5 text-right">ยอดคงเหลือ</th>
                      <th className="px-4 py-2.5 text-right">เกณฑ์ขั้นต่ำ</th>
                      <th className="px-4 py-2.5 text-right">ต้นทุน/หน่วย</th>
                      <th className="px-4 py-2.5 text-right">มูลค่ารวม</th>
                      <th className="px-4 py-2.5 text-center">สถานะสต๊อก</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {filteredStatInventoryItems.map((it) => {
                      const isLow = it.status === "LOW_STOCK" || it.status === "OUT_OF_STOCK" || it.currentQty <= it.minStock;
                      return (
                        <tr key={it.id} className={`hover:bg-slate-50/80 ${isLow ? "bg-rose-50/20" : ""}`}>
                          <td className="px-4 py-2.5 font-bold text-slate-900 dark:text-slate-100">{it.name}</td>
                          <td className="px-4 py-2.5 text-slate-500">{it.category}</td>
                          <td className="px-4 py-2.5 text-right font-mono font-bold text-slate-900 dark:text-slate-100">
                            <span className={isLow ? "text-rose-600 font-semibold tabular-nums" : ""}>
                              {it.currentQty.toLocaleString()} {it.baseUnit}
                            </span>
                          </td>
                          <td className="px-4 py-2.5 text-right font-mono text-slate-400">
                            {it.minStock} {it.baseUnit}
                          </td>
                        <td className="px-4 py-2.5 text-right font-mono text-slate-600">
                          ฿{it.unitCost.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="px-4 py-2.5 text-right font-mono font-bold text-teal-900">
                          ฿{it.totalValuation.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                        </td>
                        <td className="px-4 py-2.5 text-center">
                          <Badge
                            className={`text-[10px] ${
                              it.status === "NORMAL"
                                ? "bg-emerald-100 text-emerald-800 hover:bg-emerald-100"
                                : it.status === "LOW_STOCK"
                                ? "bg-amber-100 text-amber-800 hover:bg-amber-100"
                                : "bg-rose-100 text-rose-800 hover:bg-rose-100"
                            }`}
                          >
                            {it.status === "NORMAL"
                              ? "พร้อมใช้งาน"
                              : it.status === "LOW_STOCK"
                              ? "ใกล้หมด"
                              : "สินค้าหมด"}
                          </Badge>
                        </td>
                      </tr>
                    );
                  })}
                  </tbody>
                </table>
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
