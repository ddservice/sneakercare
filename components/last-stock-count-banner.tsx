import Link from "next/link";
import { AlertTriangle, CheckCircle2, ClipboardCheck, Clock } from "lucide-react";

export type LastStockCountInfo = {
  countedAt: string;
  performedByName: string;
  totalItemsChecked: number;
  matchedCount: number;
  adjustedCount: number;
  pendingApprovalCount: number;
  note: string;
};

const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
] as const;

export function formatThaiDateTimeBangkok(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const bkk = new Date(d.getTime() + 7 * 60 * 60 * 1000);
  const day = bkk.getUTCDate();
  const mon = THAI_MONTHS_SHORT[bkk.getUTCMonth()] ?? "";
  const yr = (bkk.getUTCFullYear() + 543) % 100;
  const hh = String(bkk.getUTCHours()).padStart(2, "0");
  const mm = String(bkk.getUTCMinutes()).padStart(2, "0");
  return `${day} ${mon} ${String(yr).padStart(2, "0")} เวลา ${hh}:${mm} น.`;
}

function daysAgo(iso: string): number {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 0;
  return Math.max(0, Math.floor((Date.now() - d.getTime()) / 86_400_000));
}

export function LastStockCountBanner({
  lastCount,
  showActionLink = false,
}: {
  lastCount: LastStockCountInfo | null;
  showActionLink?: boolean;
}) {
  if (!lastCount) {
    return (
      <div className="flex flex-wrap items-center justify-between gap-2.5 rounded-xl border border-amber-200 bg-amber-50/80 px-4 py-3 text-xs text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200">
        <div className="flex items-center gap-2">
          <Clock className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
          <span>
            <strong>ยังไม่เคยบันทึกการตรวจนับสต๊อกของสาขานี้</strong> — แนะนำตรวจนับยกชุดเพื่อตั้งยอดเริ่มต้นที่ตรงความจริง
          </span>
        </div>
        {showActionLink && (
          <Link
            href="/adjustments"
            className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-[#14532D] px-3 text-xs font-semibold text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
          >
            <ClipboardCheck className="h-3.5 w-3.5" /> เริ่มตรวจนับสต๊อก
          </Link>
        )}
      </div>
    );
  }

  const age = daysAgo(lastCount.countedAt);
  const isStale = age >= 30;
  const ageLabel = age === 0 ? "วันนี้" : `${age} วันที่แล้ว`;

  return (
    <div
      className={`flex flex-wrap items-center justify-between gap-2.5 rounded-xl border px-4 py-3 text-xs ${
        isStale
          ? "border-amber-200 bg-amber-50/80 text-amber-950 dark:border-amber-800/60 dark:bg-amber-950/35 dark:text-amber-200"
          : "border-[#D5E6DA] bg-[#F7FAF8] text-foreground dark:border-emerald-900/60 dark:bg-emerald-950/25"
      }`}
    >
      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
        {isStale ? (
          <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600 dark:text-amber-400" />
        ) : (
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[#14532D] dark:text-emerald-400" />
        )}
        <span className="font-semibold">
          ตรวจนับสต๊อกล่าสุด: {formatThaiDateTimeBangkok(lastCount.countedAt)}
        </span>
        <span
          className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${
            isStale
              ? "bg-amber-200/80 text-amber-950 dark:bg-amber-900/60 dark:text-amber-200"
              : "bg-[#EEF5F0] text-[#14532D] dark:bg-emerald-900/60 dark:text-emerald-300"
          }`}
        >
          {ageLabel}{isStale ? " · ควรตรวจนับรอบใหม่" : ""}
        </span>
        <span className="text-muted-foreground">
          โดย <strong className="text-foreground">{lastCount.performedByName || "-"}</strong> · ตรวจ{" "}
          <strong className="tabular-nums text-foreground">{lastCount.totalItemsChecked}</strong> รายการ
          (ตรง {lastCount.matchedCount} · ปรับยอด {lastCount.adjustedCount}
          {lastCount.pendingApprovalCount > 0 ? ` · รออนุมัติ ${lastCount.pendingApprovalCount}` : ""})
        </span>
      </div>
      {showActionLink && (
        <Link
          href="/adjustments"
          className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-border bg-card px-3 text-xs font-semibold text-[#14532D] hover:bg-muted dark:text-emerald-400"
        >
          <ClipboardCheck className="h-3.5 w-3.5" /> ตรวจนับรอบใหม่ →
        </Link>
      )}
    </div>
  );
}
