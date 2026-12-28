"use client";

import { useState, useTransition } from "react";
import { toast } from "sonner";
import { CheckCircle2, ShieldCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  saveSlipVerifierConfig,
  type SlipVerifierStatus,
} from "@/app/actions/pos-slip";
import type { SlipProvider } from "@/lib/smartacc/slip-verifier";

export function SlipVerifierForm({
  initialStatus,
}: {
  initialStatus: SlipVerifierStatus;
}) {
  const [status, setStatus] = useState<SlipVerifierStatus>(initialStatus);
  const [provider, setProvider] = useState<SlipProvider>(
    initialStatus.provider ?? "slipok"
  );
  const [slipokBranchId, setSlipokBranchId] = useState("");
  const [slipokApiKey, setSlipokApiKey] = useState("");
  const [easyslipToken, setEasyslipToken] = useState("");
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    startTransition(async () => {
      const res = await saveSlipVerifierConfig({
        provider,
        slipokBranchId: slipokBranchId.trim() || undefined,
        slipokApiKey: slipokApiKey.trim() || undefined,
        easyslipToken: easyslipToken.trim() || undefined,
      });
      if (!res.success) {
        toast.error(res.error);
        return;
      }
      setStatus(res.status);
      setSlipokBranchId("");
      setSlipokApiKey("");
      setEasyslipToken("");
      toast.success("บันทึกการตั้งค่าตรวจสลิปอัตโนมัติเรียบร้อยแล้ว");
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/30 px-3 py-2">
        <div className="flex items-center gap-2 font-medium text-foreground">
          <ShieldCheck className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
          <span>สถานะปัจจุบัน:</span>
        </div>
        {status.isConfigured ? (
          <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-[11px] font-semibold text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300">
            <CheckCircle2 className="h-3 w-3" />
            เชื่อมต่อแล้ว ({status.provider === "easyslip" ? "EasySlip" : "SlipOK"})
          </span>
        ) : (
          <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-[11px] font-semibold text-amber-900 dark:bg-amber-950/60 dark:text-amber-300">
            ยังไม่ตั้งค่า API Key
          </span>
        )}
      </div>

      <div className="grid grid-cols-2 gap-2">
        {(
          [
            { id: "slipok", label: "SlipOK (แนะนำ)" },
            { id: "easyslip", label: "EasySlip" },
          ] as const
        ).map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => setProvider(opt.id)}
            className={`h-9 rounded-lg border text-xs font-semibold transition-colors ${
              provider === opt.id
                ? "border-[#14532D] bg-[#14532D] text-white dark:border-emerald-500 dark:bg-emerald-500 dark:text-[#0C1610]"
                : "border-border bg-background text-muted-foreground hover:text-foreground"
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {provider === "slipok" ? (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="slipok-branch" className="text-xs font-medium">
              SlipOK Branch ID{" "}
              {status.slipokBranchIdMasked && (
                <span className="font-mono text-[10px] text-muted-foreground">
                  (เดิม: {status.slipokBranchIdMasked})
                </span>
              )}
            </Label>
            <Input
              id="slipok-branch"
              value={slipokBranchId}
              onChange={(e) => setSlipokBranchId(e.target.value)}
              placeholder="เว้นว่างถ้าไม่เปลี่ยน"
              className="h-9 font-mono text-xs"
            />
          </div>
          <div className="space-y-1">
            <Label htmlFor="slipok-key" className="text-xs font-medium">
              SlipOK API Key{" "}
              {status.slipokApiKeyMasked && (
                <span className="font-mono text-[10px] text-muted-foreground">
                  (เดิม: {status.slipokApiKeyMasked})
                </span>
              )}
            </Label>
            <Input
              id="slipok-key"
              type="password"
              value={slipokApiKey}
              onChange={(e) => setSlipokApiKey(e.target.value)}
              placeholder="SLIPOK..."
              className="h-9 font-mono text-xs"
            />
          </div>
        </div>
      ) : (
        <div className="space-y-1">
          <Label htmlFor="easyslip-token" className="text-xs font-medium">
            EasySlip Access Token{" "}
            {status.easyslipTokenMasked && (
              <span className="font-mono text-[10px] text-muted-foreground">
                (เดิม: {status.easyslipTokenMasked})
              </span>
            )}
          </Label>
          <Input
            id="easyslip-token"
            type="password"
            value={easyslipToken}
            onChange={(e) => setEasyslipToken(e.target.value)}
            placeholder="ใส่ Access Token จาก developer.easyslip.com"
            className="h-9 font-mono text-xs"
          />
        </div>
      )}

      <p className="text-[11px] text-muted-foreground">
        คีย์ถูกเก็บฝั่งเซิร์ฟเวอร์เท่านั้น (ไม่ส่งออกไปยังเบราว์เซอร์) · เมื่อเปิดใช้งานแล้ว พนักงานหน้า POS สามารถอัปโหลดรูปสลิปเพื่อตรวจสลิปปลอม สลิปซ้ำ และยอดเงินอัตโนมัติได้ทันที
      </p>

      <Button
        type="submit"
        size="sm"
        disabled={isPending}
        className="h-9 bg-[#14532D] px-4 text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
      >
        {isPending ? "กำลังบันทึก..." : "บันทึกการตั้งค่าตรวจสลิป"}
      </Button>
    </form>
  );
}
