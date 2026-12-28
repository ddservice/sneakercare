"use server";

import { revalidatePath } from "next/cache";
import { requireProfile, requireAdmin, requireModuleView, requireModuleWrite } from "@/lib/auth";
import { assertWritableBranch } from "@/lib/branch";
import { logAudit } from "@/lib/audit";
import { requireTenantId, tenantFilter } from "@/lib/tenant";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import {
  planSaveUsageFlags,
  type StockCutPoint,
  type UsageFormula,
} from "@/lib/service-usage";
import {
  readServiceUsageConfig,
  writeServiceUsageConfig,
  type ServiceUsageConfig,
} from "@/lib/service-usage-store";
import { aggregateFormulaStockOut } from "@/lib/formula-stockout";
import { stockWriteError } from "@/lib/stock-errors";
import type { Json } from "@/lib/supabase/database.types";

export type UsageCatalogItem = { id: string; name: string; unit: string };
export type UsageCatalogService = { id: string; name: string };

export async function fetchUsageConfig(): Promise<ServiceUsageConfig> {
  const profile = await requireProfile();
  requireModuleView(profile, "items");
  const tenantId = await tenantFilter(profile);
  if (!tenantId) {
    return { flags: { autoIssueEnabled: false, cutPoint: null }, formulas: [] };
  }
  return readServiceUsageConfig(tenantId);
}

export async function fetchUsageCatalog(): Promise<{
  services: UsageCatalogService[];
  items: UsageCatalogItem[];
}> {
  const profile = await requireProfile();
  requireModuleView(profile, "items");
  const tenantId = await tenantFilter(profile);
  if (!tenantId) return { services: [], items: [] };
  const supabase = createAdminClient();
  const [servicesRes, itemsRes] = await Promise.all([
    supabase.from("services").select("id, name").eq("tenant_id", tenantId).eq("is_active", true).order("name"),
    supabase
      .from("items")
      .select("id, name, base_unit")
      .eq("tenant_id", tenantId)
      .eq("is_active", true)
      .order("name"),
  ]);
  return {
    services: (servicesRes.data ?? [])
      .filter((row): row is { id: string; name: string } => Boolean(row.id && row.name))
      .map((row) => ({ id: row.id, name: row.name })),
    items: (itemsRes.data ?? [])
      .filter((row) => Boolean(row.id && row.name))
      .map((row) => ({
        id: row.id,
        name: row.name,
        unit: row.base_unit || "หน่วย",
      })),
  };
}

export async function saveUsageCutPoint(
  cutPoint: StockCutPoint | ""
): Promise<{ success: true; config: ServiceUsageConfig } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireAdmin(profile);
  const tenantId = await requireTenantId(profile);
  const current = await readServiceUsageConfig(tenantId);
  const planned = planSaveUsageFlags({
    autoIssueEnabled: false,
    cutPoint: cutPoint === "receive" || cutPoint === "start" || cutPoint === "complete" ? cutPoint : null,
  });
  if (!planned.ok) return { success: false, error: planned.error };
  const next: ServiceUsageConfig = { ...current, flags: planned.flags };
  const writeError = await writeServiceUsageConfig(tenantId, next);
  if (writeError) return { success: false, error: `บันทึกจุดตัดไม่สำเร็จ: ${writeError}` };
  await logAudit({
    action: "UPDATE",
    entity: "settings",
    entity_id: "service_usage",
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: { setting: "service_usage", cutPoint: planned.flags.cutPoint, autoIssueEnabled: false },
  });
  revalidatePath("/settings");
  return { success: true, config: next };
}

export async function addUsageFormula(input: {
  serviceId: string;
  itemId: string;
  qtyBase: number;
  effectiveFrom: string;
  unit: string;
}): Promise<{ success: true; config: ServiceUsageConfig } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireAdmin(profile);
  const tenantId = await requireTenantId(profile);
  const serviceId = String(input.serviceId || "").trim();
  const itemId = String(input.itemId || "").trim();
  if (!serviceId || !itemId) return { success: false, error: "เลือกบริการและสินค้าก่อนบันทึกสูตร" };
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(input.effectiveFrom || "").trim())) {
    return { success: false, error: "วันที่มีผลต้องเป็น YYYY-MM-DD" };
  }
  const qtyBase = Number(input.qtyBase);
  if (!Number.isFinite(qtyBase) || qtyBase <= 0) return { success: false, error: "ปริมาณหน่วยฐานต้องมากกว่า 0" };
  const current = await readServiceUsageConfig(tenantId);
  const version =
    Math.max(
      0,
      ...current.formulas.filter((row) => row.serviceId === serviceId && row.itemId === itemId).map((row) => row.version)
    ) + 1;
  const formula: UsageFormula = {
    serviceId,
    itemId,
    qtyBase,
    version,
    effectiveFrom: input.effectiveFrom,
    approved: false,
    unit: String(input.unit || "").trim() || "หน่วย",
  };
  const next: ServiceUsageConfig = { ...current, formulas: [...current.formulas, formula] };
  const writeError = await writeServiceUsageConfig(tenantId, next);
  if (writeError) return { success: false, error: `บันทึกสูตรไม่สำเร็จ: ${writeError}` };
  await logAudit({
    action: "CREATE",
    entity: "settings",
    entity_id: `usage:${serviceId}:${itemId}:v${version}`,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: { setting: "service_usage", formula, approved: false },
  });
  revalidatePath("/settings");
  return { success: true, config: next };
}

