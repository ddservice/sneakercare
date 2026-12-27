"use server";

import { randomUUID } from "node:crypto";
import { revalidatePath } from "next/cache";
import { requireAdmin, requireModuleView, requireModuleWrite, requireProfile } from "@/lib/auth";
import { assertWritableBranch, getSelectedBranchId } from "@/lib/branch";
import { requireTenantId, tenantFilter } from "@/lib/tenant";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";
import { assertPeriodOpen } from "@/lib/period-close-store";
import { storeSlipFile } from "@/lib/slip-upload";
import { financeRpc } from "@/lib/finance-rpc";
import { expenseCommandSchema, validationMessage } from "@/lib/finance-validation";
import { num } from "@/lib/db-rows";
import { errorMessage } from "@/lib/errors";
import {
  isExpressServiceLine,
  parseLineQty,
  resolveExpressUnitCommission,
  summarizePartnerMonth,
  type DropoffCommissionType,
  type DropoffOrderLite,
  type DropoffPartner,
  type DropoffPayout,
  type ExpressLineLite,
  type ExpressMonthlySummary,
  type PartnerMonthlySummary,
} from "@/lib/dropoff-partners";

const COMMISSION_TYPES: readonly DropoffCommissionType[] = [
  "percent",
  "fixed_monthly",
  "fixed_per_order",
];

function normalizeCommissionType(raw: string | null | undefined): DropoffCommissionType {
  if (raw && (COMMISSION_TYPES as readonly string[]).includes(raw)) {
    return raw as DropoffCommissionType;
  }
  return "percent";
}

function monthRangeUtc(periodYm: string): { start: string; end: string; monthMY: string } {
  const [yStr, mStr] = periodYm.split("-");
  const y = Number(yStr);
  const m = Number(mStr);
  const lastDay = new Date(y, m, 0).getDate();
  return {
    start: `${periodYm}-01T00:00:00+07:00`,
    end: `${periodYm}-${String(lastDay).padStart(2, "0")}T23:59:59+07:00`,
    monthMY: `${String(m).padStart(2, "0")}/${y}`,
  };
}

export async function fetchDropoffPartners(includeInactive = false): Promise<DropoffPartner[]> {
  const profile = await requireProfile();
  requireModuleView(profile, "pos");
  const tenantId = await tenantFilter(profile);
  const branchId = await getSelectedBranchId(profile);
  const supabase = createAdminClient();

  let q = supabase
    .from("sc_dropoff_partners")
    .select("*")
    .order("is_active", { ascending: false })
    .order("name", { ascending: true });
  if (tenantId) q = q.eq("tenant_id", tenantId);
  if (!includeInactive) q = q.eq("is_active", true);

  const { data, error } = await q;
  if (error || !data) return [];

  return data
    .filter((row) => !branchId || !row.branch_id || row.branch_id === branchId)
    .map((r) => ({
      id: r.id,
      tenant_id: r.tenant_id,
      branch_id: r.branch_id ?? null,
      name: r.name,
      commission_type: normalizeCommissionType(r.commission_type),
      commission_rate: num(r.commission_rate),
      contact_name: r.contact_name ?? "",
      phone: r.phone ?? "",
      note: r.note ?? "",
      is_active: r.is_active !== false,
    }));
}

