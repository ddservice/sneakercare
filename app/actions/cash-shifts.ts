"use server";

import { revalidatePath } from "next/cache";
import { requireProfile, requireModuleWrite } from "@/lib/auth";
import { assertWritableBranch } from "@/lib/branch";
import { requireTenantId } from "@/lib/tenant";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";
import { formatMoney, moneyString, parseMoney } from "@/lib/money";

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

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

export async function createCashShiftClose(input: {
  branchId: string;
  shiftDate: string;
  openingFloat: number;
  systemCashSales: number;
  systemTransferSales: number;
  cashOut: number;
  actualCash: number;
  note?: string;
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

  // คำนวณยอดเงินสดคาดหวังและส่วนต่างด้วยจำนวนเต็มสตางค์ (ห้ามใช้ float ตรงๆ)
  const openingSatang = parseMoney(moneyString(input.openingFloat));
  const sysCashSatang = parseMoney(moneyString(input.systemCashSales));
  const sysTransferSatang = parseMoney(moneyString(input.systemTransferSales));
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
      closed_by_name: profile.display_name || profile.username,
    })
    .select(
      "id, branch_id, shift_date, opening_float, system_cash_sales, system_transfer_sales, cash_out, expected_cash, actual_cash, variance, note, closed_by_name, created_at"
    )
    .single();

  if (error || !data) {
    return { success: false, error: "บันทึกสรุปปิดกะไม่สำเร็จ กรุณาลองใหม่" };
  }

  await logAudit({
    action: "CREATE",
    entity: "cash_shift",
    entity_id: data.id,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: {
      branch_id: input.branchId,
      shift_date: input.shiftDate,
      expected_cash: expectedCash,
      actual_cash: actualCash,
      variance,
    },
  });

  revalidatePath("/pos/shift-close");
  return {
    success: true,
    shift: {
      id: data.id,
      branch_id: data.branch_id,
      shift_date: data.shift_date,
      opening_float: Number(data.opening_float),
      system_cash_sales: Number(data.system_cash_sales),
      system_transfer_sales: Number(data.system_transfer_sales),
      cash_out: Number(data.cash_out),
      expected_cash: Number(data.expected_cash),
      actual_cash: Number(data.actual_cash),
      variance: Number(data.variance),
      note: data.note,
      closed_by_name: data.closed_by_name,
      created_at: data.created_at,
    },
  };
}
