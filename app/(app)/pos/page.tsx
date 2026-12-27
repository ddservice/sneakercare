import { requireProfile, requireModuleView } from "@/lib/auth";
import { text } from "@/lib/db-rows";
import { getSelectedBranchId } from "@/lib/branch";
import { createClient } from "@/lib/supabase/server";
import { canWrite } from "@/lib/permissions";
import { tenantFilter } from "@/lib/tenant";
import { fetchShopServices } from "@/app/actions/services";
import { fetchShopProfile } from "@/app/actions/shop-settings";
import { fetchDropoffPartners } from "@/app/actions/partners";
import { fetchCashierPins, getActiveCashierName } from "@/app/actions/cashier-pins";
import { PosClient, type CustomerQuickOption } from "./pos-client";

export const dynamic = "force-dynamic";

export default async function PosPage() {
  const profile = await requireProfile();
  requireModuleView(profile, "pos");
  const selectedBranchId = await getSelectedBranchId(profile);
  const tenantId = await tenantFilter(profile);
  const supabase = await createClient();

  let activeQueueQuery = supabase
    .from("service_orders")
    .select("id", { count: "exact", head: true })
    .in("status", ["received", "in_progress", "ready"]);
  if (selectedBranchId) {
    activeQueueQuery = activeQueueQuery.eq("branch_id", selectedBranchId);
  } else if (tenantId) {
    activeQueueQuery = activeQueueQuery.eq("tenant_id", tenantId);
  }

  let customersQuery = supabase
    .from("customers")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(2000);
  if (tenantId) {
    customersQuery = customersQuery.eq("tenant_id", tenantId);
  }

  const [
    { count: activeQueueCount },
    { data: rawCustomers },
    catalog,
    shopProfile,
    dropoffPartners,
    cashierPins,
    activeCashierName,
  ] = await Promise.all([
    activeQueueQuery,
    customersQuery,
    fetchShopServices(),
    fetchShopProfile(),
    fetchDropoffPartners(false),
    fetchCashierPins(selectedBranchId),
    getActiveCashierName(),
  ]);

  const customers: CustomerQuickOption[] = (rawCustomers ?? [])
    .filter((c) => Boolean(c.name && c.phone))
    .map((c) => {
      const ext = c as Record<string, unknown>;
      return {
        id: c.id,
        name: text(c.name).trim(),
        phone: text(c.phone).trim(),
        visits: Math.max(0, Math.floor(Number(ext.legacy_visits ?? 0))),
        totalSpent: Math.max(0, Number(ext.legacy_spent ?? 0)),
        customerTag: ext.customer_tag ? String(ext.customer_tag) : null,
        preferredLang: ext.preferred_lang === "en" ? "en" : "th",
      };
    });

  const isFirstTenant = tenantId === "00000000-0000-0000-0000-000000000001";

  return (
    <PosClient
      services={catalog}
      customers={customers}
      shopProfile={shopProfile}
      dropoffPartners={dropoffPartners}
      activeQueueCount={activeQueueCount ?? 0}
      canManageServices={canWrite(profile.role, "pos", profile.module_permissions)}
      allowLegacyCatalog={isFirstTenant}
      branchId={selectedBranchId}
      cashierPins={cashierPins}
      initialActiveCashier={activeCashierName}
      fallbackUserName={profile.display_name || profile.username || "Admin"}
      isAdmin={profile.role === "admin" || profile.role === "super_admin"}
    />
  );
}
