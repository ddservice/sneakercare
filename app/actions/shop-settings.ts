"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireProfile, requireAdmin, requireModuleWrite } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";
import { requireTenantId, tenantFilter } from "@/lib/tenant";
import { resolveBranchVat } from "@/lib/branch-vat";
import {
  buildCanonicalPrivateAssetUrl,
  PRIVATE_ASSETS_BUCKET,
  toCanonicalAssetUrl,
  toDisplayAssetUrl,
} from "@/lib/private-assets";

export type ShopProfile = {
  name: string;
  phone: string;
  address: string;
  taxId: string;
  logoUrl: string;
  promptPayId: string;
  bankName: string;
  bankBranch: string;
  bankAccountNo: string;
  bankAccountName: string;
  /** ชื่อผู้มีอำนาจลงนามบน 50 ทวิ / เอกสารหัก ณ ที่จ่าย */
  signatoryName: string;
  signatureUrl: string;
  stampUrl: string;
  /** จด VAT ของสาขาที่เลือก — ไม่ใช่ทั้งกิจการ */
  vatRegistered: boolean;
  /** false เมื่อยังไม่รู้ว่าสาขาไหน (เลือก "ทุกสาขา" ทั้งที่มีหลายสาขา) */
  vatBranchSelected: boolean;
  vatBranchName: string | null;
};

export async function fetchShopProfile(): Promise<ShopProfile> {
  // ⚠️ Server Action = endpoint สาธารณะ ใครก็ยิงเข้ามาตรงๆ ได้ ไม่ได้ถูกกันด้วยการ์ดของหน้าเว็บ
  // ข้อมูลนี้ไปอยู่บนหัวเอกสารที่พิมพ์ให้ลูกค้าอยู่แล้วจึงไม่ใช่ความลับ แต่ก็ไม่มีเหตุผลให้คนนอก
  // ที่ไม่ได้ล็อกอินเรียกดูได้ · ทุกที่ที่เรียกฟังก์ชันนี้เป็นหน้าใน (app) ซึ่งล็อกอินแล้วทั้งหมด
  const user = await requireProfile();
  const supabase = createAdminClient();

  // ⚠️ [แก้บั๊กจริง 2026-09-16] เดิม query ทั้งตารางไม่กรอง tenant_id เลย — ใช้ createAdminClient()
  // (service_role) ซึ่ง bypass RLS ทั้งหมด ต่อให้ migration 0031 บังคับ RLS ถูกต้องแล้วก็ไม่มีผล
  // ที่นี่ ⇒ ก่อนแก้ tenant อื่นจะอ่าน/เขียนทับชื่อร้าน/เลขผู้เสียภาษี/PromptPay ของ tenant นี้ได้
  // ตรงๆ ผ่านหน้า /settings ปกติ (ต้องรอ migration 0032 ที่เปลี่ยน sc_settings ให้เป็น
  // composite key (tenant_id, key) ก่อน ไม่งั้นสอง tenant ชนกันที่ key ชื่อเดียวกัน)
  const tenantId = await tenantFilter(user);
  let query = supabase.from("sc_settings").select("key, value");
  if (tenantId) query = query.eq("tenant_id", tenantId);
  const { data } = await query;

  const settingsMap: Record<string, string> = {};
  (data || []).forEach((row) => {
    settingsMap[row.key] = row.value || "";
  });

  const vat = await resolveBranchVat(user);

  return {
    name: settingsMap["name"] || "ยังไม่ได้ตั้งค่าชื่อกิจการ — ไปที่ /settings",
    phone: settingsMap["phone"] || "",
    address: settingsMap["address"] || "-",
    taxId: settingsMap["tax_id"] || "-",
    logoUrl: settingsMap["logo_url"] || "",
    promptPayId: settingsMap["promptpay_id"] || settingsMap["tax_id"] || "",
    bankName: settingsMap["bank_name"] || "",
    bankBranch: settingsMap["bank_branch"] || "",
    bankAccountNo: settingsMap["bank_account_no"] || "",
    bankAccountName: settingsMap["bank_account_name"] || "",
    signatoryName: settingsMap["signatory_name"] || "",
    signatureUrl: toDisplayAssetUrl(settingsMap["signature_url"]),
    stampUrl: toDisplayAssetUrl(settingsMap["stamp_url"]),
    vatRegistered: vat.vatRegistered,
    vatBranchSelected: vat.branchSelected,
    vatBranchName: vat.branchName,
  };
}

