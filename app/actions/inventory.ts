"use server";

import { revalidatePath } from "next/cache";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile, requireModuleWrite } from "@/lib/auth";
import { getSelectedBranchId } from "@/lib/branch";
import { logAudit } from "@/lib/audit";
import { requireTenantId } from "@/lib/tenant";
import { canSeeCost } from "@/lib/permissions";
import { suggestNextSku } from "@/lib/inventory-sku";

export type InventoryItemInput = {
  id?: string;
  sku?: string | null;
  name: string;
  category?: string;
  item_type?: string;
  item_condition?: "new" | "used";
  image_url?: string | null;
  paid_by?: string | null;
  base_unit: string;
  purchase_unit?: string;
  purchase_unit_qty?: number;
  current_qty: number;
  avg_unit_cost?: number;
  min_stock_level: number;
  alert_muted?: boolean;
};

const ITEM_THUMB_BUCKET = "shop-assets";
const MAX_THUMB_BYTES = 1 * 1024 * 1024; // 1 MB (หลังย่อเป็น thumbnail จริงจะเหลือ ~15-50 KB)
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

/**
 * อัปโหลดรูป thumbnail ของรายการสินค้า/ครุภัณฑ์ เก็บใน Supabase Storage (bucket: shop-assets)
 * แยกโฟลเดอร์ตาม tenant_id (`{tenantId}/items/...`)
 */
export async function uploadInventoryThumbnail(
  formData: FormData
): Promise<{ success: true; url: string } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "inventory");
  const tenantId = await requireTenantId(profile);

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
  const { data: existingBucket } = await supabase.storage.getBucket(ITEM_THUMB_BUCKET);
  if (!existingBucket) {
    const { error: bucketErr } = await supabase.storage.createBucket(ITEM_THUMB_BUCKET, {
      public: true,
      fileSizeLimit: 2 * 1024 * 1024,
      allowedMimeTypes: ["image/png", "image/jpeg", "image/webp", "image/svg+xml"],
    });
    if (bucketErr && !/already exists/i.test(bucketErr.message)) {
      return { success: false, error: `สร้างพื้นที่เก็บรูปไม่สำเร็จ: ${bucketErr.message}` };
    }
  }

  const rand = Math.random().toString(36).slice(2, 8);
  const path = `${tenantId}/items/thumb-${Date.now()}-${rand}.${ext}`;
  const { error: uploadErr } = await supabase.storage
    .from(ITEM_THUMB_BUCKET)
    .upload(path, bytes, {
      contentType: file.type,
      cacheControl: "31536000",
      upsert: true,
    });

  if (uploadErr) {
    return { success: false, error: `อัปโหลดรูปไม่สำเร็จ: ${uploadErr.message}` };
  }

  const { data: publicData } = supabase.storage.from(ITEM_THUMB_BUCKET).getPublicUrl(path);
  return { success: true, url: publicData.publicUrl };
}

/**
 * เปิด/ปิดการแจ้งเตือนสต๊อกต่ำเฉพาะรายการนี้ (item_stock.alert_muted)
 *
 * ทำไมต้องมี: บาง item (เช่น กาวยาง, อะซิโตน) จงใจสั่งซื้อทีละน้อยจนติดขั้นต่ำอยู่บ่อยๆ
 * โดยตั้งใจ (ไม่ใช่ของหมดจริง) หรือเป็นของใช้ภายในร้านที่ไม่ต้องเติมสต๊อกตามรอบ — ถ้าไม่มีทาง
 * ปิดแจ้งเตือนต่อรายการ พนักงานจะโดนเตือนซ้ำทุกวันจนเมินการแจ้งเตือนจริงๆ ไปด้วย
 *
 * Edge Function inv-low-stock-alert (ที่รันจริงบน production) เช็คคอลัมน์นี้อยู่แล้ว
 * ฟังก์ชันนี้แค่เปิดทางให้ผู้ใช้ตั้งค่าจาก UI เท่านั้น ไม่ต้องแก้อะไรฝั่ง cron/Edge Function
 */
