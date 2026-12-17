import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

const SLIP_BUCKET = "shop-assets";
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
  folder: "purchases" | "expenses",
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
  const { data: existingBucket } = await supabase.storage.getBucket(SLIP_BUCKET);
  if (!existingBucket) {
    const { error: bucketErr } = await supabase.storage.createBucket(SLIP_BUCKET, {
      public: true,
      fileSizeLimit: 2 * 1024 * 1024,
      allowedMimeTypes: ["image/png", "image/jpeg", "image/webp", "image/svg+xml"],
    });
    if (bucketErr && !/already exists/i.test(bucketErr.message)) {
      return { success: false, error: `สร้างพื้นที่เก็บรูปไม่สำเร็จ: ${bucketErr.message}` };
    }
  }

  const rand = Math.random().toString(36).slice(2, 8);
  const path = `${tenantId}/slips/${folder}/slip-${Date.now()}-${rand}.${ext}`;
  const { error: uploadErr } = await supabase.storage.from(SLIP_BUCKET).upload(path, bytes, {
    contentType: file.type,
    cacheControl: "31536000",
    upsert: true,
  });

  if (uploadErr) {
    return { success: false, error: `อัปโหลดสลิปไม่สำเร็จ: ${uploadErr.message}` };
  }

  const { data: publicData } = supabase.storage.from(SLIP_BUCKET).getPublicUrl(path);
  return { success: true, url: publicData.publicUrl };
}
