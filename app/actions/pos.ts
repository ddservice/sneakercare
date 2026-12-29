"use server";

import { revalidatePath } from "next/cache";
import { financeRpc } from "@/lib/finance-rpc";
import { posCommandSchema, validationMessage } from "@/lib/finance-validation";
import { resolveBranchVat } from "@/lib/branch-vat";
import { requireProfile, requireModuleWrite } from "@/lib/auth";
import { getSelectedBranchId } from "@/lib/branch";
import { resolveVerifiedCashierName } from "@/lib/cashier-cookie";
import { invalidateNotificationsCache } from "@/lib/notifications";
import { logAudit } from "@/lib/audit";
import { requireTenantId } from "@/lib/tenant";
import { errorMessage } from "@/lib/errors";
import { mayLiveAutoIssue, planLiveStockIssue } from "@/lib/service-usage";
import { readServiceUsageConfig } from "@/lib/service-usage-store";
import { createAdminClient } from "@/lib/supabase/admin";
import { calculateOrderDropoffCommission, type DropoffCommissionType } from "@/lib/dropoff-partners";

export type PosActionState = {
  error?: string;
  success?: boolean;
  orderNo?: string;
  receiptNo?: string | null;
  orderId?: string;
  publicToken?: string;
  dueDate?: string | null;
  postedToBooks?: boolean;
  paymentStatus?: "paid" | "partial" | "unpaid";
  amountPaid?: number;
  cashAmount?: number;
  transferAmount?: number;
  cashierName?: string | null;
} | undefined;

const ORDER_PHOTOS_BUCKET = "shop-assets";
const MAX_ORDER_PHOTO_BYTES = 1 * 1024 * 1024; // 1 MB (client resizes to ~120-220 KB)
const MAX_PHOTOS_PER_STAGE = 8;
const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const ALLOWED_PHOTO_TYPES: Record<string, string> = {
  "image/webp": "webp",
  "image/jpeg": "jpg",
  "image/png": "png",
};

function hasValidPhotoBytes(buf: Buffer, mime: string): boolean {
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

function parsePhotoArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((item): item is string => typeof item === "string" && item.startsWith("http"));
}

