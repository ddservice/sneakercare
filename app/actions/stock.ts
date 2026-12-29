"use server";

import { revalidatePath } from "next/cache";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile, requireAdmin, requireModuleWrite, type Profile } from "@/lib/auth";
import { assertWritableBranch } from "@/lib/branch";
import { canRecordWaste, canWrite } from "@/lib/permissions";
import { logAudit } from "@/lib/audit";
import { escapeTelegramHtml, sendBranchTelegramMessage } from "@/lib/telegram-notify";
import {
  validatePurchase,
  validatePurchaseUpdate,
  purchaseTotals,
  type PurchaseData,
  type PurchaseReceipt,
  type PurchaseUpdateInput,
} from "@/lib/purchase-receipts";
import { financeRpc } from "@/lib/finance-rpc";
import { expenseCommandSchema } from "@/lib/finance-validation";
import { requireTenantId } from "@/lib/tenant";
import { purchaseRpcError } from "@/lib/purchase-rpc-error";
import { stockWriteError } from "@/lib/stock-errors";
import { storeSlipFile } from "@/lib/slip-upload";
import { invalidateNotificationsCache } from "@/lib/notifications";

export type StockActionState = {
  error?: string;
  success?: boolean;
  expensePosted?: boolean;
  expenseWarning?: string;
} | undefined;

function revalidateStock(paths: string[]) {
  invalidateNotificationsCache();
  revalidatePath("/dashboard");
  revalidatePath("/history");
  for (const path of paths) revalidatePath(path);
}

// รวมจุดตรวจ "ทำรายการของสาขาไหน มีสิทธิ์ไหม" ที่ทุก action ด้านล่างต้องเช็คเหมือนกันทุกครั้ง
// (branch_id จากฟอร์ม/ของ Admin ก็ได้ ไม่งั้น fallback เป็นสาขาประจำของผู้ใช้) ไว้ที่เดียว กันหลุดจุดใดจุดหนึ่ง
async function resolveBranch(
  profile: Profile,
  formData: FormData
): Promise<{ branchId: string } | { error: string }> {
  const branchId = String(formData.get("branch_id") ?? profile.branch_id ?? "");
  const branchError = await assertWritableBranch(profile, branchId);
  return branchError ? { error: branchError } : { branchId };
}

export async function createStockOut(_prev: StockActionState, formData: FormData): Promise<StockActionState> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "stock-out");
  const supabase = await createClient();

  const itemId = String(formData.get("item_id") ?? "");
  const qty = Number(formData.get("qty"));
  const referenceNote = String(formData.get("reference_note") ?? "").trim();

  if (!itemId || !qty || qty <= 0) {
    return { error: "กรุณาเลือกสินค้าและกรอกจำนวนให้ถูกต้อง" };
  }
  const branch = await resolveBranch(profile, formData);
  if ("error" in branch) return branch;
  const { branchId } = branch;

  const { error } = await supabase.from("stock_transactions").insert({
    item_id: itemId,
    branch_id: branchId,
    txn_type: "stock_out",
    quantity_delta: -Math.abs(qty),
    reference_type: "service_order",
    reference_note: referenceNote || null,
    performed_by: profile.id,
  });

  if (error) {
    return { error: stockWriteError(error.message) };
  }

  revalidateStock(["/stock-out"]);
  return { success: true };
}