export async function approveUsageFormula(input: {
  serviceId: string;
  itemId: string;
  version: number;
}): Promise<{ success: true; config: ServiceUsageConfig } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireAdmin(profile);
  const tenantId = await requireTenantId(profile);
  const current = await readServiceUsageConfig(tenantId);
  const match = current.formulas.find(
    (row) => row.serviceId === input.serviceId && row.itemId === input.itemId && row.version === input.version
  );
  if (!match) return { success: false, error: "ไม่พบสูตรนี้" };
  const next: ServiceUsageConfig = {
    ...current,
    formulas: current.formulas.map((row) =>
      row.serviceId === input.serviceId && row.itemId === input.itemId && row.version === input.version
        ? { ...row, approved: true }
        : row
    ),
  };
  const writeError = await writeServiceUsageConfig(tenantId, next);
  if (writeError) return { success: false, error: `อนุมัติสูตรไม่สำเร็จ: ${writeError}` };
  await logAudit({
    action: "UPDATE",
    entity: "settings",
    entity_id: `usage:${input.serviceId}:${input.itemId}:v${input.version}`,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: { setting: "service_usage", approved: true, version: input.version },
  });
  revalidatePath("/settings");
  return { success: true, config: next };
}

export type FormulaStockOutPreviewLine = {
  itemId: string;
  itemName: string;
  baseUnit: string;
  currentQty: number;
  recommendedQty: number;
  breakdown: Array<{ serviceName: string; count: number; qtyPerUnit: number }>;
};

export type FormulaStockOutRunRecord = {
  id: string;
  from_date: string;
  to_date: string;
  orders_count: number;
  items_count: number;
  total_qty: number;
  performed_by_name: string;
  created_at: string;
  note: string;
};

export type FormulaStockOutPreviewResult =
  | {
      success: true;
      ordersCount: number;
      matchedServiceUnits: number;
      unmatchedServiceUnits: number;
      approvedFormulaCount: number;
      overlappingRuns: FormulaStockOutRunRecord[];
      recentRuns: FormulaStockOutRunRecord[];
      lines: FormulaStockOutPreviewLine[];
    }
  | { success: false; error: string };

const YMD_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function previewFormulaStockOut(input: {
  branchId: string;
  fromDate: string;
  toDate: string;
}): Promise<FormulaStockOutPreviewResult> {
  const profile = await requireProfile();
  requireModuleView(profile, "stock-out");
  const tenantId = await requireTenantId(profile);
  const branchErr = await assertWritableBranch(profile, input.branchId);
  if (branchErr) return { success: false, error: branchErr };

  if (!YMD_RE.test(input.fromDate) || !YMD_RE.test(input.toDate) || input.fromDate > input.toDate) {
    return { success: false, error: "ช่วงวันที่ไม่ถูกต้อง" };
  }

  const admin = createAdminClient();
  const [config, ordersRes, itemsRes, stockRes, runsRes] = await Promise.all([
    readServiceUsageConfig(tenantId),
    admin
      .from("service_orders")
      .select("id")
      .eq("tenant_id", tenantId)
      .eq("branch_id", input.branchId)
      .neq("status", "cancelled")
      .gte("received_at", `${input.fromDate}T00:00:00+07:00`)
      .lte("received_at", `${input.toDate}T23:59:59+07:00`),
    admin
      .from("items")
      .select("id, name, base_unit")
      .eq("tenant_id", tenantId)
      .eq("is_active", true),
    admin
      .from("v_item_stock")
      .select("item_id, current_qty")
      .eq("branch_id", input.branchId),
    admin
      .from("inv_formula_stockout_runs")
      .select("id, from_date, to_date, orders_count, items_count, total_qty, performed_by_name, created_at, note")
      .eq("tenant_id", tenantId)
      .eq("branch_id", input.branchId)
      .order("created_at", { ascending: false })
      .limit(10),
  ]);

  const orderIds = (ordersRes.data ?? []).map((o) => o.id);
  let orderItems: Array<{ service_id: string | null; service_name: string; quantity: number }> = [];
  if (orderIds.length > 0) {
    const { data: rawLines } = await admin
      .from("service_order_items")
      .select("service_id, service_name, quantity")
      .eq("tenant_id", tenantId)
      .in("order_id", orderIds);
    orderItems = (rawLines ?? []).map((r) => ({
      service_id: r.service_id ?? null,
      service_name: String(r.service_name ?? ""),
      quantity: Number(r.quantity ?? 1),
    }));
  }

  const agg = aggregateFormulaStockOut(
    orderItems.map((l) => ({
      serviceId: l.service_id,
      serviceName: l.service_name,
      quantity: l.quantity,
    })),
    config.formulas,
    input.toDate
  );

  const itemMap = new Map(
    (itemsRes.data ?? []).map((it) => [
      it.id,
      { name: String(it.name ?? ""), unit: String(it.base_unit ?? "หน่วย") },
    ])
  );
  const stockMap = new Map(
    (stockRes.data ?? []).map((s) => [s.item_id, Number(s.current_qty ?? 0)])
  );

  const lines: FormulaStockOutPreviewLine[] = agg.lines.map((l) => {
    const meta = itemMap.get(l.itemId);
    return {
      itemId: l.itemId,
      itemName: meta?.name || l.itemId,
      baseUnit: meta?.unit || l.unit,
      currentQty: stockMap.get(l.itemId) ?? 0,
      recommendedQty: l.recommendedQty,
      breakdown: l.breakdown,
    };
  });

  const recentRuns: FormulaStockOutRunRecord[] = (runsRes.data ?? []).map((r) => ({
    id: r.id,
    from_date: r.from_date,
    to_date: r.to_date,
    orders_count: Number(r.orders_count ?? 0),
    items_count: Number(r.items_count ?? 0),
    total_qty: Number(r.total_qty ?? 0),
    performed_by_name: r.performed_by_name ?? "",
    created_at: r.created_at,
    note: r.note ?? "",
  }));

  const overlappingRuns = recentRuns.filter(
    (r) => r.from_date <= input.toDate && r.to_date >= input.fromDate
  );

  return {
    success: true,
    ordersCount: orderIds.length,
    matchedServiceUnits: agg.matchedServiceUnits,
    unmatchedServiceUnits: agg.unmatchedServiceUnits,
    approvedFormulaCount: config.formulas.filter((f) => f.approved).length,
    overlappingRuns,
    recentRuns,
    lines,
  };
}

