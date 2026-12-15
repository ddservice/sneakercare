export type ShopClosure = {
  id: string;
  startDate: string; // YYYY-MM-DD
  endDate: string;   // YYYY-MM-DD
  title: string;
  note?: string;
};

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

const THAI_SHORT_MONTHS = [
  "ม.ค.",
  "ก.พ.",
  "มี.ค.",
  "เม.ย.",
  "พ.ค.",
  "มิ.ย.",
  "ก.ค.",
  "ส.ค.",
  "ก.ย.",
  "ต.ค.",
  "พ.ย.",
  "ธ.ค.",
];

export function shopClosureSettingKey(branchId: string): string {
  return `shop_closures:${branchId}`;
}

export function isValidYmd(s: string): boolean {
  if (!YMD_RE.test(s)) return false;
  const ts = Date.parse(`${s}T00:00:00Z`);
  return Number.isFinite(ts) && new Date(ts).toISOString().slice(0, 10) === s;
}

export function parseShopClosures(raw: string | null | undefined): ShopClosure[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const out: ShopClosure[] = [];
    for (const item of parsed) {
      if (!item || typeof item !== "object") continue;
      const startDate = String(item.startDate ?? "").trim();
      const endDate = String(item.endDate ?? startDate).trim();
      const title = String(item.title ?? "").trim();
      if (!isValidYmd(startDate) || !isValidYmd(endDate) || endDate < startDate || !title) continue;
      out.push({
        id: String(item.id || `${startDate}_${endDate}`),
        startDate,
        endDate,
        title: title.slice(0, 120),
        note: typeof item.note === "string" && item.note.trim() ? item.note.trim().slice(0, 240) : undefined,
      });
    }
    return out.sort((a, b) => a.startDate.localeCompare(b.startDate) || a.endDate.localeCompare(b.endDate));
  } catch {
    return [];
  }
}

export function findClosureForDate(
  closures: readonly ShopClosure[],
  dateYmd: string
): ShopClosure | undefined {
  return closures.find((c) => dateYmd >= c.startDate && dateYmd <= c.endDate);
}

export function closureDayCount(startDate: string, endDate: string): number {
  if (!isValidYmd(startDate) || !isValidYmd(endDate) || endDate < startDate) return 0;
  const ms = Date.parse(`${endDate}T00:00:00Z`) - Date.parse(`${startDate}T00:00:00Z`);
  return Math.round(ms / 86400000) + 1;
}

export function formatThaiDateShort(ymd: string): string {
  if (!isValidYmd(ymd)) return ymd;
  const [y, m, d] = ymd.split("-").map(Number);
  return `${d} ${THAI_SHORT_MONTHS[m - 1]} ${y + 543}`;
}

export function formatClosureRangeThai(startDate: string, endDate: string): string {
  const days = closureDayCount(startDate, endDate);
  if (startDate === endDate) return `${formatThaiDateShort(startDate)} (1 วัน)`;
  return `${formatThaiDateShort(startDate)} – ${formatThaiDateShort(endDate)} (${days} วัน)`;
}

export function upcomingShopClosures(
  closures: readonly ShopClosure[],
  todayYmd: string,
  horizonDays = 45
): ShopClosure[] {
  if (!isValidYmd(todayYmd)) return [];
  const horizonTs = Date.parse(`${todayYmd}T00:00:00Z`) + horizonDays * 86400000;
  const horizonYmd = new Date(horizonTs).toISOString().slice(0, 10);
  return closures.filter((c) => c.endDate >= todayYmd && c.startDate <= horizonYmd);
}
