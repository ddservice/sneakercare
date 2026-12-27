"use server";

import { revalidatePath } from "next/cache";
import { requireProfile, requireModuleView, requireModuleWrite } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireTenantId, tenantFilter } from "@/lib/tenant";
import { logAudit } from "@/lib/audit";
import { errorMessage } from "@/lib/errors";
import {
  isServiceColorKey,
  sortServicesForPos,
  type ServiceColorKey,
} from "@/lib/service-tiles";

export type ShopService = {
  id: string;
  name: string;
  category: string;
  code: string;
  basePrice: number;
  isActive: boolean;
  imageUrl?: string | null;
  badgeText?: string | null;
  colorKey?: ServiceColorKey | null;
  sortOrder?: number;
  isExpress?: boolean;
  staffCommissionAmount?: number;
};

const SERVICE_THUMB_BUCKET = "shop-assets";
const MAX_THUMB_BYTES = 1 * 1024 * 1024; // 1 MB (หลังย่อจริงเหลือ ~20-45 KB)
const ALLOWED_THUMB_TYPES: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

function hasValidThumbBytes(buf: Buffer, mime: string): boolean {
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

function slugCode(name: string, category: string) {
  const base = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9ก-๙]+/gi, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 40);
  return `${category}-${base || Date.now().toString(36)}`;
}

function cleanOptionalBadge(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim().slice(0, 6);
  return s || null;
}

function cleanOptionalColor(raw: string | null | undefined): ServiceColorKey | null {
  if (!raw) return null;
  return isServiceColorKey(raw) ? raw : null;
}

function cleanOptionalImageUrl(raw: string | null | undefined): string | null {
  const s = (raw ?? "").trim();
  if (!s) return null;
  if (!/^https:\/\/[^\s]+$/i.test(s)) return null;
  return s.slice(0, 500);
}

function cleanSortOrder(raw: number | null | undefined): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 100;
  return Math.max(0, Math.min(9999, Math.round(n)));
}

export async function fetchShopServices(): Promise<ShopService[]> {
  const profile = await requireProfile();
  requireModuleView(profile, "pos");
  const supabase = createAdminClient();

  let query = supabase
    .from("services")
    .select("id, name, category, code, base_price, is_active, image_url, badge_text, color_key, sort_order, is_express, staff_commission_amount")
    .order("sort_order", { ascending: true })
    .order("category")
    .order("name");
  const tenantId = await tenantFilter(profile);
  if (tenantId) query = query.eq("tenant_id", tenantId);

  const { data, error } = await query;
  if (error || !data) return [];

  const mapped: ShopService[] = data.map((s) => ({
    id: s.id,
    name: s.name,
    category: s.category || "package",
    code: s.code,
    basePrice: Number(s.base_price || 0),
    isActive: s.is_active !== false,
    imageUrl: s.image_url ?? null,
    badgeText: s.badge_text ?? null,
    colorKey: isServiceColorKey(s.color_key) ? s.color_key : null,
    sortOrder: typeof s.sort_order === "number" ? s.sort_order : 100,
    isExpress: Boolean(s.is_express),
    staffCommissionAmount: Number(s.staff_commission_amount || 0),
  }));

  return sortServicesForPos(mapped);
}

/**
 * อัปโหลดรูปตัวอย่างรายการบริการ (ย่อฝั่งเครื่องแล้วเป็น 320x320 WebP/JPG)
 * เก็บใน Supabase Storage bucket `shop-assets` แยกโฟลเดอร์ตาม tenant_id (`{tenantId}/services/...`)
 */
export async function uploadServiceThumbnail(
  formData: FormData
): Promise<{ success: true; url: string } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "pos");
  let tenantId: string;
  try {
    tenantId = await requireTenantId(profile);
  } catch (err) {
    return { success: false, error: errorMessage(err, "เลือกสาขาของกิจการก่อน จึงจะอัปโหลดรูปได้") };
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { success: false, error: "กรุณาเลือกรูปภาพก่อนอัปโหลด" };
  }
  if (file.size > MAX_THUMB_BYTES) {
    return { success: false, error: "ขนาดรูปต้องไม่เกิน 1 MB" };
  }
  const ext = ALLOWED_THUMB_TYPES[file.type];
  if (!ext) {
    return { success: false, error: "รองรับเฉพาะไฟล์ JPG, PNG หรือ WebP" };
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  if (!hasValidThumbBytes(bytes, file.type)) {
    return { success: false, error: "ไฟล์รูปภาพไม่ถูกต้อง กรุณาลองใหม่" };
  }

  const supabase = createAdminClient();
  const { data: existingBucket } = await supabase.storage.getBucket(SERVICE_THUMB_BUCKET);
  if (!existingBucket) {
    const { error: bucketErr } = await supabase.storage.createBucket(SERVICE_THUMB_BUCKET, {
      public: true,
      fileSizeLimit: 2 * 1024 * 1024,
      allowedMimeTypes: ["image/png", "image/jpeg", "image/webp", "image/svg+xml"],
    });
    if (bucketErr && !/already exists/i.test(bucketErr.message)) {
      return { success: false, error: `สร้างพื้นที่เก็บรูปไม่สำเร็จ: ${bucketErr.message}` };
    }
  }

  const rand = Math.random().toString(36).slice(2, 8);
  const path = `${tenantId}/services/svc-${Date.now()}-${rand}.${ext}`;
  const { error: uploadErr } = await supabase.storage
    .from(SERVICE_THUMB_BUCKET)
    .upload(path, bytes, {
      contentType: file.type,
      cacheControl: "31536000",
      upsert: true,
    });

  if (uploadErr) {
    return { success: false, error: `อัปโหลดรูปไม่สำเร็จ: ${uploadErr.message}` };
  }

  const { data: publicData } = supabase.storage.from(SERVICE_THUMB_BUCKET).getPublicUrl(path);
  return { success: true, url: publicData.publicUrl };
}