export async function executeFormulaStockOut(input: {
  branchId: string;
  fromDate: string;
  toDate: string;
  ordersCount: number;
  note?: string;
  lines: Array<{ itemId: string; itemName: string; qty: number; recommendedQty: number }>;
}): Promise<{ success: true; itemsCount: number; totalQty: number } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "stock-out");
  const tenantId = await requireTenantId(profile);
  const branchErr = await assertWritableBranch(profile, input.branchId);
  if (branchErr) return { success: false, error: branchErr };

  if (!YMD_RE.test(input.fromDate) || !YMD_RE.test(input.toDate) || input.fromDate > input.toDate) {
    return { success: false, error: "ช่วงวันที่ไม่ถูกต้อง" };
  }

  const validLines = input.lines
    .map((l) => ({
      itemId: String(l.itemId || "").trim(),
      itemName: String(l.itemName || "").trim(),
      qty: Math.round(Number(l.qty) * 10000) / 10000,
      recommendedQty: Math.round(Number(l.recommendedQty) * 10000) / 10000,
    }))
    .filter((l) => l.itemId && Number.isFinite(l.qty) && l.qty > 0);

  if (validLines.length === 0) {
    return { success: false, error: "ไม่มีรายการที่มีจำนวนเบิกมากกว่า 0" };
  }

  const supabase = await createClient();
  const rangeLabel =
    input.fromDate === input.toDate ? input.fromDate : `${input.fromDate} ถึง ${input.toDate}`;
  const refNote = [
    `เบิกตามสูตรยอดซัก (${rangeLabel})`,
    String(input.note ?? "").trim(),
  ]
    .filter(Boolean)
    .join(" · ");

  for (const line of validLines) {
    const { error } = await supabase.from("stock_transactions").insert({
      item_id: line.itemId,
      branch_id: input.branchId,
      txn_type: "stock_out",
      quantity_delta: -Math.abs(line.qty),
      reference_type: "service_order",
      reference_note: refNote,
      performed_by: profile.id,
    });
    if (error) {
      return { success: false, error: `${line.itemName}: ${stockWriteError(error.message)}` };
    }
  }

  const totalQty =
    Math.round(validLines.reduce((s, l) => s + l.qty, 0) * 10000) / 10000;
  const admin = createAdminClient();
  await admin.from("inv_formula_stockout_runs").insert({
    tenant_id: tenantId,
    branch_id: input.branchId,
    from_date: input.fromDate,
    to_date: input.toDate,
    orders_count: Math.max(0, Math.round(Number(input.ordersCount) || 0)),
    items_count: validLines.length,
    total_qty: totalQty,
    lines: validLines as unknown as Json,
    note: String(input.note ?? "").trim().slice(0, 300),
    performed_by: profile.id,
    performed_by_name: profile.display_name || profile.username,
  });

  await logAudit({
    action: "CREATE",
    entity: "formula_stock_out",
    entity_id: `${input.fromDate}_${input.toDate}`,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: {
      branch_id: input.branchId,
      from_date: input.fromDate,
      to_date: input.toDate,
      items_count: validLines.length,
      total_qty: totalQty,
    },
  });

  revalidatePath("/dashboard");
  revalidatePath("/inventory");
  revalidatePath("/stock-out");
  revalidatePath("/history");
  return { success: true, itemsCount: validLines.length, totalQty };
}