export async function createServiceOrder(_prev: PosActionState, formData: FormData): Promise<PosActionState> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "pos");
  try {
    const tenantId = await requireTenantId(profile);
    const branchId = await getSelectedBranchId(profile) || (await resolveBranchVat(profile)).branchId;
    const field = (key: string) => String(formData.get(key) ?? "").trim();
    const requestId = field("request_id");
    if (!/^[0-9a-f-]{36}$/i.test(requestId)) return { error: "ไม่พบคีย์รายการ กรุณาโหลดหน้าใหม่" };
    const services = formData.getAll("service_items").map(raw => {
      const item = JSON.parse(String(raw)) as { id?: string; name?: string; price?: number };
      return { id: item.id && /^[0-9a-f-]{36}$/i.test(item.id) ? item.id : null, name: String(item.name ?? ""), price: Number(item.price) };
    });
    const rawDueDate = field("due_date");
    const dueDate = rawDueDate && YMD_RE.test(rawDueDate) ? rawDueDate : null;
    const rawDropoffPartnerId = field("dropoff_partner_id");
    const dropoffPartnerId = /^[0-9a-f-]{36}$/i.test(rawDropoffPartnerId) ? rawDropoffPartnerId : null;
    const rawCashAmt = field("cash_amount");
    const rawTransferAmt = field("transfer_amount");
    const rawPaidAmt = field("paid_amount");
    // อ่านชื่อแคชเชียร์จาก httpOnly cookie ฝั่ง Server เท่านั้น (ป้องกันการปลอมชื่อจากฝั่ง Client)
    const verifiedCashierName = await resolveVerifiedCashierName(profile);

    const parsed = posCommandSchema.safeParse({
      branch_id: branchId, date: field("received_date"), customer_name: field("customer_name"), customer_phone: field("customer_phone"),
      shoe_brand: field("shoe_brand"), shoe_model: field("shoe_model"), shoe_color: field("shoe_color"), shoe_size: field("shoe_size"), notes: field("notes"),
      gross: Number(field("gross_amount")), discount: Number(field("discount_amount")), net: Number(field("net_amount")), payment_method: field("payment_method"),
      ...(rawCashAmt ? { cash_amount: Number(rawCashAmt) } : {}),
      ...(rawTransferAmt ? { transfer_amount: Number(rawTransferAmt) } : {}),
      ...(rawPaidAmt ? { paid_amount: Number(rawPaidAmt) } : {}),
      ...(verifiedCashierName ? { cashier_name: verifiedCashierName } : {}),
      services,
    });
    if (!parsed.success) return { error: validationMessage(parsed.error) };
    // Automatic issue remains blocked until its existing feature gate is approved.
    const usage = await readServiceUsageConfig(tenantId);
    const liveIssue = planLiveStockIssue({ flags: usage.flags, requestedPoint: "receive" });
    if (mayLiveAutoIssue(usage.flags) || liveIssue.ok) console.warn("[pos] live auto-issue is blocked at server");
    const result = await financeRpc("rrs_create_service_order", { p_actor: profile.id, p_tenant: tenantId, p_request: requestId, p_data: parsed.data });

    let publicToken: string | undefined;
    try {
      const admin = createAdminClient();
      const extraPatch: {
        due_date?: string;
        dropoff_partner_id?: string;
        dropoff_partner_name?: string;
        dropoff_commission_rate?: number;
        dropoff_commission_amount?: number;
      } = {};
      if (dueDate) {
        extraPatch.due_date = dueDate;
      }
      if (dropoffPartnerId) {
        const { data: partnerRow } = await admin
          .from("sc_dropoff_partners")
          .select("id, name, commission_type, commission_rate")
          .eq("id", dropoffPartnerId)
          .eq("tenant_id", tenantId)
          .eq("is_active", true)
          .maybeSingle();
        if (partnerRow) {
          const cType = (
            partnerRow.commission_type === "fixed_monthly" ||
            partnerRow.commission_type === "fixed_per_order"
              ? partnerRow.commission_type
              : "percent"
          ) as DropoffCommissionType;
          const cRate = Number(partnerRow.commission_rate || 0);
          extraPatch.dropoff_partner_id = partnerRow.id;
          extraPatch.dropoff_partner_name = partnerRow.name;
          extraPatch.dropoff_commission_rate = cRate;
          extraPatch.dropoff_commission_amount = calculateOrderDropoffCommission(
            { commission_type: cType, commission_rate: cRate },
            parsed.data.net
          );
        }
      }
      if (Object.keys(extraPatch).length > 0) {
        await admin
          .from("service_orders")
          .update(extraPatch)
          .eq("id", String(result.id))
          .eq("tenant_id", tenantId);
      }
      const { data: tokenRow } = await admin
        .from("service_orders")
        .select("public_token")
        .eq("id", String(result.id))
        .eq("tenant_id", tenantId)
        .single();
      if (tokenRow?.public_token) publicToken = tokenRow.public_token;
    } catch {
      // Non-fatal; order creation already succeeded
    }

    await logAudit({ action: "CREATE", entity: "service_order", entity_id: String(result.id), actor_id: profile.id, actor_name: profile.display_name, tenant_id: tenantId, detail: { order_no: result.order_no, receipt_no: result.receipt_no ?? null, due_date: dueDate, dropoff_partner_id: dropoffPartnerId, posted_to_books: result.posted_to_books, replay: result.replay } });
    revalidatePath("/pos");
    revalidatePath("/pos/queue");
    revalidatePath("/pos/partners");
    revalidatePath("/pos/customers");
    revalidatePath("/pos/shift-close");
    revalidatePath("/expenses/monthly-sheet");
    revalidatePath("/dashboard");
    invalidateNotificationsCache();
    return {
      success: true,
      orderNo: String(result.order_no),
      receiptNo: result.receipt_no ? String(result.receipt_no) : null,
      orderId: String(result.id),
      publicToken,
      dueDate,
      postedToBooks: result.posted_to_books === true,
      paymentStatus: (result.payment_status as "paid" | "partial" | "unpaid" | undefined) ?? (result.posted_to_books === true ? "paid" : "unpaid"),
      amountPaid: Number(result.amount_paid ?? 0),
      cashAmount: Number(result.cash_amount ?? 0),
      transferAmount: Number(result.transfer_amount ?? 0),
      cashierName: result.cashier_name ? String(result.cashier_name) : null,
    };
  } catch (err) { return { error: errorMessage(err, "รับงานไม่สำเร็จ กรุณาลองซ้ำด้วยรายการเดิม") }; }
}