export async function createStockIn(_prev: StockActionState, formData: FormData): Promise<StockActionState> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "stock-in");
  const branch = await resolveBranch(profile, formData);
  if ("error" in branch) return branch;
  const isNew = formData.get("is_new_item") === "true";
  const field = (key: string) => String(formData.get(key) ?? "").trim();
  const numeric = (key: string) => field(key) === "" ? NaN : Number(field(key));
  const data: PurchaseData = {
    item_id: isNew ? "" : field("item_id"),
    new_item_name: isNew ? field("new_item_name") : "",
    new_item_category: isNew ? field("new_item_category") : "",
    new_item_unit: isNew ? field("new_item_unit") : "",
    new_min_stock: isNew ? numeric("new_min_stock") : 0,
    supplier_name: field("supplier_name"), purchase_date: field("purchase_date"),
    purchase_unit: field("purchase_unit"), purchase_qty: numeric("purchase_qty"),
    units_per_pack: numeric("units_per_pack"), goods_amount: numeric("goods_amount"),
    shipping_amount: numeric("shipping_amount"), discount_amount: numeric("discount_amount"),
    reference_note: field("reference_note"),
    ...(field("paid_by") ? { paid_by: field("paid_by").slice(0, 80) } : {}),
    ...(field("receipt_url") ? { receipt_url: field("receipt_url").slice(0, 500) } : {}),
  };
  if (!isNew && !data.item_id) return { error: "สินค้า: เลือกสินค้าที่รับเข้า" };
  const error = validatePurchase(data);
  if (error) return { error };
  const requestId = field("request_id");
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(requestId)) {
    return { error: "ไม่พบคีย์รายการ กรุณาโหลดหน้าใหม่" };
  }
  const supabase = await createClient();
  const result = await supabase.rpc("inv_fn_receive_purchase", {
    p_branch_id: branch.branchId, p_request_id: requestId, p_data: data,
  });
  if (result.error) return { error: purchaseRpcError(result.error) };

  let expensePosted = false;
  let expenseWarning: string | undefined;
  const wantsExpense = formData.get("record_expense") === "1";

  if (wantsExpense && canWrite(profile.role, "expenses", profile.module_permissions)) {
    const totals = purchaseTotals(
      data.purchase_qty,
      data.units_per_pack,
      data.goods_amount,
      data.shipping_amount,
      data.discount_amount
    );
    if (totals.paid > 0) {
      try {
        const tenantId = await requireTenantId(profile);
        const itemLabel = (isNew ? data.new_item_name : field("expense_item_name")) || "วัสดุสิ้นเปลือง";
        const supplierLabel = data.supplier_name ? ` (${data.supplier_name})` : "";
        const rawTitle = `ซื้อเข้าคลัง: ${itemLabel}${supplierLabel}`.slice(0, 180);
        const rawPayMethod = field("expense_pay_method");
        const payMethod = ["บัญชีร้าน", "เงินสด", "โอนส่วนตัว"].includes(rawPayMethod)
          ? rawPayMethod
          : "บัญชีร้าน";
        const expParsed = expenseCommandSchema.safeParse({
          date: data.purchase_date,
          title: rawTitle,
          category_key: "supplies_cogs",
          amount: totals.paid,
          pay_method: payMethod,
          withhold: false,
          vat_rate: 0,
          wht_rate: 0,
          payee_id: "",
          payee_kind: "person",
          payee_name: "",
          payee_tax_id: "",
          payee_address: "",
        });
        if (expParsed.success) {
          await financeRpc("rrs_create_expense", {
            p_actor: profile.id,
            p_tenant: tenantId,
            p_request: `stock-in-exp:${requestId}`,
            p_data: expParsed.data,
          });
          expensePosted = true;
          revalidatePath("/expenses");
        } else {
          expenseWarning = "รับของเข้าคลังแล้ว แต่ข้อมูลค่าใช้จ่ายไม่สมบูรณ์ กรุณาลงในหน้าค่าใช้จ่ายเอง";
        }
      } catch (err) {
        expenseWarning =
          err instanceof Error
            ? `รับของเข้าคลังแล้ว แต่ลงค่าใช้จ่ายไม่สำเร็จ (${err.message})`
            : "รับของเข้าคลังแล้ว แต่ลงค่าใช้จ่ายไม่สำเร็จ กรุณาลงในหน้าค่าใช้จ่ายเอง";
      }
    }
  }

  revalidateStock(["/stock-in", "/stock-in/prices", "/inventory"]);
  return { success: true, expensePosted, expenseWarning };
}