export async function saveDropoffPartner(input: {
  id?: string;
  name: string;
  commissionType: DropoffCommissionType;
  commissionRate: number;
  contactName?: string;
  phone?: string;
  note?: string;
  isActive?: boolean;
  branchScoped?: boolean;
}): Promise<{ success: true; id: string } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireAdmin(profile);
  requireModuleWrite(profile, "pos");

  let tenantId: string;
  try {
    tenantId = await requireTenantId(profile);
  } catch (err) {
    return { success: false, error: errorMessage(err, "กรุณาเลือกสาขาก่อนจัดการจุดฝากรับ") };
  }

  const branchId = await getSelectedBranchId(profile);
  if (branchId) {
    const branchErr = await assertWritableBranch(profile, branchId);
    if (branchErr) return { success: false, error: branchErr };
  }

  const name = input.name.trim();
  if (!name || name.length > 120) {
    return { success: false, error: "กรุณาระบุชื่อจุดฝากรับ (1–120 ตัวอักษร)" };
  }
  const commissionType = normalizeCommissionType(input.commissionType);
  const commissionRate = Math.round(Math.max(0, Number(input.commissionRate) || 0) * 100) / 100;
  if (commissionType === "percent" && commissionRate > 100) {
    return { success: false, error: "เปอร์เซ็นต์ค่าคอมมิชชันต้องไม่เกิน 100%" };
  }
  if (commissionRate > 1_000_000) {
    return { success: false, error: "อัตราค่าคอมมิชชันสูงเกินกำหนด" };
  }

  const payload = {
    tenant_id: tenantId,
    branch_id: input.branchScoped && branchId ? branchId : null,
    name,
    commission_type: commissionType,
    commission_rate: commissionRate,
    contact_name: (input.contactName ?? "").trim().slice(0, 120),
    phone: (input.phone ?? "").trim().slice(0, 40),
    note: (input.note ?? "").trim().slice(0, 500),
    is_active: input.isActive !== false,
    updated_at: new Date().toISOString(),
  };

  const supabase = createAdminClient();
  if (input.id) {
    const { data, error } = await supabase
      .from("sc_dropoff_partners")
      .update(payload)
      .eq("id", input.id)
      .eq("tenant_id", tenantId)
      .select("id")
      .maybeSingle();
    if (error || !data) {
      return { success: false, error: error?.message ?? "แก้ไขข้อมูลจุดฝากรับไม่สำเร็จ" };
    }
    await logAudit({
      action: "UPDATE",
      entity: "dropoff_partner",
      entity_id: data.id,
      actor_id: profile.id,
      actor_name: profile.display_name,
      tenant_id: tenantId,
      detail: { name, commissionType, commissionRate, isActive: payload.is_active },
    });
    revalidatePath("/pos");
    revalidatePath("/pos/partners");
    return { success: true, id: data.id };
  }

  const { data, error } = await supabase
    .from("sc_dropoff_partners")
    .insert(payload)
    .select("id")
    .single();
  if (error || !data) {
    return { success: false, error: error?.message ?? "เพิ่มจุดฝากรับไม่สำเร็จ" };
  }
  await logAudit({
    action: "CREATE",
    entity: "dropoff_partner",
    entity_id: data.id,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: { name, commissionType, commissionRate },
  });
  revalidatePath("/pos");
  revalidatePath("/pos/partners");
  return { success: true, id: data.id };
}

export async function uploadPartnerPayoutSlip(
  formData: FormData
): Promise<{ success: true; url: string } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireAdmin(profile);
  requireModuleWrite(profile, "expenses");
  let tenantId: string;
  try {
    tenantId = await requireTenantId(profile);
  } catch (err) {
    return { success: false, error: errorMessage(err, "กรุณาเลือกสาขาก่อนอัปโหลดสลิป") };
  }
  return storeSlipFile(tenantId, "expenses", formData.get("file"));
}

export type PartnerMonthlyReportPayload = {
  periodYm: string;
  partners: DropoffPartner[];
  items: PartnerMonthlySummary[];
  totalGrossSales: number;
  totalOrderCount: number;
  totalCommissionDue: number;
  totalCommissionPaid: number;
  totalCommissionPending: number;
  express: ExpressMonthlySummary;
};

