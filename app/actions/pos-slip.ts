"use server";

import { revalidatePath } from "next/cache";
import { requireAdmin, requireModuleWrite, requireProfile } from "@/lib/auth";
import { assertWritableBranch } from "@/lib/branch";
import { requireTenantId } from "@/lib/tenant";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";
import {
  verifyTenantSlip,
  type SlipProvider,
  type SlipVerificationResult,
} from "@/lib/smartacc/slip-verifier";

const MAX_SLIP_BYTES = 8 * 1024 * 1024;
const ALLOWED_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/heic",
  "image/heif",
]);

export type SlipVerifierStatus = {
  provider: SlipProvider | null;
  slipokBranchIdMasked: string | null;
  slipokApiKeyMasked: string | null;
  easyslipTokenMasked: string | null;
  isConfigured: boolean;
};

function maskSecret(val: string | undefined): string | null {
  const clean = String(val ?? "").trim();
  if (!clean) return null;
  if (clean.length <= 4) return "••••";
  return `••••${clean.slice(-4)}`;
}

export async function fetchSlipVerifierStatus(): Promise<SlipVerifierStatus> {
  const profile = await requireProfile();
  requireAdmin(profile);
  const tenantId = await requireTenantId(profile);
  const admin = createAdminClient();
  const { data } = await admin
    .from("inv_integration_secrets")
    .select("key, value")
    .eq("tenant_id", tenantId)
    .in("key", [
      "slip_provider",
      "slipok_branch_id",
      "slipok_api_key",
      "easyslip_access_token",
    ]);

  const map: Record<string, string> = {};
  for (const r of data ?? []) map[String(r.key)] = String(r.value ?? "").trim();

  const rawProv = map.slip_provider;
  const provider: SlipProvider | null =
    rawProv === "slipok" || rawProv === "easyslip"
      ? rawProv
      : map.slipok_branch_id && map.slipok_api_key
        ? "slipok"
        : map.easyslip_access_token
          ? "easyslip"
          : null;

  const isConfigured =
    (provider === "slipok" && Boolean(map.slipok_branch_id && map.slipok_api_key)) ||
    (provider === "easyslip" && Boolean(map.easyslip_access_token));

  return {
    provider,
    slipokBranchIdMasked: maskSecret(map.slipok_branch_id),
    slipokApiKeyMasked: maskSecret(map.slipok_api_key),
    easyslipTokenMasked: maskSecret(map.easyslip_access_token),
    isConfigured,
  };
}

export async function saveSlipVerifierConfig(input: {
  provider: SlipProvider;
  slipokBranchId?: string;
  slipokApiKey?: string;
  easyslipToken?: string;
}): Promise<{ success: true; status: SlipVerifierStatus } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireAdmin(profile);
  const tenantId = await requireTenantId(profile);

  const provider: SlipProvider = input.provider === "easyslip" ? "easyslip" : "slipok";
  const admin = createAdminClient();

  const upserts: { tenant_id: string; key: string; value: string; updated_at: string }[] = [
    {
      tenant_id: tenantId,
      key: "slip_provider",
      value: provider,
      updated_at: new Date().toISOString(),
    },
  ];

  const bId = String(input.slipokBranchId ?? "").trim();
  const apiKey = String(input.slipokApiKey ?? "").trim();
  const easyToken = String(input.easyslipToken ?? "").trim();

  if (provider === "slipok") {
    if (bId) {
      upserts.push({
        tenant_id: tenantId,
        key: "slipok_branch_id",
        value: bId,
        updated_at: new Date().toISOString(),
      });
    }
    if (apiKey) {
      upserts.push({
        tenant_id: tenantId,
        key: "slipok_api_key",
        value: apiKey,
        updated_at: new Date().toISOString(),
      });
    }
  } else if (easyToken) {
    upserts.push({
      tenant_id: tenantId,
      key: "easyslip_access_token",
      value: easyToken,
      updated_at: new Date().toISOString(),
    });
  }

  for (const row of upserts) {
    const { data: existing } = await admin
      .from("inv_integration_secrets")
      .select("key")
      .eq("tenant_id", row.tenant_id)
      .eq("key", row.key)
      .maybeSingle();

    if (existing) {
      const { error } = await admin
        .from("inv_integration_secrets")
        .update({ value: row.value, updated_at: row.updated_at })
        .eq("tenant_id", row.tenant_id)
        .eq("key", row.key);
      if (error) return { success: false, error: `บันทึกไม่สำเร็จ: ${error.message}` };
    } else {
      const { error } = await admin.from("inv_integration_secrets").insert(row);
      if (error) return { success: false, error: `บันทึกไม่สำเร็จ: ${error.message}` };
    }
  }

  await logAudit({
    action: "UPDATE",
    entity: "settings",
    entity_id: "slip_verifier",
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: { provider, updatedKeys: upserts.map((u) => u.key) },
  });

  revalidatePath("/settings");
  const status = await fetchSlipVerifierStatus();
  return { success: true, status };
}

export async function verifyPosSlipAction(
  formData: FormData
): Promise<SlipVerificationResult> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "pos");
  const tenantId = await requireTenantId(profile);

  const branchId = String(formData.get("branch_id") ?? "").trim();
  const branchErr = await assertWritableBranch(profile, branchId);
  if (branchErr) return { isValid: false, error: branchErr };

  const expectedRaw = formData.get("expected_amount");
  const expectedAmount =
    expectedRaw !== null && String(expectedRaw).trim() !== ""
      ? Number(expectedRaw)
      : null;

  const orderIdRaw = String(formData.get("order_id") ?? "").trim();
  const orderId =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(orderIdRaw)
      ? orderIdRaw
      : null;

  const qrPayload = String(formData.get("qr_payload") ?? "").trim() || null;
  const fileEntry = formData.get("file");
  const imageFile = fileEntry instanceof File && fileEntry.size > 0 ? fileEntry : null;

  if (imageFile) {
    if (imageFile.size > MAX_SLIP_BYTES) {
      return { isValid: false, error: "รูปสลิปต้องมีขนาดไม่เกิน 8 MB" };
    }
    if (imageFile.type && !ALLOWED_MIME.has(imageFile.type.toLowerCase())) {
      return { isValid: false, error: "รองรับเฉพาะไฟล์รูปภาพ JPG, PNG, WebP หรือ HEIC" };
    }
  }

  const result = await verifyTenantSlip({
    tenantId,
    branchId,
    actorId: profile.id,
    actorName: profile.display_name || profile.username,
    imageFile,
    qrPayload,
    expectedAmount,
    orderId,
  });

  await logAudit({
    action: "CREATE",
    entity: "slip_verification",
    entity_id: result.transRef || "failed",
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: {
      branch_id: branchId,
      is_valid: result.isValid,
      provider: result.provider ?? null,
      amount: result.amount ?? null,
      expected_amount: expectedAmount,
      is_duplicate: result.isDuplicate ?? false,
      amount_mismatch: result.amountMismatch ?? false,
      order_id: orderId,
    },
  });

  return result;
}
