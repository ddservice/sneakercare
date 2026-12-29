"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, requireModuleWrite, requireProfile } from "@/lib/auth";
import { assertWritableBranch } from "@/lib/branch";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";
import { requireTenantId } from "@/lib/tenant";
import { storeSlipFile } from "@/lib/slip-upload";
import { isAllowedOwnSlipUrl } from "@/lib/private-assets";
import { invalidateNotificationsCache } from "@/lib/notifications";
import {
  CAPITAL_CATEGORIES,
  type CapitalCategory,
  type CapitalDirection,
  type CapitalFundingSource,
  type CapitalMovementRow,
} from "@/lib/capital-ledger";

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function uploadCapitalSlip(
  formData: FormData
): Promise<{ success: true; url: string } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireAdmin(profile);
  requireModuleWrite(profile, "inventory");
  const tenantId = await requireTenantId(profile);
  return storeSlipFile(tenantId, "capital", formData.get("file"));
}

type CapitalMovementInput = {
  branchId: string;
  movementDate: string;
  direction: CapitalDirection;
  fundingSource?: CapitalFundingSource;
  category: CapitalCategory;
  counterparty: string;
  forPartner?: string | null;
  viaAccount?: string | null;
  amount: number;
  title: string;
  note?: string;
  slipUrl?: string | null;
};

function validateMovementInput(input: CapitalMovementInput):
  | {
      ok: true;
      data: {
        movement_date: string;
        direction: CapitalDirection;
        funding_source: CapitalFundingSource;
        category: CapitalCategory;
        counterparty: string;
        for_partner: string | null;
        via_account: string | null;
        amount: number;
        title: string;
        note: string;
        slip_url: string | null;
      };
    }
  | { ok: false; error: string } {
  const movementDate = String(input.movementDate ?? "").trim();
  if (!YMD_RE.test(movementDate)) {
    return { ok: false, error: "วันที่ทำรายการไม่ถูกต้อง" };
  }
  const direction: CapitalDirection = input.direction === "out" ? "out" : "in";
  const fundingSource: CapitalFundingSource =
    input.fundingSource === "cash" ? "cash" : "bank";
  const category = input.category;
  if (!(category in CAPITAL_CATEGORIES)) {
    return { ok: false, error: "ประเภทการโอนไม่ถูกต้อง" };
  }
  if (CAPITAL_CATEGORIES[category].direction !== direction) {
    return { ok: false, error: "ประเภทการโอนไม่ตรงกับทิศทางเงินเข้า-ออก" };
  }
  const counterparty = String(input.counterparty ?? "").trim().slice(0, 120);
  if (!counterparty) {
    return { ok: false, error: direction === "in" ? "กรุณาระบุชื่อผู้โอนเข้า" : "กรุณาระบุชื่อผู้รับเงิน" };
  }
  const forPartnerRaw = String(input.forPartner ?? "").trim().slice(0, 80);
  const forPartner = forPartnerRaw || null;
  const viaAccountRaw = String(input.viaAccount ?? "").trim().slice(0, 120);
  const viaAccount = viaAccountRaw || null;
  const amount = Math.round(Number(input.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0 || amount >= 100_000_000) {
    return { ok: false, error: "จำนวนเงินต้องมากกว่า 0 และน้อยกว่า 100,000,000 บาท" };
  }
  const title = String(input.title ?? "").trim().slice(0, 300);
  if (!title) {
    return { ok: false, error: "กรุณาระบุรายละเอียดรายการ" };
  }
  const note = String(input.note ?? "").trim().slice(0, 1000);
  const slipRaw = String(input.slipUrl ?? "").trim();
  if (slipRaw && !isAllowedOwnSlipUrl(slipRaw)) {
    return { ok: false, error: "ลิงก์รูปสลิปไม่ถูกต้อง (ต้องเป็นไฟล์ที่อัปโหลดในระบบเท่านั้น)" };
  }

  return {
    ok: true,
    data: {
      movement_date: movementDate,
      direction,
      funding_source: fundingSource,
      category,
      counterparty,
      for_partner: forPartner,
      via_account: viaAccount,
      amount,
      title,
      note,
      slip_url: slipRaw || null,
    },
  };
}

function mapRow(r: Record<string, unknown>): CapitalMovementRow {
  return {
    id: String(r.id),
    tenant_id: String(r.tenant_id),
    branch_id: String(r.branch_id),
    movement_date: String(r.movement_date),
    direction: r.direction === "out" ? "out" : "in",
    funding_source: r.funding_source === "cash" ? "cash" : "bank",
    category: (String(r.category) in CAPITAL_CATEGORIES
      ? String(r.category)
      : r.direction === "out"
        ? "other_out"
        : "other_in") as CapitalCategory,
    counterparty: String(r.counterparty ?? ""),
    for_partner: r.for_partner ? String(r.for_partner) : null,
    via_account: r.via_account ? String(r.via_account) : null,
    amount: Number(r.amount ?? 0),
    title: String(r.title ?? ""),
    note: String(r.note ?? ""),
    slip_url: r.slip_url ? String(r.slip_url) : null,
    created_by_name: String(r.created_by_name ?? ""),
    created_at: String(r.created_at ?? ""),
  };
}

export async function createCapitalMovement(
  input: CapitalMovementInput
): Promise<{ success: true; row: CapitalMovementRow } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireAdmin(profile);
  requireModuleWrite(profile, "inventory");
  const branchErr = await assertWritableBranch(profile, input.branchId);
  if (branchErr) return { success: false, error: branchErr };

  const checked = validateMovementInput(input);
  if (!checked.ok) return { success: false, error: checked.error };

  const tenantId = await requireTenantId(profile);
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("inv_capital_movements")
    .insert({
      tenant_id: tenantId,
      branch_id: input.branchId,
      ...checked.data,
      created_by: profile.id,
      created_by_name: profile.display_name || profile.username,
    })
    .select("*")
    .single();

  if (error || !data) {
    return { success: false, error: `บันทึกรายการโอนไม่สำเร็จ: ${error?.message ?? "unknown"}` };
  }

  await logAudit({
    action: "CREATE",
    entity: "capital_movement",
    entity_id: data.id,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: {
      branch_id: input.branchId,
      direction: checked.data.direction,
      funding_source: checked.data.funding_source,
      category: checked.data.category,
      counterparty: checked.data.counterparty,
      for_partner: checked.data.for_partner,
      amount: checked.data.amount,
      title: checked.data.title,
    },
  });

  invalidateNotificationsCache();
  revalidatePath("/inventory/ledger");
  revalidatePath("/admin/finance-plan");
  return { success: true, row: mapRow(data as Record<string, unknown>) };
}

