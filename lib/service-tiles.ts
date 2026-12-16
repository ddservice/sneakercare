/**
 * lib/service-tiles.ts
 * ระบบกำหนดสีสุภาพ ตัวย่อปุ่ม (S/M/L/XL ฯลฯ) และลำดับการเรียงปุ่มบริการบนหน้า POS
 * ออกแบบตามมาตรฐาน POS สากล (Square / Loyverse) — ปลอดสไตล์สีรุ้งและ gradient
 */

export const SERVICE_COLOR_KEYS = [
  "forest",
  "emerald",
  "amber",
  "terracotta",
  "navy",
  "plum",
  "slate",
  "stone",
] as const;

export type ServiceColorKey = (typeof SERVICE_COLOR_KEYS)[number];

export type ServiceColorStyle = {
  key: ServiceColorKey;
  label: string;
  swatchHex: string;
  /** แถบสีด้านซ้ายของการ์ด (4px) */
  barClass: string;
  /** กล่องอักษรย่อ 48x48px เมื่อยังไม่มีรูปภาพ */
  tileClass: string;
  /** ป้ายหมวดหมู่ขนาดเล็ก */
  tagClass: string;
};

export const SERVICE_COLOR_PALETTE: Record<ServiceColorKey, ServiceColorStyle> = {
  forest: {
    key: "forest",
    label: "เขียวเข้ม",
    swatchHex: "#14532D",
    barClass: "bg-[#14532D] dark:bg-emerald-500",
    tileClass:
      "border-[#C5DFCE] bg-[#E7F2EC] text-[#14532D] dark:border-emerald-800/80 dark:bg-emerald-950/70 dark:text-emerald-300",
    tagClass: "text-[#14532D] dark:text-emerald-400",
  },
  emerald: {
    key: "emerald",
    label: "เขียวอมฟ้า",
    swatchHex: "#0F766E",
    barClass: "bg-[#0F766E] dark:bg-teal-500",
    tileClass:
      "border-[#BCE0DA] bg-[#E6F4F1] text-[#115E59] dark:border-teal-800/80 dark:bg-teal-950/70 dark:text-teal-300",
    tagClass: "text-[#0F766E] dark:text-teal-400",
  },
  amber: {
    key: "amber",
    label: "น้ำตาลหนัง",
    swatchHex: "#92400E",
    barClass: "bg-[#92400E] dark:bg-amber-500",
    tileClass:
      "border-[#EBD2B0] bg-[#FBF1E3] text-[#92400E] dark:border-amber-800/80 dark:bg-amber-950/70 dark:text-amber-300",
    tagClass: "text-[#92400E] dark:text-amber-400",
  },
  terracotta: {
    key: "terracotta",
    label: "แดงอิฐ",
    swatchHex: "#9A3412",
    barClass: "bg-[#9A3412] dark:bg-orange-500",
    tileClass:
      "border-[#EDCBB9] bg-[#FBECE6] text-[#9A3412] dark:border-orange-800/80 dark:bg-orange-950/70 dark:text-orange-300",
    tagClass: "text-[#9A3412] dark:text-orange-400",
  },
  navy: {
    key: "navy",
    label: "กรมท่า",
    swatchHex: "#1E3A5F",
    barClass: "bg-[#1E3A5F] dark:bg-sky-500",
    tileClass:
      "border-[#C4D5E8] bg-[#EAF0F7] text-[#1E3A5F] dark:border-sky-800/80 dark:bg-sky-950/70 dark:text-sky-300",
    tagClass: "text-[#1E3A5F] dark:text-sky-400",
  },
  plum: {
    key: "plum",
    label: "ม่วงเข้ม",
    swatchHex: "#5B21B6",
    barClass: "bg-[#5B21B6] dark:bg-violet-400",
    tileClass:
      "border-[#D6C8F0] bg-[#F1ECFA] text-[#5B21B6] dark:border-violet-800/80 dark:bg-violet-950/70 dark:text-violet-300",
    tagClass: "text-[#5B21B6] dark:text-violet-300",
  },
  slate: {
    key: "slate",
    label: "เทาเข้ม",
    swatchHex: "#475569",
    barClass: "bg-[#475569] dark:bg-slate-400",
    tileClass:
      "border-[#D2DAE2] bg-[#EFF2F5] text-[#334155] dark:border-slate-700 dark:bg-slate-800/80 dark:text-slate-200",
    tagClass: "text-slate-600 dark:text-slate-300",
  },
  stone: {
    key: "stone",
    label: "น้ำตาลทราย",
    swatchHex: "#78716C",
    barClass: "bg-[#78716C] dark:bg-stone-400",
    tileClass:
      "border-[#DDD6CC] bg-[#F3F0EB] text-[#44403C] dark:border-stone-700 dark:bg-stone-800/80 dark:text-stone-200",
    tagClass: "text-stone-600 dark:text-stone-300",
  },
};

