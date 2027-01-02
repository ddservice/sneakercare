"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { Check, Copy, Download, Printer, QrCode } from "lucide-react";
import { generatePromptPayPayload } from "@/lib/smartacc/promptpay";
import type { ShopProfile } from "@/app/actions/shop-settings";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

function cleanDigits(value?: string): string {
  return String(value ?? "").replace(/[^0-9]/g, "");
}

function isValidPromptPayTarget(digits: string): boolean {
  return digits.length === 10 || digits.length === 13 || digits.length === 15;
}

function formatPromptPayId(digits: string): string {
  if (digits.length === 10) {
    return `${digits.slice(0, 3)}-${digits.slice(3, 6)}-${digits.slice(6)}`;
  }
  if (digits.length === 13) {
    return `${digits[0]}-${digits.slice(1, 5)}-${digits.slice(5, 10)}-${digits.slice(10, 12)}-${digits[12]}`;
  }
  return digits;
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

export function QrStandeeCard({ profile }: { profile: ShopProfile }) {
  const digits = cleanDigits(profile.promptPayId);
  const validTarget = isValidPromptPayTarget(digits);
  // ป้ายตั้งโต๊ะ = Static QR (ไม่ล็อกยอดเงิน เพื่อให้ลูกค้าสแกนแล้วกรอกยอดเอง)
  const payload = validTarget ? generatePromptPayPayload(digits) : "";

  const [qrState, setQrState] = useState<{ key: string; url: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!payload) return;
    let active = true;
    QRCode.toDataURL(payload, {
      width: 640,
      margin: 2,
      errorCorrectionLevel: "M",
      color: { dark: "#111827", light: "#FFFFFF" },
    })
      .then((url) => {
        if (active) setQrState({ key: payload, url });
      })
      .catch(() => {
        // leave empty
      });
    return () => {
      active = false;
    };
  }, [payload]);

  const qrDataUrl = qrState?.key === payload ? qrState.url : null;
  const accountName = profile.bankAccountName?.trim() || profile.name?.trim() || "DD Care Studio";
  const bankName = profile.bankName?.trim() || "";
  const bankBranch = profile.bankBranch?.trim() || "";
  const bankAccountNo = profile.bankAccountNo?.trim() || "";
  const branchLabel = profile.vatBranchName?.trim() || "";

  async function handleCopyTransferInfo() {
    const lines = [
      `ช่องทางชำระเงิน — ${profile.name || "DD Care Studio"}`,
      ...(bankName ? [`ธนาคาร: ${bankName}${bankBranch ? ` (${bankBranch})` : ""}`] : []),
      ...(bankAccountNo ? [`เลขที่บัญชี: ${bankAccountNo}`] : []),
      `ชื่อบัญชี: ${accountName}`,
      ...(validTarget ? [`พร้อมเพย์: ${formatPromptPayId(digits)}`] : []),
      `โอนแล้วกรุณาส่งสลิปให้ทางร้านด้วยนะครับ`,
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      toast.success("คัดลอกข้อมูลบัญชีสำหรับส่งลูกค้าแล้ว");
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("ไม่สามารถคัดลอกได้ กรุณาลองใหม่");
    }
  }

  async function handleDownloadStandeePng() {
    if (!qrDataUrl) return;
    try {
      const width = 1080;
      const height = 1520;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // พื้นหลังขาวสะอาด + กรอบมาตรฐาน
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, width, height);

      // แถบหัว Thai QR Payment (สีน้ำเงินมาตรฐานธนาคารแห่งประเทศไทย)
      ctx.fillStyle = "#113566";
      ctx.fillRect(0, 0, width, 210);

      ctx.fillStyle = "#FFFFFF";
      ctx.textAlign = "center";
      ctx.font = "700 46px sans-serif";
      ctx.fillText("THAI QR PAYMENT", width / 2, 102);
      ctx.font = "500 28px sans-serif";
      ctx.fillStyle = "#DBEAFE";
      ctx.fillText("PromptPay · สแกนชำระได้ทุกธนาคาร", width / 2, 158);

      // ป้ายร้าน / สาขา
      ctx.fillStyle = "#111827";
      ctx.font = "700 42px sans-serif";
      ctx.fillText(accountName, width / 2, 295);

      if (branchLabel && branchLabel !== accountName) {
        ctx.fillStyle = "#4B5563";
        ctx.font = "500 26px sans-serif";
        ctx.fillText(`DD Care Studio · ${branchLabel}`, width / 2, 342);
      }

      // กรอบ QR ความละเอียดสูง
      const qrBoxSize = 660;
      const qrX = (width - qrBoxSize) / 2;
      const qrY = 390;
      ctx.strokeStyle = "#E5E7EB";
      ctx.lineWidth = 4;
      ctx.strokeRect(qrX - 18, qrY - 18, qrBoxSize + 36, qrBoxSize + 36);

      const img = new Image();
      img.src = qrDataUrl;
      await new Promise<void>((resolve, reject) => {
        img.onload = () => resolve();
        img.onerror = () => reject(new Error("QR load failed"));
      });
      ctx.drawImage(img, qrX, qrY, qrBoxSize, qrBoxSize);

      // รายละเอียดบัญชีใต้ QR
      let y = qrY + qrBoxSize + 92;
      ctx.fillStyle = "#113566";
      ctx.font = "700 32px sans-serif";
      ctx.fillText(`PromptPay: ${formatPromptPayId(digits)}`, width / 2, y);

      if (bankName || bankAccountNo) {
        y += 58;
        ctx.fillStyle = "#111827";
        ctx.font = "600 34px sans-serif";
        ctx.fillText([bankName, bankAccountNo].filter(Boolean).join(" · "), width / 2, y);
      }

      if (bankBranch) {
        y += 44;
        ctx.fillStyle = "#6B7280";
        ctx.font = "400 24px sans-serif";
        ctx.fillText(bankBranch, width / 2, y);
      }

      // แถบท้ายคำแนะนำลูกค้า
      ctx.fillStyle = "#F3F4F6";
      ctx.fillRect(0, height - 130, width, 130);
      ctx.fillStyle = "#374151";
      ctx.font = "600 26px sans-serif";
      ctx.fillText("โอนเงินแล้ว กรุณาแสดงสลิปกับพนักงานเพื่อยืนยันรายการ", width / 2, height - 56);

      const pngUrl = canvas.toDataURL("image/png");
      const a = document.createElement("a");
      const safeName = accountName.replace(/[^a-zA-Z0-9ก-๙._-]+/g, "-").slice(0, 40);
      a.href = pngUrl;
      a.download = `QR-Standee-${safeName}.png`;
      a.click();
      toast.success("ดาวน์โหลดไฟล์ป้ายตั้งโต๊ะ PNG เรียบร้อยแล้ว");
    } catch {
      toast.error("ไม่สามารถสร้างไฟล์รูป PNG ได้");
    }
  }

  function handlePrintStandee() {
    if (!qrDataUrl) return;
    const win = window.open("", "_blank", "width=620,height=860");
    if (!win) {
      toast.error("เบราว์เซอร์บล็อกหน้าต่างพิมพ์ กรุณาอนุญาต Pop-up แล้วลองใหม่");
      return;
    }

    const html = `<!doctype html>
<html lang="th">
<head>
<meta charset="utf-8" />
<title>ป้ายตั้งโต๊ะ QR ชำระเงิน — ${escapeHtml(accountName)}</title>
<style>
  @page { size: A5 portrait; margin: 8mm; }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    font-family: "Sarabun", "Noto Sans Thai", -apple-system, BlinkMacSystemFont, sans-serif;
    background: #f5f5f4;
    color: #111827;
    display: flex;
    justify-content: center;
    padding: 16px;
  }
  .standee {
    width: 132mm;
    background: #ffffff;
    border: 1px solid #d6d3d1;
    border-radius: 14px;
    overflow: hidden;
    text-align: center;
    box-shadow: 0 4px 20px rgba(0,0,0,0.08);
  }
  .hdr {
    background: #113566;
    color: #ffffff;
    padding: 16px 14px;
  }
  .hdr-title { font-size: 20px; font-weight: 800; letter-spacing: 0.04em; margin: 0; }
  .hdr-sub { font-size: 12px; color: #dbeafe; margin: 4px 0 0; }
  .body { padding: 18px 18px 14px; }
  .shop-name { font-size: 18px; font-weight: 700; margin: 0; color: #111827; }
  .branch { font-size: 12px; color: #57534e; margin: 3px 0 0; }
  .qr-wrap {
    margin: 14px auto;
    display: inline-block;
    padding: 10px;
    border: 1.5px solid #e7e5e4;
    border-radius: 12px;
    background: #ffffff;
  }
  .qr-wrap img { width: 64mm; height: 64mm; display: block; }
  .pp-id { font-size: 13px; font-weight: 700; color: #113566; margin: 4px 0 0; font-family: monospace; }
  .bank { font-size: 14px; font-weight: 700; color: #111827; margin: 8px 0 0; }
  .bank-branch { font-size: 11px; color: #57534e; margin: 2px 0 0; }
  .ftr {
    background: #f5f5f4;
    border-top: 1px solid #e7e5e4;
    padding: 10px 14px;
    font-size: 11.5px;
    font-weight: 600;
    color: #44403c;
  }
  @media print {
    body { background: #ffffff; padding: 0; }
    .standee { box-shadow: none; width: 100%; border: 1px solid #d6d3d1; }
  }
</style>
</head>
<body>
  <div class="standee">
    <div class="hdr">
      <p class="hdr-title">THAI QR PAYMENT</p>
      <p class="hdr-sub">PromptPay · สแกนชำระได้ทุกธนาคารในไทย</p>
    </div>
    <div class="body">
      <p class="shop-name">${escapeHtml(accountName)}</p>
      ${branchLabel && branchLabel !== accountName ? `<p class="branch">DD Care Studio · ${escapeHtml(branchLabel)}</p>` : ""}
      <div class="qr-wrap">
        <img src="${qrDataUrl}" alt="PromptPay QR Code" />
      </div>
      <p class="pp-id">PromptPay: ${escapeHtml(formatPromptPayId(digits))}</p>
      ${bankName || bankAccountNo ? `<p class="bank">${escapeHtml([bankName, bankAccountNo].filter(Boolean).join(" · "))}</p>` : ""}
      ${bankBranch ? `<p class="bank-branch">${escapeHtml(bankBranch)}</p>` : ""}
    </div>
    <div class="ftr">โอนเงินแล้ว กรุณาแสดงสลิปกับพนักงานเพื่อยืนยันรายการ</div>
  </div>
  <script>window.onload = function () { setTimeout(function () { window.print(); }, 250); };</script>
</body>
</html>`;

    win.document.open();
    win.document.write(html);
    win.document.close();
  }

  return (
    <Card className="border-border shadow-none">
      <CardHeader className="border-b border-border pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle className="flex items-center gap-2 text-sm font-semibold">
              <QrCode className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
              ป้ายตั้งโต๊ะ QR ชำระเงิน (PromptPay หน้าร้าน — ไม่ต้องใช้ K SHOP)
            </CardTitle>
            <CardDescription className="mt-0.5 text-xs">
              สร้างจากเลข PromptPay ของสาขาที่กำลังเลือกอยู่ — สแกนรับเงินได้ทุกธนาคารในไทย ฟรีค่าธรรมเนียม
            </CardDescription>
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-4 sm:p-5">
        {!validTarget ? (
          <div className="rounded-lg border border-dashed border-border bg-muted/30 p-6 text-center text-xs text-muted-foreground">
            ยังไม่ได้กรอกเลข PromptPay (เบอร์โทร 10 หลัก หรือเลขนิติบุคคล 13 หลัก) ในข้อมูลร้านด้านบน
          </div>
        ) : (
          <div className="flex flex-col items-center gap-5 sm:flex-row sm:items-start">
            {/* Compact Standee Preview */}
            <div className="w-full max-w-[230px] shrink-0 overflow-hidden rounded-xl border border-border bg-white text-center shadow-xs">
              <div className="bg-[#113566] px-3 py-2.5 text-white">
                <p className="text-[11px] font-bold tracking-wider">THAI QR PAYMENT</p>
                <p className="text-[10px] text-blue-100">PromptPay · ทุกธนาคาร</p>
              </div>
              <div className="p-3.5 text-[#111827]">
                <p className="truncate text-xs font-bold">{accountName}</p>
                <div className="mx-auto my-2.5 inline-block rounded-lg border border-stone-200 p-1.5">
                  {qrDataUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={qrDataUrl}
                      alt="PromptPay QR Standee"
                      className="h-36 w-36"
                    />
                  ) : (
                    <div className="flex h-36 w-36 items-center justify-center text-xs text-stone-400">
                      กำลังสร้าง QR...
                    </div>
                  )}
                </div>
                <p className="font-mono text-[11px] font-semibold text-[#113566]">
                  {formatPromptPayId(digits)}
                </p>
                {(bankName || bankAccountNo) && (
                  <p className="mt-0.5 text-[11px] font-medium text-stone-700">
                    {[bankName, bankAccountNo].filter(Boolean).join(" · ")}
                  </p>
                )}
              </div>
            </div>

            {/* Details & Actions */}
            <div className="min-w-0 flex-1 space-y-3 text-xs">
              <div className="rounded-lg border border-border bg-muted/35 p-3.5 space-y-1.5">
                <div className="flex flex-wrap justify-between gap-1">
                  <span className="text-muted-foreground">ชื่อบัญชีรับเงิน</span>
                  <span className="font-semibold text-foreground">{accountName}</span>
                </div>
                {bankName && (
                  <div className="flex flex-wrap justify-between gap-1">
                    <span className="text-muted-foreground">ธนาคาร</span>
                    <span className="font-medium text-foreground">
                      {bankName}
                      {bankBranch ? ` (${bankBranch})` : ""}
                    </span>
                  </div>
                )}
                {bankAccountNo && (
                  <div className="flex flex-wrap justify-between gap-1">
                    <span className="text-muted-foreground">เลขที่บัญชี</span>
                    <span className="font-mono font-semibold text-foreground">{bankAccountNo}</span>
                  </div>
                )}
                <div className="flex flex-wrap justify-between gap-1">
                  <span className="text-muted-foreground">รหัส PromptPay</span>
                  <span className="font-mono font-semibold text-foreground">
                    {formatPromptPayId(digits)}
                  </span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <Button
                  type="button"
                  size="sm"
                  onClick={handlePrintStandee}
                  disabled={!qrDataUrl}
                  className="h-9 gap-1.5 bg-[#14532D] text-xs font-semibold text-white hover:bg-[#14532D]/90"
                >
                  <Printer className="h-3.5 w-3.5" />
                  พิมพ์ป้ายตั้งโต๊ะ (A5)
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleDownloadStandeePng}
                  disabled={!qrDataUrl}
                  className="h-9 gap-1.5 text-xs font-medium"
                >
                  <Download className="h-3.5 w-3.5" />
                  ดาวน์โหลดรูป PNG
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  onClick={handleCopyTransferInfo}
                  className="h-9 gap-1.5 text-xs font-medium"
                >
                  {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
                  {copied ? "คัดลอกแล้ว" : "คัดลอกข้อมูลโอนส่งลูกค้า"}
                </Button>
              </div>

              <p className="text-[11px] leading-relaxed text-muted-foreground">
                แนะนำ: ทดลองสแกนโอน ฿1 จากแอปธนาคารอื่นก่อนพิมพ์ตั้งโต๊ะจริง เพื่อยืนยันชื่อบัญชีปลายทาง
                และใช้ปุ่ม <strong>ตรวจสลิปอัตโนมัติ</strong> ในหน้า POS ควบคู่กันเพื่อป้องกันสลิปปลอม
              </p>
            </div>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