export async function updateShopProfile(profile: Partial<ShopProfile>) {
  const user = await requireProfile();
  requireAdmin(user);
  const tenantId = await requireTenantId(user);

  const supabase = createAdminClient();

  const updates: Array<{ key: string; value: string }> = [];

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (profile.name !== undefined) updates.push({ key: "name", value: profile.name });
  if (profile.phone !== undefined) updates.push({ key: "phone", value: profile.phone });
  if (profile.address !== undefined) updates.push({ key: "address", value: profile.address });
  if (profile.taxId !== undefined) updates.push({ key: "tax_id", value: profile.taxId });
  if (profile.logoUrl !== undefined) updates.push({ key: "logo_url", value: profile.logoUrl });
  if (profile.promptPayId !== undefined) updates.push({ key: "promptpay_id", value: profile.promptPayId });
  if (profile.bankName !== undefined) updates.push({ key: "bank_name", value: profile.bankName });
  if (profile.bankBranch !== undefined) updates.push({ key: "bank_branch", value: profile.bankBranch });
  if (profile.bankAccountNo !== undefined) updates.push({ key: "bank_account_no", value: profile.bankAccountNo });
  if (profile.bankAccountName !== undefined) updates.push({ key: "bank_account_name", value: profile.bankAccountName });
  if (profile.signatoryName !== undefined) updates.push({ key: "signatory_name", value: profile.signatoryName });
  if (profile.signatureUrl !== undefined) {
    updates.push({ key: "signature_url", value: toCanonicalAssetUrl(profile.signatureUrl, supabaseUrl) });
  }
  if (profile.stampUrl !== undefined) {
    updates.push({ key: "stamp_url", value: toCanonicalAssetUrl(profile.stampUrl, supabaseUrl) });
  }

  for (const item of updates) {
    // onConflict ต้องระบุ (tenant_id, key) คู่กันเสมอหลัง 0032 — ไม่ใช่ key เดี่ยวเหมือนเดิม
    // ไม่งั้น upsert จะชนกับแถวของ tenant อื่นที่ใช้ key ชื่อเดียวกัน หรือสร้างแถวซ้ำโดยไม่ตั้งใจ
    await supabase.from("sc_settings").upsert(
      { key: item.key, value: item.value, tenant_id: tenantId, updated_at: new Date().toISOString() },
      { onConflict: "tenant_id,key" }
    );
  }

  revalidatePath("/settings");
  revalidatePath("/pos");
  revalidatePath("/pos/queue");
  revalidatePath("/invoicing");
  revalidatePath("/billing-notes");
  revalidatePath("/tax-filing");
  return { success: true };
}

const SHOP_ASSETS_BUCKET = "shop-assets";
const MAX_ASSET_BYTES = 2 * 1024 * 1024; // 2 MB

const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

const ASSET_SETTING_KEY = {
  logo: "logo_url",
  signature: "signature_url",
  stamp: "stamp_url",
} as const;

type AssetKind = keyof typeof ASSET_SETTING_KEY;

