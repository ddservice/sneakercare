import { redirect } from "next/navigation";
import { requireModuleView, requireProfile } from "@/lib/auth";
import { getSelectedBranchId } from "@/lib/branch";
import { tenantFilter } from "@/lib/tenant";
import { canSeeCost, canWrite, firstAllowedHref } from "@/lib/permissions";
import { createAdminClient } from "@/lib/supabase/admin";
import { num, withId } from "@/lib/db-rows";
import { InventoryShell } from "@/components/inventory-shell";
import { NeedBranchEmpty } from "@/components/need-branch-empty";
import {
  CAPITAL_CATEGORIES,
  type CapitalCategory,
  type CapitalMovementRow,
} from "@/lib/capital-ledger";
import { LedgerClient } from "./ledger-client";

export const dynamic = "force-dynamic";

export default async function InventoryCapitalLedgerPage() {
  const profile = await requireProfile();
  requireModuleView(profile, "inventory");

  // หน้าสมุดเงินทุนแสดงเฉพาะผู้ที่มีสิทธิ์เห็นต้นทุน (admin และ super_admin)
  if (!canSeeCost(profile.role)) {
    redirect(firstAllowedHref(profile.role, profile.module_permissions));
  }

  const branchId = await getSelectedBranchId(profile);
  const tenantId = await tenantFilter(profile);
  const canEdit = canWrite(profile.role, "inventory", profile.module_permissions);

  if (!branchId || !tenantId) {
    return (
      <InventoryShell
        title="เงินทุน / โอนเข้า-ออกบัญชีบริษัท"
        description="บันทึกรายการโอนเงินทุนเข้าบริษัท การโอนออกจ่ายบิล/เบิกคืนหุ้นส่วน พร้อมยอดคงเหลือและสลิปโอนเงิน"
        role={profile.role}
        permissions={profile.module_permissions}
      >
        <NeedBranchEmpty
          title="เลือกสาขาก่อนเปิดสมุดเงินทุน"
          description="กรุณาเลือกสาขาที่มุมขวาบน เพื่อดูรายการโอนเข้า-ออกบัญชีบริษัทและยอดสำรองจ่ายของสาขานั้น"
        />
      </InventoryShell>
    );
  }

  const admin = createAdminClient();
  const [branchRes, movementsRes, itemsRes, stockRes, settingsRes] = await Promise.all([
    admin.from("branches").select("id, name").eq("id", branchId).maybeSingle(),
    admin
      .from("inv_capital_movements")
      .select("*")
      .eq("tenant_id", tenantId)
      .eq("branch_id", branchId)
      .order("movement_date", { ascending: false })
      .order("created_at", { ascending: false }),
    admin
      .from("items")
      .select("id, paid_by, is_active")
      .eq("tenant_id", tenantId)
      .eq("is_active", true),
    admin
      .from("item_stock")
      .select("item_id, current_qty, avg_unit_cost")
      .eq("branch_id", branchId),
    admin
      .from("sc_settings")
      .select("key, value")
      .eq("tenant_id", tenantId)
      .in("key", ["bank_name", "bank_branch", "bank_account_no", "bank_account_name"]),
  ]);

  const stockByItem = new Map(
    (stockRes.data ?? []).map((r) => [
      r.item_id,
      { qty: num(r.current_qty), cost: num(r.avg_unit_cost) },
    ])
  );

  const payerAgg = new Map<string, { payer: string; count: number; totalValue: number }>();
  for (const item of withId(itemsRes.data)) {
    const st = stockByItem.get(item.id);
    const val = Math.round((st?.qty ?? 0) * (st?.cost ?? 0) * 100) / 100;
    const payerName = (item.paid_by ?? "").trim() || "ไม่ระบุผู้จ่าย";
    const cur = payerAgg.get(payerName) ?? { payer: payerName, count: 0, totalValue: 0 };
    cur.count += 1;
    cur.totalValue = Math.round((cur.totalValue + val) * 100) / 100;
    payerAgg.set(payerName, cur);
  }

  const initialMovements: CapitalMovementRow[] = (movementsRes.data ?? []).map((r) => ({
    id: r.id,
    tenant_id: r.tenant_id,
    branch_id: r.branch_id,
    movement_date: r.movement_date,
    direction: r.direction === "out" ? "out" : "in",
    funding_source:
      (r as { funding_source?: string | null }).funding_source === "cash" ? "cash" : "bank",
    category: (r.category in CAPITAL_CATEGORIES
      ? r.category
      : r.direction === "out"
        ? "other_out"
        : "other_in") as CapitalCategory,
    counterparty: r.counterparty,
    for_partner: r.for_partner ?? null,
    via_account: (r as { via_account?: string | null }).via_account ?? null,
    amount: Number(r.amount ?? 0),
    title: r.title,
    note: r.note ?? "",
    slip_url: r.slip_url ?? null,
    created_by_name: r.created_by_name ?? "",
    created_at: r.created_at,
  }));

  const bankMap: Record<string, string> = {};
  for (const row of settingsRes.data ?? []) {
    bankMap[row.key] = row.value || "";
  }

  return (
    <LedgerClient
      branchId={branchId}
      branchName={branchRes.data?.name || "สาขาที่เลือก"}
      bankInfo={{
        bankName: bankMap.bank_name || "",
        bankBranch: bankMap.bank_branch || "",
        bankAccountNo: bankMap.bank_account_no || "",
        bankAccountName: bankMap.bank_account_name || "",
      }}
      initialMovements={initialMovements}
      inventoryPayers={Array.from(payerAgg.values())}
      canEdit={canEdit}
      role={profile.role}
      permissions={profile.module_permissions}
    />
  );
}
