import "server-only";
import { randomUUID } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  buildCanonicalPrivateAssetUrl,
  PRIVATE_ASSETS_BUCKET,
} from "@/lib/private-assets";

const MAX_SLIP_BYTES = 1 * 1024 * 1024; // 1 MB (หลังย่อจริง ~100-180 KB)
const ALLOWED_SLIP_TYPES: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

function hasValidImageBytes(buf: Buffer, mime: string): boolean {
  if (mime === "image/png") {
    return buf.length >= 8 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
  }
  if (mime === "image/jpeg") {
    return buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
  }
  if (mime === "image/webp") {
    return (
      buf.length >= 12 &&
      buf.subarray(0, 4).toString("ascii") === "RIFF" &&
      buf.subarray(8, 12).toString("ascii") === "WEBP"
    );
  }
  return false;
}

export async function storeSlipFile(
  tenantId: string,
  folder: "purchases" | "expenses" | "capital" | "petty-cash",
  file: FormDataEntryValue | null
): Promise<{ success: true; url: string } | { success: false; error: string }> {
  if (!(file instanceof File) || file.size === 0) {
    return { success: false, error: "กรุณาเลือกรูปสลิปหรือใบเสร็จก่อนอัปโหลด" };
  }
  if (file.size > MAX_SLIP_BYTES) {
    return { success: false, error: "ขนาดรูปต้องไม่เกิน 1 MB" };
  }
  const ext = ALLOWED_SLIP_TYPES[file.type];
  if (!ext) {
    return { success: false, error: "รองรับเฉพาะไฟล์ JPG, PNG หรือ WebP" };
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  if (!hasValidImageBytes(bytes, file.type)) {
    return { success: false, error: "ไฟล์รูปภาพไม่ถูกต้อง กรุณาลองใหม่" };
  }

  const supabase = createAdminClient();
  const { data: existingBucket } = await supabase.storage.getBucket(PRIVATE_ASSETS_BUCKET);
  if (!existingBucket) {
    const { error: bucketErr } = await supabase.storage.createBucket(PRIVATE_ASSETS_BUCKET, {
      public: false,
      fileSizeLimit: 2 * 1024 * 1024,
      allowedMimeTypes: Object.keys(ALLOWED_SLIP_TYPES),
    });
    if (bucketErr && !/already exists/i.test(bucketErr.message)) {
      return { success: false, error: `สร้างพื้นที่เก็บรูปส่วนตัวไม่สำเร็จ: ${bucketErr.message}` };
    }
  }

  const path = `${tenantId}/slips/${folder}/${Date.now()}-${randomUUID()}.${ext}`;
  const { error: uploadErr } = await supabase.storage
    .from(PRIVATE_ASSETS_BUCKET)
    .upload(path, bytes, {
      contentType: file.type,
      cacheControl: "31536000",
      upsert: false,
    });

  if (uploadErr) {
    return { success: false, error: `อัปโหลดสลิปไม่สำเร็จ: ${uploadErr.message}` };
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
  if (!supabaseUrl.startsWith("https://")) {
    return { success: false, error: "ไม่พบค่า NEXT_PUBLIC_SUPABASE_URL" };
  }

  // เก็บ canonical object URL (https://...) เพื่อให้ผ่าน rule ของ migration 0065
  // แต่ฝั่งหน้าเว็บจะแปลงผ่าน toDisplayAssetUrl() เป็น /api/files/private?path=... เพื่อตรวจสิทธิ์ก่อนโหลดเสมอ
  return { success: true, url: buildCanonicalPrivateAssetUrl(supabaseUrl, path) };
}
