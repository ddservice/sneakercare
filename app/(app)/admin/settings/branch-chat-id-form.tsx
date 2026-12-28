"use client";

import { useActionState, useTransition } from "react";
import { toast } from "sonner";
import { BellRing } from "lucide-react";
import {
  sendBranchAlertDigestNow,
  updateBranchChatId,
  type SettingsActionState,
} from "@/app/actions/settings";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function BranchChatIdForm({
  branchId,
  branchName,
  currentChatId,
}: {
  branchId: string;
  branchName: string;
  currentChatId: string | null;
}) {
  const [state, action, pending] = useActionState<SettingsActionState, FormData>(
    updateBranchChatId,
    undefined
  );
  const [isTesting, startTest] = useTransition();

  function handleSendDigest() {
    startTest(async () => {
      const res = await sendBranchAlertDigestNow(branchId);
      if (res.success) {
        toast.success(
          res.alertCount > 0
            ? `ส่งสรุปแจ้งเตือน (${res.alertCount} หัวข้อ) เข้า Telegram ของ ${branchName} แล้ว`
            : `ส่งสรุปสถานะปกติเข้า Telegram ของ ${branchName} แล้ว`
        );
      } else {
        toast.error(res.error);
      }
    });
  }

  return (
    <form action={action} className="flex flex-wrap items-end gap-2">
      <input type="hidden" name="branch_id" value={branchId} />
      <div className="flex flex-col gap-1">
        <span className="text-sm font-medium">{branchName}</span>
        <Input
          name="telegram_chat_id"
          defaultValue={currentChatId ?? ""}
          placeholder="chat_id ของกลุ่มพนักงาน"
          className="w-56"
        />
      </div>
      <Button type="submit" size="sm" variant="outline" disabled={pending}>
        {pending ? "กำลังบันทึก..." : "บันทึก"}
      </Button>
      {currentChatId && (
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={isTesting}
          onClick={handleSendDigest}
          className="gap-1 text-xs text-[#14532D] hover:bg-[#EEF5F0] dark:text-emerald-400"
        >
          <BellRing className="h-3.5 w-3.5" />
          {isTesting ? "กำลังส่ง..." : "ส่งสรุปแจ้งเตือนตอนนี้"}
        </Button>
      )}
      {state?.error && <span className="text-xs text-destructive">{state.error}</span>}
      {state?.success && <span className="text-xs text-emerald-600">บันทึกแล้ว</span>}
    </form>
  );
}
