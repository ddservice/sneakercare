import { requireProfile } from "@/lib/auth";
import { withId, text } from "@/lib/db-rows";
import { getSelectedBranchId, getActiveBranches } from "@/lib/branch";
import { resolveBranchVat } from "@/lib/branch-vat";
import { getAppNotifications } from "@/lib/notifications";
import { mainNavItemsFor, ROLE_LABEL } from "@/lib/permissions";
import { buildSidebarSections } from "@/lib/sidebar-sections";
import { Toaster } from "@/components/ui/sonner";
import { BranchPicker, type BranchOption } from "@/components/branch-picker";
import { AppSidebar } from "@/components/app-sidebar";
import { MobileNav } from "@/components/mobile-nav";
import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import { NotificationBell } from "@/components/notification-bell";
import { AccountMenu } from "@/components/account-menu";
import { TopBarTitle } from "@/components/top-bar-title";
import { PwaProvider } from "@/components/pwa-provider";
import { BrandMark } from "@/components/brand-mark";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile();
  const rawMainNav = mainNavItemsFor(profile.role, profile.module_permissions);

  const [selectedBranchId, branches, vatCtx] = await Promise.all([
    getSelectedBranchId(profile),
    getActiveBranches(),
    resolveBranchVat(profile).catch(() => ({
      branchId: null,
      branchName: null,
      vatRegistered: false,
      branchSelected: false,
    })),
  ]);

  const branchRows = withId(branches);
  const allowedBranchIds = branchRows.map((b) => b.id);

  // ดึงแจ้งเตือนแบบแยกสิทธิ์ตามตำแหน่ง (Staff ไม่ได้รับแจ้งเตือนผู้บริหารจาก server เลย)
  const notifications = await getAppNotifications(
    profile,
    selectedBranchId,
    allowedBranchIds
  ).catch(() => ({
    items: [],
    totalCount: 0,
    criticalCount: 0,
    lowStockCount: 0,
    overdueOrderCount: 0,
  }));

  // ซ่อนเมนูออกใบกำกับภาษีอัตโนมัติเมื่อเลือกสาขาที่ยังไม่จด VAT (เช่น สาขาวัดกู่เต้า)
  // แต่คงเมนูยื่นภาษี (/tax-filing) ไว้เพราะนิติบุคคลที่ไม่จด VAT ยังต้องพิมพ์ 50 ทวิ และยื่น ภ.ง.ด.3/53
  const hideVatMenus = vatCtx.branchSelected && !vatCtx.vatRegistered;
  const mainNav = hideVatMenus
    ? rawMainNav.filter((m) => m.key !== "invoicing")
    : rawMainNav;

  const sidebarSections = buildSidebarSections(mainNav, profile.role);

  const distinctTenantIds = new Set(
    branchRows.map((b) => b.tenant_id).filter((t): t is string => Boolean(t))
  );
  const needsTenantNames =
    (profile.role === "super_admin" || distinctTenantIds.size > 1) && branchRows.length > 0;

  let branchOptions: BranchOption[] = branchRows.map((b) => ({ id: b.id, name: text(b.name) }));
  if (needsTenantNames) {
    const adminDbForNames = createAdminClient();
    const { data: tenantRows } = await adminDbForNames
      .from("tenants")
      .select("id, name")
      .in("id", [...distinctTenantIds]);
    const tenantNameById = new Map((tenantRows ?? []).map((t) => [t.id, t.name]));
    branchOptions = branchRows.map((b) => ({
      id: b.id,
      name: text(b.name),
      tenantName: (b.tenant_id ? tenantNameById.get(b.tenant_id) : undefined) ?? "?",
    }));
  }

  const canPickBranch =
    profile.role === "admin" || profile.role === "super_admin" || branchOptions.length > 1;
  const allowAllBranches =
    profile.role === "super_admin" || (profile.role === "admin" && distinctTenantIds.size <= 1);

  const activeBranchLabel = selectedBranchId
    ? branchOptions.find((b) => b.id === selectedBranchId)?.name ?? "สาขาที่เลือก"
    : "ทุกสาขา";

  const alerts = {
    inventory: notifications.lowStockCount,
    queue: notifications.overdueOrderCount,
  };

  return (
    <div
      id="app-shell"
      className="flex min-h-svh max-w-full bg-[#F7F6F2] text-[#1C1917] antialiased dark:bg-[#111312] dark:text-[#F5F5F0]"
    >
      <PwaProvider />

      {/* ── Desktop Collapsible Sidebar (lg+) ── */}
      <AppSidebar sections={sidebarSections} alerts={alerts} />

      {/* ── Main Column: Compact Top Bar + Workspace + Mobile Bottom Nav ── */}
      <div className="flex min-w-0 flex-1 flex-col overflow-x-clip">
        <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur-md print:hidden">
          <div className="mx-auto flex h-14 max-w-7xl min-w-0 items-center justify-between gap-2 px-3 sm:px-6">
            {/* Left: Mobile Hamburger + Mobile Branch Pill (or Brand) / Desktop Page Title */}
            <div className="flex min-w-0 items-center gap-2 sm:gap-3">
              <MobileNav
                sections={sidebarSections}
                alerts={alerts}
                brandName="DD Care Studio"
                roleBadge={ROLE_LABEL[profile.role]}
                displayName={profile.display_name}
                branchPicker={
                  canPickBranch ? (
                    <BranchPicker
                      branches={branchOptions}
                      selectedBranchId={selectedBranchId}
                      allowAll={allowAllBranches}
                      fullWidth
                      align="start"
                    />
                  ) : null
                }
              />

              {/* บนมือถือแสดงปุ่มสลับสาขาตรงแถบบนเลย เพื่อไม่ให้ลงข้อมูลผิดบริษัท */}
              {canPickBranch ? (
                <div className="min-w-0 lg:hidden">
                  <BranchPicker
                    branches={branchOptions}
                    selectedBranchId={selectedBranchId}
                    allowAll={allowAllBranches}
                    compact
                    align="start"
                  />
                </div>
              ) : (
                <Link
                  href="/dashboard"
                  className="flex min-w-0 items-center gap-2 lg:hidden"
                >
                  <BrandMark size="sm" />
                  <span className="truncate text-sm font-semibold tracking-tight text-foreground">
                    DD Care Studio
                  </span>
                </Link>
              )}

              <TopBarTitle />
            </div>

            {/* Right: Desktop Branch Picker + Role-Scoped Notification Bell + Consolidated Account Menu */}
            <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
              {canPickBranch ? (
                <div className="hidden lg:block">
                  <BranchPicker
                    branches={branchOptions}
                    selectedBranchId={selectedBranchId}
                    allowAll={allowAllBranches}
                    align="end"
                  />
                </div>
              ) : null}

              <NotificationBell
                items={notifications.items}
                branchLabel={activeBranchLabel}
              />

              <AccountMenu
                displayName={profile.display_name}
                roleLabel={ROLE_LABEL[profile.role]}
              />
            </div>
          </div>
        </header>

        <main className="min-w-0 flex-1 overflow-x-clip px-3 py-4 pb-24 sm:px-6 sm:py-6 lg:pb-8">
          <div className="mx-auto min-w-0 max-w-7xl">{children}</div>
        </main>

        <MobileBottomNav items={mainNav} alerts={alerts} />
        <Toaster />
      </div>
    </div>
  );
}
