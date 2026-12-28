"use server";

import { requireProfile, requireAdmin, requireModuleView } from "@/lib/auth";
import { requireTenantId } from "@/lib/tenant";
import { financeRpc } from "@/lib/finance-rpc";
import { logAudit } from "@/lib/audit";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  CAPITAL_CATEGORIES,
  FUNDING_SOURCES,
  summarizeCapitalLedger,
  type CapitalCategory,
  type CapitalFundingSource,
} from "@/lib/capital-ledger";
import { nextMonthFilingDate } from "@/lib/tax-calendar";

function monthBounds(ym: string): { fromDate: string; toDate: string } {
  const [y, m] = ym.split("-").map(Number);
  const lastDay = new Date(Date.UTC(y, m, 0)).getUTCDate();
  return {
    fromDate: `${ym}-01`,
    toDate: `${ym}-${String(lastDay).padStart(2, "0")}`,
  };
}

export async function fetchAccountantPacket(month: string): Promise<Record<string, unknown>> {
  const profile = await requireProfile();
  requireModuleView(profile, "reports");
  requireAdmin(profile);
  const tenantId = await requireTenantId(profile);
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) throw new Error("กรุณาเลือกเดือน");

  const { fromDate, toDate } = monthBounds(month);
  const admin = createAdminClient();

  const [packet, capitalRes, shiftsRes, shiftOutsRes, slipsRes] = await Promise.all([
    financeRpc("rrs_accountant_packet", { p_actor: profile.id, p_tenant: tenantId, p_month: month }),
    admin
      .from("inv_capital_movements")
      .select(
        "movement_date, direction, funding_source, category, counterparty, for_partner, via_account, amount, title, note"
      )
      .eq("tenant_id", tenantId)
      .lte("movement_date", toDate)
      .order("movement_date", { ascending: true }),
    admin
      .from("sc_cash_shifts")
      .select(
        "shift_date, opening_float, expected_cash_sales, actual_cash_counted, cash_deposited, variance, closed_by_name, note"
      )
      .eq("tenant_id", tenantId)
      .gte("shift_date", fromDate)
      .lte("shift_date", toDate)
      .order("shift_date", { ascending: true }),
    admin
      .from("sc_cash_shift_outs")
      .select("out_date, category_key, title, amount, created_by_name")
      .eq("tenant_id", tenantId)
      .gte("out_date", fromDate)
      .lte("out_date", toDate)
      .order("out_date", { ascending: true }),
    admin
      .from("sc_verified_slips")
      .select(
        "created_at, provider, trans_ref, amount, expected_amount, sending_bank, receiving_bank, sender_name, receiver_name, receiver_account, trans_date, trans_time, verified_by_name"
      )
      .eq("tenant_id", tenantId)
      .gte("created_at", `${fromDate}T00:00:00+07:00`)
      .lte("created_at", `${toDate}T23:59:59+07:00`)
      .order("created_at", { ascending: true }),
  ]);

  const rawCapital = (capitalRes.data ?? []).map((r) => {
    const dir = r.direction === "out" ? ("out" as const) : ("in" as const);
    const src: CapitalFundingSource = r.funding_source === "cash" ? "cash" : "bank";
    const cat = (
      r.category in CAPITAL_CATEGORIES ? r.category : dir === "out" ? "other_out" : "other_in"
    ) as CapitalCategory;
    return {
      movement_date: r.movement_date,
      direction: dir,
      funding_source: src,
      category: cat,
      counterparty: r.counterparty,
      for_partner: r.for_partner ?? null,
      via_account: r.via_account ?? null,
      amount: Number(r.amount ?? 0),
      title: r.title,
      note: r.note ?? "",
    };
  });

  const ledgerSummary = summarizeCapitalLedger(rawCapital, []);
  const filing = nextMonthFilingDate(month);

  const capitalMovementsSheet = rawCapital.map((r) => ({
    วันที่: r.movement_date,
    แหล่งเงิน: FUNDING_SOURCES[r.funding_source].label,
    ทิศทาง: r.direction === "in" ? "เข้าบริษัท" : "ออกจากบริษัท",
    ประเภท: CAPITAL_CATEGORIES[r.category].label,
    ผู้โอน_ผู้รับ: r.counterparty,
    เจ้าของรายการ_หักยอด: r.for_partner || "-",
    โอนผ่านบัญชีบุคคลอื่น: r.via_account || "-",
    จำนวนเงิน: r.amount,
    รายการ: r.title,
    หมายเหตุ: r.note || "-",
  }));

  await logAudit({
    action: "EXPORT",
    entity: "document",
    entity_id: month,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: { month, export_type: "accountant_packet" },
  });

  return {
    ...(packet as Record<string, unknown>),
    capital_movements: capitalMovementsSheet,
    director_loans_summary: {
      totalOutstandingLoans: ledgerSummary.totalOutstandingLoans,
      totalOutstandingLoansBank: ledgerSummary.totalOutstandingLoansBank,
      totalOutstandingLoansCash: ledgerSummary.totalOutstandingLoansCash,
      bankBalance: ledgerSummary.bankBalance,
      cashBalance: ledgerSummary.cashBalance,
    },
    cash_shifts: shiftsRes.data ?? [],
    cash_shift_outs: shiftOutsRes.data ?? [],
    verified_slips: slipsRes.data ?? [],
    tax_filing_due: filing,
  };
}
