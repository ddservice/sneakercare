import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Json } from "@/lib/supabase/database.types";

export type SlipProvider = "slipok" | "easyslip";

export type SlipVerificationResult = {
  isValid: boolean;
  provider?: SlipProvider;
  transRef?: string;
  amount?: number;
  expectedAmount?: number;
  sendingBank?: string;
  receivingBank?: string;
  senderName?: string;
  receiverName?: string;
  receiverAccount?: string;
  transDate?: string;
  transTime?: string;
  isDuplicate?: boolean;
  amountMismatch?: boolean;
  receiverWarning?: string;
  error?: string;
};

type ParsedSlip = {
  transRef: string;
  amount: number;
  sendingBank?: string;
  receivingBank?: string;
  senderName?: string;
  receiverName?: string;
  receiverAccount?: string;
  receiverProxy?: string;
  transDate?: string;
  transTime?: string;
  rawSummary: Record<string, unknown>;
};

function digitsOnly(v: string | null | undefined): string {
  return String(v ?? "").replace(/\D/g, "");
}

/**
 * ตรวจว่าปลายทางในสลิป (เลขบัญชีหรือ PromptPay ที่มักถูกมาสก์ เช่น xxx-x-x3541-x)
 * สอดคล้องกับเลขบัญชีธนาคารหรือ PromptPay ของร้านที่ตั้งค่าไว้หรือไม่
 */
export function evaluateReceiverMatch(
  slipAccount: string | null | undefined,
  slipProxy: string | null | undefined,
  shopBankAccount: string | null | undefined,
  shopPromptPay: string | null | undefined
): { matched: boolean; warning?: string } {
  const shopTargets = [digitsOnly(shopBankAccount), digitsOnly(shopPromptPay)].filter(
    (s) => s.length >= 4
  );
  if (shopTargets.length === 0) return { matched: true };

  const slipCandidates = [digitsOnly(slipAccount), digitsOnly(slipProxy)].filter(
    (s) => s.length >= 4
  );
  if (slipCandidates.length === 0) return { matched: true };

  for (const cand of slipCandidates) {
    const last4 = cand.slice(-4);
    for (const target of shopTargets) {
      if (target === cand || target.endsWith(cand) || target.includes(last4)) {
        return { matched: true };
      }
    }
  }
  return {
    matched: false,
    warning: "เลขบัญชีผู้รับบนสลิปไม่ตรงกับเลขบัญชี/PromptPay ที่ตั้งค่าไว้ในระบบ กรุณาตรวจชื่อผู้รับอีกครั้ง",
  };
}

async function readSlipSecrets(tenantId: string): Promise<{
  provider: SlipProvider | null;
  slipokBranchId: string;
  slipokApiKey: string;
  easyslipToken: string;
}> {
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
  for (const row of data ?? []) {
    map[String(row.key)] = String(row.value ?? "").trim();
  }

  const rawProv = map.slip_provider;
  const provider: SlipProvider | null =
    rawProv === "slipok" || rawProv === "easyslip"
      ? rawProv
      : map.slipok_branch_id && map.slipok_api_key
        ? "slipok"
        : map.easyslip_access_token
          ? "easyslip"
          : null;

  return {
    provider,
    slipokBranchId: map.slipok_branch_id ?? "",
    slipokApiKey: map.slipok_api_key ?? "",
    easyslipToken: map.easyslip_access_token ?? "",
  };
}