export async function fetchPartnerMonthlyReport(
  periodYm: string
): Promise<PartnerMonthlyReportPayload> {
  const profile = await requireProfile();
  requireModuleView(profile, "pos");
  const safeYm = /^\d{4}-\d{2}$/.test(periodYm)
    ? periodYm
    : new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Bangkok",
        year: "numeric",
        month: "2-digit",
      }).format(new Date());

  const tenantId = await tenantFilter(profile);
  const branchId = await getSelectedBranchId(profile);
  const { start, end } = monthRangeUtc(safeYm);
  const supabase = createAdminClient();

  let partnersQ = supabase
    .from("sc_dropoff_partners")
    .select("*")
    .order("is_active", { ascending: false })
    .order("name", { ascending: true });
  let payoutsQ = supabase
    .from("sc_dropoff_payouts")
    .select("*")
    .eq("period_ym", safeYm);
  let ordersQ = supabase
    .from("service_orders")
    .select(
      "id, order_no, received_at, customer_name, net_amount, payment_method, payment_status, status, dropoff_partner_id, dropoff_partner_name, dropoff_commission_rate, dropoff_commission_amount, service_order_items(service_id, service_name, price)"
    )
    .neq("status", "cancelled")
    .gte("received_at", start)
    .lte("received_at", end)
    .order("received_at", { ascending: false });
  let servicesQ = supabase
    .from("services")
    .select("id, name, is_express, staff_commission_amount");

  if (tenantId) {
    partnersQ = partnersQ.eq("tenant_id", tenantId);
    payoutsQ = payoutsQ.eq("tenant_id", tenantId);
    ordersQ = ordersQ.eq("tenant_id", tenantId);
    servicesQ = servicesQ.eq("tenant_id", tenantId);
  }
  if (branchId) {
    ordersQ = ordersQ.eq("branch_id", branchId);
  }

  const [partnersRes, payoutsRes, ordersRes, servicesRes] = await Promise.all([
    partnersQ,
    payoutsQ,
    ordersQ,
    servicesQ,
  ]);

  const partners: DropoffPartner[] = (partnersRes.data ?? [])
    .filter((row) => !branchId || !row.branch_id || row.branch_id === branchId)
    .map((r) => ({
      id: r.id,
      tenant_id: r.tenant_id,
      branch_id: r.branch_id ?? null,
      name: r.name,
      commission_type: normalizeCommissionType(r.commission_type),
      commission_rate: num(r.commission_rate),
      contact_name: r.contact_name ?? "",
      phone: r.phone ?? "",
      note: r.note ?? "",
      is_active: r.is_active !== false,
    }));

  const payouts: DropoffPayout[] = (payoutsRes.data ?? []).map((p) => ({
    id: p.id,
    partner_id: p.partner_id,
    period_ym: p.period_ym,
    gross_sales: num(p.gross_sales),
    order_count: Number(p.order_count) || 0,
    commission_amount: num(p.commission_amount),
    paid_date: p.paid_date,
    pay_method: p.pay_method,
    slip_url: p.slip_url ?? null,
    note: p.note ?? "",
    opex_id: p.opex_id ?? null,
  }));

  const serviceMetaById = new Map(
    (servicesRes.data ?? []).map((s) => [
      s.id,
      { isExpress: Boolean(s.is_express), staffCommissionAmount: num(s.staff_commission_amount) },
    ])
  );

  const dropoffOrders: DropoffOrderLite[] = [];
  const expressLines: ExpressLineLite[] = [];

  for (const row of ordersRes.data ?? []) {
    if (row.dropoff_partner_id) {
      dropoffOrders.push({
        id: row.id,
        order_no: row.order_no,
        received_at: row.received_at,
        customer_name: row.customer_name,
        net_amount: num(row.net_amount),
        payment_method: row.payment_method,
        payment_status: row.payment_status,
        dropoff_partner_id: row.dropoff_partner_id,
        dropoff_partner_name: row.dropoff_partner_name ?? null,
        dropoff_commission_rate:
          row.dropoff_commission_rate !== null ? num(row.dropoff_commission_rate) : null,
        dropoff_commission_amount: num(row.dropoff_commission_amount),
      });
    }

    const items = Array.isArray(row.service_order_items) ? row.service_order_items : [];
    for (const line of items) {
      const sName = String(line.service_name ?? "");
      const meta = line.service_id ? serviceMetaById.get(line.service_id) : null;
      if (isExpressServiceLine(sName, meta)) {
        const qty = parseLineQty(sName);
        const unitComm = resolveExpressUnitCommission(meta, 50);
        expressLines.push({
          orderId: row.id,
          orderNo: row.order_no,
          receivedAt: row.received_at,
          customerName: row.customer_name,
          serviceName: sName,
          qty,
          unitCommission: unitComm,
          totalCommission: Math.round(qty * unitComm * 100) / 100,
        });
      }
    }
  }

  const summary = summarizePartnerMonth(partners, dropoffOrders, payouts);
  const express: ExpressMonthlySummary = {
    totalQty: expressLines.reduce((s, l) => s + l.qty, 0),
    totalCommission: Math.round(expressLines.reduce((s, l) => s + l.totalCommission, 0) * 100) / 100,
    lines: expressLines,
  };

  return {
    periodYm: safeYm,
    partners,
    ...summary,
    express,
  };
}

