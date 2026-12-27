import { redirect } from "next/navigation";
import { requireProfile } from "@/lib/auth";
import { firstAllowedHref } from "@/lib/permissions";
import { getSelectedBranchId } from "@/lib/branch";
import { tenantFilter } from "@/lib/tenant";
import { createAdminClient } from "@/lib/supabase/admin";
import { isDepositCategory } from "@/lib/inventory-sku";
import {
  CAPITAL_CATEGORIES,
  summarizeCapitalLedger,
  type CapitalCategory,
} from "@/lib/capital-ledger";
import { num, text, withId } from "@/lib/db-rows";
import { SettingsNav } from "@/components/settings-nav";
import { NeedBranchEmpty } from "@/components/need-branch-empty";
import { PageHeader } from "@/components/page-header";
import { FinancePlanClient, type FinancePlanItem, type PayerSummary } from "./finance-plan-client";

export const dynamic = "force-dynamic";

export default async function AdminFinancePlanPage() {
  const profile = await requireProfile();

  // จำกัดสิทธิ์เฉพาะ super_admin เท่านั้น — admin / co_admin / staff เข้าไม่ได้และไม่เห็นในเมนู
  if (profile.role !== "super_admin") {
    redirect(firstAllowedHref(profile.role, profile.module_permissions));
  }

  const branchId = await getSelectedBranchId(profile);
  const tenantId = await tenantFilter(profile);

  if (!branchId || !tenantId) {
    return (
      <div className="space-y-4">
        <PageHeader
          title="แผนลงทุน จุดคุ้มทุน & หุ้นส่วน"
          description="เฉพาะผู้ดูแลระบบ (Super Admin) — กรุณาเลือกสาขาที่ต้องการคำนวณจากแถบด้านบน"
        />
        <SettingsNav role={profile.role} permissions={profile.module_permissions} />
        <NeedBranchEmpty
          title="เลือกสาขาก่อนเปิดแผนลงทุน"
          description="ระบบจะดึงยอดงบลงทุน เงินประกัน สต๊อก และยอดที่แต่ละคนสำรองจ่ายจากสาขาที่เลือกให้อัตโนมัติ"
        />
      </div>
    );
  }

  const admin = createAdminClient();
  const [branchRes, itemsRes, stockRes, receiptsRes, capitalRes] = await Promise.all([
    admin.from("branches").select("id, name").eq("id", branchId).maybeSingle(),
    admin
      .from("items")
      .select("id, sku, name, category, item_type, base_unit, paid_by, is_active")
      .eq("tenant_id", tenantId)
      .eq("is_active", true)
      .order("sku", { ascending: true, nullsFirst: false })
      .order("name"),
    admin
      .from("item_stock")
      .select("item_id, current_qty, avg_unit_cost")
      .eq("branch_id", branchId),
    admin
      .from("inv_purchase_receipts")
      .select("item_id, purchase_date, supplier_name, reference_note, paid_amount, paid_by")
      .eq("branch_id", branchId)
      .order("purchase_date", { ascending: true }),
    admin
      .from("inv_capital_movements")
      .select("direction, funding_source, category, counterparty, for_partner, amount")
      .eq("tenant_id", tenantId)
      .eq("branch_id", branchId),
  ]);

  const branchName = branchRes.data?.name || "สาขาที่เลือก";
  const stockByItem = new Map(
    (stockRes.data ?? []).map((r) => [
      r.item_id,
      { qty: num(r.current_qty), cost: num(r.avg_unit_cost) },
    ])
  );

  // เก็บหมายเหตุ/ชื่อร้านล่าสุดของแต่ละสินค้าสำหรับส่งออก Excel ให้สำนักงานบัญชี
  const latestReceiptByItem = new Map<
    string,
    { date: string; supplier: string; note: string }
  >();
  for (const r of receiptsRes.data ?? []) {
    if (!r.item_id) continue;
    latestReceiptByItem.set(r.item_id, {
      date: r.purchase_date || "",
      supplier: r.supplier_name || "",
      note: r.reference_note || "",
    });
  }

  let capexTotal = 0;
  let depositTotal = 0;
  let consumableTotal = 0;
  const payerMap = new Map<string, PayerSummary>();
  const lineItems: FinancePlanItem[] = [];

  for (const item of withId(itemsRes.data)) {
    const st = stockByItem.get(item.id);
    const qty = st?.qty ?? 0;
    const unitCost = st?.cost ?? 0;
    const totalValue = Math.round(qty * unitCost * 100) / 100;
    const category = text(item.category, "ทั่วไป");
    const itemType = item.item_type === "consumable" ? "consumable" : "inventory";
    const isDeposit = isDepositCategory(category);
    const bucket: "deposit" | "capex" | "consumable" = isDeposit
      ? "deposit"
      : itemType === "consumable"
        ? "consumable"
        : "capex";

    if (bucket === "deposit") depositTotal += totalValue;
    else if (bucket === "capex") capexTotal += totalValue;
    else consumableTotal += totalValue;

    const payerName = (item.paid_by ?? "").trim() || "ไม่ระบุผู้จ่าย";
    const cur = payerMap.get(payerName) ?? {
      payer: payerName,
      count: 0,
      totalValue: 0,
      capexValue: 0,
      depositValue: 0,
      consumableValue: 0,
    };
    cur.count += 1;
    cur.totalValue = Math.round((cur.totalValue + totalValue) * 100) / 100;
    if (bucket === "deposit") cur.depositValue = Math.round((cur.depositValue + totalValue) * 100) / 100;
    else if (bucket === "capex") cur.capexValue = Math.round((cur.capexValue + totalValue) * 100) / 100;
    else cur.consumableValue = Math.round((cur.consumableValue + totalValue) * 100) / 100;
    payerMap.set(payerName, cur);

    const rec = latestReceiptByItem.get(item.id);
    lineItems.push({
      sku: item.sku ?? "-",
      name: text(item.name),
      category,
      bucket,
      qty,
      unit: text(item.base_unit, "ชิ้น"),
      unitCost,
      totalValue,
      paidBy: payerName,
      purchaseDate: rec?.date ?? "",
      supplier: rec?.supplier ?? "",
      referenceNote: rec?.note ?? "",
    });
  }

  capexTotal = Math.round(capexTotal * 100) / 100;
  depositTotal = Math.round(depositTotal * 100) / 100;
  consumableTotal = Math.round(consumableTotal * 100) / 100;
  const grandTotal = Math.round((capexTotal + depositTotal + consumableTotal) * 100) / 100;
  const payers = Array.from(payerMap.values()).sort((a, b) => b.totalValue - a.totalValue);

  const capitalLedger = summarizeCapitalLedger(
    (capitalRes.data ?? []).map((m) => ({
      direction: m.direction === "out" ? ("out" as const) : ("in" as const),
      funding_source: m.funding_source === "cash" ? ("cash" as const) : ("bank" as const),
      category: (m.category in CAPITAL_CATEGORIES
        ? m.category
        : m.direction === "out"
          ? "other_out"
          : "other_in") as CapitalCategory,
      counterparty: m.counterparty,
      for_partner: m.for_partner ?? null,
      amount: Number(m.amount ?? 0),
    })),
    payers
  );

  const isWatKutao = tenantId === "ec284c55-a8c8-4d31-9d93-a2c1dfb73b19";

  return (
    <div className="space-y-5">
      <PageHeader
        title="แผนลงทุน จุดคุ้มทุน & หุ้นส่วน"
        description={`ข้อมูลจริงของ ${branchName} — แสดงเฉพาะผู้ดูแลระบบ (Super Admin)`}
      />
      <SettingsNav role={profile.role} permissions={profile.module_permissions} />
      <FinancePlanClient
        branchId={branchId}
        branchName={branchName}
        capexTotal={capexTotal}
        depositTotal={depositTotal}
        consumableTotal={consumableTotal}
        grandTotal={grandTotal}
        payers={payers}
        lineItems={lineItems}
        capitalLedger={capitalLedger}
        defaultPendingPayable={0}
        defaultMonthlyRent={isWatKutao ? 9000 : 0}
      />
    </div>
  );
}