async function callSlipOk(
  branchId: string,
  apiKey: string,
  input: { imageFile?: File | null; qrPayload?: string | null; expectedAmount?: number }
): Promise<{ ok: true; slip: ParsedSlip } | { ok: false; error: string }> {
  const url = `https://api.slipok.com/api/line/apikey/${encodeURIComponent(branchId)}`;
  let res: Response;
  if (input.imageFile) {
    const fd = new FormData();
    fd.append("files", input.imageFile, input.imageFile.name || "slip.jpg");
    fd.append("log", "true");
    if (input.expectedAmount && input.expectedAmount > 0) {
      fd.append("amount", String(input.expectedAmount));
    }
    res = await fetch(url, {
      method: "POST",
      headers: { "x-authorization": apiKey },
      body: fd,
      signal: AbortSignal.timeout(12000),
    });
  } else {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-authorization": apiKey,
      },
      body: JSON.stringify({
        data: String(input.qrPayload ?? "").trim(),
        log: true,
        ...(input.expectedAmount && input.expectedAmount > 0
          ? { amount: input.expectedAmount }
          : {}),
      }),
      signal: AbortSignal.timeout(12000),
    });
  }

  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  const data = (json?.data ?? null) as Record<string, unknown> | null;

  if (!res.ok || !json?.success || !data) {
    const msg =
      typeof json?.message === "string" && json.message
        ? json.message
        : `SlipOK ปฏิเสธสลิปนี้ (HTTP ${res.status})`;
    return { ok: false, error: msg };
  }

  const transRef = String(data.transRef ?? "").trim();
  const amount = Number(data.amount ?? 0);
  if (!transRef || !Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "ไม่สามารถอ่านรหัสอ้างอิงหรือยอดเงินจากสลิปได้" };
  }

  const sender = (data.sender ?? {}) as Record<string, unknown>;
  const receiver = (data.receiver ?? {}) as Record<string, unknown>;
  const receiverAcc = (receiver.account ?? {}) as Record<string, unknown>;
  const receiverProxy = (receiver.proxy ?? {}) as Record<string, unknown>;

  return {
    ok: true,
    slip: {
      transRef,
      amount: Math.round(amount * 100) / 100,
      sendingBank: String(data.sendingBank ?? "").trim() || undefined,
      receivingBank: String(data.receivingBank ?? "").trim() || undefined,
      senderName: String(sender.displayName ?? sender.name ?? "").trim() || undefined,
      receiverName: String(receiver.displayName ?? receiver.name ?? "").trim() || undefined,
      receiverAccount: String(receiverAcc.value ?? "").trim() || undefined,
      receiverProxy: String(receiverProxy.value ?? "").trim() || undefined,
      transDate: String(data.transDate ?? "").trim() || undefined,
      transTime: String(data.transTime ?? "").trim() || undefined,
      rawSummary: {
        provider: "slipok",
        transRef,
        amount,
        sendingBank: data.sendingBank ?? null,
        receivingBank: data.receivingBank ?? null,
        transDate: data.transDate ?? null,
        transTime: data.transTime ?? null,
      },
    },
  };
}

async function callEasySlip(
  token: string,
  input: { imageFile?: File | null; qrPayload?: string | null }
): Promise<{ ok: true; slip: ParsedSlip } | { ok: false; error: string }> {
  const url = "https://developer.easyslip.com/api/v1/verify";
  let res: Response;
  if (input.imageFile) {
    const fd = new FormData();
    fd.append("file", input.imageFile, input.imageFile.name || "slip.jpg");
    res = await fetch(url, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: fd,
      signal: AbortSignal.timeout(12000),
    });
  } else {
    res = await fetch(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify({ payload: String(input.qrPayload ?? "").trim() }),
      signal: AbortSignal.timeout(12000),
    });
  }

  const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  const data = (json?.data ?? null) as Record<string, unknown> | null;

  if (!res.ok || Number(json?.status) !== 200 || !data) {
    const msg =
      typeof json?.message === "string" && json.message
        ? json.message
        : `EasySlip ปฏิเสธสลิปนี้ (HTTP ${res.status})`;
    return { ok: false, error: msg };
  }

  const transRef = String(data.transRef ?? "").trim();
  const amountObj = (data.amount ?? {}) as Record<string, unknown>;
  const amount = Number(amountObj.amount ?? data.amount ?? 0);
  if (!transRef || !Number.isFinite(amount) || amount <= 0) {
    return { ok: false, error: "ไม่สามารถอ่านรหัสอ้างอิงหรือยอดเงินจากสลิปได้" };
  }

  const sender = (data.sender ?? {}) as Record<string, unknown>;
  const senderAcc = (sender.account ?? {}) as Record<string, unknown>;
  const senderNameObj = (senderAcc.name ?? {}) as Record<string, unknown>;
  const senderBank = (sender.bank ?? {}) as Record<string, unknown>;

  const receiver = (data.receiver ?? {}) as Record<string, unknown>;
  const receiverAcc = (receiver.account ?? {}) as Record<string, unknown>;
  const receiverNameObj = (receiverAcc.name ?? {}) as Record<string, unknown>;
  const receiverBankObj = (receiverAcc.bank ?? {}) as Record<string, unknown>;
  const receiverProxyObj = (receiverAcc.proxy ?? {}) as Record<string, unknown>;
  const recBank = (receiver.bank ?? {}) as Record<string, unknown>;

  return {
    ok: true,
    slip: {
      transRef,
      amount: Math.round(amount * 100) / 100,
      sendingBank: String(senderBank.short ?? senderBank.name ?? "").trim() || undefined,
      receivingBank: String(recBank.short ?? recBank.name ?? "").trim() || undefined,
      senderName: String(senderNameObj.th ?? senderNameObj.en ?? "").trim() || undefined,
      receiverName: String(receiverNameObj.th ?? receiverNameObj.en ?? "").trim() || undefined,
      receiverAccount: String(receiverBankObj.account ?? "").trim() || undefined,
      receiverProxy: String(receiverProxyObj.account ?? "").trim() || undefined,
      transDate: String(data.date ?? "").trim() || undefined,
      rawSummary: {
        provider: "easyslip",
        transRef,
        amount,
        date: data.date ?? null,
      },
    },
  };
}

