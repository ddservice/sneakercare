import { requireProfile, requireModuleView } from "@/lib/auth";
import { getSelectedBranchId } from "@/lib/branch";
import { tenantFilter } from "@/lib/tenant";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { computeShiftSystemSales } from "@/lib/cash-shift-totals";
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
    shiftsQuery = shiftsQuery.eq("tenant_id", tenantId);
  }

  const [systemTotals, { data: shiftRows }] = await Promise.all([
    computeShiftSystemSales(tenantId, shiftDate),
    shiftsQuery,
  ]);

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
      systemCashSales={systemTotals.systemCashSales}
      systemTransferSales={systemTotals.systemTransferSales}
      initialHistory={history}
      canEdit={canEdit}
      showDailyEntry={tenantId === "00000000-0000-0000-0000-000000000001"}
    />
  );
}