export async function createAdjustment(_prev: StockActionState, formData: FormData): Promise<StockActionState> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "adjustments");
  const supabase = await createClient();

  const itemId = String(formData.get("item_id") ?? "");
  const direction = String(formData.get("direction") ?? "");
  const qty = Number(formData.get("qty"));
  const reason = String(formData.get("reason") ?? "").trim();

  if (!itemId || !qty || qty <= 0 || !reason) {
    return { error: "กรุณากรอกข้อมูลให้ครบ โดยเฉพาะเหตุผลในการปรับปรุงสต๊อก" };
  }
  if (direction !== "increase" && direction !== "decrease") {
    return { error: "กรุณาเลือกทิศทางการปรับปรุง" };
  }
  const branch = await resolveBranch(profile, formData);
  if ("error" in branch) return branch;
  const { branchId } = branch;

  const { error } = await supabase.from("stock_transactions").insert({
    item_id: itemId,
    branch_id: branchId,
    txn_type: direction === "increase" ? "adjustment_increase" : "adjustment_decrease",
    // ✅ [2026-09-17] super_admin เท่ากับ admin สำหรับการอนุมัติ adjustment เอง — เดิมเช็คแค่
    // "admin" ทำให้ super_admin ถูกปฏิบัติเหมือน co-admin/staff (ต้องรออนุมัติ) ทั้งที่ควรอนุมัติ
    // ได้เองเหมือน admin (ดู CLAUDE.md หัวข้อ super_admin — จุดที่ยังไม่ได้แก้)
    status: profile.role === "admin" || profile.role === "super_admin" ? "approved" : "pending_approval",
    quantity_delta: direction === "increase" ? Math.abs(qty) : -Math.abs(qty),
    reason,
    performed_by: profile.id,
  });

  if (error) {
    return { error: stockWriteError(error.message) };
  }

  revalidateStock(["/adjustments"]);
  return { success: true };
}

export async function createWaste(_prev: StockActionState, formData: FormData): Promise<StockActionState> {
  const profile = await requireProfile();
  if (!canRecordWaste(profile.role)) {
    return { error: "ไม่มีสิทธิ์บันทึกของเสีย" };
  }
  const supabase = await createClient();

  const itemId = String(formData.get("item_id") ?? "");
  const qty = Number(formData.get("qty"));
  const reason = String(formData.get("reason") ?? "").trim();

  if (!itemId || !qty || qty <= 0 || !reason) {
    return { error: "กรุณาเลือกสินค้า กรอกจำนวน และเหตุผล" };
  }
  const branch = await resolveBranch(profile, formData);
  if ("error" in branch) return branch;
  const { branchId } = branch;

  const { error } = await supabase.from("stock_transactions").insert({
    item_id: itemId,
    branch_id: branchId,
    txn_type: "waste",
    quantity_delta: -Math.abs(qty),
    reason,
    reference_type: "manual",
    performed_by: profile.id,
  });

  if (error) {
    return { error: stockWriteError(error.message) };
  }

  revalidateStock(["/stock-out"]);
  return { success: true };
}

export async function setMinStockLevel(_prev: StockActionState, formData: FormData): Promise<StockActionState> {
  const profile = await requireProfile();
  if (!canWrite(profile.role, "dashboard", profile.module_permissions)) {
    return { error: "ไม่มีสิทธิ์แก้จุดสั่งซื้อขั้นต่ำ" };
  }

  const itemId = String(formData.get("item_id") ?? "");
  const min = Number(formData.get("min_stock_level"));

  if (!itemId || Number.isNaN(min) || min < 0) {
    return { error: "กรุณากรอกจุดสั่งซื้อขั้นต่ำให้ถูกต้อง" };
  }
  const branch = await resolveBranch(profile, formData);
  if ("error" in branch) return branch;
  const { branchId } = branch;

  const supabase = await createClient();
  const { error } = await callDbFunction(supabase, "inv_fn_set_min_stock_level", "fn_set_min_stock_level", {
    p_item_id: itemId,
    p_branch_id: branchId,
    p_new_min: min,
  });

  if (error) {
    return { error: `บันทึกไม่สำเร็จ: ${error.message}` };
  }

  revalidatePath("/dashboard");
  return { success: true };
}

