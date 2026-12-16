export type UrgencyTier = "red" | "yellow" | "green" | "unset" | "done";

export type OrderUrgencyInfo = {
  tier: UrgencyTier;
  rank: number;
  diffDays: number | null;
  label: string;
  barClass: string;
  badgeClass: string;
  overduePickupDays: number | null;
};

const THAI_MONTH_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
] as const;

export function todayYmdBangkok(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
}

export function addDaysYmd(baseYmd: string, days: number): string {
  const [y, m, d] = baseYmd.split("-").map(Number);
  if (!y || !m || !d) return baseYmd;
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  const yy = dt.getUTCFullYear();
  const mm = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const dd = String(dt.getUTCDate()).padStart(2, "0");
  return `${yy}-${mm}-${dd}`;
}

export function diffCalendarDays(targetYmd: string, fromYmd: string): number | null {
  const a = targetYmd.split("-").map(Number);
  const b = fromYmd.split("-").map(Number);
  if (a.length !== 3 || b.length !== 3) return null;
  if (a.some((n) => !Number.isFinite(n)) || b.some((n) => !Number.isFinite(n))) return null;
  const msA = Date.UTC(a[0], a[1] - 1, a[2]);
  const msB = Date.UTC(b[0], b[1] - 1, b[2]);
  return Math.round((msA - msB) / 86_400_000);
}

export function formatThaiShortDate(ymd: string | null | undefined, withYear = false): string {
  if (!ymd) return "—";
  const clean = ymd.slice(0, 10);
  const [y, m, d] = clean.split("-").map(Number);
  if (!y || !m || !d || m < 1 || m > 12) return ymd;
  const monthLabel = THAI_MONTH_SHORT[m - 1];
  if (!withYear) return `${d} ${monthLabel}`;
  const beShort = (y + 543) % 100;
  return `${d} ${monthLabel} ${String(beShort).padStart(2, "0")}`;
}

export function formatThaiFullDate(ymd: string | null | undefined): string {
  if (!ymd) return "—";
  const clean = ymd.slice(0, 10);
  const [y, m, d] = clean.split("-").map(Number);
  if (!y || !m || !d || m < 1 || m > 12) return ymd;
  return `${d} ${THAI_MONTH_SHORT[m - 1]} ${y + 543}`;
}

/**
 * คำนวณระดับความเร่งด่วนของใบงานตามวันนัดรับ (due_date):
 * - แดง (≤ 1 วัน): เลยกำหนด / นัดรับวันนี้ / นัดรับพรุ่งนี้
 * - เหลือง (= 2 วัน): อีก 2 วัน
 * - เขียว (≥ 3 วัน): อีก 3 วันขึ้นไป
 * - เทา: ยังไม่ระบุวันนัดรับ
 * - งานที่เสร็จพร้อมส่งมอบ (ready) ไม่ขึ้นเตือนแดง แต่แจ้งถ้าเลยวันนัดแล้วยังไม่มารับ
 */
export function orderUrgency(
  dueDate: string | null | undefined,
  status: string,
  todayYmd: string
): OrderUrgencyInfo {
  const isWorkActive = status === "received" || status === "in_progress";
  const diff = dueDate ? diffCalendarDays(dueDate.slice(0, 10), todayYmd) : null;

  if (!isWorkActive) {
    if (status === "ready") {
      const overduePickup = diff !== null && diff < 0 ? Math.abs(diff) : null;
      return {
        tier: "done",
        rank: 4,
        diffDays: diff,
        label: overduePickup ? `พร้อมรับ · เลยวันนัด ${overduePickup} วัน` : "พร้อมส่งมอบ",
        barClass: "border-l-4 border-l-[#14532D] dark:border-l-emerald-500",
        badgeClass:
          "border-[#D5E6DA] bg-[#EEF5F0] text-[#14532D] dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300",
        overduePickupDays: overduePickup,
      };
    }
    return {
      tier: "done",
      rank: 5,
      diffDays: diff,
      label: status === "cancelled" ? "ยกเลิกแล้ว" : "ส่งมอบแล้ว",
      barClass: "border-l-4 border-l-border",
      badgeClass: "border-border bg-muted text-muted-foreground",
      overduePickupDays: null,
    };
  }

  if (diff === null) {
    return {
      tier: "unset",
      rank: 3,
      diffDays: null,
      label: "ยังไม่ระบุวันนัด",
      barClass: "border-l-4 border-l-stone-300 dark:border-l-stone-600",
      badgeClass: "border-border bg-muted text-muted-foreground",
      overduePickupDays: null,
    };
  }

  if (diff <= 1) {
    const label =
      diff < 0
        ? `เลยกำหนด ${Math.abs(diff)} วัน`
        : diff === 0
          ? "นัดรับวันนี้"
          : "นัดรับพรุ่งนี้";
    return {
      tier: "red",
      rank: 0,
      diffDays: diff,
      label,
      barClass: "border-l-4 border-l-rose-600 dark:border-l-rose-500",
      badgeClass:
        "border-rose-200 bg-rose-50 text-rose-800 dark:border-rose-900/70 dark:bg-rose-950/50 dark:text-rose-300",
      overduePickupDays: null,
    };
  }

  if (diff === 2) {
    return {
      tier: "yellow",
      rank: 1,
      diffDays: diff,
      label: "อีก 2 วัน",
      barClass: "border-l-4 border-l-amber-500 dark:border-l-amber-400",
      badgeClass:
        "border-amber-200 bg-amber-50 text-amber-900 dark:border-amber-900/70 dark:bg-amber-950/50 dark:text-amber-300",
      overduePickupDays: null,
    };
  }

  return {
    tier: "green",
    rank: 2,
    diffDays: diff,
    label: `อีก ${diff} วัน`,
    barClass: "border-l-4 border-l-emerald-600 dark:border-l-emerald-500",
    badgeClass:
      "border-emerald-200 bg-emerald-50 text-emerald-800 dark:border-emerald-900/70 dark:bg-emerald-950/40 dark:text-emerald-300",
    overduePickupDays: null,
  };
}

export function compareOrdersByPriority<
  T extends { due_date?: string | null; status: string; received_at: string; order_no: string },
>(a: T, b: T, todayYmd: string): number {
  const ua = orderUrgency(a.due_date, a.status, todayYmd);
  const ub = orderUrgency(b.due_date, b.status, todayYmd);
  if (ua.rank !== ub.rank) return ua.rank - ub.rank;
  if (ua.diffDays !== null && ub.diffDays !== null && ua.diffDays !== ub.diffDays) {
    return ua.diffDays - ub.diffDays;
  }
  return (b.received_at || "").localeCompare(a.received_at || "") || b.order_no.localeCompare(a.order_no);
}
