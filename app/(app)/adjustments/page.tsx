import { requireProfile, requireModuleView } from "@/lib/auth";
import { withId, text, num } from "@/lib/db-rows";
import { createClient } from "@/lib/supabase/server";
import { getSelectedBranchId } from "@/lib/branch";
import { tenantFilter } from "@/lib/tenant";
import { canWrite } from "@/lib/permissions";
import { NeedBranchEmpty } from "@/components/need-branch-empty";
import { InventoryShell } from "@/components/inventory-shell";
import { StockCountSheet, type StockCountItemRow } from "./stock-count-sheet";
import { PendingAdjustmentsList } from "./pending-list";
import type { StockCountSessionRow, StockCountSummaryItem } from "@/app/actions/stock";

export const dynamic = "force-dynamic";

export default async function AdjustmentsPage() {
  const profile = await requireProfile();
  requireModuleView(profile, "adjustments");
  const canEdit = canWrite(profile.role, "adjustments", profile.module_permissions);
  const branchId = await getSelectedBranchId(profile);
  const supabase = await createClient();
  const tenantId = await tenantFilter(profile);
  const isApprover = profile.role === "admin" || profile.role === "super_admin";

  let itemsQuery = supabase
    .from("items")
    .select("id, sku, name, category, base_unit, item_type")
    .eq("is_active", true)
    .order("sku", { ascending: true, nullsFirst: false })
    .order("name");
  if (tenantId) itemsQuery = itemsQuery.eq("tenant_id", tenantId);

  let stockQuery = supabase
    .from("v_item_stock")
    .select("item_id, current_qty");
  if (branchId) stockQuery = stockQuery.eq("branch_id", branchId);

  const sessionsQuery = branchId
    ? supabase
        .from("inv_stock_count_sessions")
        .select("*")
        .eq("branch_id", branchId)
        .order("counted_at", { ascending: false })
        .limit(10)
    : null;

  const [{ data: items }, { data: stockRows }, sessionsRes] = await Promise.all([
    itemsQuery,
    stockQuery,
    sessionsQuery ?? Promise.resolve({ data: [] }),
  ]);

  const stockMap = new Map(
    (stockRows ?? []).map((r) => [r.item_id, num(r.current_qty)])
  );

  const stockItems: StockCountItemRow[] = withId(items).map((i) => ({
    id: i.id,
    sku: i.sku ?? null,
    name: text(i.name),
    category: text(i.category, "ทั่วไป"),
    base_unit: text(i.base_unit, "ชิ้น"),
    item_type: text(i.item_type, "inventory"),
    current_qty: stockMap.get(i.id) ?? 0,
  }));

  const initialSessions: StockCountSessionRow[] = (sessionsRes.data ?? []).map((s) => ({
    id: s.id,
    branch_id: s.branch_id,
    scope: (s.scope === "consumable" || s.scope === "custom"
      ? s.scope
      : "all") as StockCountSessionRow["scope"],
    total_items_checked: s.total_items_checked,
    matched_count: s.matched_count,
    adjusted_count: s.adjusted_count,
    pending_approval_count: s.pending_approval_count,
    note: s.note ?? "",
    summary_items: Array.isArray(s.summary_items)
      ? (s.summary_items as unknown as StockCountSummaryItem[])
      : [],
    performed_by_name: s.performed_by_name ?? "",
    counted_at: s.counted_at,
  }));

  let pendingRows: Parameters<typeof PendingAdjustmentsList>[0]["rows"] = [];
  if (isApprover) {
    let pendingQuery = supabase
      .from("v_stock_transactions")
      .select("id, quantity_delta, reason, created_at, txn_type, item_name, branch_name, performed_by_name")
      .eq("status", "pending_approval")
      .order("created_at", { ascending: true });
    if (branchId) pendingQuery = pendingQuery.eq("branch_id", branchId);
    const { data: pending } = await pendingQuery;

    pendingRows = withId(pending).map((row) => ({
      id: row.id,
      item_name: text(row.item_name, "(ไม่ทราบชื่อสินค้า)"),
      branch_name: text(row.branch_name, "(ไม่ทราบสาขา)"),
      txn_type: text(row.txn_type),
      quantity_delta: num(row.quantity_delta),
      reason: text(row.reason),
      performed_by_name: text(row.performed_by_name, "(ไม่ทราบผู้ทำรายการ)"),
      created_at: text(row.created_at),
    }));
  }

  return (
    <InventoryShell
      title="ตรวจนับสต๊อก"
      description="ตรวจนับสต๊อกยกชุดพร้อมบันทึกวัน-เวลาเช็กสต๊อกล่าสุด และส่งออกใบตรวจนับให้สำนักงานบัญชี"
      role={profile.role}
      permissions={profile.module_permissions}
    >
      <div className="space-y-6">
        {branchId ? (
          <StockCountSheet
            branchId={branchId}
            items={stockItems}
            initialSessions={initialSessions}
            canEdit={canEdit}
            requiresApproval={!isApprover}
          />
        ) : (
          <NeedBranchEmpty
            title="เลือกสาขาก่อนตรวจนับสต๊อก"
            description="ต้องระบุสาขาที่มุมขวาบนให้ชัดก่อนบันทึกผลตรวจนับ เพื่อไม่ให้ยอดคงเหลือถูกปรับผิดร้าน"
          />
        )}

        {isApprover && pendingRows.length > 0 && (
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="border-b border-slate-100 px-5 py-4 dark:border-slate-800">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                รายการรออนุมัติ ({pendingRows.length})
              </h2>
              <p className="mt-0.5 text-xs text-slate-500">อนุมัติแล้วถึงจะมีผลกับยอดคงเหลือ</p>
            </div>
            <div className="p-4">
              <PendingAdjustmentsList rows={pendingRows} />
            </div>
          </div>
        )}
      </div>
    </InventoryShell>
  );
}