function hasValidImageMagicBytes(buf: Buffer, mime: string): boolean {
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

/**
 * อัปโหลดโลโก้ร้าน ลายเซ็น หรือตราประทับบริษัท เก็บไว้ใน Supabase Storage (bucket: shop-assets)
 * แยกโฟลเดอร์ตาม tenant_id และอัปเดตลง sc_settings ให้อัตโนมัติทันที
 */
export async function uploadShopAsset(
  formData: FormData
): Promise<{ success: true; url: string } | { success: false; error: string }> {
  const user = await requireProfile();
  requireAdmin(user);
  requireModuleWrite(user, "settings");
  const tenantId = await requireTenantId(user);

  const rawKind = String(formData.get("kind") ?? "logo").trim();
  if (!(rawKind in ASSET_SETTING_KEY)) {
    return { success: false, error: "ประเภทรูปภาพไม่ถูกต้อง" };
  }
  const kind = rawKind as AssetKind;
  const file = formData.get("file");

  if (!(file instanceof File) || file.size === 0) {
    return { success: false, error: "กรุณาเลือกไฟล์รูปภาพก่อนอัปโหลด" };
  }
  if (file.size > MAX_ASSET_BYTES) {
    return { success: false, error: "ขนาดไฟล์ต้องไม่เกิน 2 MB" };
  }
  const ext = ALLOWED_IMAGE_TYPES[file.type];
  if (!ext) {
    return { success: false, error: "รองรับเฉพาะไฟล์ PNG, JPG หรือ WebP เท่านั้น" };
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  if (!hasValidImageMagicBytes(bytes, file.type)) {
    return { success: false, error: "ไฟล์รูปภาพไม่ถูกต้องหรือไม่ปลอดภัย กรุณาลองไฟล์อื่น" };
  }

  const supabase = createAdminClient();

  const isPrivateAsset = kind === "signature" || kind === "stamp";
  const bucket = isPrivateAsset ? PRIVATE_ASSETS_BUCKET : SHOP_ASSETS_BUCKET;

  const { data: existingBucket } = await supabase.storage.getBucket(bucket);
  if (!existingBucket) {
    const { error: bucketErr } = await supabase.storage.createBucket(bucket, {
      public: !isPrivateAsset,
      fileSizeLimit: MAX_ASSET_BYTES,
      allowedMimeTypes: Object.keys(ALLOWED_IMAGE_TYPES),
    });
    if (bucketErr && !/already exists/i.test(bucketErr.message)) {
      return { success: false, error: `สร้างพื้นที่เก็บรูปไม่สำเร็จ: ${bucketErr.message}` };
    }
  }

  const path = isPrivateAsset
    ? `${tenantId}/assets/${kind}/${Date.now()}-${randomUUID()}.${ext}`
    : `${tenantId}/${kind}-${Date.now()}-${randomUUID()}.${ext}`;
  const { error: uploadErr } = await supabase.storage
    .from(bucket)
    .upload(path, bytes, {
      contentType: file.type,
      cacheControl: "31536000",
      upsert: false,
    });

  if (uploadErr) {
    return { success: false, error: `อัปโหลดรูปไม่สำเร็จ: ${uploadErr.message}` };
  }

  let storedUrl: string;
  let returnUrl: string;
  if (isPrivateAsset) {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL ?? "";
    if (!supabaseUrl.startsWith("https://")) {
      return { success: false, error: "ไม่พบค่า NEXT_PUBLIC_SUPABASE_URL" };
    }
    storedUrl = buildCanonicalPrivateAssetUrl(supabaseUrl, path);
    returnUrl = toDisplayAssetUrl(storedUrl);
  } else {
    const { data: publicData } = supabase.storage.from(bucket).getPublicUrl(path);
    storedUrl = publicData.publicUrl;
    returnUrl = storedUrl;
  }
  const settingKey = ASSET_SETTING_KEY[kind];

  const { error: saveErr } = await supabase.from("sc_settings").upsert(
    {
      tenant_id: tenantId,
      key: settingKey,
      value: storedUrl,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "tenant_id,key" }
  );

  if (saveErr) {
    return { success: false, error: `อัปโหลดแล้วแต่บันทึกลิงก์ไม่สำเร็จ: ${saveErr.message}` };
  }

  await logAudit({
    action: "UPDATE",
    entity: "settings",
    entity_id: settingKey,
    actor_id: user.id,
    actor_name: user.display_name,
    tenant_id: tenantId,
    detail: { action: "upload_shop_asset", kind, path, size: file.size, mime: file.type },
  });

  revalidatePath("/settings");
  revalidatePath("/invoicing");
  revalidatePath("/billing-notes");
  revalidatePath("/tax-filing");
  revalidatePath("/", "layout");
  return { success: true, url: returnUrl };
}

// ────────────────────────────────────────────────────────────────────────────
//  สวิตช์แจ้งเตือน "สำรองข้อมูลสำเร็จ" ที่ยิงเข้า Telegram กลุ่มร้านตอนตี 3 / ตี 4
//
//  ⚠️ อ่านก่อนแก้: HANDOFF.md กฎข้อ 3 ห้าม "ถอด" การแจ้งเตือนตอนสำเร็จออกจาก
//  scripts/backup-db-to-r2.sh เพราะระบบใช้หลัก "เงียบ = ผิดปกติ" — ถ้าไม่มีข้อความมาเลย
//  แปลว่า cron ตาย ตรงนี้ไม่ได้ถอดออก แต่ทำให้ "ปิดได้จากหน้าเว็บ" ตามที่เจ้าของร้องขอ
//  (2026-09-06: ข้อความปลุกพนักงานตอนกลางดึก) โดยยังคงหลักการไว้ด้วยข้อจำกัด 2 ข้อ:
//
//    1. ปิดได้เฉพาะข้อความ "สำเร็จ" เท่านั้น — ข้อความ "ล้มเหลว" ยิงเสมอ ปิดไม่ได้ทุกกรณี
//       (สคริปต์ไม่เช็ค flag นี้ตอน notify_failure เลย ดู scripts/backup-db-to-r2.sh)
//    2. ปิดแล้วยังเขียนลง /var/log/rrs-backup.log บน VPS เหมือนเดิมทุกคืน ตรวจย้อนหลังได้
//
//  ผลข้างเคียงที่ต้องยอมรับเมื่อปิด: ถ้า cron ตายทั้งตัว (เช่นเซิร์ฟเวอร์ไม่บูต crontab หาย)
//  จะไม่มีสัญญาณอะไรเตือนเลย เพราะ "ไม่มีข้อความ" กลายเป็นสภาพปกติไปแล้ว — ทางแก้ระยะยาว
//  คือใช้ dead-man switch ภายนอก (เช่น healthchecks.io) ที่เตือนเมื่อ heartbeat ขาด
// ────────────────────────────────────────────────────────────────────────────

// ไม่ export ค่าคงที่: ไฟล์ "use server" export ได้เฉพาะ async function เท่านั้น
const BACKUP_HEARTBEAT_KEY = "backup_success_notify";

// ⚠️ ค่านี้ *ไม่* กรองด้วย tenant_id โดยตั้งใจ — เป็นสวิตช์ระดับแพลตฟอร์ม (แจ้งเตือน backup
// รายวันของ VPS ทั้งเครื่อง ควบคุมโดยผู้ดูแลแพลตฟอร์ม ไม่ใช่ข้อมูลของร้านใดร้านหนึ่ง) migration
// 0032 ย้ายแถวนี้เป็น tenant_id = null ไว้แล้วเพื่อสื่อความหมายนี้ตรงๆ ในฐานข้อมูล
export async function fetchBackupHeartbeatEnabled(): Promise<boolean> {
  await requireProfile();
  const supabase = createAdminClient();
  const { data } = await supabase
    .from("sc_settings")
    .select("value")
    .eq("key", BACKUP_HEARTBEAT_KEY)
    .is("tenant_id", null)
    .maybeSingle();

  // ไม่มีแถว = ยังไม่เคยตั้งค่า → ค่าเริ่มต้นคือ "เปิด" (พฤติกรรมเดิมก่อนมีสวิตช์นี้)
  const value = (data as { value?: string } | null)?.value;
  return value === undefined || value === null || value === "" ? true : value === "true";
}

export async function setBackupHeartbeatEnabled(enabled: boolean) {
  const user = await requireProfile();
  requireAdmin(user);

  const supabase = createAdminClient();
  // onConflict ต้องเป็น "tenant_id,key" คู่กันตั้งแต่ 0032 (key เดี่ยวไม่ใช่ unique constraint
  // อีกต่อไป) และต้องส่ง tenant_id: null ตรงๆ ในนี้ด้วย เพราะเป็นคีย์ระดับแพลตฟอร์ม
  const { error } = await supabase.from("sc_settings").upsert(
    { key: BACKUP_HEARTBEAT_KEY, value: enabled ? "true" : "false", tenant_id: null, updated_at: new Date().toISOString() },
    { onConflict: "tenant_id,key" }
  );

  if (error) return { error: `บันทึกไม่สำเร็จ: ${error.message}` };

  await logAudit({
    action: "UPDATE",
    entity: "settings",
    entity_id: BACKUP_HEARTBEAT_KEY,
    actor_id: user.id,
    actor_name: user.display_name,
    detail: {
      setting: BACKUP_HEARTBEAT_KEY,
      value: enabled ? "true" : "false",
      note: enabled
        ? "เปิดแจ้งเตือน Telegram ตอนสำรองข้อมูลสำเร็จ"
        : "ปิดแจ้งเตือน Telegram ตอนสำรองข้อมูลสำเร็จ (ข้อความล้มเหลวยังส่งอยู่)",
    },
  });

  revalidatePath("/settings");
  return { success: true };
}
