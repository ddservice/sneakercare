"use server";

import { revalidatePath } from "next/cache";
import { requireProfile, requireModuleWrite } from "@/lib/auth";
import { assertWritableBranch } from "@/lib/branch";
import { requireTenantId } from "@/lib/tenant";
import { createAdminClient } from "@/lib/supabase/admin";
import { computeShiftSystemSales } from "@/lib/cash-shift-totals";
import { escapeTelegramHtml, sendBranchTelegramMessage } from "@/lib/telegram-notify";
import { logAudit } from "@/lib/audit";
import { formatMoney, moneyString, parseMoney } from "@/lib/money";
import { storeSlipFile } from "@/lib/slip-upload";
import { isAllowedOwnSlipUrl } from "@/lib/private-assets";
import { resolveVerifiedCashierName } from "@/lib/cashier-cookie";
import { invalidateNotificationsCache } from "@/lib/notifications";
import { financeRpc } from "@/lib/finance-rpc";
import { errorMessage } from "@/lib/errors";
import { randomUUID } from "node:crypto";

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type CashShiftRow = {
  id: string;
  branch_id: string;
  shift_date: string;
  opening_float: number;
  system_cash_sales: number;
  system_transfer_sales: number;
  cash_out: number;
  expected_cash: number;
  actual_cash: number;
  variance: number;
  note: string | null;
  closed_by_name: string | null;
  created_at: string;
};

export type PettyCashOutRow = {
  id: string;
  branch_id: string;
  shift_id: string | null;
  out_date: string;
  category_key: string;
  title: string;
  amount: number;
  slip_url: string | null;
  expense_entry_id: number | null;
  opex_id: number | null;
  created_by_name: string;
  created_at: string;
};

export async function uploadPettyCashSlip(
  formData: FormData
): Promise<{ success: true; url: string } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "pos");
  const tenantId = await requireTenantId(profile);
  return storeSlipFile(tenantId, "petty-cash", formData.get("file"));
}

