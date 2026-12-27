"use server";

import { createHash, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireModuleView, requireModuleWrite, requireProfile } from "@/lib/auth";
import { assertWritableBranch, getSelectedBranchId } from "@/lib/branch";
import { requireTenantId } from "@/lib/tenant";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PIN_RE = /^\d{4,6}$/;
const ACTIVE_CASHIER_COOKIE = "sc_active_cashier";

export type CashierPinOption = {
  id: string;
  branchId: string;
  displayName: string;
  isActive: boolean;
};

function hashCashierPin(tenantId: string, pin: string): string {
  return createHash("sha256")
    .update(`sc-cashier-pin:v1:${tenantId}:${pin}`)
    .digest("hex");
}

export async function getActiveCashierName(): Promise<string | null> {
  const profile = await requireProfile();
  requireModuleView(profile, "pos");
  const jar = await cookies();
  const raw = jar.get(ACTIVE_CASHIER_COOKIE)?.value?.trim();
  return raw ? raw.slice(0, 80) : null;
}

export async function fetchCashierPins(branchIdOverride?: string | null): Promise<CashierPinOption[]> {
  const profile = await requireProfile();
  requireModuleView(profile, "pos");
  const tenantId = await requireTenantId(profile);
  const branchId = branchIdOverride || (await getSelectedBranchId(profile));
  if (!branchId) return [];

  const admin = createAdminClient();
  const { data } = await admin
    .from("sc_cashier_pins")
    .select("id, branch_id, display_name, is_active")
    .eq("tenant_id", tenantId)
    .eq("branch_id", branchId)
    .eq("is_active", true)
    .order("display_name", { ascending: true });

  return (data ?? []).map((r) => ({
    id: r.id,
    branchId: r.branch_id,
    displayName: r.display_name,
    isActive: r.is_active === true,
  }));
}

export async function upsertCashierPin(input: {
  branchId: string;
  displayName: string;
  pin: string;
}): Promise<{ success: true; cashier: CashierPinOption } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireAdmin(profile);
  requireModuleWrite(profile, "pos");
  const branchErr = await assertWritableBranch(profile, input.branchId);
  if (branchErr) return { success: false, error: branchErr };

  const displayName = String(input.displayName ?? "").trim().slice(0, 80);
  const pin = String(input.pin ?? "").trim();
  if (!displayName) return { success: false, error: "กรุณาระบุชื่อพนักงานแคชเชียร์" };
  if (!PIN_RE.test(pin)) return { success: false, error: "รหัส PIN ต้องเป็นตัวเลข 4–6 หลัก" };

  const tenantId = await requireTenantId(profile);
  const pinHash = hashCashierPin(tenantId, pin);
  const admin = createAdminClient();

  // Check if cashier with same case-insensitive name exists in branch
  const { data: existingList } = await admin
    .from("sc_cashier_pins")
    .select("id, display_name")
    .eq("tenant_id", tenantId)
    .eq("branch_id", input.branchId);

  const match = (existingList ?? []).find(
    (r) => r.display_name.trim().toLowerCase() === displayName.toLowerCase()
  );

  let saved: { id: string; branch_id: string; display_name: string; is_active: boolean } | null = null;
  if (match) {
    const { data, error } = await admin
      .from("sc_cashier_pins")
      .update({
        display_name: displayName,
        pin_hash: pinHash,
        is_active: true,
        updated_at: new Date().toISOString(),
      })
      .eq("id", match.id)
      .eq("tenant_id", tenantId)
      .select("id, branch_id, display_name, is_active")
      .single();
    if (error || !data) return { success: false, error: "อัปเดต PIN พนักงานไม่สำเร็จ" };
    saved = data;
  } else {
    const { data, error } = await admin
      .from("sc_cashier_pins")
      .insert({
        tenant_id: tenantId,
        branch_id: input.branchId,
        display_name: displayName,
        pin_hash: pinHash,
        is_active: true,
        created_by: profile.id,
      })
      .select("id, branch_id, display_name, is_active")
      .single();
    if (error || !data) return { success: false, error: "เพิ่ม PIN พนักงานไม่สำเร็จ" };
    saved = data;
  }

  await logAudit({
    action: match ? "UPDATE" : "CREATE",
    entity: "cashier_pin",
    entity_id: saved.id,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: { branch_id: input.branchId, display_name: displayName },
  });

  revalidatePath("/pos");
  revalidatePath("/pos/shift-close");
  return {
    success: true,
    cashier: {
      id: saved.id,
      branchId: saved.branch_id,
      displayName: saved.display_name,
      isActive: saved.is_active === true,
    },
  };
}

export async function deleteCashierPin(
  id: string,
  branchId: string
): Promise<{ success: true } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireAdmin(profile);
  requireModuleWrite(profile, "pos");
  if (!UUID_RE.test(id)) return { success: false, error: "รหัสไม่ถูกต้อง" };
  const branchErr = await assertWritableBranch(profile, branchId);
  if (branchErr) return { success: false, error: branchErr };

  const tenantId = await requireTenantId(profile);
  const admin = createAdminClient();
  const { error } = await admin
    .from("sc_cashier_pins")
    .delete()
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .eq("branch_id", branchId);
  if (error) return { success: false, error: "ลบ PIN พนักงานไม่สำเร็จ" };

  revalidatePath("/pos");
  revalidatePath("/pos/shift-close");
  return { success: true };
}

export async function verifyCashierPin(input: {
  branchId: string;
  cashierId: string;
  pin: string;
}): Promise<{ success: true; displayName: string } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "pos");
  const branchErr = await assertWritableBranch(profile, input.branchId);
  if (branchErr) return { success: false, error: branchErr };
  if (!UUID_RE.test(input.cashierId)) return { success: false, error: "กรุณาเลือกชื่อพนักงาน" };
  const pin = String(input.pin ?? "").trim();
  if (!PIN_RE.test(pin)) return { success: false, error: "รหัส PIN ต้องเป็นตัวเลข 4–6 หลัก" };

  const tenantId = await requireTenantId(profile);
  const admin = createAdminClient();
  const { data } = await admin
    .from("sc_cashier_pins")
    .select("id, display_name, pin_hash")
    .eq("id", input.cashierId)
    .eq("tenant_id", tenantId)
    .eq("branch_id", input.branchId)
    .eq("is_active", true)
    .maybeSingle();

  if (!data) return { success: false, error: "ไม่พบพนักงานคนนี้ในสาขา" };

  const expected = Buffer.from(data.pin_hash, "utf8");
  const actual = Buffer.from(hashCashierPin(tenantId, pin), "utf8");
  if (expected.length !== actual.length || !timingSafeEqual(expected, actual)) {
    return { success: false, error: "รหัส PIN ไม่ถูกต้อง" };
  }

  const jar = await cookies();
  jar.set(ACTIVE_CASHIER_COOKIE, data.display_name, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 14, // 14 hours (1 shift)
  });

  return { success: true, displayName: data.display_name };
}

export async function clearActiveCashier(): Promise<{ success: true }> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "pos");
  const jar = await cookies();
  jar.delete(ACTIVE_CASHIER_COOKIE);
  return { success: true };
}