/**
 * รับชำระเงินสำหรับใบรับงานที่ค้างจ่าย (unpaid) หรือจ่ายมัดจำไว้บางส่วน (partial) แบบ Atomic:
 * ออกเลขใบเสร็จ TR- / CA- / CR- / MX- และลง/อัปเดต sc_sales ในธุรกรรมเดียวกัน
 */
export async function settleServiceOrder(input: {
  orderId: string;
  paymentMethod: "cash" | "transfer" | "credit" | "mixed";
  paidDate: string;
  requestId: string;
  cashAmount?: number;
  transferAmount?: number;
  cashierName?: string | null;
}): Promise<
  | {
      success: true;
      receiptNo: string;
      paymentMethod: "cash" | "transfer" | "credit" | "mixed";
      cashAmount: number;
      transferAmount: number;
    }
  | { success: false; error: string }
> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "pos");
  try {
    const tenantId = await requireTenantId(profile);
    if (!/^[0-9a-f-]{36}$/i.test(input.orderId)) {
      return { success: false, error: "ไม่พบรหัสใบรับงาน" };
    }
    if (!/^[0-9a-f-]{36}$/i.test(input.requestId)) {
      return { success: false, error: "ไม่พบคีย์รายการ กรุณาลองใหม่" };
    }
    if (!YMD_RE.test(input.paidDate)) {
      return { success: false, error: "วันที่รับชำระไม่ถูกต้อง" };
    }

    const verifiedCashierName = await resolveVerifiedCashierName(profile);
    const result = await financeRpc("rrs_settle_service_order", {
      p_actor: profile.id,
      p_tenant: tenantId,
      p_request: input.requestId,
      p_data: {
        order_id: input.orderId,
        payment_method: input.paymentMethod,
        paid_date: input.paidDate,
        ...(input.paymentMethod === "mixed"
          ? {
              cash_amount: Number(input.cashAmount ?? 0),
              transfer_amount: Number(input.transferAmount ?? 0),
            }
          : {}),
        ...(verifiedCashierName ? { cashier_name: verifiedCashierName } : {}),
      },
    });

    const receiptNo = String(result.receipt_no ?? "");
    const finalMethod = String(result.payment_method ?? input.paymentMethod) as
      | "cash"
      | "transfer"
      | "credit"
      | "mixed";
    try {
      const admin = createAdminClient();
      const { data: ord } = await admin
        .from("service_orders")
        .select("public_token")
        .eq("id", input.orderId)
        .eq("tenant_id", tenantId)
        .maybeSingle();
      if (ord?.public_token) revalidatePath(`/track/${ord.public_token}`);
    } catch {
      // Non-fatal
    }

    await logAudit({
      action: "UPDATE",
      entity: "service_order",
      entity_id: input.orderId,
      actor_id: profile.id,
      actor_name: verifiedCashierName || profile.display_name,
      tenant_id: tenantId,
      detail: {
        action: "settle_payment",
        receipt_no: receiptNo,
        payment_method: finalMethod,
        paid_date: input.paidDate,
        replay: result.replay === true,
      },
    });

    invalidateNotificationsCache();
    revalidatePath("/pos");
    revalidatePath("/pos/queue");
    revalidatePath("/pos/shift-close");
    revalidatePath("/expenses/monthly-sheet");
    revalidatePath("/dashboard");
    return {
      success: true,
      receiptNo,
      paymentMethod: finalMethod,
      cashAmount: Number(result.cash_amount ?? 0),
      transferAmount: Number(result.transfer_amount ?? 0),
    };
  } catch (err) {
    return { success: false, error: errorMessage(err, "รับชำระเงินไม่สำเร็จ กรุณาลองใหม่") };
  }
}