export async function createPettyCashOut(input: {
  branchId: string;
  outDate: string;
  categoryKey: string;
  title: string;
  amount: number;
  slipUrl?: string | null;
  syncToExpenses?: boolean;
  cashierName?: string | null;
}): Promise<{ success: true; row: PettyCashOutRow } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "pos");
  const branchErr = await assertWritableBranch(profile, input.branchId);
  if (branchErr) return { success: false, error: branchErr };

  const outDate = String(input.outDate ?? "").trim();
  if (!YMD_RE.test(outDate)) return { success: false, error: "วันที่จ่ายเงินสดไม่ถูกต้อง" };
  const categoryKey = String(input.categoryKey ?? "").trim().slice(0, 80) || "admin_general";
  const title = String(input.title ?? "").trim().slice(0, 300);
  if (!title) return { success: false, error: "กรุณาระบุรายละเอียดการจ่ายเงินสด" };
  const amount = Math.round(Number(input.amount) * 100) / 100;
  if (!Number.isFinite(amount) || amount <= 0 || amount >= 10_000_000) {
    return { success: false, error: "จำนวนเงินต้องมากกว่า 0 และน้อยกว่า 10,000,000 บาท" };
  }
  const slipRaw = String(input.slipUrl ?? "").trim();
  if (slipRaw && !isAllowedOwnSlipUrl(slipRaw)) {
    return { success: false, error: "ลิงก์รูปบิล/สลิปไม่ถูกต้อง (ต้องเป็นไฟล์ที่อัปโหลดในระบบเท่านั้น)" };
  }

  const tenantId = await requireTenantId(profile);
  const admin = createAdminClient();
  const actorName = await resolveVerifiedCashierName(profile);

  let expenseEntryId: number | null = null;
  let opexId: number | null = null;
  if (input.syncToExpenses !== false) {
    try {
      const expRes = await financeRpc("rrs_create_expense", {
        p_actor: profile.id,
        p_tenant: tenantId,
        p_request: randomUUID(),
        p_data: {
          date: outDate,
          title: `[เงินสดหน้าร้าน] ${title}`,
          category_key: categoryKey,
          amount,
          pay_method: "เงินสดหน้าร้าน",
          withhold: false,
          vat_rate: 0,
          wht_rate: 0,
          payee_id: "",
          payee_kind: "person",
          payee_name: "",
          payee_tax_id: "",
          payee_address: "",
        },
      });
      const rawEntry = Number(expRes?.entry_id);
      const rawOpex = Number(expRes?.id);
      if (Number.isFinite(rawOpex) && rawOpex > 0) opexId = rawOpex;
      if (Number.isFinite(rawEntry) && rawEntry > 0) {
        expenseEntryId = rawEntry;
        if (slipRaw) {
          await admin
            .from("sc_expense_entries")
            .update({ receipt_url: slipRaw })
            .eq("id", expenseEntryId)
            .eq("tenant_id", tenantId);
        }
      }
    } catch (err) {
      return {
        success: false,
        error: errorMessage(err, "ไม่สามารถเชื่อมบันทึกลงหน้ารายจ่ายได้ (ตรวจสถานะปิดงวด)"),
      };
    }
  }

  const { data, error } = await admin
    .from("sc_cash_shift_outs")
    .insert({
      tenant_id: tenantId,
      branch_id: input.branchId,
      out_date: outDate,
      category_key: categoryKey,
      title,
      amount,
      slip_url: slipRaw || null,
      expense_entry_id: expenseEntryId,
      opex_id: opexId,
      created_by: profile.id,
      created_by_name: actorName,
    })
    .select(
      "id, branch_id, shift_id, out_date, category_key, title, amount, slip_url, expense_entry_id, opex_id, created_by_name, created_at"
    )
    .single();

  if (error || !data) {
    return { success: false, error: "บันทึกรายการจ่ายเงินสดไม่สำเร็จ กรุณาลองใหม่" };
  }

  await logAudit({
    action: "CREATE",
    entity: "petty_cash_out",
    entity_id: data.id,
    actor_id: profile.id,
    actor_name: actorName,
    tenant_id: tenantId,
    detail: { branch_id: input.branchId, out_date: outDate, title, amount, expense_entry_id: expenseEntryId, opex_id: opexId },
  });

  revalidatePath("/pos/shift-close");
  revalidatePath("/expenses");
  revalidatePath("/expenses/monthly-sheet");
  revalidatePath("/dashboard");

  return {
    success: true,
    row: {
      id: data.id,
      branch_id: data.branch_id,
      shift_id: data.shift_id ?? null,
      out_date: data.out_date,
      category_key: data.category_key,
      title: data.title,
      amount: Number(data.amount ?? 0),
      slip_url: data.slip_url ?? null,
      expense_entry_id: data.expense_entry_id ?? null,
      opex_id: data.opex_id ?? null,
      created_by_name: data.created_by_name ?? "",
      created_at: data.created_at,
    },
  };
}