export async function recordPartnerPayout(input: {
  partnerId: string;
  periodYm: string;
  grossSales: number;
  orderCount: number;
  commissionAmount: number;
  paidDate: string;
  payMethod: string;
  slipUrl?: string | null;
  note?: string;
  postToExpenses?: boolean;
  requestId: string;
}): Promise<{ success: true } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireAdmin(profile);
  requireModuleWrite(profile, "expenses");

  let tenantId: string;
  try {
    tenantId = await requireTenantId(profile);
  } catch (err) {
    return { success: false, error: errorMessage(err, "กรุณาเลือกสาขาก่อนบันทึกจ่ายค่าคอม") };
  }

  const branchId = await getSelectedBranchId(profile);
  if (branchId) {
    const branchErr = await assertWritableBranch(profile, branchId);
    if (branchErr) return { success: false, error: branchErr };
  }

  if (!/^\d{4}-\d{2}$/.test(input.periodYm)) {
    return { success: false, error: "งวดเดือนไม่ถูกต้อง" };
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(input.paidDate)) {
    return { success: false, error: "วันที่จ่ายไม่ถูกต้อง" };
  }
  const amount = Math.round(Math.max(0, Number(input.commissionAmount) || 0) * 100) / 100;
  if (amount <= 0) {
    return { success: false, error: "ยอดค่าคอมมิชชันต้องมากกว่า 0 บาท" };
  }
  const { monthMY } = monthRangeUtc(input.periodYm);
  const closedErr = await assertPeriodOpen(tenantId, monthMY);
  if (closedErr) return { success: false, error: closedErr };

  const supabase = createAdminClient();
  const { data: partner, error: pErr } = await supabase
    .from("sc_dropoff_partners")
    .select("id, name, commission_type, commission_rate")
    .eq("id", input.partnerId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (pErr || !partner) {
    return { success: false, error: "ไม่พบข้อมูลจุดฝากรับนี้" };
  }

  const cleanSlip =
    input.slipUrl && /^https:\/\//.test(input.slipUrl.trim())
      ? input.slipUrl.trim().slice(0, 500)
      : null;

  let linkedOpexId: number | null = null;
  if (input.postToExpenses) {
    try {
      const parsedExp = expenseCommandSchema.safeParse({
        date: input.paidDate,
        title: `ค่าคอมจุดฝากรับ ${partner.name} (${monthMY})`,
        category_key: "marketing",
        amount,
        pay_method: input.payMethod.trim() || "เงินสด",
        withhold: false,
        vat_rate: 0,
        wht_rate: 0,
        payee_id: "",
        payee_kind: "person",
        payee_name: "",
        payee_tax_id: "",
        payee_address: "",
      });
      if (!parsedExp.success) {
        return { success: false, error: validationMessage(parsedExp.error) };
      }
      const reqId = /^[0-9a-f-]{36}$/i.test(input.requestId)
        ? input.requestId
        : crypto.randomUUID();
      const opexResult = await financeRpc("rrs_create_expense", {
        p_actor: profile.id,
        p_tenant: tenantId,
        p_request: reqId,
        p_data: parsedExp.data,
      });
      const entryId = Number(opexResult?.entry_id);
      const legacyId = Number(opexResult?.opex_id);
      if (Number.isSafeInteger(legacyId) && legacyId > 0) {
        linkedOpexId = legacyId;
      } else if (Number.isSafeInteger(entryId) && entryId > 0) {
        linkedOpexId = entryId;
      }
      if (Number.isSafeInteger(entryId) && entryId > 0 && cleanSlip) {
        await supabase
          .from("sc_expense_entries")
          .update({ receipt_url: cleanSlip })
          .eq("id", entryId)
          .eq("tenant_id", tenantId);
      }
    } catch (err) {
      return {
        success: false,
        error: errorMessage(err, "ลงรายจ่ายอัตโนมัติในหน้ารายจ่ายไม่สำเร็จ"),
      };
    }
  }

  const { error: upErr } = await supabase.from("sc_dropoff_payouts").upsert(
    {
      tenant_id: tenantId,
      branch_id: branchId ?? null,
      partner_id: partner.id,
      period_ym: input.periodYm,
      gross_sales: Math.round(Math.max(0, Number(input.grossSales) || 0) * 100) / 100,
      order_count: Math.max(0, Math.round(Number(input.orderCount) || 0)),
      commission_amount: amount,
      paid_date: input.paidDate,
      pay_method: input.payMethod.trim().slice(0, 40) || "เงินสด",
      slip_url: cleanSlip,
      note: (input.note ?? "").trim().slice(0, 500),
      opex_id: linkedOpexId,
      created_by: profile.id,
    },
    { onConflict: "tenant_id,partner_id,period_ym" }
  );
  if (upErr) {
    return { success: false, error: upErr.message };
  }

  await logAudit({
    action: "CREATE",
    entity: "dropoff_payout",
    entity_id: `${partner.id}:${input.periodYm}`,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: {
      partner: partner.name,
      period_ym: input.periodYm,
      commission_amount: amount,
      opex_id: linkedOpexId,
    },
  });

  revalidatePath("/pos/partners");
  revalidatePath("/expenses");
  revalidatePath("/expenses/monthly-sheet");
  return { success: true };
}