/**
 * สลับวิธีชำระเงินของบิลที่จ่ายแล้วแบบ Atomic (Void เลขใบเสร็จเก่า -> ออกเลขใหม่ + อัปเดต sc_sales ไม่เกิดบิลซ้ำ)
 */
export async function switchOrderPaymentMethod(input: {
  orderId: string;
  paymentMethod: "cash" | "transfer" | "credit" | "mixed";
  cashAmount?: number;
  transferAmount?: number;
  reason?: string;
  cashierName?: string | null;
  requestId: string;
}): Promise<
  | {
      success: true;
      oldReceiptNo: string | null;
      receiptNo: string;
      paymentMethod: "cash" | "transfer" | "credit" | "mixed";
      cashAmount: number;
      transferAmount: number;
      receiptHistory: Array<Record<string, unknown>>;
    }
  | { success: false; error: string }
> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "pos");
  try {
    const tenantId = await requireTenantId(profile);
    if (!/^[0-9a-f-]{36}$/i.test(input.orderId)) {
      return { success: false, error: "ไม่พบรหัสใบรับงาน" };
    }
    if (!/^[0-9a-f-]{36}$/i.test(input.requestId)) {
      return { success: false, error: "ไม่พบคีย์รายการ กรุณาลองใหม่" };
    }

    const result = await financeRpc("rrs_switch_order_payment_method", {
      p_actor: profile.id,
      p_tenant: tenantId,
      p_request: input.requestId,
      p_data: {
        order_id: input.orderId,
        payment_method: input.paymentMethod,
        ...(input.paymentMethod === "mixed"
          ? {
              cash_amount: Number(input.cashAmount ?? 0),
              transfer_amount: Number(input.transferAmount ?? 0),
            }
          : {}),
        reason: (input.reason ?? "").trim().slice(0, 300),
        ...(input.cashierName ? { cashier_name: input.cashierName.trim().slice(0, 80) } : {}),
      },
    });

    await logAudit({
      action: "UPDATE",
      entity: "service_order",
      entity_id: input.orderId,
      actor_id: profile.id,
      actor_name: input.cashierName?.trim() || profile.display_name,
      tenant_id: tenantId,
      detail: {
        action: "switch_payment_method",
        old_receipt_no: result.old_receipt_no ?? null,
        receipt_no: result.receipt_no ?? null,
        payment_method: result.payment_method ?? input.paymentMethod,
        reason: (input.reason ?? "").trim(),
        replay: result.replay === true,
      },
    });

    revalidatePath("/pos");
    revalidatePath("/pos/queue");
    revalidatePath("/pos/shift-close");
    revalidatePath("/expenses/monthly-sheet");
    revalidatePath("/dashboard");
    return {
      success: true,
      oldReceiptNo: result.old_receipt_no ? String(result.old_receipt_no) : null,
      receiptNo: String(result.receipt_no ?? ""),
      paymentMethod: String(result.payment_method ?? input.paymentMethod) as
        | "cash"
        | "transfer"
        | "credit"
        | "mixed",
      cashAmount: Number(result.cash_amount ?? 0),
      transferAmount: Number(result.transfer_amount ?? 0),
      receiptHistory: Array.isArray(result.receipt_history)
        ? (result.receipt_history as Array<Record<string, unknown>>)
        : [],
    };
  } catch (err) {
    return { success: false, error: errorMessage(err, "สลับวิธีชำระเงินไม่สำเร็จ กรุณาลองใหม่") };
  }
}

export async function updateOrderStatus(orderId: string, status: "received" | "in_progress" | "ready" | "delivered" | "cancelled") {
  const profile = await requireProfile();
  requireModuleWrite(profile, "pos");
  const tenantId = await requireTenantId(profile);
  const result = await financeRpc("rrs_set_order_status", { p_actor: profile.id, p_tenant: tenantId, p_id: orderId, p_status: status });
  await logAudit({ action: "UPDATE", entity: "service_order", entity_id: orderId, actor_id: profile.id, actor_name: profile.display_name, tenant_id: tenantId, detail: { to_status: status, accounting_review: result.accounting_review } });
  revalidatePath("/pos");
  revalidatePath("/pos/queue");
  revalidatePath("/dashboard");
  return { success: true, accountingReview: result.accounting_review === true };
}