export async function verifyTenantSlip(params: {
  tenantId: string;
  branchId: string;
  actorId: string;
  actorName: string;
  imageFile?: File | null;
  qrPayload?: string | null;
  expectedAmount?: number | null;
  orderId?: string | null;
}): Promise<SlipVerificationResult> {
  if (!params.imageFile && !String(params.qrPayload ?? "").trim()) {
    return { isValid: false, error: "กรุณาอัปโหลดรูปสลิปหรือสแกน QR สลิปก่อนตรวจสอบ" };
  }

  const secrets = await readSlipSecrets(params.tenantId);
  if (!secrets.provider) {
    return {
      isValid: false,
      error:
        "ยังไม่ได้ตั้งค่าคีย์ตรวจสลิป (SlipOK หรือ EasySlip) — กรุณาไปที่หน้า «ตั้งค่า» เพื่อใส่ API Key ก่อนใช้งาน",
    };
  }
  if (secrets.provider === "slipok" && (!secrets.slipokBranchId || !secrets.slipokApiKey)) {
    return {
      isValid: false,
      error: "ตั้งค่า SlipOK ไม่ครบ (ต้องมีทั้ง Branch ID และ API Key ในหน้าตั้งค่า)",
    };
  }
  if (secrets.provider === "easyslip" && !secrets.easyslipToken) {
    return {
      isValid: false,
      error: "ยังไม่ได้ใส่ Access Token ของ EasySlip ในหน้าตั้งค่า",
    };
  }

  let providerRes: { ok: true; slip: ParsedSlip } | { ok: false; error: string };
  try {
    providerRes =
      secrets.provider === "slipok"
        ? await callSlipOk(secrets.slipokBranchId, secrets.slipokApiKey, {
            imageFile: params.imageFile,
            qrPayload: params.qrPayload,
            expectedAmount: params.expectedAmount ?? undefined,
          })
        : await callEasySlip(secrets.easyslipToken, {
            imageFile: params.imageFile,
            qrPayload: params.qrPayload,
          });
  } catch (err) {
    return {
      isValid: false,
      provider: secrets.provider,
      error: `เชื่อมต่อระบบตรวจสลิปไม่สำเร็จ: ${err instanceof Error ? err.message : "timeout"}`,
    };
  }

  if (!providerRes.ok) {
    return { isValid: false, provider: secrets.provider, error: providerRes.error };
  }

  const slip = providerRes.slip;
  const admin = createAdminClient();

  // 1) กันสลิปซ้ำ / วนใช้ (Hard Anti-Replay Check)
  const { data: existing } = await admin
    .from("sc_verified_slips")
    .select("id, created_at, amount, verified_by_name")
    .eq("tenant_id", params.tenantId)
    .eq("trans_ref", slip.transRef)
    .maybeSingle();

  if (existing) {
    return {
      isValid: false,
      provider: secrets.provider,
      isDuplicate: true,
      transRef: slip.transRef,
      amount: slip.amount,
      error: `⚠️ สลิปนี้ถูกใช้ไปแล้ว (Ref: ${slip.transRef} ยอด ฿${Number(existing.amount).toLocaleString("th-TH", { minimumFractionDigits: 2 })} ตรวจโดย ${existing.verified_by_name || "ระบบ"})`,
    };
  }

  // 2) เช็กยอดเงินตรงกับยอดที่ต้องชำระ
  const expected =
    params.expectedAmount && Number.isFinite(params.expectedAmount) && params.expectedAmount > 0
      ? Math.round(params.expectedAmount * 100) / 100
      : null;

  if (expected !== null && Math.abs(slip.amount - expected) > 0.01) {
    return {
      isValid: false,
      provider: secrets.provider,
      amountMismatch: true,
      transRef: slip.transRef,
      amount: slip.amount,
      expectedAmount: expected,
      senderName: slip.senderName,
      receiverName: slip.receiverName,
      error: `⚠️ ยอดเงินบนสลิปไม่ตรง! สลิปโอน ฿${slip.amount.toLocaleString("th-TH", { minimumFractionDigits: 2 })} แต่ยอดที่ต้องรับคือ ฿${expected.toLocaleString("th-TH", { minimumFractionDigits: 2 })}`,
    };
  }

  // 3) เช็กบัญชีปลายทางกับตั้งค่าร้าน
  const { data: settings } = await admin
    .from("sc_settings")
    .select("key, value")
    .eq("tenant_id", params.tenantId)
    .in("key", ["bank_account_no", "promptpay_id"]);

  const sMap: Record<string, string> = {};
  for (const r of settings ?? []) sMap[String(r.key)] = String(r.value ?? "");
  const recCheck = evaluateReceiverMatch(
    slip.receiverAccount,
    slip.receiverProxy,
    sMap.bank_account_no,
    sMap.promptpay_id
  );

  // 4) บันทึกลง sc_verified_slips เพื่อล็อกกันนำสลิปเดิมมาวนใช้ซ้ำ
  const { error: insErr } = await admin.from("sc_verified_slips").insert({
    tenant_id: params.tenantId,
    branch_id: params.branchId,
    provider: secrets.provider,
    trans_ref: slip.transRef,
    amount: slip.amount,
    expected_amount: expected,
    sending_bank: slip.sendingBank ?? null,
    receiving_bank: slip.receivingBank ?? null,
    sender_name: slip.senderName ?? null,
    receiver_name: slip.receiverName ?? null,
    receiver_account: slip.receiverAccount || slip.receiverProxy || null,
    trans_date: slip.transDate ?? null,
    trans_time: slip.transTime ?? null,
    order_id: params.orderId || null,
    verified_by: params.actorId,
    verified_by_name: params.actorName,
    raw_summary: slip.rawSummary as Json,
  });

  if (insErr) {
    if (insErr.code === "23505") {
      return {
        isValid: false,
        provider: secrets.provider,
        isDuplicate: true,
        transRef: slip.transRef,
        amount: slip.amount,
        error: `⚠️ สลิปนี้เพิ่งถูกใช้ไปแล้ว (Ref: ${slip.transRef})`,
      };
    }
    return {
      isValid: false,
      provider: secrets.provider,
      error: `บันทึกประวัติตรวจสลิปไม่สำเร็จ: ${insErr.message}`,
    };
  }

  return {
    isValid: true,
    provider: secrets.provider,
    transRef: slip.transRef,
    amount: slip.amount,
    expectedAmount: expected ?? undefined,
    sendingBank: slip.sendingBank,
    receivingBank: slip.receivingBank,
    senderName: slip.senderName,
    receiverName: slip.receiverName,
    receiverAccount: slip.receiverAccount || slip.receiverProxy,
    transDate: slip.transDate,
    transTime: slip.transTime,
    receiverWarning: recCheck.matched ? undefined : recCheck.warning,
  };
}

/** Legacy wrapper kept for smartacc-expenses.ts backwards compatibility. */
export async function verifyBankSlip(
  _qrPayload: string,
  _targetDocumentId?: string
): Promise<SlipVerificationResult> {
  return {
    isValid: false,
    error:
      "กรุณาใช้ปุ่มตรวจสลิปหน้า POS หรือตั้งค่า SlipOK / EasySlip ในหน้าตั้งค่าก่อนใช้งาน",
  };
}