export function isServiceColorKey(value: unknown): value is ServiceColorKey {
  return typeof value === "string" && (SERVICE_COLOR_KEYS as readonly string[]).includes(value);
}

const SIZE_TOKEN_RE = /(?:^|[\s_\-/(\[])(XXL|XL|XS|MINI|S|M|L)(?=$|[\s_\-/)\]:—–-])/i;
const PACKAGE_SIZE_RE = /(?:package|แพ็กเกจ|แพคเกจ|size|ไซส์|ขนาด)\s*[:\-]?\s*(XXL|XL|XS|MINI|S|M|L)(?=$|[\s_\-/)\]:—–-])/i;

/** ดึงรหัสขนาดมาตรฐานจากชื่อหรือรหัสบริการ (ถ้ามี) */
export function extractSizeToken(service: { code?: string; name: string }): string | null {
  const code = (service.code ?? "").trim().toLowerCase();
  if (code === "pkg_xs" || code.endsWith("_xs")) return "XS";
  if (code === "pkg_s" || code.endsWith("_s")) return "S";
  if (code === "pkg_m" || code.endsWith("_m")) return "M";
  if (code === "pkg_l" || code.endsWith("_l")) return "L";
  if (code === "pkg_xl" || code.endsWith("_xl")) return "XL";
  if (code === "pkg_xxl" || code.endsWith("_xxl")) return "XXL";

  const pkgMatch = service.name.match(PACKAGE_SIZE_RE);
  if (pkgMatch) return pkgMatch[1].toUpperCase();

  const tokenMatch = service.name.match(SIZE_TOKEN_RE);
  if (tokenMatch) return tokenMatch[1].toUpperCase();

  return null;
}

const KEYWORD_BADGES: ReadonlyArray<[RegExp, string]> = [
  [/ด่วน|express/i, "ด่วน"],
  [/แก้เหลือง|unyellow|เหลือง/i, "UV"],
  [/กันน้ำ|waterproof|นาโน/i, "กันน้ำ"],
  [/ทำสี|repaint|พ่นสี|เก็บสี/i, "ทำสี"],
  [/ขอบยาแนว|ยาแนว/i, "ยาแนว"],
  [/ซ่อมพื้น|ติดกาว|ซ่อม/i, "ซ่อม"],
  [/ฆ่าเชื้อ|deep\s*clean|ซักละเอียด/i, "ลึก"],
  [/หมวก|hat/i, "หมวก"],
  [/กระเป๋า|bag/i, "เป๋า"],
  [/แบรนด์|brand|เครื่องหนัง|slg/i, "VIP"],
];

/**
 * สร้างตัวย่อสำหรับแสดงในกล่องสี่เหลี่ยมเมื่อยังไม่ได้อัปโหลดรูป
 * - ถ้าร้านตั้ง badgeText เอง → ใช้ตามที่ตั้ง
 * - ถ้าเป็นแพ็กเกจ/ขนาด S, M, L, XL, Mini → แสดงตัวอักษรขนาดตัวใหญ่ทันที
 * - ถ้าเป็นบริการเสริมทั่วไป → ดึงคำสั้นที่อ่านรู้เรื่องทันที เช่น ด่วน, UV, กันน้ำ, ซ่อม
 */