export async function deletePettyCashOut(
  id: string,
  branchId: string
): Promise<{ success: true } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "pos");
  if (!UUID_RE.test(id)) return { success: false, error: "รหัสรายการไม่ถูกต้อง" };
  const branchErr = await assertWritableBranch(profile, branchId);
  if (branchErr) return { success: false, error: branchErr };

  const tenantId = await requireTenantId(profile);
  const admin = createAdminClient();
  const { data: existing } = await admin
    .from("sc_cash_shift_outs")
    .select("id, title, amount, expense_entry_id, opex_id")
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .eq("branch_id", branchId)
    .maybeSingle();

  if (!existing) return { success: false, error: "ไม่พบรายการจ่ายเงินสดที่ต้องการลบ" };

  if (existing.opex_id) {
    try {
      await financeRpc("rrs_delete_expense", {
        p_actor: profile.id,
        p_tenant: tenantId,
        p_request: randomUUID(),
        p_data: { id: existing.opex_id },
      });
    } catch {
      return { success: false, error: "ไม่สามารถลบรายจ่ายที่เชื่อมอยู่ได้ (อาจปิดงวดแล้ว)" };
    }
  }

  const { error } = await admin
    .from("sc_cash_shift_outs")
    .delete()
    .eq("id", id)
    .eq("tenant_id", tenantId)
    .eq("branch_id", branchId);

  if (error) return { success: false, error: "ลบรายการไม่สำเร็จ" };

  await logAudit({
    action: "DELETE",
    entity: "petty_cash_out",
    entity_id: id,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: existing,
  });

  revalidatePath("/pos/shift-close");
  revalidatePath("/expenses");
  revalidatePath("/expenses/monthly-sheet");
  revalidatePath("/dashboard");
  return { success: true };
}