export async function createShopService(input: {
  name: string;
  category: string;
  basePrice: number;
  code?: string;
  imageUrl?: string | null;
  badgeText?: string | null;
  colorKey?: ServiceColorKey | null;
  sortOrder?: number;
  isExpress?: boolean;
  staffCommissionAmount?: number;
}) {
  const profile = await requireProfile();
  requireModuleWrite(profile, "pos");
  let tenantId: string;
  try {
    tenantId = await requireTenantId(profile);
  } catch (err) {
    return { success: false as const, error: errorMessage(err, "เลือกสาขาของกิจการก่อน จึงจะเพิ่มบริการได้") };
  }

  const name = input.name.trim();
  if (!name) return { success: false as const, error: "กรุณาระบุชื่อบริการ" };
  const category = (input.category.trim() || "package").slice(0, 40);
  const code = (input.code?.trim() || slugCode(name, category)).slice(0, 60);
  const basePrice = Math.max(0, Number(input.basePrice) || 0);
  const imageUrl = cleanOptionalImageUrl(input.imageUrl);
  const badgeText = cleanOptionalBadge(input.badgeText);
  const colorKey = cleanOptionalColor(input.colorKey);
  const sortOrder = cleanSortOrder(input.sortOrder);
  const isExpress = Boolean(input.isExpress);
  const staffCommissionAmount = isExpress
    ? Math.round(Math.max(0, Number(input.staffCommissionAmount) || 0) * 100) / 100
    : 0;

  const supabase = createAdminClient();
  const { data, error } = await supabase
    .from("services")
    .insert({
      name,
      category,
      code,
      base_price: basePrice,
      is_active: true,
      tenant_id: tenantId,
      image_url: imageUrl,
      badge_text: badgeText,
      color_key: colorKey,
      sort_order: sortOrder,
      is_express: isExpress,
      staff_commission_amount: staffCommissionAmount,
    })
    .select("id")
    .single();
  if (error || !data) {
    return { success: false as const, error: error?.message ?? "บันทึกบริการไม่สำเร็จ" };
  }

  await logAudit({
    action: "CREATE",
    entity: "settings",
    entity_id: data.id,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: { kind: "service", name, category, tenant_id: tenantId },
  });
  revalidatePath("/pos");
  revalidatePath("/pos/daily-entry");
  revalidatePath("/invoicing");
  return { success: true as const, id: data.id };
}

export async function updateShopService(input: {
  id: string;
  name: string;
  category: string;
  basePrice: number;
  isActive: boolean;
  imageUrl?: string | null;
  badgeText?: string | null;
  colorKey?: ServiceColorKey | null;
  sortOrder?: number;
  isExpress?: boolean;
  staffCommissionAmount?: number;
}) {
  const profile = await requireProfile();
  requireModuleWrite(profile, "pos");
  let tenantId: string;
  try {
    tenantId = await requireTenantId(profile);
  } catch (err) {
    return { success: false as const, error: errorMessage(err, "เลือกสาขาของกิจการก่อน จึงจะแก้ไขบริการได้") };
  }

  const name = input.name.trim();
  if (!name) return { success: false as const, error: "กรุณาระบุชื่อบริการ" };

  const updatePayload: {
    name: string;
    category: string;
    base_price: number;
    is_active: boolean;
    image_url?: string | null;
    badge_text?: string | null;
    color_key?: string | null;
    sort_order?: number;
    is_express?: boolean;
    staff_commission_amount?: number;
  } = {
    name,
    category: (input.category.trim() || "package").slice(0, 40),
    base_price: Math.max(0, Number(input.basePrice) || 0),
    is_active: input.isActive,
  };

  if (input.imageUrl !== undefined) updatePayload.image_url = cleanOptionalImageUrl(input.imageUrl);
  if (input.badgeText !== undefined) updatePayload.badge_text = cleanOptionalBadge(input.badgeText);
  if (input.colorKey !== undefined) updatePayload.color_key = cleanOptionalColor(input.colorKey);
  if (input.sortOrder !== undefined) updatePayload.sort_order = cleanSortOrder(input.sortOrder);
  if (input.isExpress !== undefined) {
    updatePayload.is_express = Boolean(input.isExpress);
    updatePayload.staff_commission_amount = input.isExpress
      ? Math.round(Math.max(0, Number(input.staffCommissionAmount) || 0) * 100) / 100
      : 0;
  } else if (input.staffCommissionAmount !== undefined) {
    updatePayload.staff_commission_amount =
      Math.round(Math.max(0, Number(input.staffCommissionAmount) || 0) * 100) / 100;
  }

  const supabase = createAdminClient();
  const { error, data } = await supabase
    .from("services")
    .update(updatePayload)
    .eq("id", input.id)
    .eq("tenant_id", tenantId)
    .select("id");
  if (error) return { success: false as const, error: error.message };
  if (!data?.length) return { success: false as const, error: "ไม่พบบริการของกิจการนี้" };

  await logAudit({
    action: "UPDATE",
    entity: "settings",
    entity_id: input.id,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: { kind: "service", name },
  });
  revalidatePath("/pos");
  revalidatePath("/pos/daily-entry");
  revalidatePath("/invoicing");
  return { success: true as const };
}