export function resolveServiceBadge(service: {
  name: string;
  code?: string;
  badgeText?: string | null;
}): string {
  const custom = (service.badgeText ?? "").trim();
  if (custom) return custom.slice(0, 6);

  const sizeToken = extractSizeToken(service);
  if (sizeToken) return sizeToken;

  const combined = `${service.code ?? ""} ${service.name}`;
  for (const [pattern, label] of KEYWORD_BADGES) {
    if (pattern.test(combined)) return label;
  }

  // Fallback: ตัดคำนำหน้าทั่วไปออก แล้วหยิบ 2–3 ตัวอักษรแรกที่สื่อความหมาย
  const cleaned = service.name
    .replace(/^(บริการเสริม|บริการ|แพ็กเกจ|แพคเกจ|สปา|ซัก)\s*[:\-—–]?\s*/i, "")
    .trim();
  const base = cleaned || service.name.trim();
  if (/^[A-Za-z0-9]/.test(base)) {
    return base.slice(0, 3).toUpperCase();
  }
  return base.slice(0, 3) || "SV";
}

/**
 * เลือกโทนสีปุ่มอัตโนมัติ (เมื่อร้านไม่ได้เลือกสีเอง):
 * - แพ็กเกจรองเท้า S / M / L / XL แยกสีสุภาพต่างกันให้กดไม่พลาด
 * - หมวดอื่นๆ แยกสีตามประเภทบริการอย่างเป็นระบบ
 */
export function resolveServiceColorKey(service: {
  name: string;
  code?: string;
  category: string;
  colorKey?: ServiceColorKey | null;
}): ServiceColorKey {
  if (service.colorKey && isServiceColorKey(service.colorKey)) {
    return service.colorKey;
  }

  if (service.category === "package") {
    const size = extractSizeToken(service);
    if (size === "XS" || size === "S") return "emerald";
    if (size === "M") return "forest";
    if (size === "L") return "navy";
    if (size === "XL" || size === "XXL") return "amber";
    return "forest";
  }

  switch (service.category) {
    case "shoe_spa":
      return "emerald";
    case "bag_spa":
      return "amber";
    case "bag_repair":
      return "terracotta";
    case "hat_care":
      return "navy";
    case "brandname":
      return "plum";
    case "repair":
      return "terracotta";
    case "treatment":
      return "emerald";
    case "addon":
      return "slate";
    default:
      return "stone";
  }
}

export function getServiceColorStyle(service: {
  name: string;
  code?: string;
  category: string;
  colorKey?: ServiceColorKey | null;
}): ServiceColorStyle {
  return SERVICE_COLOR_PALETTE[resolveServiceColorKey(service)];
}

const CATEGORY_ORDER: Record<string, number> = {
  package: 10,
  shoe_spa: 20,
  bag_spa: 30,
  bag_repair: 40,
  hat_care: 50,
  brandname: 60,
  addon: 70,
  treatment: 80,
  repair: 90,
};

const SIZE_ORDER: Record<string, number> = {
  XS: 1,
  MINI: 1,
  S: 2,
  M: 3,
  L: 4,
  XL: 5,
  XXL: 6,
};

/**
 * เรียงรายการบริการสำหรับหน้า POS:
 * 1. sortOrder ที่ร้านตั้งไว้
 * 2. หมวดหมู่หลัก (แพ็กเกจรองเท้า → สปากระเป๋า → ซ่อม → หมวก → แบรนด์เนม → เสริม)
 * 3. ขนาดธรรมชาติ (XS → S → M → L → XL → XXL) ไม่ให้ L ขึ้นก่อน S
 * 4. ราคา / ชื่อ
 */
export function sortServicesForPos<
  T extends {
    name: string;
    code?: string;
    category: string;
    basePrice: number;
    sortOrder?: number;
  },
>(items: readonly T[]): T[] {
  return [...items].sort((a, b) => {
    const orderDiff = (a.sortOrder ?? 100) - (b.sortOrder ?? 100);
    if (orderDiff !== 0) return orderDiff;

    const catDiff = (CATEGORY_ORDER[a.category] ?? 99) - (CATEGORY_ORDER[b.category] ?? 99);
    if (catDiff !== 0) return catDiff;

    const sizeA = extractSizeToken(a);
    const sizeB = extractSizeToken(b);
    const rankA = sizeA ? (SIZE_ORDER[sizeA] ?? 50) : 99;
    const rankB = sizeB ? (SIZE_ORDER[sizeB] ?? 50) : 99;
    if (rankA !== rankB) return rankA - rankB;

    if (a.basePrice !== b.basePrice) return a.basePrice - b.basePrice;
    return a.name.localeCompare(b.name, "th");
  });
}
