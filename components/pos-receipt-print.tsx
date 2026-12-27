"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { PrintModalPortal } from "@/components/print-modal-portal";
import { ModalBackdrop } from "@/components/modal-shell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { parseItemModel } from "@/lib/service-categories";
import { formatThaiFullDate } from "@/lib/order-urgency";
import { thaiBahtText } from "@/lib/bahttext";
import { settleInclusiveVat } from "@/lib/money";
import type { ShopProfile } from "@/app/actions/shop-settings";
import { Globe, Printer, Receipt, Tag, FileText, X } from "lucide-react";

export type PrintableOrderServiceLine = {
  name: string;
  price: number;
  quantity?: number;
};

export type PrintablePosOrder = {
  id: string;
  order_no: string;
  receipt_no?: string | null;
  public_token: string | null;
  customer_name: string;
  customer_phone: string;
  shoe_brand: string | null;
  shoe_model: string | null;
  shoe_color: string | null;
  shoe_size: string | null;
  payment_method: string;
  gross_amount: number;
  discount_amount: number;
  net_amount: number;
  received_at: string;
  paid_at?: string | null;
  due_date: string | null;
  notes: string | null;
  services: PrintableOrderServiceLine[];
};

export type PrintFormat = "slip58" | "tag58" | "a4";

const PAYMENT_LABEL: Record<string, string> = {
  cash: "เงินสด (CA)",
  transfer: "โอนเงิน (TR)",
  credit: "บัตรเครดิต (CR)",
  mixed: "สด+โอน (MX)",
  unpaid: "ชำระตอนรับสินค้า",
};

const PAYMENT_LABEL_EN: Record<string, string> = {
  cash: "Cash (CA)",
  transfer: "Bank Transfer (TR)",
  credit: "Credit Card (CR)",
  mixed: "Cash + Transfer (MX)",
  unpaid: "Pay on Pickup",
};

