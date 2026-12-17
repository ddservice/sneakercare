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
  /** @deprecated ถูกคำนวณใหม่ฝั่งเซิร์ฟเวอร์เสมอจาก sc_sales + sc_payments */
  systemCashSales?: number;
  /** @deprecated ถูกคำนวณใหม่ฝั่งเซิร์ฟเวอร์เสมอจาก sc_sales + sc_payments */
  systemTransferSales?: number;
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

  // คำนวณยอดขายสด/โอนจากฐานข้อมูลฝั่งเซิร์ฟเวอร์โดยตรง (ไม่เชื่อค่าที่เบราว์เซอร์ส่งมา)
  const serverSales = await computeShiftSystemSales(tenantId, input.shiftDate);

  // คำนวณยอดเงินสดคาดหวังและส่วนต่างด้วยจำนวนเต็มสตางค์ (ห้ามใช้ float ตรงๆ)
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
      system_cash_sales: systemCashSales,
      system_transfer_sales: systemTransferSales,
      expected_cash: expectedCash,
      actual_cash: actualCash,
      variance,
    },
  });

  // แจ้งเตือนกลุ่ม Telegram ของสาขา (ไม่ขัดขวางการปิดกะหากส่งไม่สำเร็จ)
  const { data: branchInfo } = await admin
    .from("inv_branches")
    .select("name")
    .eq("id", input.branchId)
    .maybeSingle();
  const branchLabel = escapeTelegramHtml(branchInfo?.name || "สาขา");
  const actorLabel = escapeTelegramHtml(profile.display_name || profile.username || "-");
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
    `เงินทอนตั้งต้น: ฿${fmt(openingFloat)} · จ่ายออก: ฿${fmt(cashOut)}`,
    `คาดหวังในลิ้นชัก: ฿${fmt(expectedCash)}`,
    `นับได้จริง: <b>฿${fmt(actualCash)}</b>`,
    varianceLine,
    `ผู้ปิดกะ: ${actorLabel}`,
  ];
  if (cleanNote) lines.push(`หมายเหตุ: ${escapeTelegramHtml(cleanNote)}`);
  await sendBranchTelegramMessage(tenantId, input.branchId, lines.join("\n"));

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
