"use client";

import { useRef, useState, useTransition } from "react";
import { toast } from "sonner";
import { AlertTriangle, CheckCircle2, Loader2, ShieldCheck, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { verifyPosSlipAction } from "@/app/actions/pos-slip";
import type { SlipVerificationResult } from "@/lib/smartacc/slip-verifier";

export function PosSlipVerifyButton({
  branchId,
  expectedAmount,
  orderId,
  onVerified,
}: {
  branchId: string;
  expectedAmount: number;
  orderId?: string | null;
  onVerified?: (res: SlipVerificationResult) => void;
}) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isPending, startTransition] = useTransition();
  const [result, setResult] = useState<SlipVerificationResult | null>(null);

  function handleFileChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    const fd = new FormData();
    fd.set("branch_id", branchId);
    fd.set("file", file);
    if (expectedAmount > 0) fd.set("expected_amount", String(expectedAmount));
    if (orderId) fd.set("order_id", orderId);

    startTransition(async () => {
      const res = await verifyPosSlipAction(fd);
      setResult(res);
      if (res.isValid) {
        toast.success(
          `สลิปผ่านการตรวจสอบ ฿${Number(res.amount ?? 0).toLocaleString("th-TH", { minimumFractionDigits: 2 })}`
        );
        onVerified?.(res);
      } else {
        toast.error(res.error || "สลิปไม่ผ่านการตรวจสอบ");
      }
    });
  }

  return (
    <div className="space-y-2">
      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        onChange={handleFileChange}
        className="hidden"
      />
      <Button
        type="button"
        variant="outline"
        disabled={isPending || !branchId}
        onClick={() => inputRef.current?.click()}
        className="h-10 w-full gap-1.5 rounded-xl border-blue-200 bg-blue-50/70 text-xs font-semibold text-blue-900 hover:bg-blue-100/80 dark:border-blue-900/60 dark:bg-blue-950/30 dark:text-blue-200"
      >
        {isPending ? (
          <Loader2 className="h-4 w-4 animate-spin" />
        ) : (
          <ShieldCheck className="h-4 w-4" />
        )}
        {isPending ? "กำลังตรวจสลิปกับธนาคาร..." : "ตรวจสลิปโอนเงินอัตโนมัติ (ถ่าย/เลือกรูป)"}
        {!isPending && <Upload className="ml-auto h-3.5 w-3.5 opacity-60" />}
      </Button>

      {result && (
        <div
          className={`rounded-xl border px-3 py-2 text-xs ${
            result.isValid
              ? "border-emerald-300 bg-emerald-50 text-emerald-900 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-200"
              : "border-rose-300 bg-rose-50 text-rose-900 dark:border-rose-800 dark:bg-rose-950/40 dark:text-rose-200"
          }`}
        >
          {result.isValid ? (
            <div className="space-y-0.5">
              <div className="flex items-center gap-1.5 font-semibold">
                <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
                <span>
                  สลิปจริง ยอดตรง ฿
                  {Number(result.amount ?? 0).toLocaleString("th-TH", {
                    minimumFractionDigits: 2,
                  })}
                </span>
              </div>
              <div className="text-[11px] opacity-90">
                Ref: <span className="font-mono">{result.transRef}</span>
                {result.senderName ? ` · จาก ${result.senderName}` : ""}
              </div>
              {result.receiverWarning && (
                <div className="mt-1 flex items-start gap-1 text-[11px] font-medium text-amber-800 dark:text-amber-300">
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                  <span>{result.receiverWarning}</span>
                </div>
              )}
            </div>
          ) : (
            <div className="flex items-start gap-1.5 font-medium">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span>{result.error}</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