export async function createCashShiftClose(input: {
  branchId: string;
  shiftDate: string;
  openingFloat: number;
  /** @deprecated ถูกคำนวณใหม่ฝั่งเซิร์ฟเวอร์เสมอจาก sc_sales + sc_payments */
  systemCashSales?: number;
  /** @deprecated ถูกคำนวณใหม่ฝั่งเซิร์ฟเวอร์เสมอจาก sc_sales + sc_payments */
  systemTransferSales?: number;
  cashOut: number;
  actualCash: number;
  note?: string;
  cashierName?: string | null;
}): Promise<{ success: true; shift: CashShiftRow } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "pos");
  const branchErr = await assertWritableBranch(profile, input.branchId);
  if (branchErr) return { success: false, error: branchErr };

  if (!YMD_RE.test(input.shiftDate)) {
    return { success: false, error: "วันที่ปิดกะไม่ถูกต้อง" };
  }

  for (const [label, val] of [
    ["เงินทอนตั้งต้น", input.openingFloat],
    ["เงินสดจ่ายออก", input.cashOut],
    ["เงินสดที่นับได้จริง", input.actualCash],
  ] as const) {
    if (!Number.isFinite(val) || val < 0) {
      return { success: false, error: `${label}ต้องไม่ติดลบ` };
    }
  }

  const tenantId = await requireTenantId(profile);
  const serverSales = await computeShiftSystemSales(tenantId, input.shiftDate);

  const openingSatang = parseMoney(moneyString(input.openingFloat));
  const sysCashSatang = serverSales.cashSatang;
  const sysTransferSatang = serverSales.transferSatang;
  const cashOutSatang = parseMoney(moneyString(input.cashOut));
  const actualSatang = parseMoney(moneyString(input.actualCash));

  const expectedSatang = openingSatang + sysCashSatang - cashOutSatang;
  const varianceSatang = actualSatang - expectedSatang;

  const expectedCash = Number(formatMoney(expectedSatang));
  const variance = Number(formatMoney(varianceSatang));
  const openingFloat = Number(formatMoney(openingSatang));
  const systemCashSales = Number(formatMoney(sysCashSatang));
  const systemTransferSales = Number(formatMoney(sysTransferSatang));
  const cashOut = Number(formatMoney(cashOutSatang));
  const actualCash = Number(formatMoney(actualSatang));
  const cleanNote = (input.note ?? "").trim().slice(0, 400) || null;
  const closedByName = await resolveVerifiedCashierName(profile);

  const admin = createAdminClient();
  const { data, error } = await admin
    .from("sc_cash_shifts")
    .insert({
      tenant_id: tenantId,
      branch_id: input.branchId,
      shift_date: input.shiftDate,
      opening_float: openingFloat,
      system_cash_sales: systemCashSales,
      system_transfer_sales: systemTransferSales,
      cash_out: cashOut,
      expected_cash: expectedCash,
      actual_cash: actualCash,
      variance,
      note: cleanNote,
      closed_by: profile.id,
      closed_by_name: closedByName,
    })
    .select(
      "id, branch_id, shift_date, opening_float, system_cash_sales, system_transfer_sales, cash_out, expected_cash, actual_cash, variance, note, closed_by_name, created_at"
    )
    .single();

  if (error || !data) {
    return { success: false, error: "บันทึกสรุปปิดกะไม่สำเร็จ กรุณาลองใหม่" };
  }

  // ผูกรายการจ่ายเงินสดย่อยของวันนี้เข้ากับกะที่เพิ่งปิด
  await admin
    .from("sc_cash_shift_outs")
    .update({ shift_id: data.id })
    .eq("tenant_id", tenantId)
    .eq("branch_id", input.branchId)
    .eq("out_date", input.shiftDate)
    .is("shift_id", null);

  await logAudit({
    action: "CREATE",
    entity: "cash_shift",
    entity_id: data.id,
    actor_id: profile.id,
    actor_name: closedByName,
    tenant_id: tenantId,
    detail: {
      branch_id: input.branchId,
      shift_date: input.shiftDate,
      system_cash_sales: systemCashSales,
      system_transfer_sales: systemTransferSales,
      expected_cash: expectedCash,
      actual_cash: actualCash,
      variance,
    },
  });

  const { data: branchInfo } = await admin
    .from("inv_branches")
    .select("name")
    .eq("id", input.branchId)
    .maybeSingle();
  const branchLabel = escapeTelegramHtml(branchInfo?.name || "สาขา");
  const actorLabel = escapeTelegramHtml(closedByName || "-");
  const fmt = (n: number) => n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const statusIcon = varianceSatang === BigInt(0) ? "✅ ตรงยอด" : varianceSatang < BigInt(0) ? "⚠️ เงินสดขาด" : "ℹ️ เงินสดเกิน";
  const varianceLine =
    varianceSatang === BigInt(0)
      ? "ส่วนต่าง: <b>฿0.00</b>"
      : `ส่วนต่าง: <b>${variance > 0 ? "+" : ""}฿${fmt(variance)}</b>`;
  const lines = [
    `<b>${statusIcon} · สรุปปิดกะประจำวัน</b>`,
    `สาขา: <b>${branchLabel}</b>`,
    `วันที่: ${escapeTelegramHtml(input.shiftDate)}`,
    `ยอดขายเงินสด (ระบบ): ฿${fmt(systemCashSales)}`,
    `ยอดขายโอนเงิน (ระบบ): ฿${fmt(systemTransferSales)}`,
    `เงินสดจ่ายออกระหว่างวัน: ฿${fmt(cashOut)}`,
    `เงินสดคาดหวังในลิ้นชัก: ฿${fmt(expectedCash)}`,
    `เงินสดนับได้จริง: ฿${fmt(actualCash)}`,
    varianceLine,
    `ปิดกะโดย: ${actorLabel}`,
  ];
  if (cleanNote) lines.push(`หมายเหตุ: ${escapeTelegramHtml(cleanNote)}`);

  void sendBranchTelegramMessage(tenantId, input.branchId, lines.join("\n"));

  invalidateNotificationsCache();
  revalidatePath("/pos/shift-close");
  return {
    success: true,
    shift: {
      id: data.id,
      branch_id: data.branch_id,
      shift_date: data.shift_date,
      opening_float: Number(data.opening_float ?? 0),
      system_cash_sales: Number(data.system_cash_sales ?? 0),
      system_transfer_sales: Number(data.system_transfer_sales ?? 0),
      cash_out: Number(data.cash_out ?? 0),
      expected_cash: Number(data.expected_cash ?? 0),
      actual_cash: Number(data.actual_cash ?? 0),
      variance: Number(data.variance ?? 0),
      note: data.note ?? null,
      closed_by_name: data.closed_by_name ?? null,
      created_at: data.created_at,
    },
  };
}
