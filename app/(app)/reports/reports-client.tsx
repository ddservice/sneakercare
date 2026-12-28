"use client";

import { fetchAccountantPacket } from "@/app/actions/accountant-handoff";
import { bangkokToday } from "@/lib/purchase-receipts";
import { useState, useTransition } from "react";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { downloadJsonWorkbook, downloadMatrixWorkbook, parseFirstSheet } from "@/lib/spreadsheet";
import {
  bulkImportSales,
  bulkImportStock,
  bulkImportExpenses,
} from "@/app/actions/import-export";
import {
    FileSpreadsheet,
  Download,
  Upload,
  Receipt,
  Boxes,
  Wallet,
  Users,
  CheckCircle2,
  FileDown,
  FileUp,
  ArrowRight,
  Printer,
} from "lucide-react";
import Link from "next/link";
import { errorMessage } from "@/lib/errors";
import { PageHeader } from "@/components/page-header";
import { UnderlineNav } from "@/components/underline-nav";
import type { Tables } from "@/lib/supabase/database.types";
import type { MonthlyCogsRow } from "@/lib/reports";

/** แถวจากไฟล์ Excel/CSV ที่ผู้ใช้อัปโหลด — คีย์คือหัวคอลัมน์ ค่าเป็นอะไรก็ได้ */
type SheetRow = Record<string, unknown>;

type SaleRow = Tables<"sc_sales">;
type ExpenseRow = Tables<"sc_expenses">;

/** รูปแบบที่ page.tsx แบนมาให้แล้ว (join items × item_stock) */
export type ReportStockRow = {
  id: string | null;
  name: string | null;
  category: string | null;
  base_unit: string | null;
  current_qty: number;
  min_stock_level: number;
  avg_unit_cost: number;
};

