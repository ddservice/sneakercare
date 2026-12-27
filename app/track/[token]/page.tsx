import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import QRCode from "qrcode";
import { createAdminClient } from "@/lib/supabase/admin";
import { parseItemModel } from "@/lib/service-categories";
import { generatePromptPayPayload } from "@/lib/smartacc/promptpay";
import { num, text } from "@/lib/db-rows";
import { TrackPhotoGallery, CopyPromptPayButton } from "./track-gallery";
import {
  CheckCircle2,
  Clock,
  Phone,
  PackageCheck,
  Sparkles,
  XCircle,
  QrCode,
  Receipt,
} from "lucide-react";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "ติดตามสถานะงานบริการ",
  robots: { index: false, follow: false },
};

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const STEPS_TH = [
  { key: "received", label: "รับงานแล้ว", desc: "ตรวจรับและบันทึกเข้าระบบ" },
  { key: "in_progress", label: "กำลังดำเนินการ", desc: "ทำความสะอาด / สปา / ซ่อมแซม" },
  { key: "ready", label: "พร้อมส่งมอบ", desc: "งานเสร็จสมบูรณ์ รอรับสินค้า" },
  { key: "delivered", label: "ส่งมอบแล้ว", desc: "ลูกค้ารับสินค้าเรียบร้อย" },
] as const;

const STEPS_EN = [
  { key: "received", label: "Received", desc: "Checked in & logged" },
  { key: "in_progress", label: "In Progress", desc: "Cleaning / Spa / Restoration" },
  { key: "ready", label: "Ready for Pickup", desc: "Finished & ready to collect" },
  { key: "delivered", label: "Picked Up", desc: "Completed & delivered" },
] as const;

const STEP_INDEX: Record<string, number> = {
  received: 0,
  in_progress: 1,
  ready: 2,
  delivered: 3,
};

function parsePhotos(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is string => typeof v === "string" && v.startsWith("http"));
}

