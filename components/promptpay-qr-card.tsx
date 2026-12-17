"use client";

import { useEffect, useState } from "react";
import QRCode from "qrcode";
import { toast } from "sonner";
import { Check, Copy, Download, QrCode, X } from "lucide-react";
import { generatePromptPayPayload } from "@/lib/smartacc/promptpay";
import { ModalBackdrop } from "@/components/modal-shell";
import { Button } from "@/components/ui/button";

export type PromptPayQrProps = {
  promptPayId?: string;
  amount: number;
  shopName?: string;
  bankName?: string;
  bankBranch?: string;
  bankAccountNo?: string;
  bankAccountName?: string;
  referenceLabel?: string;
  compact?: boolean;
};

function cleanDigits(value?: string): string {
  return String(value ?? "").replace(/[^0-9]/g, "");
}

function isValidPromptPayTarget(digits: string): boolean {
  return digits.length === 10 || digits.length === 13 || digits.length === 15;
}

export function PromptPayQrCard({
  promptPayId,
  amount,
  shopName,
  bankName,
  bankBranch,
  bankAccountNo,
  bankAccountName,
  referenceLabel,
  compact = false,
}: PromptPayQrProps) {
  const digits = cleanDigits(promptPayId);
  const validTarget = isValidPromptPayTarget(digits);
  const safeAmount = Number.isFinite(amount) && amount > 0 ? Math.round(amount * 100) / 100 : 0;
  const payload = validTarget
    ? generatePromptPayPayload(digits, safeAmount > 0 ? safeAmount : undefined)
    : "";

  const [qrState, setQrState] = useState<{ key: string; url: string } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!payload) return;
    let active = true;
    QRCode.toDataURL(payload, {
      width: 320,
      margin: 1,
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
  const copyTarget = bankAccountNo?.trim() || digits;
  const displayName = bankAccountName?.trim() || shopName?.trim() || "";

  async function handleCopyAccount() {
    if (!copyTarget) return;
    try {
      await navigator.clipboard.writeText(copyTarget.replace(/[^0-9]/g, "") || copyTarget);
      setCopied(true);
      toast.success(bankAccountNo?.trim() ? "คัดลอกเลขที่บัญชีแล้ว" : "คัดลอกเลข PromptPay แล้ว");
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      toast.error("ไม่สามารถคัดลอกได้ กรุณาคัดลอกด้วยตนเอง");
    }
  }

  async function handleDownloadPng() {
    if (!qrDataUrl) return;
    try {
      const qrImg = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = () => reject(new Error("โหลดรูป QR ไม่สำเร็จ"));
        img.src = qrDataUrl;
      });
      const width = 560;
      const height = 740;
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      // Background
      ctx.fillStyle = "#FFFFFF";
      ctx.fillRect(0, 0, width, height);

      // Header bar (Thai PromptPay / Deep Forest)
      ctx.fillStyle = "#14532D";
      ctx.fillRect(0, 0, width, 96);
      ctx.fillStyle = "#FFFFFF";
      ctx.font = "bold 28px sans-serif";
      ctx.textAlign = "center";
      ctx.fillText("พร้อมเพย์ / PromptPay", width / 2, 50);
      ctx.font = "16px sans-serif";
      ctx.fillStyle = "#D1FAE5";
      ctx.fillText(shopName?.trim() || "สแกนเพื่อชำระเงิน", width / 2, 76);

      // QR Frame
      const qrSize = 320;
      const qrX = (width - qrSize) / 2;
      const qrY = 128;
      ctx.strokeStyle = "#E5E7EB";
      ctx.lineWidth = 2;
      ctx.strokeRect(qrX - 12, qrY - 12, qrSize + 24, qrSize + 24);
      ctx.drawImage(qrImg, qrX, qrY, qrSize, qrSize);

      // Amount
      ctx.fillStyle = "#6B7280";
      ctx.font = "18px sans-serif";
      ctx.fillText(safeAmount > 0 ? "ยอดชำระเงิน (ล็อกยอด)" : "กรอกยอดชำระในแอปธนาคาร", width / 2, 500);
      if (safeAmount > 0) {
        ctx.fillStyle = "#14532D";
        ctx.font = "bold 42px sans-serif";
        ctx.fillText(
          `฿${safeAmount.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
          width / 2,
          548
        );
      }

      // Account info
      let y = safeAmount > 0 ? 598 : 548;
      if (displayName) {
        ctx.fillStyle = "#111827";
        ctx.font = "bold 22px sans-serif";
        ctx.fillText(displayName, width / 2, y);
        y += 30;
      }
      if (bankName?.trim() || bankAccountNo?.trim()) {
        ctx.fillStyle = "#374151";
        ctx.font = "18px sans-serif";
        const line = [bankName?.trim(), bankAccountNo?.trim()].filter(Boolean).join(" · ");
        ctx.fillText(line, width / 2, y);
        y += 26;
      }
      if (bankBranch?.trim()) {
        ctx.fillStyle = "#6B7280";
        ctx.font = "15px sans-serif";
        ctx.fillText(bankBranch.trim(), width / 2, y);
        y += 24;
      }
      if (referenceLabel?.trim()) {
        ctx.fillStyle = "#6B7280";
        ctx.font = "15px sans-serif";
        ctx.fillText(`อ้างอิง: ${referenceLabel.trim()}`, width / 2, y + 6);
      }

      const link = document.createElement("a");
      const safeRef = (referenceLabel || "payment").replace(/[^a-zA-Z0-9_-]/g, "");
      link.download = `qr-${safeRef || "promptpay"}${safeAmount > 0 ? `-${safeAmount}` : ""}.png`;
      link.href = canvas.toDataURL("image/png");
      link.click();
      toast.success("บันทึกรูป QR แล้ว พร้อมส่งให้ลูกค้า");
    } catch {
      toast.error("บันทึกรูป QR ไม่สำเร็จ");
    }
  }

  return (
    <div
      className={`rounded-2xl border border-[#D5E6DA] bg-[#F7FAF8] text-center dark:border-emerald-900 dark:bg-emerald-950/25 ${
        compact ? "p-3.5" : "p-5"
      }`}
    >
      <div className="mb-2 flex items-center justify-center gap-1.5 text-xs font-semibold text-[#14532D] dark:text-emerald-400">
        <QrCode className="h-4 w-4" />
        พร้อมเพย์ / PromptPay {safeAmount > 0 ? "(ล็อกยอด)" : ""}
      </div>

      {validTarget ? (
        <div className="mx-auto inline-flex items-center justify-center rounded-xl border border-[#E6E2D8] bg-white p-2.5 shadow-2xs">
          {qrDataUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={qrDataUrl}
              alt="PromptPay QR Code"
              className={compact ? "h-44 w-44" : "h-56 w-56"}
            />
          ) : (
            <div className={compact ? "h-44 w-44 animate-pulse rounded bg-muted" : "h-56 w-56 animate-pulse rounded bg-muted"} />
          )}
        </div>
      ) : (
        <div className="rounded-xl border border-amber-200 bg-amber-50 px-3 py-3 text-xs text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300">
          ยังไม่ได้ตั้งค่า PromptPay ID (10 หรือ 13 หลัก) — กรุณาไปตั้งค่าที่เมนู <strong>ตั้งค่า</strong>
        </div>
      )}

      {safeAmount > 0 && (
        <div className="mt-3">
          <p className="text-[11px] text-muted-foreground">ยอดชำระสุทธิ</p>
          <p className={`font-bold tabular-nums text-[#14532D] dark:text-emerald-400 ${compact ? "text-2xl" : "text-3xl"}`}>
            ฿{safeAmount.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </p>
        </div>
      )}

      {(displayName || bankName || bankAccountNo || digits) && (
        <div className="mt-2.5 space-y-0.5 text-xs text-muted-foreground">
          {displayName && <p className="font-semibold text-foreground">{displayName}</p>}
          {(bankName?.trim() || bankAccountNo?.trim()) && (
            <p className="tabular-nums">
              {[bankName?.trim(), bankAccountNo?.trim()].filter(Boolean).join(" · ")}
            </p>
          )}
          {bankBranch?.trim() && <p className="text-[11px]">{bankBranch.trim()}</p>}
          {validTarget && !bankAccountNo?.trim() && (
            <p className="font-mono text-[11px] tabular-nums">PromptPay: {digits}</p>
          )}
          {referenceLabel?.trim() && (
            <p className="pt-0.5 text-[11px] text-muted-foreground">อ้างอิง: {referenceLabel.trim()}</p>
          )}
        </div>
      )}

      {(copyTarget || qrDataUrl) && (
        <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
          {copyTarget && (
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={handleCopyAccount}
              className="h-9 gap-1.5 bg-card text-xs"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-600" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "คัดลอกแล้ว" : bankAccountNo?.trim() ? "คัดลอกเลขบัญชี" : "คัดลอก PromptPay"}
            </Button>
          )}
          {qrDataUrl && (
            <Button
              type="button"
              size="sm"
              onClick={handleDownloadPng}
              className="h-9 gap-1.5 bg-[#14532D] text-xs text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
            >
              <Download className="h-3.5 w-3.5" />
              บันทึกรูป QR
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

export function PromptPayQrModal({
  open,
  onClose,
  title = "QR Code รับชำระเงิน",
  ...props
}: PromptPayQrProps & {
  open: boolean;
  onClose: () => void;
  title?: string;
}) {
  if (!open) return null;

  return (
    <ModalBackdrop onClose={onClose} labelledBy="promptpay-qr-title">
      <div className="my-auto w-full max-w-sm overflow-hidden rounded-2xl border border-border bg-card shadow-xl">
        <div className="flex items-center justify-between border-b border-border px-4 py-3.5">
          <h3 id="promptpay-qr-title" className="text-sm font-semibold text-foreground">
            {title}
          </h3>
          <button
            type="button"
            onClick={onClose}
            aria-label="ปิด"
            className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-4">
          <PromptPayQrCard {...props} />
        </div>
      </div>
    </ModalBackdrop>
  );
}