export function ReportsClient({
  canManageReports,
  salesData,
  stockData,
  expensesData,
  cogsData,
}: {
  canManageReports: boolean;
  salesData: SaleRow[];
  stockData: ReportStockRow[];
  expensesData: ExpenseRow[];
  cogsData: { rows: MonthlyCogsRow[]; total: number; range: { from: string; to: string } };
}) {
  const [activeTab, setActiveTab] = useState<"export" | "import" | "cogs">("export");
  const [isPending, startTransition] = useTransition();

  const [accountantMonth, setAccountantMonth] = useState(bangkokToday().slice(0, 7));
  function exportAccountantPacket() {
    startTransition(async () => {
      try {
        const packet = await fetchAccountantPacket(accountantMonth);
        const rows = (key: string) => (Array.isArray(packet[key]) ? packet[key] as Record<string, unknown>[] : []).map(row => Object.fromEntries(Object.entries(row).map(([k,v]) => [k, typeof v === "object" && v !== null ? JSON.stringify(v) : v])));
        const sales = rows("sales"), payments = rows("payments"), balances = rows("balances"), unmatched = rows("unmatched");
        const sum = (list: Record<string, unknown>[], key: string) => list.reduce((total,row) => total + Number(row[key] || 0),0);
        const opening = balances.filter(row => String(row.date) < `${accountantMonth}-01`).reduce((total,row) => total + Number(row.total_revenue || 0) - Number(row.amount_paid || 0) - Number(row.receipts_before || 0),0);
        const closing = sum(balances,"balance_end");
        const difference = Math.round((opening + sum(sales,"total_revenue") - sum(sales,"amount_paid") - sum(payments,"amount") - closing)*100)/100;
        const totalTransfer = Math.round(sum(sales, "transfer_amount") * 100) / 100;
        const totalCash = Math.round(sum(sales, "cash_amount") * 100) / 100;
        const loanSummary = (packet.director_loans_summary ?? {}) as Record<string, unknown>;
        const filingDue = (packet.tax_filing_due ?? {}) as Record<string, unknown>;

        // สรุปยอดขายแยก โอน vs เงินสด รายวัน (เทียบ Statement ธนาคารได้ทันที)
        const dailyMap = new Map<string, { วันที่: string; ยอดโอน_Statement: number; ยอดเงินสดหน้าร้าน: number; ยอดขายรวม: number; ส่วนลด: number }>();
        for (const s of sales) {
          const d = String(s.date || "");
          if (!d) continue;
          const cur = dailyMap.get(d) ?? { วันที่: d, ยอดโอน_Statement: 0, ยอดเงินสดหน้าร้าน: 0, ยอดขายรวม: 0, ส่วนลด: 0 };
          cur.ยอดโอน_Statement = Math.round((cur.ยอดโอน_Statement + Number(s.transfer_amount || 0)) * 100) / 100;
          cur.ยอดเงินสดหน้าร้าน = Math.round((cur.ยอดเงินสดหน้าร้าน + Number(s.cash_amount || 0)) * 100) / 100;
          cur.ยอดขายรวม = Math.round((cur.ยอดขายรวม + Number(s.total_revenue || 0)) * 100) / 100;
          cur.ส่วนลด = Math.round((cur.ส่วนลด + Number(s.discount || 0)) * 100) / 100;
          dailyMap.set(d, cur);
        }
        const dailyTransferCash = Array.from(dailyMap.values()).sort((a, b) => a.วันที่.localeCompare(b.วันที่));

        const checks = [
          {รายการ:"กิจการ",ค่า:String(packet.tenant_id)}, {รายการ:"เดือน",ค่า:accountantMonth}, {รายการ:"เวลาส่งออก",ค่า:String(packet.generated_at)},
          {รายการ:"กำหนดยื่น ภ.ง.ด.1 / ภ.ง.ด.3 / ประกันสังคม (ออนไลน์)",ค่า:String(filingDue.dueThai || "-")},
          {รายการ:"ยอดขายรวมเดือนนี้",ค่า:sum(sales,"total_revenue")},
          {รายการ:"  — ยอดรับโอนเข้าบัญชีธนาคาร (เทียบ Statement)",ค่า:totalTransfer},
          {รายการ:"  — ยอดรับเงินสดหน้าร้าน",ค่า:totalCash},
          {รายการ:"ลูกหนี้ต้นงวด",ค่า:opening}, {รายการ:"เงินรับ ณ วันขาย",ค่า:sum(sales,"amount_paid")},
          {รายการ:"เงินรับชำระเพิ่มตามวันรับเงินจริง",ค่า:sum(payments,"amount")}, {รายการ:"ลูกหนี้ปลายงวด",ค่า:closing}, {รายการ:"ผลต่างกระทบยอด (ควรเป็น 0)",ค่า:difference},
          {รายการ:"เงินยืมกรรมการคงค้างสะสม ณ สิ้นงวด (รวม)",ค่า:Number(loanSummary.totalOutstandingLoans || 0)},
          {รายการ:"  — ค้างคืนส่วนบัญชีธนาคาร",ค่า:Number(loanSummary.totalOutstandingLoansBank || 0)},
          {รายการ:"  — ค้างคืนส่วนเงินสดบริษัท",ค่า:Number(loanSummary.totalOutstandingLoansCash || 0)},
          {รายการ:"เงินรับยังไม่จับคู่ (รายการสะสมถึงสิ้นงวด)",ค่า:unmatched.length}, {รายการ:"ลูกหนี้ติดลบที่ต้องตรวจ",ค่า:balances.filter(row=>Number(row.balance_end)<0).length},
          {รายการ:"ขอบเขต",ค่า:"ข้อมูลบริหารร้านสำหรับสำนักงานบัญชีตรวจ ไม่ใช่งบการเงินหรือหลักฐานยื่นภาษีสำเร็จ"},
          {รายการ:"เอกสาร",ค่า:"เอกสารกับยอดขายเป็นคนละสายข้อมูล ห้ามบวกรวมซ้ำ ตรวจเลขอ้างอิงและสถานะ VOID/DRAFT ก่อนใช้"},
          {รายการ:"ค่าใช้จ่าย",ค่า:"expense_entries และ opex_source เป็นแหล่งข้อมูลที่อาจมีรายการสะท้อนกัน ห้ามรวมทั้งสองชุดโดยไม่ตัดซ้ำ"},
          {รายการ:"รับซื้อเข้าคลัง",ค่า:"ใบรับซื้อเป็นข้อมูลคลัง ยังไม่ลงค่าใช้จ่ายหรือภาษีซื้ออัตโนมัติ สมุดภาษีซื้อและใบเสร็จลงสมุดส่งทั้งชุดทุกงวดเพื่อดูหลักฐาน ห้ามรวมยอดโดยไม่กรองวันที่"},
        ];
        downloadJsonWorkbook(`ส่งสำนักงานบัญชี_${accountantMonth}.xlsx`, [
          {name:"ตรวจยอดและคำอธิบาย",rows:checks},
          {name:"สรุปโอน_สดรายวัน",rows:dailyTransferCash},
          ...[
            ["capital_movements","เงินทุน_เงินยืมกรรมการ"],
            ["sales","ยอดขาย"],
            ["payments","เงินรับตามวันที่"],
            ["balances","ลูกหนี้สิ้นงวด"],
            ["unmatched","เงินรับยังไม่จับคู่"],
            ["documents","เอกสาร"],
            ["document_lines","รายการในเอกสาร"],
            ["expense_entries","expense_entries"],
            ["opex_source","opex_source"],
            ["purchase_receipts","รับซื้อเข้าคลัง"],
            ["wht_certificates","หัก ณ ที่จ่าย"],
            ["cash_shifts","ปิดกะเงินสด"],
            ["cash_shift_outs","จ่ายย่อยเงินสด"],
            ["verified_slips","สลิปผ่านตรวจอัตโนมัติ"],
            ["purchase_vat_settings","สมุดภาษีซื้อทั้งชุด"],
            ["receipt_posts_all","ใบเสร็จลงสมุดทั้งชุด"],
            ["legacy_expenses","รายจ่ายเก่าสายรายงาน"],
          ].map(([key,name])=>({name,rows:rows(key)})),
        ]);
        if(difference !== 0 || unmatched.length || balances.some(row=>Number(row.balance_end)<0)) toast.warning("ส่งออกแล้ว มีรายการต้องตรวจในชีตตรวจยอดและคำอธิบาย");
        else toast.success("ส่งออกชุดสำนักงานบัญชีแล้ว กรุณาให้ผู้ทำบัญชีตรวจเอกสารประกอบก่อนใช้");
      } catch(err) { toast.error(errorMessage(err,"ส่งออกชุดสำนักงานบัญชีไม่สำเร็จ")); }
    });
  }

  // Import State
  const [importType, setImportType] = useState<"sales" | "stock" | "expenses">("sales");
  const [previewRows, setPreviewRows] = useState<SheetRow[]>([]);
  const [importHeaders, setImportHeaders] = useState<string[]>([]);
  const [rawImportData, setRawImportData] = useState<SheetRow[]>([]);
  const [importFileName, setImportFileName] = useState("");

  // ── EXPORT HANDLERS ──────────────────────────────────────────
  function exportSales() {
    const data = salesData.map((s, idx) => ({
      ลำดับ: idx + 1,
      วันที่: s.date,
      "Package S (200฿)": s.size_s || 0,
      "Package M (400฿)": s.size_m || 0,
      "Package L (600฿)": s.size_l || 0,
      "Package XL (800฿)": s.size_xl || 0,
      บริการเสริม: s.extra_items || "—",
      ยอดก่อนลด: s.grand_total || s.total_revenue || 0,
      ส่วนลด: s.discount || 0,
      ยอดสุทธิ: s.total_revenue || 0,
      ยอดเงินโอน: s.transfer_amount || 0,
      ยอดเงินสด: s.cash_amount || 0,
      ยอดรับชำระจริง: (s.transfer_amount || 0) + (s.cash_amount || 0),
      สถานะชำระ: s.payment_status || "ชำระครบ",
      ผู้บันทึก: s.recorded_by || "Staff",
    }));

    downloadJsonWorkbook(`DD-Management_Sales_Export_${new Date().toISOString().slice(0, 10)}.xlsx`, [
      { name: "DailySales", rows: data },
    ]);
    toast.success("ส่งออกข้อมูลยอดขายเรียบร้อย");
  }

  function exportStock() {
    const data = stockData.map((item, idx) => ({
      ลำดับ: idx + 1,
      รายการวัสดุ: item.name,
      หมวดหมู่: item.category || "ทั่วไป",
      หน่วยนับ: item.base_unit || "ชิ้น",
      คงเหลือจริง: item.current_qty || 0,
      เกณฑ์ขั้นต่ำ: item.min_stock_level || 1,
      ต้นทุนต่อหน่วย: item.avg_unit_cost || 0,
      มูลค่ารวม: (item.current_qty || 0) * (item.avg_unit_cost || 0),
      สถานะ: (item.current_qty || 0) <= (item.min_stock_level || 1) ? "ใกล้หมด" : "ปกติ",
    }));

    downloadJsonWorkbook(`DD-Management_Stock_Export_${new Date().toISOString().slice(0, 10)}.xlsx`, [
      { name: "Inventory", rows: data },
    ]);
    toast.success("ส่งออกข้อมูลคลังสินค้าเรียบร้อย");
  }

  function exportExpenses() {
    const data = expensesData.map((e, idx) => ({
      ลำดับ: idx + 1,
      วันที่: e.date,
      หมวดหมู่: e.category || "ทั่วไป",
      // คอลัมน์จริงของ sc_expenses คือ name/amount — เดิมอ่าน item_name/total_amount
      // ที่ไม่มีอยู่จริง ไฟล์ที่ส่งออกจึงได้ช่อง "รายการ" ว่างและ "จำนวนเงิน" เป็น 0 ทุกแถว
      รายการ: e.name,
      จำนวนเงิน: e.amount ?? 0,
      ช่องทางชำระ: e.pay_method || "เงินสด",
      ผู้บันทึก: e.recorded_by || "Staff",
    }));

    downloadJsonWorkbook(`DD-Management_Expenses_Export_${new Date().toISOString().slice(0, 10)}.xlsx`, [
      { name: "Expenses", rows: data },
    ]);
    toast.success("ส่งออกข้อมูลรายจ่ายเรียบร้อย");
  }

  // ── TEMPLATE DOWNLOAD ─────────────────────────────────────────
  function downloadTemplate(type: "sales" | "stock" | "expenses") {
    let headers: (string | number)[][] = [];
    let fileName = "";

    if (type === "sales") {
      headers = [
        ["วันที่", "Package S", "Package M", "Package L", "Package XL", "ยอดสุทธิ", "ยอดเงินโอน", "ยอดเงินสด", "ส่วนลด"],
        ["2026-08-31", 5, 2, 1, 0, 2400, 2000, 400, 0],
      ];
      fileName = "DD-Management_Sales_Template.xlsx";
    } else if (type === "stock") {
      headers = [
        ["รายการวัสดุ", "หมวดหมู่", "หน่วย", "คงเหลือ", "ราคาต้นทุน", "จุดสั่งซื้อขั้นต่ำ"],
        ["น้ำยาทำความสะอาดขวดใหญ่", "น้ำยาซัก", "ขวด", 20, 150, 5],
      ];
      fileName = "DD-Management_Stock_Template.xlsx";
    } else {
      headers = [
        ["วันที่", "หมวดหมู่", "รายการ", "จำนวนเงิน", "ช่องทางชำระ"],
        ["2026-08-31", "น้ำยา/เคมี", "ซื้อแปรงขัดพิเศษ", 350, "เงินสด"],
      ];
      fileName = "DD-Management_Expenses_Template.xlsx";
    }

    downloadMatrixWorkbook(fileName, { name: "Template", rows: headers });
    toast.success(`ดาวน์โหลดแม่แบบ ${fileName} เรียบร้อย`);
  }

  // ── IMPORT HANDLERS ───────────────────────────────────────────
  function handleFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!/\\.(xlsx|xls|csv)$/i.test(file.name)) {
      toast.error("รองรับเฉพาะไฟล์ .xlsx, .xls หรือ .csv");
      e.target.value = "";
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("ไฟล์ต้องมีขนาดไม่เกิน 5 MB");
      e.target.value = "";
      return;
    }

    setImportFileName(file.name);
    const reader = new FileReader();

    reader.onload = (evt) => {
      try {
        const buffer = evt.target?.result;
        if (!(buffer instanceof ArrayBuffer)) {
          toast.error("ไม่สามารถอ่านไฟล์ได้");
          return;
        }
        const { headers, rows: dataRows } = parseFirstSheet(buffer) as {
          headers: string[];
          rows: SheetRow[];
        };
        if (headers.length === 0 || dataRows.length === 0) {
          toast.error("ไฟล์ไม่มีข้อมูลหรือรูปแบบไม่ถูกต้อง");
          return;
        }

        setImportHeaders(headers);
        setPreviewRows(dataRows.slice(0, 5));
        setRawImportData(dataRows);
        toast.info(`ตรวจพบข้อมูลทั้งหมด ${dataRows.length} แถว พร้อมนำเข้า`);
      } catch (err) {
        toast.error("ไม่สามารถอ่านไฟล์ได้: " + errorMessage(err));
      }
    };

    reader.readAsArrayBuffer(file);
  }

  function handleExecuteImport() {
    if (rawImportData.length === 0) {
      toast.error("กรุณาเลือกไฟล์ที่มีข้อมูล");
      return;
    }

    startTransition(async () => {
      let res;
      if (importType === "sales") {
        res = await bulkImportSales(rawImportData);
      } else if (importType === "stock") {
        res = await bulkImportStock(rawImportData);
      } else {
        res = await bulkImportExpenses(rawImportData);
      }

      if (res.success) {
        toast.success(`นำเข้าข้อมูลสำเร็จ ${res.imported} รายการ (ล้มเหลว ${res.failed})`);
        setPreviewRows([]);
        setRawImportData([]);
        setImportFileName("");
      } else {
        toast.error(`เกิดข้อผิดพลาด: ${res.errors.join(", ")}`);
      }
    });
  }

  return (
    <div className="space-y-8">
      <PageHeader
        title="นำเข้า / ส่งออก"
        description="ส่งออก Excel/CSV ทุกโมดูล นำเข้าข้อมูลแบบกลุ่ม และรายงานต้นทุนวัสดุ"
      />

      <UnderlineNav
        aria-label="เมนูนำเข้าส่งออก"
        value={activeTab}
        onChange={(id) => setActiveTab(id as "export" | "import" | "cogs")}
        items={[
          { id: "export", label: "ส่งออก", icon: Download },
          ...(canManageReports ? [{ id: "import", label: "นำเข้า", icon: Upload }] : []),
          { id: "cogs", label: "รายงานต้นทุน", icon: FileSpreadsheet },
        ]}
      />

      {/* ── TAB 1: EXPORT HUB ── */}
      {activeTab === "export" && (
        <div className="space-y-6">
          {canManageReports && <Card>
            <CardHeader><CardTitle>ส่งสำนักงานบัญชี</CardTitle><CardDescription>รายการขาย เงินรับตามวันจริง ลูกหนี้ และเอกสารประกอบ พร้อมผลต่างกระทบยอด แยกข้อมูลแต่ละกิจการ</CardDescription></CardHeader>
            <CardContent className="flex flex-wrap items-end gap-3">
              <div><Label htmlFor="accountant-month">เดือนที่ส่ง</Label><Input id="accountant-month" type="month" value={accountantMonth} onChange={e=>setAccountantMonth(e.target.value)} /></div>
              <Button disabled={isPending} onClick={exportAccountantPacket}><Download className="mr-2 h-4 w-4" />ดาวน์โหลดชุดสำนักงานบัญชี</Button>
              <p className="w-full text-sm text-muted-foreground">ตรวจชีตแรกก่อนส่ง หากยอดไม่ตรงหรือมีเงินรับยังไม่จับคู่ ให้ตรวจหลักฐานร่วมกับผู้ทำบัญชี</p>
            </CardContent>
          </Card>}
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {/* 1. Sales Export */}
            <Card className="border-teal-200 shadow-xs hover:border-teal-400 transition-all">
              <CardHeader className="p-4 bg-teal-50/50 border-b border-teal-100">
                <div className="flex items-center justify-between">
                  <Receipt className="h-6 w-6 text-teal-700" />
                  <Badge variant="outline" className="bg-teal-100 text-teal-900 border-teal-300 text-[10px]">
                    {salesData.length} รายการ
                  </Badge>
                </div>
                <CardTitle className="text-sm font-bold text-slate-900 pt-2">ข้อมูลยอดขายรายวัน</CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  สถิติจำนวนคู่ S/M/L/XL, เงินโอน, เงินสด, ส่วนลด
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 pt-3">
                <Button
                  onClick={exportSales}
                  className="w-full text-xs h-8 gap-1.5"
                >
                  <Download className="h-3.5 w-3.5" /> ดาวน์โหลด Excel (.xlsx)
                </Button>
              </CardContent>
            </Card>

            {/* 2. Stock Export */}
            <Card className="border-slate-200 shadow-xs hover:border-slate-400 transition-all">
              <CardHeader className="p-4 bg-slate-50 border-b border-slate-100">
                <div className="flex items-center justify-between">
                  <Boxes className="h-6 w-6 text-slate-700" />
                  <Badge variant="outline" className="bg-slate-100 text-slate-800 border-slate-300 text-[10px]">
                    {stockData.length} รายการ
                  </Badge>
                </div>
                <CardTitle className="text-sm font-bold text-slate-900 pt-2">คลังสินค้า & สต๊อกน้ำยา</CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  ยอดคงเหลือ, หน่วยนับ, ต้นทุนถัวเฉลี่ย, จุดสั่งซื้อ
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 pt-3">
                <Button
                  onClick={exportStock}
                  className="w-full text-xs h-8 gap-1.5"
                >
                  <Download className="h-3.5 w-3.5" /> ดาวน์โหลด Excel (.xlsx)
                </Button>
              </CardContent>
            </Card>

            {/* 3. Expenses Export */}
            <Card className="border-amber-200 shadow-xs hover:border-amber-400 transition-all">
              <CardHeader className="p-4 bg-amber-50/50 border-b border-amber-100">
                <div className="flex items-center justify-between">
                  <Wallet className="h-6 w-6 text-amber-700" />
                  <Badge variant="outline" className="bg-amber-100 text-amber-900 border-amber-300 text-[10px]">
                    {expensesData.length} รายการ
                  </Badge>
                </div>
                <CardTitle className="text-sm font-bold text-slate-900 pt-2">รายจ่ายเก่า (สายรายงาน)</CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  ค่าใช้จ่ายหน้าร้าน, ค่าดำเนินงาน, หมวดหมู่, ช่องทางชำระ
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 pt-3">
                <Button
                  onClick={exportExpenses}
                  className="w-full text-xs h-8 gap-1.5"
                >
                  <Download className="h-3.5 w-3.5" /> ดาวน์โหลด Excel (.xlsx)
                </Button>
              </CardContent>
            </Card>

            {/* 4. Staff & Roster Export */}
            <Card className="border-indigo-200 shadow-xs hover:border-indigo-400 transition-all">
              <CardHeader className="p-4 bg-indigo-50/50 border-b border-indigo-100">
                <div className="flex items-center justify-between">
                  <Users className="h-6 w-6 text-indigo-700" />
                  <Badge variant="outline" className="bg-indigo-100 text-indigo-900 border-indigo-300 text-[10px]">
                    ตารางเวร
                  </Badge>
                </div>
                <CardTitle className="text-sm font-bold text-slate-900 pt-2">ตารางเวร & เงินเดือน</CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  ตารางกะรายวัน, วันหยุดแรงงาน, เงินเดือน/ค่าแรงรายวัน
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 pt-3">
                <Link href="/roster">
                  <Button className="w-full text-xs h-8 gap-1.5">
                    <ArrowRight className="h-3.5 w-3.5" /> ไปที่หน้า Roster & Export
                  </Button>
                </Link>
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* ── TAB 2: IMPORT HUB ── */}
      {activeTab === "import" && (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Left: Template Download & Select Type (4 Cols) */}
          <div className="lg:col-span-4 space-y-4">
            <Card className="border-slate-200 dark:border-slate-700 shadow-sm">
              <CardHeader className="p-4 bg-slate-50 border-b border-slate-100">
                <CardTitle className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <FileDown className="h-4 w-4 text-teal-700" /> ดาวน์โหลดเทมเพลต (Templates)
                </CardTitle>
                <CardDescription className="text-xs text-slate-500">
                  ดาวน์โหลดไฟล์ตัวอย่างมาตรฐานไปกรอกก่อนนำเข้า
                </CardDescription>
              </CardHeader>
              <CardContent className="p-4 space-y-2.5">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => downloadTemplate("sales")}
                  className="w-full justify-start text-xs h-9 gap-2 border-teal-200 text-teal-900 hover:bg-teal-50 font-semibold"
                >
                  <Receipt className="h-4 w-4 text-teal-700" /> เทมเพลตยอดขาย (.xlsx)
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => downloadTemplate("stock")}
                  className="w-full justify-start text-xs h-9 gap-2 border-slate-200 text-slate-900 hover:bg-slate-50 font-semibold"
                >
                  <Boxes className="h-4 w-4 text-slate-700" /> เทมเพลตคลังสินค้า (.xlsx)
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => downloadTemplate("expenses")}
                  className="w-full justify-start text-xs h-9 gap-2 border-amber-200 text-amber-900 hover:bg-amber-50 font-semibold"
                >
                  <Wallet className="h-4 w-4 text-amber-700" /> เทมเพลตรายจ่าย (.xlsx)
                </Button>
              </CardContent>
            </Card>
          </div>

          {/* Right: Upload & Preview (8 Cols) */}
          <div className="lg:col-span-8 space-y-4">
            <Card className="border-teal-200 shadow-sm">
              <CardHeader className="p-4 bg-teal-50/60 border-b border-teal-100">
                <CardTitle className="text-sm font-bold text-teal-950 flex items-center gap-1.5">
                  <FileUp className="h-4 w-4 text-teal-700" /> อัปโหลดและนำเข้าข้อมูลเข้าสู่ระบบ
                </CardTitle>
                <CardDescription className="text-xs text-teal-800">
                  เลือกประเภทข้อมูลและอัปโหลดไฟล์ Excel (.xlsx) หรือ CSV
                </CardDescription>
              </CardHeader>
              <CardContent className="p-5 space-y-4">
                <p className="text-sm text-amber-800">ไฟล์ยอดขายนำเข้าได้เฉพาะวันที่ยังไม่มีรายการ ส่วนสต๊อกให้ใช้ <Link href="/stock-in" className="underline">รับซื้อเข้าคลัง</Link> / <Link href="/adjustments" className="underline">ปรับยอดตรวจนับ</Link> และรายจ่ายให้บันทึกที่ <Link href="/expenses" className="underline">ค่าใช้จ่าย</Link> เพื่อเก็บประวัติครบ</p>
                {/* Select Import Category */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">เลือกประเภทข้อมูลที่ต้องการนำเข้า</Label>
                  <div className="grid grid-cols-3 gap-2">
                    <button
                      type="button"
                      onClick={() => setImportType("sales")}
                      className={`p-2.5 rounded-lg border text-xs font-bold text-center transition-all ${
                        importType === "sales"
                          ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      📊 ยอดขายรายวัน
                    </button>
                    <button
                      type="button"
                      disabled title="ใช้รับซื้อเข้าคลังหรือปรับยอดตรวจนับแทน"
                      className={`p-2.5 rounded-lg border text-xs font-bold text-center transition-all ${
                        importType === "stock"
                          ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      📦 คลังสินค้า
                    </button>
                    <button
                      type="button"
                      disabled title="บันทึกจากหน้าค่าใช้จ่ายเพื่อให้เข้ายอดหลัก"
                      className={`p-2.5 rounded-lg border text-xs font-bold text-center transition-all ${
                        importType === "expenses"
                          ? "bg-slate-900 text-white border-slate-900 shadow-xs"
                          : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50"
                      }`}
                    >
                      🧾 รายจ่าย
                    </button>
                  </div>
                </div>

                {/* File Upload Input */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">เลือกไฟล์ Excel / CSV</Label>
                  <Input
                    type="file"
                    accept=".xlsx, .xls, .csv"
                    onChange={handleFileSelected}
                    className="h-10 text-xs bg-white cursor-pointer"
                  />
                  {importFileName && (
                    <div className="text-xs text-teal-800 font-semibold flex items-center gap-1 pt-1">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" /> ไฟล์ที่เลือก: {importFileName}
                    </div>
                  )}
                </div>

                {/* Preview Table */}
                {previewRows.length > 0 && (
                  <div className="space-y-2 pt-2 border-t border-slate-200">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-bold text-slate-900">
                        ตัวอย่างข้อมูล 5 แถวแรก (ทั้งหมด {rawImportData.length} แถว):
                      </span>
                    </div>
                    <div className="rounded-lg border border-slate-200 bg-white overflow-x-auto">
                      <table className="w-full text-[11px]">
                        <thead className="bg-slate-100 font-bold text-slate-700 border-b border-slate-200">
                          <tr>
                            {importHeaders.map((h, i) => (
                              <th key={i} className="px-2.5 py-1.5 text-left whitespace-nowrap">
                                {h}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {previewRows.map((r, rowIdx) => (
                            <tr key={rowIdx} className="hover:bg-slate-50">
                              {importHeaders.map((h, colIdx) => (
                                <td key={colIdx} className="px-2.5 py-1.5 whitespace-nowrap text-slate-800">
                                  {r[h] !== undefined ? String(r[h]) : "—"}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>

                    <div className="pt-2 flex justify-end">
                      <Button
                        type="button"
                        disabled={isPending}
                        onClick={handleExecuteImport}
                        className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs h-9 px-4 gap-1.5 shadow-md"
                      >
                        {isPending ? (
                          "กำลังนำเข้าข้อมูล..."
                        ) : (
                          <>
                            <Upload className="h-4 w-4" /> ยืนยันการนำเข้า {rawImportData.length} แถว
                          </>
                        )}
                      </Button>
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {/* ── TAB 3: MONTHLY COGS TABLE ── */}
      {activeTab === "cogs" && (
        <Card className="printable-area border-slate-200 shadow-sm">
          <CardHeader className="p-4 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
            <div>
              <CardTitle className="text-sm font-bold text-slate-900">
                รายงานต้นทุนวัสดุที่ใช้ไป (COGS) รายเดือน
              </CardTitle>
              <CardDescription className="text-xs text-slate-500">
                สรุปบัญชีต้นทุนคลังสินค้าตามช่วงเดือนที่เลือก (DD Care Studio)
              </CardDescription>
            </div>
            <div className="flex items-center gap-3">
              <div className="font-semibold tabular-nums text-slate-900 text-sm">
                รวมทั้งสิ้น: ฿{cogsData.total.toLocaleString("th-TH", { minimumFractionDigits: 2 })}
              </div>
              <Button
                size="sm"
                onClick={() => window.print()}
                variant="outline"
                className="no-print h-8 text-xs font-bold gap-1.5"
              >
                <Printer className="h-3.5 w-3.5" /> พิมพ์รายงาน (A4)
              </Button>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            <table className="w-full text-xs">
              <thead className="border-b border-slate-200 bg-slate-50 text-[11px] font-medium uppercase tracking-wide text-slate-500">
                <tr>
                  <th className="px-4 py-2.5 text-left">เดือน</th>
                  <th className="px-4 py-2.5 text-right">ต้นทุนรวม (บาท)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200">
                {cogsData.rows.map((row, idx) => (
                  <tr key={idx} className="hover:bg-slate-50">
                    <td className="px-4 py-2.5 text-slate-700">{row.month}</td>
                    <td className="px-4 py-2.5 text-right tabular-nums font-medium text-slate-900">
                      ฿{Number(row.cogs || 0).toLocaleString("th-TH", { minimumFractionDigits: 2 })}
                    </td>
                  </tr>
                ))}
                {cogsData.rows.length === 0 && (
                  <tr>
                    <td colSpan={2} className="px-4 py-8 text-center text-slate-400">
                      ไม่พบข้อมูลต้นทุนในช่วงเวลานี้
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
