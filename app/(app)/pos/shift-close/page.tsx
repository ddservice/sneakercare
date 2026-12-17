import { requireProfile, requireModuleView } from "@/lib/auth";
import { getSelectedBranchId } from "@/lib/branch";
import { tenantFilter } from "@/lib/tenant";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { formatMoney, moneyString, parseMoney } from "@/lib/money";
import { todayYmdBangkok } from "@/lib/order-urgency";
import { PageHeader } from "@/components/page-header";
import { PosNav } from "@/components/pos-nav";
import { NeedBranchEmpty } from "@/components/need-branch-empty";
import { ShiftCloseClient } from "./shift-close-client";
import type { CashShiftRow } from "@/app/actions/cash-shifts";

export const dynamic = "force-dynamic";

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

export default async function PosShiftClosePage({
  searchParams,
}: {
  searchParams: Promise<{ date?: string }>;
}) {
  const profile = await requireProfile();
  requireModuleView(profile, "pos");
  const branchId = await getSelectedBranchId(profile);
  const tenantId = await tenantFilter(profile);
  const canEdit = canWrite(profile.role, "pos", profile.module_permissions);

  if (!branchId) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="ปิดกะ / นับเงินสดในลิ้นชัก"
          description="กระทบยอดเงินสดในลิ้นชักจริงเทียบกับยอดรับเงินสด (CA) ในระบบประจำวัน"
        />
        <PosNav showDailyEntry={tenantId === "00000000-0000-0000-0000-000000000001"} />
        <NeedBranchEmpty
          title="เลือกสาขาก่อนบันทึกปิดกะเงินสด"
          description="กรุณาเลือกสาขาที่มุมขวาบน เพื่อดึงยอดขายเงินสดและบันทึกการนับลิ้นชักให้ตรงสาขา"
        />
      </div>
    );
  }

  const rawDate = ((await searchParams).date ?? "").trim();
  const shiftDate = YMD_RE.test(rawDate) ? rawDate : todayYmdBangkok();

  const supabase = await createClient();

  let salesQuery = supabase
    .from("sc_sales")
    .select("cash_amount, transfer_amount")
    .eq("date", shiftDate);
  let paymentsQuery = supabase
    .from("sc_payments")
    .select("amount, pay_method")
    .eq("received_date", shiftDate);
  let shiftsQuery = supabase
    .from("sc_cash_shifts")
    .select(
      "id, branch_id, shift_date, opening_float, system_cash_sales, system_transfer_sales, cash_out, expected_cash, actual_cash, variance, note, closed_by_name, created_at"
    )
    .eq("branch_id", branchId)
    .order("shift_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(30);

  if (tenantId) {
    salesQuery = salesQuery.eq("tenant_id", tenantId);
    paymentsQuery = paymentsQuery.eq("tenant_id", tenantId);
    shiftsQuery = shiftsQuery.eq("tenant_id", tenantId);
  }

  const [{ data: salesRows }, { data: paymentRows }, { data: shiftRows }] = await Promise.all([
    salesQuery,
    paymentsQuery,
    shiftsQuery,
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

  const history: CashShiftRow[] = (shiftRows ?? []).map((r) => ({
    id: r.id,
    branch_id: r.branch_id,
    shift_date: r.shift_date,
    opening_float: Number(r.opening_float ?? 0),
    system_cash_sales: Number(r.system_cash_sales ?? 0),
    system_transfer_sales: Number(r.system_transfer_sales ?? 0),
    cash_out: Number(r.cash_out ?? 0),
    expected_cash: Number(r.expected_cash ?? 0),
    actual_cash: Number(r.actual_cash ?? 0),
    variance: Number(r.variance ?? 0),
    note: r.note ?? null,
    closed_by_name: r.closed_by_name ?? null,
    created_at: r.created_at,
  }));

  return (
    <ShiftCloseClient
      branchId={branchId}
      shiftDate={shiftDate}
      systemCashSales={Number(formatMoney(cashSatang))}
      systemTransferSales={Number(formatMoney(transferSatang))}
      initialHistory={history}
      canEdit={canEdit}
      showDailyEntry={tenantId === "00000000-0000-0000-0000-000000000001"}
    />
  );
}