export async function updateCapitalMovement(
  id: string,
  input: CapitalMovementInput
): Promise<{ success: true; row: CapitalMovementRow } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireAdmin(profile);
  requireModuleWrite(profile, "inventory");
  if (!UUID_RE.test(id)) return { success: false, error: "รหัสรายการไม่ถูกต้อง" };
  const branchErr = await assertWritableBranch(profile, input.branchId);
  if (branchErr) return { success: false, error: branchErr };

  const checked = validateMovementInput(input);
  if (!checked.ok) return { success: false, error: checked.error };

  const tenantId = await requireTenantId(profile);
  const admin = createAdminClient();
  const { data, error } = await admin
    .from("inv_capital_movements")
    .update({
      ...checked.data,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .eq("branch_id", input.branchId)
    .select("*")
    .maybeSingle();

  if (error || !data) {
    return { success: false, error: error?.message ?? "ไม่พบรายการที่ต้องการแก้ไข" };
  }

  await logAudit({
    action: "UPDATE",
    entity: "capital_movement",
    entity_id: id,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: {
      branch_id: input.branchId,
      direction: checked.data.direction,
      funding_source: checked.data.funding_source,
      category: checked.data.category,
      counterparty: checked.data.counterparty,
      for_partner: checked.data.for_partner,
      amount: checked.data.amount,
      title: checked.data.title,
    },
  });

  invalidateNotificationsCache();
  revalidatePath("/inventory/ledger");
  revalidatePath("/admin/finance-plan");
  return { success: true, row: mapRow(data as Record<string, unknown>) };
}

export async function deleteCapitalMovement(
  id: string,
  branchId: string
): Promise<{ success: true } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireAdmin(profile);
  requireModuleWrite(profile, "inventory");
  if (!UUID_RE.test(id)) return { success: false, error: "รหัสรายการไม่ถูกต้อง" };
  const branchErr = await assertWritableBranch(profile, branchId);
  if (branchErr) return { success: false, error: branchErr };

  const tenantId = await requireTenantId(profile);
  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("inv_capital_movements")
    .select("id, title, amount, direction, counterparty")
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .eq("branch_id", branchId)
    .maybeSingle();

  if (!existing) {
    return { success: false, error: "ไม่พบรายการที่ต้องการลบ" };
  }

  const { error } = await admin
    .from("inv_capital_movements")
    .delete()
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .eq("branch_id", branchId);

  if (error) {
    return { success: false, error: `ลบรายการไม่สำเร็จ: ${error.message}` };
  }

  await logAudit({
    action: "DELETE",
    entity: "capital_movement",
    entity_id: id,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: existing,
  });

  invalidateNotificationsCache();
  revalidatePath("/inventory/ledger");
  revalidatePath("/admin/finance-plan");
  return { success: true };
}