/**
 * เรียก RPC ที่บนฐานข้อมูล production มีชื่อขึ้นต้นด้วย `inv_` แต่บนฐานข้อมูลที่สร้างจาก
 * supabase/migrations/ ล้วนๆ (local dev / CI / pgTAP) ใช้ชื่อไร้ prefix
 *
 * ⚠️ (แก้บั๊ก 2026-09-06) โค้ดเดิมเรียกชื่อไร้ prefix อย่างเดียว ซึ่ง **ไม่มีอยู่จริงบน production**
 * ทำให้ 2 ฟีเจอร์นี้พังเงียบมาตลอดโดยไม่มีใครรู้ (error ถูกคืนเป็นข้อความให้ผู้ใช้เห็นว่า
 * "บันทึกไม่สำเร็จ" เฉยๆ ไม่ได้บอกว่าเพราะฟังก์ชันไม่มี):
 *   • ตั้งจุดสั่งซื้อขั้นต่ำ (fn_set_min_stock_level → inv_fn_set_min_stock_level)
 *   • อนุมัติรายการปรับปรุงสต๊อกของ Co-Admin (fn_approve_adjustment → inv_fn_approve_adjustment)
 *     ซึ่งเป็นกฎธุรกิจข้อ 3 ใน CLAUDE.md โดยตรง
 * เพิ่งเจอตอน generate types จากฐานข้อมูลจริง — ก่อนหน้านี้โค้ดใช้ `as any` ทับไว้ทั้งโปรเจกต์
 * TypeScript จึงไม่มีทางเตือนได้เลย
 */
async function callDbFunction(
  supabase: Awaited<ReturnType<typeof createClient>>,
  invName: string,
  legacyName: string,
  params: Record<string, unknown>
): Promise<{ error: { message: string } | null }> {
  const rpc = supabase.rpc.bind(supabase) as unknown as (
    fn: string,
    p: Record<string, unknown>
  ) => Promise<{ error: { message: string } | null }>;

  const first = await rpc(invName, params);
  if (!first.error) return first;
  if (/schema cache|does not exist|Could not find the function/i.test(first.error.message)) {
    return rpc(legacyName, params);
  }
  return first;
}

export async function approveAdjustment(txnId: string, approve: boolean) {
  // ด่านจริงของกฎข้อ 3 อยู่ที่ฐานข้อมูล — `inv_fn_approve_adjustment()` เช็ค
  // `inv_fn_current_role() in ('admin','co-admin')` และเช็คสาขาของ co-admin ให้อยู่แล้ว
  // (ยืนยันจาก prosrc บน production 2026-09-09) การ์ดตรงนี้จึงเป็นด่านที่สอง ไม่ใช่ด่านเดียว
  // แต่จำเป็นเพราะ (1) กันไว้เผื่อวันหน้ามีคนเปลี่ยนมาใช้ service_role ที่ข้าม RLS
  // (2) ผู้ใช้ได้ข้อความไทยที่อ่านรู้เรื่อง แทน exception ดิบจาก Postgres
  const profile = await requireProfile();
  requireModuleWrite(profile, "adjustments");
  const supabase = await createClient();
  const { error } = await callDbFunction(supabase, "inv_fn_approve_adjustment", "fn_approve_adjustment", {
    p_txn_id: txnId,
    p_approve: approve,
  });
  if (error) throw new Error(error.message);
  revalidatePath("/adjustments");
  revalidatePath("/dashboard");
  revalidatePath("/history");
}

