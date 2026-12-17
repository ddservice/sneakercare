import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";
import { formatMoney, moneyString, parseMoney } from "@/lib/money";

export type ShiftSystemSales = {
  cashSatang: bigint;
  transferSatang: bigint;
  systemCashSales: number;
  systemTransferSales: number;
};

/**
 * คำนวณยอดรับเงินสด (CA) และเงินโอน (TR) ประจำวันจากฐานข้อมูลฝั่งเซิร์ฟเวอร์โดยตรง
 * ใช้ร่วมกันทั้งหน้าแสดงผล `/pos/shift-close` และ action `createCashShiftClose`
 * เพื่อไม่ให้ฝั่งเบราว์เซอร์ส่งตัวเลขยอดขายระบบปลอมเข้ามาบันทึกได้
 */
export async function computeShiftSystemSales(
  tenantId: string | null,
  shiftDate: string
): Promise<ShiftSystemSales> {
  const admin = createAdminClient();

  let salesQuery = admin
    .from("sc_sales")
    .select("cash_amount, transfer_amount")
    .eq("date", shiftDate);
  let paymentsQuery = admin
    .from("sc_payments")
    .select("amount, pay_method")
    .eq("received_date", shiftDate);

  if (tenantId) {
    salesQuery = salesQuery.eq("tenant_id", tenantId);
    paymentsQuery = paymentsQuery.eq("tenant_id", tenantId);
  }

  const [{ data: salesRows }, { data: paymentRows }] = await Promise.all([
    salesQuery,
    paymentsQuery,
  ]);

  let cashSatang = BigInt(0);
  let transferSatang = BigInt(0);

  for (const s of salesRows ?? []) {
    cashSatang += parseMoney(moneyString(Number(s.cash_amount ?? 0)));
    transferSatang += parseMoney(moneyString(Number(s.transfer_amount ?? 0)));
  }
  for (const p of paymentRows ?? []) {
    const amt = parseMoney(moneyString(Number(p.amount ?? 0)));
    if (p.pay_method === "เงินสด") cashSatang += amt;
    else transferSatang += amt;
  }

  return {
    cashSatang,
    transferSatang,
    systemCashSales: Number(formatMoney(cashSatang)),
    systemTransferSales: Number(formatMoney(transferSatang)),
  };
}