function formatDisplayDate(iso: string | null | undefined, isEn: boolean): string {
  if (!iso) return "-";
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00` : iso);
  if (Number.isNaN(d.getTime())) return "-";
  return d.toLocaleDateString(isEn ? "en-GB" : "th-TH", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatBaht(amount: number): string {
  return `฿${amount.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default async function PublicOrderTrackPage({
  params,
  searchParams,
}: {
  params: Promise<{ token: string }>;
  searchParams: Promise<{ lang?: string }>;
}) {
  const [{ token }, sp] = await Promise.all([params, searchParams]);
  const isEn = sp.lang === "en";
  const STEPS = isEn ? STEPS_EN : STEPS_TH;
  if (!UUID_RE.test(token)) {
    notFound();
  }

  const admin = createAdminClient();

  // ดึงเฉพาะคอลัมน์ที่ปลอดภัยสำหรับลูกค้า (ห้ามส่ง customer_phone, note ภายใน, created_by หรือข้อมูลต้นทุน)
  const { data: order, error } = await admin
    .from("service_orders")
    .select(
      "id, order_no, receipt_no, paid_at, customer_name, shoe_brand, shoe_model, shoe_color, shoe_size, status, payment_method, payment_status, total_amount, discount_amount, net_amount, received_at, due_date, completed_at, delivered_at, before_photos, after_photos, tenant_id, branch_id"
    )
    .eq("public_token", token)
    .single();

  if (error || !order) {
    notFound();
  }

  const [itemsRes, settingsRes, branchRes] = await Promise.all([
    admin
      .from("service_order_items")
      .select("id, service_name, price, quantity")
      .eq("order_id", order.id)
      .eq("tenant_id", order.tenant_id)
      .order("created_at", { ascending: true }),
    admin
      .from("sc_settings")
      .select("key, value")
      .eq("tenant_id", order.tenant_id)
      .in("key", [
        "name",
        "phone",
        "address",
        "logo_url",
        "promptpay_id",
        "bank_name",
        "bank_branch",
        "bank_account_no",
        "bank_account_name",
      ]),
    order.branch_id
      ? admin
          .from("branches")
          .select("name")
          .eq("id", order.branch_id)
          .single()
      : Promise.resolve({ data: null }),
  ]);

  const settings: Record<string, string> = {};
  (settingsRes.data || []).forEach((row) => {
    settings[row.key] = row.value || "";
  });

  const shopName = settings.name || branchRes.data?.name || "DD Care Studio";
  const branchName = branchRes.data?.name && branchRes.data.name !== shopName ? branchRes.data.name : null;
  const shopPhone = settings.phone || "";
  const shopAddress = settings.address || "";
  const shopLogo = settings.logo_url || "";
  const bankName = settings.bank_name || "";
  const bankBranch = settings.bank_branch || "";
  const bankAccountNo = settings.bank_account_no || "";
  const bankAccountName = settings.bank_account_name || "";
  const promptPayRaw = settings.promptpay_id || "";
  const promptPayDigits = promptPayRaw.replace(/[^0-9]/g, "");
  const hasValidPromptPay =
    promptPayDigits.length === 10 || promptPayDigits.length === 13 || promptPayDigits.length === 15;

  const parsedItem = parseItemModel(order.shoe_model);
  const status = text(order.status) || "received";
  const isCancelled = status === "cancelled";
  const activeStepIdx = STEP_INDEX[status] ?? 0;

  const gross = num(order.total_amount);
  const discount = num(order.discount_amount);
  const net = num(order.net_amount);
  const isUnpaid = order.payment_status === "unpaid" || order.payment_method === "unpaid";

  let promptPayQrDataUrl: string | null = null;
  if (isUnpaid && !isCancelled && net > 0 && hasValidPromptPay) {
    try {
      const payload = generatePromptPayPayload(promptPayDigits, net);
      promptPayQrDataUrl = await QRCode.toDataURL(payload, {
        width: 240,
        margin: 1,
        errorCorrectionLevel: "M",
        color: { dark: "#1C1B18", light: "#FFFFFF" },
      });
    } catch {
      promptPayQrDataUrl = null;
    }
  }

  const beforePhotos = parsePhotos(order.before_photos);
  const afterPhotos = parsePhotos(order.after_photos);
  const items = itemsRes.data || [];

  return (
    <div className="min-h-screen bg-[#F7F6F2] px-4 py-6 text-[#1C1B18] sm:py-10">
      <main className="mx-auto w-full max-w-lg space-y-4">
        {/* ── Shop Brand Header ── */}
        <header className="flex items-center justify-between gap-3 rounded-2xl border border-[#E6E2D8] bg-white px-5 py-4 shadow-xs">
          <div className="flex min-w-0 items-center gap-3">
            {shopLogo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={shopLogo}
                alt={shopName}
                className="h-11 w-11 shrink-0 rounded-xl border border-[#E6E2D8] bg-white object-contain p-1"
              />
            ) : (
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[#14532D] text-sm font-bold text-white">
                DD
              </div>
            )}
            <div className="min-w-0">
              <h1 className="truncate text-base font-bold text-[#1C1B18]">{shopName}</h1>
              {branchName && (
                <p className="truncate text-xs text-[#6B675E]">{branchName}</p>
              )}
              {!branchName && shopAddress && shopAddress !== "-" && (
                <p className="truncate text-xs text-[#6B675E]">{shopAddress}</p>
              )}
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <div className="inline-flex rounded-xl border border-[#E6E2D8] bg-[#F7F6F2] p-0.5 text-[11px] font-semibold">
              <Link
                href={`/track/${token}`}
                className={`rounded-lg px-2 py-1 ${!isEn ? "bg-[#14532D] text-white" : "text-[#6B675E]"}`}
              >
                TH
              </Link>
              <Link
                href={`/track/${token}?lang=en`}
                className={`rounded-lg px-2 py-1 ${isEn ? "bg-[#14532D] text-white" : "text-[#6B675E]"}`}
              >
                EN
              </Link>
            </div>
            {shopPhone && (
              <a
                href={`tel:${shopPhone.replace(/[^0-9+]/g, "")}`}
                className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-[#D5E6DA] bg-[#EEF5F0] px-3 text-xs font-semibold text-[#14532D] transition-colors hover:bg-[#DFECE3]"
              >
                <Phone className="h-3.5 w-3.5" />
                {isEn ? "Call" : "โทรร้าน"}
              </a>
            )}
          </div>
        </header>

        {/* ── Order Summary & Live Status ── */}
        <section className="rounded-2xl border border-[#E6E2D8] bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-start justify-between gap-2 border-b border-[#EFECE4] pb-4">
            <div>
              <p className="text-[11px] font-medium uppercase tracking-wider text-[#6B675E]">
                {isEn
                  ? order.receipt_no
                    ? "Receipt / Job Ticket"
                    : "Service Ticket"
                  : order.receipt_no
                    ? "ใบเสร็จรับเงิน / ใบรับงาน"
                    : "ใบรับงานบริการ"}
              </p>
              <p className="mt-0.5 font-mono text-base font-bold tracking-tight text-[#14532D]">
                {order.receipt_no || order.order_no}
              </p>
              {order.receipt_no && order.receipt_no !== order.order_no && (
                <p className="font-mono text-[11px] text-[#6B675E]">
                  {isEn ? "Ref" : "อ้างอิงใบงาน"} {order.order_no}
                </p>
              )}
              <p className="mt-1 text-xs text-[#6B675E]">
                {isEn ? "Customer:" : "ลูกค้า:"}{" "}
                <span className="font-semibold text-[#1C1B18]">{order.customer_name}</span>
              </p>
            </div>
            <div className="text-right">
              <p className="text-[11px] text-[#6B675E]">{isEn ? "Drop-off Date" : "วันที่รับงาน"}</p>
              <p className="mt-0.5 text-xs font-semibold tabular-nums text-[#1C1B18]">
                {formatDisplayDate(order.received_at, isEn)}
              </p>
              {order.due_date && !isCancelled && status !== "delivered" && (
                <div className="mt-2">
                  <p className="text-[11px] text-[#6B675E]">
                    {isEn ? "Est. Pickup" : "กำหนดรับโดยประมาณ"}
                  </p>
                  <p className="mt-0.5 text-xs font-bold tabular-nums text-[#14532D]">
                    {formatDisplayDate(order.due_date, isEn)}
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Item details pill */}
          <div className="mt-4 flex flex-wrap items-center gap-2 rounded-xl bg-[#F7F6F2] px-3.5 py-2.5 text-xs">
            <span className="inline-flex items-center gap-1 rounded-md border border-[#E6E2D8] bg-white px-2 py-0.5 font-semibold text-[#14532D]">
              <Sparkles className="h-3 w-3" />
              {parsedItem.typeLabel}
            </span>
            <span className="font-semibold text-[#1C1B18]">
              {[order.shoe_brand, parsedItem.cleanModel].filter(Boolean).join(" ") || "-"}
            </span>
            {order.shoe_color && <span className="text-[#6B675E]">· {order.shoe_color}</span>}
            {order.shoe_size && <span className="text-[#6B675E]">· ไซซ์ {order.shoe_size}</span>}
          </div>

          {/* Status Stepper */}
          <div className="mt-5">
            {isCancelled ? (
              <div className="flex items-center gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-rose-800">
                <XCircle className="h-5 w-5 shrink-0" />
                <div>
                  <p className="text-sm font-semibold">รายการนี้ถูกยกเลิกแล้ว</p>
                  <p className="text-xs text-rose-700/90">หากมีข้อสงสัย กรุณาติดต่อทางร้านโดยตรง</p>
                </div>
              </div>
            ) : (
              <ol className="space-y-3">
                {STEPS.map((step, idx) => {
                  const done = idx < activeStepIdx;
                  const current = idx === activeStepIdx;
                  return (
                    <li key={step.key} className="flex items-start gap-3">
                      <div className="flex flex-col items-center">
                        <div
                          className={`flex h-7 w-7 items-center justify-center rounded-full border text-xs font-bold ${
                            done || current
                              ? "border-[#14532D] bg-[#14532D] text-white"
                              : "border-[#DDD8CC] bg-[#F7F6F2] text-[#9A958A]"
                          }`}
                        >
                          {done ? (
                            <CheckCircle2 className="h-4 w-4" />
                          ) : current ? (
                            step.key === "delivered" ? (
                              <PackageCheck className="h-4 w-4" />
                            ) : (
                              <Clock className="h-3.5 w-3.5" />
                            )
                          ) : (
                            idx + 1
                          )}
                        </div>
                        {idx < STEPS.length - 1 && (
                          <div
                            className={`mt-1 h-4 w-0.5 ${
                              done ? "bg-[#14532D]" : "bg-[#E6E2D8]"
                            }`}
                          />
                        )}
                      </div>
                      <div className="pt-0.5">
                        <div className="flex items-center gap-2">
                          <p
                            className={`text-sm font-semibold ${
                              done || current ? "text-[#1C1B18]" : "text-[#9A958A]"
                            }`}
                          >
                            {step.label}
                          </p>
                          {current && (
                            <span className="rounded-full bg-[#EEF5F0] px-2 py-0.5 text-[10px] font-semibold text-[#14532D]">
                              สถานะปัจจุบัน
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#6B675E]">{step.desc}</p>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        </section>

        {/* ── Before / After Photos ── */}
        <TrackPhotoGallery beforePhotos={beforePhotos} afterPhotos={afterPhotos} />

        {/* ── Service List & Payment Summary ── */}
        <section className="rounded-2xl border border-[#E6E2D8] bg-white p-5 shadow-xs">
          <div className="mb-3 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Receipt className="h-4 w-4 text-[#14532D]" />
              <h2 className="text-sm font-semibold text-[#1C1B18]">รายการบริการและยอดชำระ</h2>
            </div>
            {!isCancelled && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
                  isUnpaid
                    ? "border border-amber-200 bg-amber-50 text-amber-800"
                    : "border border-[#D5E6DA] bg-[#EEF5F0] text-[#14532D]"
                }`}
              >
                {isUnpaid ? "รอชำระเงิน" : "ชำระเงินเรียบร้อย"}
              </span>
            )}
          </div>

          {items.length > 0 && (
            <ul className="divide-y divide-[#EFECE4] border-y border-[#EFECE4] text-sm">
              {items.map((item) => (
                <li key={item.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="text-[#1C1B18]">
                    {item.service_name}
                    {num(item.quantity) > 1 ? ` × ${num(item.quantity)}` : ""}
                  </span>
                  <span className="shrink-0 font-medium tabular-nums text-[#1C1B18]">
                    {formatBaht(num(item.price) * Math.max(1, num(item.quantity)))}
                  </span>
                </li>
              ))}
            </ul>
          )}

          <div className="mt-3 space-y-1.5 text-sm">
            {discount > 0 && (
              <>
                <div className="flex justify-between text-xs text-[#6B675E]">
                  <span>ยอดรวมก่อนลด</span>
                  <span className="tabular-nums">{formatBaht(gross)}</span>
                </div>
                <div className="flex justify-between text-xs text-amber-700">
                  <span>ส่วนลด</span>
                  <span className="tabular-nums">-{formatBaht(discount)}</span>
                </div>
              </>
            )}
            <div className="flex items-baseline justify-between pt-1">
              <span className="text-sm font-semibold text-[#1C1B18]">ยอดสุทธิ</span>
              <span className="text-lg font-bold tabular-nums text-[#14532D]">{formatBaht(net)}</span>
            </div>
          </div>

          {/* PromptPay QR when unpaid */}
          {promptPayQrDataUrl && (
            <div className="mt-4 rounded-xl border border-[#D5E6DA] bg-[#F7FAF8] p-4 text-center">
              <div className="mb-2 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#14532D]">
                <QrCode className="h-4 w-4" />
                สแกนชำระเงินผ่าน PromptPay
              </div>
              <div className="mx-auto inline-block rounded-xl border border-[#E6E2D8] bg-white p-2.5">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={promptPayQrDataUrl}
                  alt="PromptPay QR Code"
                  className="h-48 w-48"
                />
              </div>
              <p className="mt-2 text-xs text-[#6B675E]">
                ยอดชำระ <span className="font-bold tabular-nums text-[#1C1B18]">{formatBaht(net)}</span>
              </p>
              {(bankAccountName || bankName || bankAccountNo) && (
                <div className="mt-2 space-y-0.5 text-xs text-[#6B675E]">
                  {bankAccountName && (
                    <p className="font-semibold text-[#1C1B18]">{bankAccountName}</p>
                  )}
                  {(bankName || bankAccountNo) && (
                    <p className="tabular-nums">
                      {[bankName, bankAccountNo].filter(Boolean).join(" · ")}
                    </p>
                  )}
                  {bankBranch && <p className="text-[11px]">{bankBranch}</p>}
                </div>
              )}
              <div className="mt-2.5 flex justify-center">
                <CopyPromptPayButton value={bankAccountNo ? bankAccountNo.replace(/[^0-9]/g, "") : promptPayDigits} />
              </div>
              <p className="mt-2 text-[11px] text-[#6B675E]">
                โอนแล้วส่งสลิปให้ทางร้านเพื่อยืนยันรับสินค้าได้เลยครับ
              </p>
            </div>
          )}
        </section>

        <footer className="pb-4 text-center text-[11px] text-[#8A857B]">
          อัปเดตสถานะอัตโนมัติ · {shopName}
        </footer>
      </main>
    </div>
  );
}