/**
 * ปรับแก้หรือกำหนดวันนัดรับงาน (due_date) — ไม่กระทบยอดเงินหรือรายการบัญชี
 */
export async function updateOrderDueDate(
  orderId: string,
  dueDate: string | null
): Promise<{ success: true; dueDate: string | null } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "pos");
  const tenantId = await requireTenantId(profile);

  if (!/^[0-9a-f-]{36}$/i.test(orderId)) {
    return { success: false, error: "ไม่พบรหัสใบรับงาน" };
  }
  const cleanDate = dueDate && dueDate.trim() ? dueDate.trim() : null;
  if (cleanDate && !YMD_RE.test(cleanDate)) {
    return { success: false, error: "รูปแบบวันที่นัดรับไม่ถูกต้อง" };
  }

  const admin = createAdminClient();
  const { data: order, error } = await admin
    .from("service_orders")
    .update({ due_date: cleanDate })
    .eq("id", orderId)
    .eq("tenant_id", tenantId)
    .select("id, order_no, public_token")
    .single();

  if (error || !order) {
    return { success: false, error: "ไม่พบใบรับงานในสาขานี้" };
  }

  await logAudit({
    action: "UPDATE",
    entity: "service_order",
    entity_id: orderId,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: { order_no: order.order_no, due_date: cleanDate },
  });

  revalidatePath("/pos");
  revalidatePath("/pos/queue");
  if (order.public_token) revalidatePath(`/track/${order.public_token}`);
  return { success: true, dueDate: cleanDate };
}

/**
 * อัปโหลดรูปก่อนทำ (before) หรือหลังทำ (after) ของใบรับงานบริการ
 * เก็บใน Supabase Storage bucket `shop-assets` แยกโฟลเดอร์ตาม tenant_id และ order_id
 */
export async function uploadOrderPhoto(
  formData: FormData
): Promise<{ success: true; url: string; photos: string[] } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "pos");
  const tenantId = await requireTenantId(profile);

  const orderId = String(formData.get("order_id") ?? "").trim();
  const stage = String(formData.get("stage") ?? "").trim();
  if (!/^[0-9a-f-]{36}$/i.test(orderId)) {
    return { success: false, error: "ไม่พบรหัสใบรับงาน" };
  }
  if (stage !== "before" && stage !== "after") {
    return { success: false, error: "ประเภทภาพไม่ถูกต้อง" };
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0) {
    return { success: false, error: "กรุณาเลือกรูปภาพก่อนอัปโหลด" };
  }
  if (file.size > MAX_ORDER_PHOTO_BYTES) {
    return { success: false, error: "ขนาดรูปต้องไม่เกิน 1 MB" };
  }
  const ext = ALLOWED_PHOTO_TYPES[file.type];
  if (!ext) {
    return { success: false, error: "รองรับเฉพาะไฟล์ JPG, PNG หรือ WebP" };
  }

  const bytes = Buffer.from(await file.arrayBuffer());
  if (!hasValidPhotoBytes(bytes, file.type)) {
    return { success: false, error: "ไฟล์รูปภาพไม่ถูกต้อง กรุณาลองใหม่" };
  }

  const admin = createAdminClient();
  const { data: order, error: orderErr } = await admin
    .from("service_orders")
    .select("id, order_no, public_token, before_photos, after_photos")
    .eq("id", orderId)
    .eq("tenant_id", tenantId)
    .single();

  if (orderErr || !order) {
    return { success: false, error: "ไม่พบใบรับงานในสาขานี้" };
  }

  const column = stage === "before" ? "before_photos" : "after_photos";
  const current = parsePhotoArray(order[column]);
  if (current.length >= MAX_PHOTOS_PER_STAGE) {
    return { success: false, error: `แนบรูปได้สูงสุด ${MAX_PHOTOS_PER_STAGE} รูปต่อขั้นตอน` };
  }

  const { data: existingBucket } = await admin.storage.getBucket(ORDER_PHOTOS_BUCKET);
  if (!existingBucket) {
    const { error: bucketErr } = await admin.storage.createBucket(ORDER_PHOTOS_BUCKET, {
      public: true,
      fileSizeLimit: 2 * 1024 * 1024,
      allowedMimeTypes: ["image/png", "image/jpeg", "image/webp", "image/svg+xml"],
    });
    if (bucketErr && !/already exists/i.test(bucketErr.message)) {
      return { success: false, error: `สร้างพื้นที่เก็บรูปไม่สำเร็จ: ${bucketErr.message}` };
    }
  }

  const rand = Math.random().toString(36).slice(2, 8);
  const storagePath = `${tenantId}/orders/${orderId}/${stage}-${Date.now()}-${rand}.${ext}`;
  const { error: uploadErr } = await admin.storage
    .from(ORDER_PHOTOS_BUCKET)
    .upload(storagePath, bytes, {
      contentType: file.type,
      cacheControl: "31536000",
      upsert: false,
    });

  if (uploadErr) {
    return { success: false, error: `อัปโหลดรูปไม่สำเร็จ: ${uploadErr.message}` };
  }

  const { data: pub } = admin.storage.from(ORDER_PHOTOS_BUCKET).getPublicUrl(storagePath);
  const url = pub.publicUrl;
  const nextPhotos = [...current, url];

  const patch = stage === "before" ? { before_photos: nextPhotos } : { after_photos: nextPhotos };
  const { error: updateErr } = await admin
    .from("service_orders")
    .update(patch)
    .eq("id", orderId)
    .eq("tenant_id", tenantId);

  if (updateErr) {
    return { success: false, error: `บันทึกรูปลงใบงานไม่สำเร็จ: ${updateErr.message}` };
  }

  await logAudit({
    action: "UPDATE",
    entity: "service_order",
    entity_id: orderId,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: { order_no: order.order_no, photo_stage: stage, action: "add_photo", count: nextPhotos.length },
  });

  revalidatePath("/pos");
  revalidatePath("/pos/queue");
  if (order.public_token) revalidatePath(`/track/${order.public_token}`);
  return { success: true, url, photos: nextPhotos };
}