function looksEnglishName(name: string): boolean {
  const s = name.trim();
  return s.length >= 2 && /^[A-Za-z0-9\s.,'()-]+$/.test(s) && /[A-Za-z]{2,}/.test(s);
}

function formatEnDate(iso: string | null | undefined): string {
  if (!iso) return "-";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

function fmtBaht(n: number) {
  return n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export function PosReceiptPrintModal({
  order,
  shopProfile,
  initialFormat = "slip58",
  onClose,
}: {
  order: PrintablePosOrder;
  shopProfile: ShopProfile;
  initialFormat?: PrintFormat;
  onClose: () => void;
}) {
  const [format, setFormat] = useState<PrintFormat>(initialFormat);
  const [lang, setLang] = useState<"th" | "en">(() =>
    looksEnglishName(order.customer_name) ? "en" : "th"
  );
  const [copyType, setCopyType] = useState<"original" | "copy">("original");
  const [customerAddress, setCustomerAddress] = useState("");
  const [customerTaxId, setCustomerTaxId] = useState("");
  const [qrState, setQrState] = useState<{ token: string; url: string } | null>(null);

  useEffect(() => {
    const token = order.public_token;
    if (!token || typeof window === "undefined") return;
    let active = true;
    const trackUrl = `${window.location.origin}/track/${token}`;
    QRCode.toDataURL(trackUrl, {
      width: 180,
      margin: 1,
      errorCorrectionLevel: "M",
      color: { dark: "#000000", light: "#FFFFFF" },
    })
      .then((url) => {
        if (active) setQrState({ token, url });
      })
      .catch(() => {
        if (active) setQrState(null);
      });
    return () => {
      active = false;
    };
  }, [order.public_token]);

  const qrUrl = qrState && qrState.token === order.public_token ? qrState.url : null;
  const parsed = parseItemModel(order.shoe_model);
  const itemDesc = [parsed.typeLabel, order.shoe_brand, parsed.cleanModel, order.shoe_color]
    .filter(Boolean)
    .join(" · ");
  const isPaid = order.payment_method !== "unpaid";
  const isThermal = format === "slip58" || format === "tag58";
  const isEn = lang === "en";
  const displayReceiptNo = order.receipt_no || order.order_no;
  const hasSeparateOrderRef = Boolean(order.receipt_no && order.receipt_no !== order.order_no);
  const issueDateStr = isEn
    ? formatEnDate(order.paid_at || order.received_at)
    : formatThaiFullDate(order.paid_at || order.received_at);
  const dueDateStr = order.due_date
    ? isEn
      ? formatEnDate(order.due_date)
      : formatThaiFullDate(order.due_date)
    : isEn
      ? "TBD"
      : "ยังไม่ระบุ";
  const vatBreakdown =
    shopProfile.vatRegistered && isPaid && order.net_amount > 0
      ? settleInclusiveVat(order.net_amount, "7")
      : null;

  return (
    <PrintModalPortal>
      {isThermal && (
        <style>{`
          @media print {
            @page { size: 58mm auto; margin: 1.5mm; }
            #print-portal-root .printable-58mm {
              width: 54mm !important;
              max-width: 54mm !important;
              margin: 0 auto !important;
              padding: 0 !important;
            }
          }
        `}</style>
      )}
      <ModalBackdrop onClose={onClose} className="print:static print:block print:bg-white print:p-0">
        <div className="my-auto w-full max-w-4xl overflow-hidden rounded-2xl border border-border bg-card shadow-xl print:m-0 print:max-w-none print:rounded-none print:border-0 print:bg-white print:shadow-none">
          {/* Screen Controls Header (Hidden when printing) */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-muted/40 px-4 py-3 print:hidden">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: "slip58", label: "สลิป 58mm", icon: Receipt },
                  { id: "tag58", label: "แท็กติดของ 58mm", icon: Tag },
                  { id: "a4", label: "ใบเสร็จทางการ A4", icon: FileText },
                ] as const
              ).map((tab) => {
                const Icon = tab.icon;
                const active = format === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFormat(tab.id)}
                    className={`inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold transition-colors ${
                      active
                        ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                        : "border-border bg-card text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {tab.label}
                  </button>
                );
              })}

              <div className="ml-1 inline-flex items-center rounded-lg border border-border bg-card p-0.5 text-[11px]">
                <Globe className="mx-1.5 h-3.5 w-3.5 text-muted-foreground" />
                <button
                  type="button"
                  onClick={() => setLang("th")}
                  className={`h-7 rounded-md px-2 font-semibold ${
                    lang === "th"
                      ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  TH
                </button>
                <button
                  type="button"
                  onClick={() => setLang("en")}
                  className={`h-7 rounded-md px-2 font-semibold ${
                    lang === "en"
                      ? "bg-[#14532D] text-white dark:bg-emerald-500 dark:text-[#0C1610]"
                      : "text-muted-foreground hover:text-foreground"
                  }`}
                >
                  EN
                </button>
              </div>

              {format === "a4" && isPaid && (
                <div className="ml-1 inline-flex rounded-lg border border-border bg-card p-0.5 text-[11px]">
                  <button
                    type="button"
                    onClick={() => setCopyType("original")}
                    className={`h-7 rounded-md px-2.5 font-medium ${
                      copyType === "original"
                        ? "bg-foreground text-background"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    ต้นฉบับ
                  </button>
                  <button
                    type="button"
                    onClick={() => setCopyType("copy")}
                    className={`h-7 rounded-md px-2.5 font-medium ${
                      copyType === "copy"
                        ? "bg-foreground text-background"
                        : "text-muted-foreground hover:text-foreground"
                    }`}
                  >
                    สำเนา
                  </button>
                </div>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                onClick={() => window.print()}
                className="h-9 gap-1.5 bg-[#14532D] px-4 text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
              >
                <Printer className="h-3.5 w-3.5" /> สั่งพิมพ์
              </Button>
              <button
                type="button"
                onClick={onClose}
                aria-label="ปิดหน้าต่างพิมพ์"
                className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Contextual Options Bar (Hidden when printing) */}
          {isThermal ? (
            <div className="border-b border-border bg-muted/25 px-4 py-2 text-[11px] text-muted-foreground print:hidden">
              รองรับเครื่องพิมพ์ความร้อน 58mm — เลขหัวบิลแยกอัตโนมัติ (<strong>TR</strong> = เงินโอน · <strong>CA</strong> = เงินสด · <strong>CR</strong> = บัตร) · ต่อลิ้นชักเก็บเงินหลังเครื่องพิมพ์และเปิด «Open Cash Drawer» ในไดรเวอร์ ลิ้นชักจะเด้งออกอัตโนมัติหลังพิมพ์
            </div>
          ) : (
            <div className="grid gap-2 border-b border-border bg-muted/25 px-4 py-2.5 sm:grid-cols-2 print:hidden">
              <Input
                value={customerTaxId}
                onChange={(e) => setCustomerTaxId(e.target.value)}
                placeholder="เลขผู้เสียภาษีลูกค้า (ไม่บังคับ — กรอกเมื่อลูกค้าขอบิลเต็มรูป)"
                className="h-8 bg-card text-xs"
              />
              <Input
                value={customerAddress}
                onChange={(e) => setCustomerAddress(e.target.value)}
                placeholder="ที่อยู่ลูกค้าบนใบเสร็จ (ไม่บังคับ)"
                className="h-8 bg-card text-xs"
              />
            </div>
          )}

          {/* Print Preview Canvas */}
          <div className="max-h-[72vh] overflow-y-auto bg-muted/30 p-4 sm:p-6 print:max-h-none print:overflow-visible print:bg-white print:p-0">
            {/* ── FORMAT 1: 58mm THERMAL SLIP ── */}
            {format === "slip58" && (
              <div className="printable-area printable-58mm mx-auto w-[224px] rounded-lg border border-border bg-white p-3 text-[11px] leading-snug text-black shadow-xs print:rounded-none print:border-0 print:shadow-none">
                <div className="text-center">
                  {shopProfile.logoUrl && (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={shopProfile.logoUrl}
                      alt={shopProfile.name}
                      className="mx-auto mb-1 h-9 w-auto max-w-[110px] object-contain grayscale"
                    />
                  )}
                  <div className="text-[13px] font-bold">{shopProfile.name}</div>
                  {shopProfile.vatBranchName && (
                    <div className="text-[10px]">สาขา: {shopProfile.vatBranchName}</div>
                  )}
                  {shopProfile.phone && <div className="text-[10px]">โทร {shopProfile.phone}</div>}
                  {shopProfile.taxId && shopProfile.taxId !== "-" && (
                    <div className="text-[9px]">TAX ID: {shopProfile.taxId}</div>
                  )}
                  <div className="mt-1 border-y border-dashed border-black py-1 text-[11px] font-bold">
                    {isEn
                      ? isPaid
                        ? "RECEIPT (ABBREVIATED)"
                        : "JOB TICKET (UNPAID)"
                      : isPaid
                        ? "ใบเสร็จรับเงินอย่างย่อ"
                        : "ใบรับงาน (ยังไม่ชำระเงิน)"}
                  </div>
                </div>

                <div className="mt-2 space-y-0.5 text-[10px]">
                  <div className="flex justify-between">
                    <span>{isEn ? (isPaid ? "Receipt No:" : "Job No:") : isPaid ? "เลขที่ใบเสร็จ:" : "เลขที่ใบงาน:"}</span>
                    <span className="font-mono font-bold">{displayReceiptNo}</span>
                  </div>
                  {hasSeparateOrderRef && (
                    <div className="flex justify-between">
                      <span>{isEn ? "Job Ref:" : "อ้างอิงใบงาน:"}</span>
                      <span className="font-mono">{order.order_no}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>{isEn ? "Date:" : "วันที่:"}</span>
                    <span>{issueDateStr}</span>
                  </div>
                  {order.due_date && (
                    <div className="flex justify-between font-bold">
                      <span>{isEn ? "Pickup Due:" : "กำหนดรับ:"}</span>
                      <span>{dueDateStr}</span>
                    </div>
                  )}
                  <div className="flex justify-between">
                    <span>{isEn ? "Customer:" : "ลูกค้า:"}</span>
                    <span className="truncate pl-2 font-semibold">{order.customer_name}</span>
                  </div>
                </div>

                <div className="my-1.5 border-t border-dashed border-black pt-1.5 text-[10px]">
                  <div className="font-semibold">{itemDesc || "-"}</div>
                  {order.shoe_size && <div>{isEn ? "Size:" : "ไซซ์/ขนาด:"} {order.shoe_size}</div>}
                </div>

                <div className="border-t border-dashed border-black pt-1.5 text-[10px]">
                  {order.services.length > 0 ? (
                    order.services.map((s, idx) => (
                      <div key={`${s.name}-${idx}`} className="flex justify-between gap-1 py-0.5">
                        <span className="flex-1">
                          {s.name}
                          {(s.quantity ?? 1) > 1 ? ` ×${s.quantity}` : ""}
                        </span>
                        <span className="shrink-0 tabular-nums">
                          {fmtBaht(s.price * (s.quantity ?? 1))}
                        </span>
                      </div>
                    ))
                  ) : (
                    <div className="flex justify-between py-0.5">
                      <span>{isEn ? "Shoe & Bag Care Service" : "ค่าบริการดูแลรักษา"}</span>
                      <span className="tabular-nums">{fmtBaht(order.gross_amount)}</span>
                    </div>
                  )}
                </div>

                <div className="mt-1.5 space-y-0.5 border-t border-dashed border-black pt-1.5 text-[10px]">
                  {order.discount_amount > 0 && (
                    <>
                      <div className="flex justify-between">
                        <span>{isEn ? "Subtotal" : "ยอดรวม"}</span>
                        <span className="tabular-nums">{fmtBaht(order.gross_amount)}</span>
                      </div>
                      <div className="flex justify-between">
                        <span>{isEn ? "Discount" : "ส่วนลด"}</span>
                        <span className="tabular-nums">-{fmtBaht(order.discount_amount)}</span>
                      </div>
                    </>
                  )}
                  {vatBreakdown && (
                    <>
                      <div className="flex justify-between text-[9px]">
                        <span>{isEn ? "Before VAT" : "มูลค่าก่อน VAT"}</span>
                        <span className="tabular-nums">{fmtBaht(Number(vatBreakdown.subtotal))}</span>
                      </div>
                      <div className="flex justify-between text-[9px]">
                        <span>VAT 7%</span>
                        <span className="tabular-nums">{fmtBaht(Number(vatBreakdown.vatAmount))}</span>
                      </div>
                    </>
                  )}
                  <div className="flex justify-between text-[13px] font-bold">
                    <span>{isEn ? "TOTAL" : "ยอดสุทธิ"}</span>
                    <span className="tabular-nums">฿{fmtBaht(order.net_amount)}</span>
                  </div>
                  <div className="flex justify-between">
                    <span>{isEn ? "Payment:" : "ช่องทาง:"}</span>
                    <span className="font-semibold">
                      {(isEn ? PAYMENT_LABEL_EN : PAYMENT_LABEL)[order.payment_method] ?? order.payment_method}
                    </span>
                  </div>
                </div>

                {order.notes && (
                  <div className="mt-1.5 border-t border-dashed border-black pt-1 text-[10px]">
                    <span className="font-semibold">{isEn ? "Note:" : "หมายเหตุ:"}</span> {order.notes}
                  </div>
                )}

                {qrUrl && (
                  <div className="mt-2 border-t border-dashed border-black pt-2 text-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={qrUrl} alt="QR Status Tracking" className="mx-auto h-24 w-24" />
                    <div className="mt-1 text-[9px] font-semibold">
                      {isEn
                        ? "Scan to track status & Before/After photos"
                        : "สแกนติดตามสถานะงานและรูปก่อน-หลัง"}
                    </div>
                  </div>
                )}

                <div className="mt-2 text-center text-[9px]">
                  {isEn ? "Thank you for trusting our care!" : "ขอบคุณที่ใช้บริการครับ"}
                </div>
              </div>
            )}

            {/* ── FORMAT 2: 58mm ITEM TAG (สำหรับหนีบ/สอดรองเท้า-กระเป๋า) ── */}
            {format === "tag58" && (
              <div className="printable-area printable-58mm mx-auto w-[224px] rounded-lg border border-border bg-white p-3 text-[11px] leading-snug text-black shadow-xs print:rounded-none print:border-0 print:shadow-none">
                <div className="border-b-2 border-black pb-1.5 text-center">
                  <div className="text-[10px] font-semibold">ป้ายติดงาน (WORKSHOP TAG)</div>
                  <div className="mt-0.5 font-mono text-[15px] font-bold tracking-tight">
                    {displayReceiptNo}
                  </div>
                  {hasSeparateOrderRef && (
                    <div className="font-mono text-[10px]">REF: {order.order_no}</div>
                  )}
                </div>

                <div className="mt-2 rounded border border-black p-1.5 text-center">
                  <div className="text-[9px] uppercase">กำหนดนัดรับ</div>
                  <div className="text-[14px] font-bold">
                    {order.due_date ? formatThaiFullDate(order.due_date) : "ยังไม่ระบุ"}
                  </div>
                </div>

                <div className="mt-2 space-y-0.5 text-[11px]">
                  <div className="font-bold">{order.customer_name}</div>
                  <div className="font-mono text-[10px]">{order.customer_phone}</div>
                  <div className="pt-1 font-semibold">{itemDesc || "-"}</div>
                  {order.shoe_size && <div className="text-[10px]">ไซซ์/ขนาด: {order.shoe_size}</div>}
                </div>

                <div className="mt-2 border-t border-dashed border-black pt-1.5 text-[10px]">
                  <div className="font-bold">รายการที่ต้องทำ:</div>
                  <ul className="mt-0.5 space-y-0.5">
                    {order.services.length > 0 ? (
                      order.services.map((s, idx) => (
                        <li key={`${s.name}-${idx}`}>
                          [ ] {s.name}
                          {(s.quantity ?? 1) > 1 ? ` ×${s.quantity}` : ""}
                        </li>
                      ))
                    ) : (
                      <li>[ ] งานบริการตามใบรับงาน</li>
                    )}
                  </ul>
                </div>

                {order.notes && (
                  <div className="mt-2 border-t border-dashed border-black pt-1.5 text-[10px]">
                    <div className="font-bold">ตำหนิ / หมายเหตุ:</div>
                    <div>{order.notes}</div>
                  </div>
                )}
              </div>
            )}

            {/* ── FORMAT 3: FORMAL THAI A4 OFFICIAL RECEIPT ── */}
            {format === "a4" && (
              <div className="printable-area mx-auto w-full max-w-[210mm] rounded-lg border border-border bg-white p-6 text-xs text-black shadow-xs sm:p-8 print:rounded-none print:border-0 print:p-0 print:shadow-none">
                {/* Official Top Header */}
                <div className="flex items-start justify-between gap-4 border-b-2 border-black pb-4">
                  <div className="flex items-start gap-3.5">
                    {shopProfile.logoUrl && (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={shopProfile.logoUrl}
                        alt={shopProfile.name}
                        className="h-16 w-auto max-w-[130px] object-contain"
                      />
                    )}
                    <div className="space-y-0.5">
                      <h2 className="text-base font-bold leading-tight">{shopProfile.name}</h2>
                      {shopProfile.vatBranchName && (
                        <p className="text-[11px] font-semibold">สาขา: {shopProfile.vatBranchName}</p>
                      )}
                      {shopProfile.address && shopProfile.address !== "-" && (
                        <p className="max-w-md text-[11px] leading-relaxed">{shopProfile.address}</p>
                      )}
                      <div className="flex flex-wrap gap-x-4 pt-0.5 text-[11px]">
                        {shopProfile.phone && <span>โทรศัพท์: {shopProfile.phone}</span>}
                        {shopProfile.taxId && shopProfile.taxId !== "-" && (
                          <span>เลขประจำตัวผู้เสียภาษี: {shopProfile.taxId}</span>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Right Official Document Box */}
                  <div className="min-w-[210px] shrink-0 border border-black p-2.5 text-right">
                    <div className="text-sm font-bold">
                      {isPaid
                        ? shopProfile.vatRegistered
                          ? "ใบเสร็จรับเงิน / ใบกำกับภาษี"
                          : "ใบเสร็จรับเงิน"
                        : "ใบรับงานบริการ (ยังไม่ชำระ)"}
                    </div>
                    <div className="text-[10px] font-semibold uppercase tracking-wider">
                      {isPaid
                        ? `${shopProfile.vatRegistered ? "RECEIPT / TAX INVOICE" : "OFFICIAL RECEIPT"} (${
                            copyType === "original" ? "ORIGINAL / ต้นฉบับ" : "COPY / สำเนา"
                          })`
                        : "SERVICE CLAIM TICKET"}
                    </div>
                    <div className="mt-2 space-y-0.5 border-t border-black pt-1.5 text-[11px]">
                      <div className="flex justify-between gap-2">
                        <span>{isPaid ? "เลขที่เอกสาร:" : "เลขที่ใบงาน:"}</span>
                        <strong className="font-mono">{displayReceiptNo}</strong>
                      </div>
                      {hasSeparateOrderRef && (
                        <div className="flex justify-between gap-2 text-[10px]">
                          <span>อ้างอิงใบงาน:</span>
                          <span className="font-mono">{order.order_no}</span>
                        </div>
                      )}
                      <div className="flex justify-between gap-2">
                        <span>วันที่ออกเอกสาร:</span>
                        <span>{issueDateStr}</span>
                      </div>
                      {order.due_date && (
                        <div className="flex justify-between gap-2">
                          <span>กำหนดนัดรับ:</span>
                          <strong>{formatThaiFullDate(order.due_date)}</strong>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Customer & Item Information Grid */}
                <div className="mt-4 grid grid-cols-2 gap-4 border border-black p-3 text-[11px]">
                  <div className="space-y-1">
                    <div className="font-bold underline underline-offset-2">ได้รับเงินจาก / ข้อมูลลูกค้า</div>
                    <div>
                      ชื่อลูกค้า: <strong>{order.customer_name}</strong>
                    </div>
                    <div>เบอร์โทรศัพท์: {order.customer_phone}</div>
                    {customerTaxId.trim() && (
                      <div>เลขประจำตัวผู้เสียภาษี: {customerTaxId.trim()}</div>
                    )}
                    {customerAddress.trim() && <div>ที่อยู่: {customerAddress.trim()}</div>}
                  </div>
                  <div className="space-y-1 border-l border-black pl-4">
                    <div className="font-bold underline underline-offset-2">รายละเอียดงานบริการ</div>
                    <div>สิ่งของ: {itemDesc || "-"}</div>
                    {order.shoe_size && <div>ไซซ์ / ขนาด: {order.shoe_size}</div>}
                    <div>วันที่รับงาน: {formatThaiFullDate(order.received_at)}</div>
                    {order.notes && <div>หมายเหตุ / ตำหนิเดิม: {order.notes}</div>}
                  </div>
                </div>

                {/* Official Line Items Table */}
                <table className="mt-4 w-full border-collapse border border-black text-[11px]">
                  <thead>
                    <tr className="bg-neutral-200">
                      <th className="w-12 border border-black px-2 py-2 text-center font-bold">ลำดับ</th>
                      <th className="border border-black px-3 py-2 text-left font-bold">รายการ (Description)</th>
                      <th className="w-16 border border-black px-2 py-2 text-center font-bold">จำนวน</th>
                      <th className="w-28 border border-black px-2 py-2 text-right font-bold">ราคา/หน่วย</th>
                      <th className="w-28 border border-black px-2 py-2 text-right font-bold">จำนวนเงิน (บาท)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(order.services.length > 0
                      ? order.services
                      : [{ name: "ค่าบริการดูแลรักษาตามใบรับงาน", price: order.gross_amount, quantity: 1 }]
                    ).map((s, idx) => {
                      const qty = s.quantity ?? 1;
                      return (
                        <tr key={`${s.name}-${idx}`}>
                          <td className="border border-black px-2 py-2 text-center tabular-nums">{idx + 1}</td>
                          <td className="border border-black px-3 py-2">{s.name}</td>
                          <td className="border border-black px-2 py-2 text-center tabular-nums">{qty}</td>
                          <td className="border border-black px-2 py-2 text-right tabular-nums">{fmtBaht(s.price)}</td>
                          <td className="border border-black px-2 py-2 text-right tabular-nums">
                            {fmtBaht(s.price * qty)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                  <tfoot>
                    {order.discount_amount > 0 && (
                      <>
                        <tr>
                          <td colSpan={4} className="border border-black px-3 py-1.5 text-right">
                            รวมเป็นเงินก่อนหักส่วนลด
                          </td>
                          <td className="border border-black px-2 py-1.5 text-right tabular-nums">
                            {fmtBaht(order.gross_amount)}
                          </td>
                        </tr>
                        <tr>
                          <td colSpan={4} className="border border-black px-3 py-1.5 text-right">
                            หัก ส่วนลด
                          </td>
                          <td className="border border-black px-2 py-1.5 text-right tabular-nums">
                            -{fmtBaht(order.discount_amount)}
                          </td>
                        </tr>
                      </>
                    )}
                    {vatBreakdown && (
                      <>
                        <tr>
                          <td colSpan={4} className="border border-black px-3 py-1.5 text-right">
                            มูลค่าก่อนภาษีมูลค่าเพิ่ม (Pre-VAT)
                          </td>
                          <td className="border border-black px-2 py-1.5 text-right tabular-nums">
                            {fmtBaht(Number(vatBreakdown.subtotal))}
                          </td>
                        </tr>
                        <tr>
                          <td colSpan={4} className="border border-black px-3 py-1.5 text-right">
                            ภาษีมูลค่าเพิ่ม 7% (VAT 7%)
                          </td>
                          <td className="border border-black px-2 py-1.5 text-right tabular-nums">
                            {fmtBaht(Number(vatBreakdown.vatAmount))}
                          </td>
                        </tr>
                      </>
                    )}
                    <tr className="bg-neutral-200 font-bold">
                      <td colSpan={3} className="border border-black px-3 py-2 text-center">
                        ({thaiBahtText(order.net_amount)})
                      </td>
                      <td className="border border-black px-3 py-2 text-right">จำนวนเงินรวมทั้งสิ้น</td>
                      <td className="border border-black px-2 py-2 text-right text-sm tabular-nums">
                        ฿{fmtBaht(order.net_amount)}
                      </td>
                    </tr>
                  </tfoot>
                </table>

                {/* Formal Payment Channel Confirmation Box */}
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border border-black px-3 py-2 text-[11px]">
                  <div className="flex flex-wrap items-center gap-4">
                    <span className="font-bold">การชำระเงิน:</span>
                    <span>[{order.payment_method === "cash" ? "✓" : " "}] เงินสด (CA)</span>
                    <span>[{order.payment_method === "transfer" ? "✓" : " "}] โอนเงิน (TR)</span>
                    <span>[{order.payment_method === "credit" ? "✓" : " "}] บัตรเครดิต (CR)</span>
                    <span>[{order.payment_method === "unpaid" ? "✓" : " "}] ชำระตอนรับสินค้า</span>
                  </div>
                  <div className="font-semibold tabular-nums">
                    {isPaid ? `รับชำระแล้ว ฿${fmtBaht(order.net_amount)}` : "ยังไม่รับชำระ"}
                  </div>
                </div>

                {/* Signatures, Official Shop Stamp & Tracking QR */}
                <div className="mt-7 flex items-end justify-between gap-6">
                  {qrUrl ? (
                    <div className="flex items-center gap-3">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={qrUrl} alt="QR ติดตามงาน" className="h-20 w-20 border border-black p-1" />
                      <div className="text-[10px] leading-relaxed">
                        <div className="font-bold">ติดตามสถานะงานออนไลน์</div>
                        <div>สแกน QR เพื่อตรวจความคืบหน้า</div>
                        <div>และดูภาพก่อน-หลังทำได้ทันที</div>
                      </div>
                    </div>
                  ) : (
                    <div />
                  )}

                  <div className="flex items-end gap-8 text-center text-[11px]">
                    <div className="w-36">
                      <div className="h-14 border-b border-black" />
                      <div className="mt-1 font-medium">ผู้จ่ายเงิน / ลูกค้า</div>
                      <div className="text-[10px]">วันที่ ______/______/______</div>
                    </div>

                    <div className="relative w-40">
                      {shopProfile.stampUrl && (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={shopProfile.stampUrl}
                          alt="ตราประทับร้าน"
                          className="pointer-events-none absolute -top-4 -left-4 h-16 w-16 object-contain opacity-85"
                        />
                      )}
                      <div className="flex h-14 items-end justify-center border-b border-black pb-1">
                        {shopProfile.signatureUrl && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={shopProfile.signatureUrl} alt="ลายเซ็นผู้รับเงิน" className="max-h-12 object-contain" />
                        )}
                      </div>
                      <div className="mt-1 font-medium">
                        {shopProfile.signatoryName || "ผู้รับเงิน / ผู้มีอำนาจลงนาม"}
                      </div>
                      <div className="text-[10px]">วันที่ {issueDateStr}</div>
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      </ModalBackdrop>
    </PrintModalPortal>
  );
}
