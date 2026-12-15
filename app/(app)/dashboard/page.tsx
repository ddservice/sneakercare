import Link from "next/link";
import { CalendarOff } from "lucide-react";
import { requireProfile, requireModuleView } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getSelectedBranchId } from "@/lib/branch";
import { tenantFilter } from "@/lib/tenant";
import { countLowStockAlerts } from "@/lib/low-stock-count";
import { dashboardLookbackOpexMonths, dashboardLookbackStart } from "@/lib/dashboard-books";
import {
  formatClosureRangeThai,
  parseShopClosures,
  shopClosureSettingKey,
  upcomingShopClosures,
} from "@/lib/shop-closures";
import { DashboardClient } from "./dashboard-client";

export const dynamic = "force-dynamic";

function todayYmdBangkok(): string {
  return new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Bangkok" });
}

export default async function DashboardPage() {
  const profile = await requireProfile();
  requireModuleView(profile, "dashboard");
  const supabase = await createClient();

  // กรองตาม tenant ของสาขาที่กำลังเลือกอยู่ (รองรับทั้ง super_admin และผู้ใช้ที่ได้รับสิทธิ์หลายสาขา)
  const selectedBranchId = await getSelectedBranchId(profile);
  const tenantId = await tenantFilter(profile);
  const todayYmd = todayYmdBangkok();
  const lookbackStart = dashboardLookbackStart(todayYmd);
  const opexMonths = dashboardLookbackOpexMonths(todayYmd);

  let salesQuery = supabase
    .from("sc_sales")
    .select("*")
    .gte("date", lookbackStart)
    .order("date", { ascending: false });
  let opexQuery = supabase
    .from("sc_opex")
    .select("*")
    .in("month", opexMonths)
    .order("month", { ascending: false });
  let paymentsQuery = supabase
    .from("sc_payments")
    .select("*")
    .or(`received_date.gte.${lookbackStart},sale_date.gte.${lookbackStart}`)
    .order("sale_date", { ascending: false });
  let expenseEntriesQuery = supabase
    .from("sc_expense_entries")
    .select("id, entry_date, amount, category, title, pay_method, legacy_ref")
    .gte("entry_date", lookbackStart);
  let itemsCountQuery = supabase.from("items").select("id", { count: "exact", head: true });

  if (tenantId) {
    salesQuery = salesQuery.eq("tenant_id", tenantId);
    opexQuery = opexQuery.eq("tenant_id", tenantId);
    paymentsQuery = paymentsQuery.eq("tenant_id", tenantId);
    expenseEntriesQuery = expenseEntriesQuery.eq("tenant_id", tenantId);
    itemsCountQuery = itemsCountQuery.eq("tenant_id", tenantId);
  }

  const adminClient = createAdminClient();
  const closurePromise = selectedBranchId
    ? Promise.all([
        (() => {
          let q = adminClient
            .from("sc_settings")
            .select("value")
            .eq("key", shopClosureSettingKey(selectedBranchId));
          if (tenantId) q = q.eq("tenant_id", tenantId);
          return q.maybeSingle();
        })(),
        adminClient
          .from("inv_branches")
          .select("name")
          .eq("id", selectedBranchId)
          .maybeSingle(),
      ])
    : Promise.resolve([{ data: null }, { data: null }] as const);

  const [
    { data: salesRows },
    { data: opexRows },
    { data: paymentsRows },
    { data: expenseEntries },
    { count: catalogCount },
    lowStockCount,
    [closureRow, branchRow],
  ] = await Promise.all([
    salesQuery,
    opexQuery,
    paymentsQuery,
    expenseEntriesQuery,
    itemsCountQuery,
    countLowStockAlerts(profile, selectedBranchId).catch(() => 0),
    closurePromise,
  ]);

  const upcomingClosures = upcomingShopClosures(
    parseShopClosures(closureRow?.data?.value),
    todayYmd,
    45
  );
  const branchName = branchRow?.data?.name ?? null;

  return (
    <div className="space-y-4">
      {upcomingClosures.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-rose-200 bg-rose-50/75 px-4 py-3 text-xs dark:border-rose-900/70 dark:bg-rose-950/30">
          <div className="flex items-start gap-2.5">
            <CalendarOff className="mt-0.5 h-4 w-4 shrink-0 text-rose-700 dark:text-rose-300" />
            <div className="space-y-0.5">
              <p className="font-semibold text-rose-900 dark:text-rose-100">
                ประกาศวันหยุดร้าน{branchName ? ` (${branchName})` : ""}
              </p>
              {upcomingClosures.map((c) => (
                <p key={c.id} className="text-rose-800 dark:text-rose-200">
                  <strong>{c.title}</strong> · {formatClosureRangeThai(c.startDate, c.endDate)}
                  {c.note ? ` — ${c.note}` : ""}
                </p>
              ))}
            </div>
          </div>
          <Link
            href="/roster"
            className="shrink-0 font-semibold text-rose-800 underline underline-offset-2 hover:text-rose-950 dark:text-rose-200"
          >
            ดูตารางงาน
          </Link>
        </div>
      )}
      <DashboardClient
        salesRows={salesRows || []}
        opexRows={opexRows || []}
        paymentsRows={paymentsRows || []}
        catalogCount={catalogCount ?? 0}
        lowStockCount={lowStockCount}
        expenseEntries={expenseEntries || []}
        lookbackStart={lookbackStart}
      />
    </div>
  );
}