export async function deletePartnerPayout(
  payoutId: string
): Promise<{ success: true } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireAdmin(profile);
  requireModuleWrite(profile, "expenses");

  let tenantId: string;
  try {
    tenantId = await requireTenantId(profile);
  } catch (err) {
    return { success: false, error: errorMessage(err, "กรุณาเลือกสาขาก่อนลบรายการจ่ายค่าคอม") };
  }

  const supabase = createAdminClient();
  const { data: existing } = await supabase
    .from("sc_dropoff_payouts")
    .select("id, period_ym, opex_id")
    .eq("id", payoutId)
    .eq("tenant_id", tenantId)
    .maybeSingle();
  if (!existing) {
    return { success: false, error: "ไม่พบรายการจ่ายค่าคอมนี้" };
  }

  const { monthMY } = monthRangeUtc(existing.period_ym);
  const closedErr = await assertPeriodOpen(tenantId, monthMY);
  if (closedErr) return { success: false, error: closedErr };

  const { error } = await supabase
    .from("sc_dropoff_payouts")
    .delete()
    .eq("id", payoutId)
    .eq("tenant_id", tenantId);
  if (error) return { success: false, error: error.message };

  await logAudit({
    action: "DELETE",
    entity: "dropoff_payout",
    entity_id: payoutId,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: { period_ym: existing.period_ym, linked_opex_id: existing.opex_id },
  });

  revalidatePath("/pos/partners");
  revalidatePath("/expenses");
  revalidatePath("/expenses/monthly-sheet");
  return { success: true };
}

export async function recordExpressCommissionExpense(input: {
  periodYm: string;
  totalQty: number;
  totalCommission: number;
  payMethod?: string;
}): Promise<{ success: true } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireAdmin(profile);
  requireModuleWrite(profile, "expenses");
  if (!/^\d{4}-\d{2}$/.test(input.periodYm)) {
    return { success: false, error: "งวดเดือนไม่ถูกต้อง" };
  }
  const amount = Math.round(Number(input.totalCommission) * 100) / 100;
  const qty = Math.max(0, Math.floor(Number(input.totalQty) || 0));
  if (!Number.isFinite(amount) || amount <= 0) {
    return { success: false, error: "ไม่มียอดค่าคอมซักด่วนสำหรับงวดนี้" };
  }
  const tenantId = await requireTenantId(profile);
  const [y, m] = input.periodYm.split("-").map(Number);
  const lastDay = new Date(y, m, 0).getDate();
  const expenseDate = `${input.periodYm}-${String(lastDay).padStart(2, "0")}`;

  try {
    await financeRpc("rrs_create_expense", {
      p_actor: profile.id,
      p_tenant: tenantId,
      p_request: randomUUID(),
      p_data: {
        date: expenseDate,
        title: `ค่าคอมซักด่วนพนักงาน (${qty} คู่ · งวด ${input.periodYm})`,
        category_key: "payroll_commission",
        amount,
        pay_method: (input.payMethod || "บัญชีร้าน").trim().slice(0, 80),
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
  } catch (err) {
    return { success: false, error: errorMessage(err, "ส่งยอดค่าคอมซักด่วนลงรายจ่ายไม่สำเร็จ") };
  }

  revalidatePath("/expenses");
  revalidatePath("/expenses/monthly-sheet");
  revalidatePath("/dashboard");
  return { success: true };
}
