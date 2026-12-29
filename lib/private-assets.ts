export const PRIVATE_ASSETS_BUCKET = "shop-private";
const PRIVATE_OBJECT_MARKERS = [
  `/storage/v1/object/${PRIVATE_ASSETS_BUCKET}/`,
  `/storage/v1/object/public/${PRIVATE_ASSETS_BUCKET}/`,
];
const PRIVATE_ROUTE_PREFIX = "/api/files/private?path=";
const SAFE_PRIVATE_PATH_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/(slips|assets)\/[a-z0-9/_-]+\.(png|jpg|jpeg|webp)$/i;

export function isValidPrivateAssetPath(path: string): boolean {
  if (!path || path.includes("..") || path.includes("\\") || path.startsWith("/")) {
    return false;
  }
  return SAFE_PRIVATE_PATH_RE.test(path);
}

/**
 * ดึง relative path ภายใน bucket `shop-private` จาก URL (ทั้งแบบเต็มจาก Supabase และแบบ /api/files/private)
 * คืน null หากไม่ใช่ไฟล์ใน bucket ส่วนตัว หรือ path ไม่ปลอดภัย
 */
export function extractPrivateAssetPath(raw: string | null | undefined): string | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;

  let candidate: string | null = null;
  if (value.startsWith(PRIVATE_ROUTE_PREFIX)) {
    const queryIdx = value.indexOf("?");
    if (queryIdx >= 0) {
      const params = new URLSearchParams(value.slice(queryIdx + 1));
      candidate = params.get("path");
    }
  } else {
    for (const marker of PRIVATE_OBJECT_MARKERS) {
      const idx = value.indexOf(marker);
      if (idx >= 0) {
        const after = value.slice(idx + marker.length).split(/[?#]/)[0] ?? "";
        try {
          candidate = decodeURIComponent(after);
        } catch {
          candidate = after;
        }
        break;
      }
    }
  }

  if (!candidate) return null;
  return isValidPrivateAssetPath(candidate) ? candidate : null;
}

/**
 * แปลง URL จากฐานข้อมูลให้พร้อมแสดงใน <img> หรือ <a href>:
 * - ไฟล์ใน `shop-private` → แปลงเป็น /api/files/private?path=... (ต้องล็อกอินและตรวจสิทธิ์ก่อนโหลด)
 * - ไฟล์เก่าใน `shop-assets` หรือ URL ภายนอก → คืนค่าเดิมตามปกติ
 */
export function toDisplayAssetUrl(raw: string | null | undefined): string {
  const value = String(raw ?? "").trim();
  if (!value) return "";
  const privatePath = extractPrivateAssetPath(value);
  if (privatePath) {
    return `${PRIVATE_ROUTE_PREFIX}${encodeURIComponent(privatePath)}`;
  }
  return value;
}

export function buildCanonicalPrivateAssetUrl(supabaseUrl: string, path: string): string {
  return `${supabaseUrl.replace(/\/+$/, "")}/storage/v1/object/${PRIVATE_ASSETS_BUCKET}/${path}`;
}

export function toCanonicalAssetUrl(
  raw: string | null | undefined,
  supabaseUrl?: string
): string {
  const value = String(raw ?? "").trim();
  if (!value) return "";
  const privatePath = extractPrivateAssetPath(value);
  if (privatePath && supabaseUrl) {
    return buildCanonicalPrivateAssetUrl(supabaseUrl, privatePath);
  }
  return value;
}

/**
 * ตรวจว่า URL รูปสลิป/บิลที่ส่งมาจากฝั่ง Client อยู่ภายใต้โดเมน Supabase Storage ของระบบเราเองเท่านั้น
 * กันการแทรกลิงก์ภายนอก (Tracking Pixel / Open Redirect) ลงฐานข้อมูล
 */
export function isAllowedOwnSlipUrl(raw: string | null | undefined): boolean {
  const value = String(raw ?? "").trim();
  if (!value) return true;
  if (value.length > 500) return false;
  if (extractPrivateAssetPath(value)) return true;

  const supabaseUrl = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  if (!supabaseUrl.startsWith("https://")) {
    return /^https:\/\/\S+$/.test(value);
  }
  return value.startsWith(`${supabaseUrl}/storage/v1/object/`);
}