export async function toggleItemAlertMute(itemId: string, muted: boolean) {
  const profile = await requireProfile();
  requireModuleWrite(profile, "inventory");
  const branchId = await getSelectedBranchId(profile);
  const supabase = createAdminClient();
  const tenantId = await requireTenantId(profile);

  let q = supabase.from("item_stock")
    .update({ alert_muted: muted })
    .eq("item_id", itemId)
    .eq("tenant_id", tenantId);
  if (branchId) q = q.eq("branch_id", branchId);

  const { error } = await q;
  if (error) {
    return { success: false, error: "ไม่สามารถเปลี่ยนสถานะการแจ้งเตือนได้: " + error.message };
  }

  await logAudit({
    action: "UPDATE",
    entity: "inventory_item",
    entity_id: itemId,
    actor_id: profile.id,
    actor_name: profile.display_name,
    detail: { alert_muted: muted },
  });

  revalidatePath("/inventory");
  revalidatePath("/dashboard");
  return { success: true };
}

/**
 * Update existing inventory item and its stock level
 */
export async function updateInventoryItem(data: InventoryItemInput) {
  const profile = await requireProfile();
  requireModuleWrite(profile, "inventory");
  const branchId = await getSelectedBranchId(profile);
  const supabase = createAdminClient();
  const tenantId = await requireTenantId(profile);

  if (!data.id) {
    return { success: false, error: "ไม่พบรหัสสินค้าที่ต้องการแก้ไข" };
  }

  const cleanSku = data.sku?.trim() ? data.sku.trim().toUpperCase() : null;
  const cleanItemType = data.item_type === "consumable" ? "consumable" : data.item_type === "inventory" ? "inventory" : undefined;
  const cleanCondition =
    data.item_condition === "used" ? "used" : data.item_condition === "new" ? "new" : undefined;
  const cleanImageUrl =
    data.image_url !== undefined ? (data.image_url?.trim() || null) : undefined;
  const cleanPaidBy =
    data.paid_by !== undefined ? (data.paid_by?.trim().slice(0, 80) || null) : undefined;
  const cleanPurchaseQty =
    typeof data.purchase_unit_qty === "number" && Number.isFinite(data.purchase_unit_qty) && data.purchase_unit_qty > 0
      ? data.purchase_unit_qty
      : undefined;

  // 1. Update items table
  // ⚠️ .eq("tenant_id", ...) กัน id ของ tenant อื่นถูกแก้ข้ามฝั่ง (ใช้ service_role bypass RLS)
  const { error: itemError } = await supabase.from("items")
    .update({
      ...(data.sku !== undefined ? { sku: cleanSku } : {}),
      name: data.name.trim(),
      category: data.category?.trim() || "ทั่วไป",
      ...(cleanItemType ? { item_type: cleanItemType } : {}),
      ...(cleanCondition ? { item_condition: cleanCondition } : {}),
      ...(cleanImageUrl !== undefined ? { image_url: cleanImageUrl } : {}),
      ...(cleanPaidBy !== undefined ? { paid_by: cleanPaidBy } : {}),
      base_unit: data.base_unit.trim() || "ชิ้น",
      purchase_unit: data.purchase_unit?.trim() || data.base_unit.trim() || "ชิ้น",
      ...(cleanPurchaseQty ? { purchase_unit_qty: cleanPurchaseQty } : {}),
      default_min_stock_level: Number(data.min_stock_level || 0),
    })
    .eq("id", data.id)
    .eq("tenant_id", tenantId);

  if (itemError) {
    return { success: false, error: "ไม่สามารถอัปเดตข้อมูลสินค้าได้: " + itemError.message };
  }

  // 2. Fetch old stock to calculate delta for audit
  let qStock = supabase.from("item_stock")
    .select("*")
    .eq("item_id", data.id)
    .eq("tenant_id", tenantId);
  if (branchId) qStock = qStock.eq("branch_id", branchId);
  const { data: existingStock } = await qStock.maybeSingle();

  const oldQty = Number(existingStock?.current_qty ?? 0);
  const newQty = Number(data.current_qty ?? 0);
  // Staff ไม่เห็นต้นทุน (กฎข้อ 5) — ห้ามรับค่าจากฟอร์มเพราะหน้าคลังส่ง 0 มาทับของจริง
  const newCost = canSeeCost(profile.role)
    ? Number(data.avg_unit_cost ?? existingStock?.avg_unit_cost ?? 0)
    : Number(existingStock?.avg_unit_cost ?? 0);
  const newMin = Number(data.min_stock_level ?? 0);
  const nextMuted =
    data.alert_muted !== undefined ? Boolean(data.alert_muted) : undefined;

  // id ของ item_stock มาจาก view alias จึงเป็น nullable — เช็คก่อนใช้เป็นเงื่อนไข .eq()
  if (existingStock?.id) {
    // Update existing stock row
    await supabase.from("item_stock")
      .update({
        current_qty: newQty,
        avg_unit_cost: newCost,
        min_stock_level: newMin,
        ...(nextMuted !== undefined ? { alert_muted: nextMuted } : {}),
        // ⚠️ (แก้บั๊ก 2026-09-06) ตาราง item_stock ไม่มีคอลัมน์ last_counted_at
        // การใส่มาทำให้ update ล้มทั้ง statement = แก้จำนวนสต๊อกจากหน้าคลังไม่สำเร็จมาตลอด
        updated_at: new Date().toISOString(),
      })
      .eq("id", existingStock.id)
      .eq("tenant_id", tenantId);
  } else {
    // Insert new stock row
    await supabase.from("item_stock").insert({
      item_id: data.id,
      branch_id: branchId || null,
      current_qty: newQty,
      avg_unit_cost: newCost,
      min_stock_level: newMin,
      alert_muted: nextMuted ?? newMin <= 0,
      updated_at: new Date().toISOString(),
      tenant_id: tenantId,
    });
  }

  // 3. Record Audit Transaction if quantity changed
  if (oldQty !== newQty) {
    const delta = newQty - oldQty;
    await supabase.from("stock_transactions").insert({
      item_id: data.id,
      branch_id: branchId || null,
      // ⚠️ (แก้บั๊ก 2026-09-06) "count_adjustment" ไม่ใช่ค่าที่มีใน enum inv_txn_type
      // (มีแค่ stock_in/stock_out/adjustment_increase/adjustment_decrease/waste)
      txn_type: delta > 0 ? "adjustment_increase" : "adjustment_decrease",
      quantity_delta: delta,
      unit_cost_snapshot: newCost,
      total_cost: Math.abs(delta) * newCost,
      reason: `แก้ไขสต๊อกโดยตรงผ่านหน้าคลังสินค้า (${oldQty} -> ${newQty} ${data.base_unit})`,
      reference_note: `แก้ไขโดย: ${profile.display_name || profile.username}`,
      status: "approved",
      performed_by: profile.id,
      tenant_id: tenantId,
    });
  }

  revalidatePath("/inventory");
  revalidatePath("/history");
  revalidatePath("/dashboard");
  revalidatePath("/reports");

  return { success: true };
}