export async function updatePurchaseReceipt(
  receiptId: string,
  input: PurchaseUpdateInput
): Promise<{ success: boolean; error?: string; receipt?: PurchaseReceipt }> {
  const profile = await requireProfile();
  requireAdmin(profile);
  if (profile.role !== "super_admin") {
    return { success: false, error: "เฉพาะ Super Admin เท่านั้นที่แก้ไขประวัติการซื้อได้" };
  }
  if (!receiptId) return { success: false, error: "ไม่พบรหัสรายการซื้อ" };

  const validationError = validatePurchaseUpdate(input);
  if (validationError) return { success: false, error: validationError };

  const supabase = await createClient();
  const { data, error } = await supabase.rpc("inv_fn_update_purchase_receipt", {
    p_receipt_id: receiptId,
    p_data: {
      supplier_name: input.supplier_name.trim(),
      purchase_date: input.purchase_date,
      purchase_unit: input.purchase_unit.trim(),
      pack_count: input.pack_count,
      units_per_pack: input.units_per_pack,
      goods_amount: input.goods_amount,
      shipping_amount: input.shipping_amount,
      discount_amount: input.discount_amount,
      reference_note: input.reference_note.trim(),
      ...(input.paid_by !== undefined ? { paid_by: input.paid_by.trim().slice(0, 80) } : {}),
      ...(input.receipt_url !== undefined ? { receipt_url: input.receipt_url.trim().slice(0, 500) } : {}),
    },
  });

  if (error) {
    return { success: false, error: purchaseRpcError(error) };
  }

  revalidateStock(["/stock-in", "/stock-in/prices", "/inventory"]);
  return { success: true, receipt: data as unknown as PurchaseReceipt };
}

export async function deletePurchaseReceipt(
  receiptId: string,
  reason = ""
): Promise<{ success: boolean; error?: string }> {
  const profile = await requireProfile();
  requireAdmin(profile);
  if (profile.role !== "super_admin") {
    return { success: false, error: "เฉพาะ Super Admin เท่านั้นที่ลบประวัติการซื้อได้" };
  }
  if (!receiptId) return { success: false, error: "ไม่พบรหัสรายการซื้อ" };

  const supabase = await createClient();
  const { error } = await supabase.rpc("inv_fn_delete_purchase_receipt", {
    p_receipt_id: receiptId,
    p_reason: reason.trim(),
  });

  if (error) {
    return { success: false, error: purchaseRpcError(error) };
  }

  revalidateStock(["/stock-in", "/stock-in/prices", "/inventory"]);
  return { success: true };
}

export async function uploadPurchaseSlip(
  formData: FormData
): Promise<{ success: true; url: string } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "stock-in");
  let tenantId: string;
  try {
    tenantId = await requireTenantId(profile);
  } catch (err) {
    return {
      success: false,
      error: err instanceof Error ? err.message : "กรุณาเลือกสาขาก่อนอัปโหลดสลิป",
    };
  }
  return storeSlipFile(tenantId, "purchases", formData.get("file"));
}

export type StockCountSummaryItem = {
  item_id: string;
  sku: string | null;
  name: string;
  category: string;
  unit: string;
  system_qty: number;
  counted_qty: number;
  delta: number;
};

export type StockCountSessionRow = {
  id: string;
  branch_id: string;
  scope: "all" | "consumable" | "custom";
  total_items_checked: number;
  matched_count: number;
  adjusted_count: number;
  pending_approval_count: number;
  note: string;
  summary_items: StockCountSummaryItem[];
  performed_by_name: string;
  counted_at: string;
};

export async function submitStockCountSession(input: {
  branchId: string;
  scope: "all" | "consumable" | "custom";
  note?: string;
  items: Array<{ itemId: string; countedQty: number }>;
}): Promise<
  | { success: true; session: StockCountSessionRow }
  | { success: false; error: string }
> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "adjustments");
  const branchErr = await assertWritableBranch(profile, input.branchId);
  if (branchErr) return { success: false, error: branchErr };

  const scope =
    input.scope === "consumable" || input.scope === "custom" ? input.scope : "all";
  const cleanNote = String(input.note ?? "").trim().slice(0, 500) || "ตรวจนับสต๊อกประจำรอบ";

  if (!Array.isArray(input.items) || input.items.length === 0) {
    return { success: false, error: "กรุณากรอกหรือยืนยันยอดตรวจนับอย่างน้อย 1 รายการ" };
  }
  if (input.items.length > 500) {
    return { success: false, error: "จำนวนรายการตรวจนับเกิน 500 รายการต่อรอบ" };
  }

  const dedup = new Map<string, number>();
  for (const row of input.items) {
    const id = String(row.itemId ?? "").trim();
    const qty = Math.round(Number(row.countedQty) * 100) / 100;
    if (!/^[0-9a-f-]{36}$/i.test(id)) continue;
    if (!Number.isFinite(qty) || qty < 0 || qty > 1_000_000) {
      return { success: false, error: "จำนวนที่นับได้ต้องเป็นตัวเลขตั้งแต่ 0 ขึ้นไป" };
    }
    dedup.set(id, qty);
  }
  if (dedup.size === 0) {
    return { success: false, error: "ไม่พบรายการสินค้าที่ถูกต้องสำหรับตรวจนับ" };
  }

  const tenantId = await requireTenantId(profile);
  const supabase = await createClient();
  const admin = createAdminClient();
  const itemIds = Array.from(dedup.keys());

  const [{ data: itemRows }, { data: stockRows }] = await Promise.all([
    supabase
      .from("items")
      .select("id, sku, name, category, base_unit")
      .eq("tenant_id", tenantId)
      .in("id", itemIds),
    supabase
      .from("v_item_stock")
      .select("item_id, current_qty")
      .eq("branch_id", input.branchId)
      .in("item_id", itemIds),
  ]);

  const itemMeta = new Map(
    (itemRows ?? [])
      .filter((r): r is typeof r & { id: string } => Boolean(r.id))
      .map((r) => [
        r.id,
        {
          sku: r.sku ?? null,
          name: r.name ?? "(ไม่ทราบชื่อ)",
          category: r.category ?? "ทั่วไป",
          unit: r.base_unit ?? "ชิ้น",
        },
      ])
  );
  const stockByItem = new Map(
    (stockRows ?? [])
      .filter((r): r is typeof r & { item_id: string } => Boolean(r.item_id))
      .map((r) => [r.item_id, Math.round(Number(r.current_qty ?? 0) * 100) / 100])
  );

  const isApprover = profile.role === "admin" || profile.role === "super_admin";
  const summaryItems: StockCountSummaryItem[] = [];
  let matchedCount = 0;
  let adjustedCount = 0;
  let pendingApprovalCount = 0;

  for (const [itemId, countedQty] of dedup.entries()) {
    const meta = itemMeta.get(itemId);
    if (!meta) continue;
    const systemQty = stockByItem.get(itemId) ?? 0;
    const delta = Math.round((countedQty - systemQty) * 100) / 100;

    summaryItems.push({
      item_id: itemId,
      sku: meta.sku,
      name: meta.name,
      category: meta.category,
      unit: meta.unit,
      system_qty: systemQty,
      counted_qty: countedQty,
      delta,
    });

    if (Math.abs(delta) < 0.005) {
      matchedCount += 1;
      continue;
    }

    const { error: txnErr } = await supabase.from("stock_transactions").insert({
      item_id: itemId,
      branch_id: input.branchId,
      txn_type: delta > 0 ? "adjustment_increase" : "adjustment_decrease",
      status: isApprover ? "approved" : "pending_approval",
      quantity_delta: delta,
      reason: `${cleanNote} (ระบบ ${systemQty} → นับจริง ${countedQty})`,
      performed_by: profile.id,
    });

    if (txnErr) {
      return { success: false, error: stockWriteError(txnErr.message) };
    }

    adjustedCount += 1;
    if (!isApprover) pendingApprovalCount += 1;
  }

  if (summaryItems.length === 0) {
    return { success: false, error: "ไม่พบรายการสินค้าที่ตรงกับกิจการนี้" };
  }

  const actorName = profile.display_name || profile.username || "ผู้ใช้งาน";
  const { data: sessionRow, error: sessErr } = await admin
    .from("inv_stock_count_sessions")
    .insert({
      tenant_id: tenantId,
      branch_id: input.branchId,
      scope,
      total_items_checked: summaryItems.length,
      matched_count: matchedCount,
      adjusted_count: adjustedCount,
      pending_approval_count: pendingApprovalCount,
      note: cleanNote,
      summary_items: summaryItems,
      performed_by: profile.id,
      performed_by_name: actorName,
      counted_at: new Date().toISOString(),
    })
    .select("*")
    .single();

  if (sessErr || !sessionRow) {
    return { success: false, error: "บันทึกประวัติรอบตรวจนับสต๊อกไม่สำเร็จ" };
  }

  await logAudit({
    action: "CREATE",
    entity: "stock_count",
    entity_id: sessionRow.id,
    actor_id: profile.id,
    actor_name: actorName,
    tenant_id: tenantId,
    detail: {
      branch_id: input.branchId,
      scope,
      total_items_checked: summaryItems.length,
      matched_count: matchedCount,
      adjusted_count: adjustedCount,
      pending_approval_count: pendingApprovalCount,
      note: cleanNote,
    },
  });

  // แจ้งเตือนสรุปผลตรวจนับเข้ากลุ่ม Telegram สาขา (ไม่ขัดขวางการบันทึก)
  const { data: branchInfo } = await admin
    .from("inv_branches")
    .select("name")
    .eq("id", input.branchId)
    .maybeSingle();
  const branchLabel = escapeTelegramHtml(branchInfo?.name || "สาขา");
  const diffs = summaryItems.filter((s) => Math.abs(s.delta) >= 0.005).slice(0, 8);
  const tgLines = [
    `<b>📦 สรุปการตรวจนับสต๊อก (${branchLabel})</b>`,
    `ตรวจโดย: <b>${escapeTelegramHtml(actorName)}</b>`,
    `ตรวจครบ: <b>${summaryItems.length}</b> รายการ · ตรงยอด <b>${matchedCount}</b> · ปรับยอด <b>${adjustedCount}</b>${
      pendingApprovalCount > 0 ? ` (รออนุมัติ ${pendingApprovalCount})` : ""
    }`,
    `หมายเหตุ: ${escapeTelegramHtml(cleanNote)}`,
  ];
  if (diffs.length > 0) {
    tgLines.push("", "<b>รายการที่ปรับยอด:</b>");
    for (const d of diffs) {
      const sign = d.delta > 0 ? "+" : "";
      tgLines.push(
        `• ${escapeTelegramHtml(d.name)}: ${d.system_qty} → ${d.counted_qty} (${sign}${d.delta} ${escapeTelegramHtml(d.unit)})`
      );
    }
    if (adjustedCount > diffs.length) {
      tgLines.push(`…และอีก ${adjustedCount - diffs.length} รายการ`);
    }
  }
  void sendBranchTelegramMessage(tenantId, input.branchId, tgLines.join("\n"));

  revalidateStock(["/adjustments", "/inventory"]);

  return {
    success: true,
    session: {
      id: sessionRow.id,
      branch_id: sessionRow.branch_id,
      scope: (sessionRow.scope === "consumable" || sessionRow.scope === "custom"
        ? sessionRow.scope
        : "all") as StockCountSessionRow["scope"],
      total_items_checked: sessionRow.total_items_checked,
      matched_count: sessionRow.matched_count,
      adjusted_count: sessionRow.adjusted_count,
      pending_approval_count: sessionRow.pending_approval_count,
      note: sessionRow.note,
      summary_items: summaryItems,
      performed_by_name: sessionRow.performed_by_name,
      counted_at: sessionRow.counted_at,
    },
  };
}