/**
 * ลบรูปก่อนทำ / หลังทำออกจากใบรับงานบริการ
 */
export async function removeOrderPhoto(
  orderId: string,
  stage: "before" | "after",
  photoUrl: string
): Promise<{ success: true; photos: string[] } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "pos");
  const tenantId = await requireTenantId(profile);

  if (!/^[0-9a-f-]{36}$/i.test(orderId)) {
    return { success: false, error: "ไม่พบรหัสใบรับงาน" };
  }
  if (stage !== "before" && stage !== "after") {
    return { success: false, error: "ประเภทภาพไม่ถูกต้อง" };
  }

  const admin = createAdminClient();
  const { data: order, error: orderErr } = await admin
    .from("service_orders")
    .select("id, order_no, public_token, before_photos, after_photos")
    .eq("id", orderId)
    .eq("tenant_id", tenantId)
    .single();

  if (orderErr || !order) {
    return { success: false, error: "ไม่พบใบรับงานในสาขานี้" };
  }

  const column = stage === "before" ? "before_photos" : "after_photos";
  const current = parsePhotoArray(order[column]);
  const nextPhotos = current.filter((u) => u !== photoUrl);

  const patch = stage === "before" ? { before_photos: nextPhotos } : { after_photos: nextPhotos };
  const { error: updateErr } = await admin
    .from("service_orders")
    .update(patch)
    .eq("id", orderId)
    .eq("tenant_id", tenantId);

  if (updateErr) {
    return { success: false, error: `ลบรูปไม่สำเร็จ: ${updateErr.message}` };
  }

  await logAudit({
    action: "UPDATE",
    entity: "service_order",
    entity_id: orderId,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: { order_no: order.order_no, photo_stage: stage, action: "remove_photo", count: nextPhotos.length },
  });

  revalidatePath("/pos");
  revalidatePath("/pos/queue");
  if (order.public_token) revalidatePath(`/track/${order.public_token}`);
  return { success: true, photos: nextPhotos };
}