/**
 * Create new inventory item
 */
export async function createInventoryItem(data: InventoryItemInput) {
  const profile = await requireProfile();
  requireModuleWrite(profile, "inventory");
  const branchId = await getSelectedBranchId(profile);
  const supabase = createAdminClient();
  const tenantId = await requireTenantId(profile);

  const cleanItemType = data.item_type === "consumable" ? "consumable" : "inventory";
  const cleanCondition = data.item_condition === "used" ? "used" : "new";
  const cleanImageUrl = data.image_url?.trim() || null;
  const cleanPaidBy = data.paid_by?.trim().slice(0, 80) || null;
  const cleanCategory = data.category?.trim() || "ทั่วไป";
  const cleanPurchaseQty =
    typeof data.purchase_unit_qty === "number" && Number.isFinite(data.purchase_unit_qty) && data.purchase_unit_qty > 0
      ? data.purchase_unit_qty
      : 1;

  // รันเลข SKU อัตโนมัติฝั่งเซิร์ฟเวอร์ (เช็คทุกแถวรวมทั้งที่ปิดใช้งานเพื่อไม่ให้ชน unique index)
  let cleanSku = data.sku?.trim() ? data.sku.trim().toUpperCase() : null;
  if (!cleanSku) {
    const { data: skuRows } = await supabase
      .from("items")
      .select("sku")
      .eq("tenant_id", tenantId)
      .not("sku", "is", null);
    cleanSku = suggestNextSku(
      (skuRows ?? []).map((r) => r.sku),
      cleanCategory,
      cleanItemType
    );
  }

  // 1. Insert item (ถ้า SKU ชนเพราะมีคนบันทึกพร้อมกัน ลองรันเลขถัดไปให้อัตโนมัติ 1 ครั้ง)
  let { data: newItem, error: itemError } = await supabase.from("items")
    .insert({
      sku: cleanSku,
      name: data.name.trim(),
      category: cleanCategory,
      item_type: cleanItemType,
      item_condition: cleanCondition,
      image_url: cleanImageUrl,
      paid_by: cleanPaidBy,
      base_unit: data.base_unit.trim() || "ชิ้น",
      purchase_unit: data.purchase_unit?.trim() || data.base_unit.trim() || "ชิ้น",
      purchase_unit_qty: cleanPurchaseQty,
      default_min_stock_level: Number(data.min_stock_level || 0),
      is_active: true,
      tenant_id: tenantId,
    })
    .select()
    .single();

  if (itemError && /inv_items_tenant_sku_uidx|duplicate key|unique/i.test(itemError.message)) {
    const { data: skuRows } = await supabase
      .from("items")
      .select("sku")
      .eq("tenant_id", tenantId)
      .not("sku", "is", null);
    cleanSku = suggestNextSku(
      (skuRows ?? []).map((r) => r.sku),
      cleanCategory,
      cleanItemType
    );
    const retry = await supabase.from("items")
      .insert({
        sku: cleanSku,
        name: data.name.trim(),
        category: cleanCategory,
        item_type: cleanItemType,
        item_condition: cleanCondition,
        image_url: cleanImageUrl,
        paid_by: cleanPaidBy,
        base_unit: data.base_unit.trim() || "ชิ้น",
        purchase_unit: data.purchase_unit?.trim() || data.base_unit.trim() || "ชิ้น",
        purchase_unit_qty: cleanPurchaseQty,
        default_min_stock_level: Number(data.min_stock_level || 0),
        is_active: true,
        tenant_id: tenantId,
      })
      .select()
      .single();
    newItem = retry.data;
    itemError = retry.error;
  }

  if (itemError || !newItem) {
    return { success: false, error: "ไม่สามารถสร้างรายการสินค้าได้: " + (itemError?.message || "") };
  }

  // 2. Insert item_stock
  const initialQty = Number(data.current_qty || 0);
  const unitCost = canSeeCost(profile.role) ? Number(data.avg_unit_cost || 0) : 0;

  await supabase.from("item_stock").insert({
    item_id: newItem.id,
    branch_id: branchId || null,
    current_qty: initialQty,
    avg_unit_cost: unitCost,
    min_stock_level: Number(data.min_stock_level || 0),
    alert_muted: Boolean(data.alert_muted ?? data.item_type === "inventory"),
    tenant_id: tenantId,
  });

  // 3. Record Initial Stock In transaction if initial qty > 0
  if (initialQty > 0) {
    await supabase.from("stock_transactions").insert({
      item_id: newItem.id,
      branch_id: branchId || null,
      // ⚠️ (แก้บั๊ก 2026-09-06) "opening_balance" ไม่มีใน enum — ยอดยกมาคือการรับของเข้าครั้งแรก
      txn_type: "stock_in",
      quantity_delta: initialQty,
      unit_cost_snapshot: unitCost,
      total_cost: initialQty * unitCost,
      reason: "ยอดยกมาเริ่มต้นตอนสร้างรายการสินค้า",
      reference_note: `สร้างโดย: ${profile.display_name || profile.username}`,
      status: "approved",
      performed_by: profile.id,
      tenant_id: tenantId,
    });
  }

  revalidatePath("/inventory");
  revalidatePath("/history");
  revalidatePath("/dashboard");
  revalidatePath("/reports");

  return { success: true, item: newItem };
}

/**
 * Delete or deactivate inventory item
 */
export async function deleteInventoryItem(itemId: string) {
  const profile = await requireProfile();
  requireModuleWrite(profile, "inventory");
  const supabase = createAdminClient();
  const tenantId = await requireTenantId(profile);

  // Try delete if no foreign key constraints, else deactivate
  // ⚠️ .eq("tenant_id", ...) กัน id ของ tenant อื่นถูกลบ/ปิดใช้งานข้ามฝั่ง
  const { error } = await supabase.from("items")
    .delete()
    .eq("id", itemId)
    .eq("tenant_id", tenantId);

  if (error) {
    // If foreign key constraint exists, deactivate it
    await supabase.from("items")
      .update({ is_active: false })
      .eq("id", itemId)
      .eq("tenant_id", tenantId);
  }

  revalidatePath("/inventory");
  revalidatePath("/history");
  revalidatePath("/dashboard");
  revalidatePath("/reports");

  return { success: true };
}
