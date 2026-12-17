import { requireProfile } from "@/lib/auth";
import { withId, text } from "@/lib/db-rows";
import { getSelectedBranchId, getActiveBranches } from "@/lib/branch";
import { resolveBranchVat } from "@/lib/branch-vat";
import { countLowStockAlerts } from "@/lib/low-stock-count";
import { mainNavItemsFor, ROLE_LABEL } from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { logout } from "@/app/actions/auth";
import { Toaster } from "@/components/ui/sonner";
import { BranchPicker, type BranchOption } from "@/components/branch-picker";
import { MainNav } from "@/components/main-nav";
import { MobileNav } from "@/components/mobile-nav";
import { MobileBottomNav } from "@/components/mobile-bottom-nav";
import { PwaProvider } from "@/components/pwa-provider";
import { ThemeToggle } from "@/components/theme-toggle";
import { BrandMark } from "@/components/brand-mark";
import { LogOut, UserCircle } from "lucide-react";
import Link from "next/link";
import { createAdminClient } from "@/lib/supabase/admin";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const profile = await requireProfile();
  const rawMainNav = mainNavItemsFor(profile.role, profile.module_permissions);
  const [selectedBranchId, branches, lowStockCount, vatCtx] = await Promise.all([
    getSelectedBranchId(profile),
    getActiveBranches(),
    getSelectedBranchId(profile).then((id) => countLowStockAlerts(profile, id).catch(() => 0)),
    resolveBranchVat(profile).catch(() => ({
      branchId: null,
      branchName: null,
      vatRegistered: false,
      branchSelected: false,
    })),
  ]);
  // ซ่อนเมนูภาษี/ออกเอกสารภาษีอัตโนมัติเมื่อเลือกสาขาที่ยังไม่จด VAT (เช่น สาขาวัดกู่เต้า)
  // เพื่อให้หน้าจอโล่งขึ้น — สลับไปสาขาที่จด VAT หรือ "ทุกสาขา" เมนูจะกลับมาทันที
  const hideVatMenus = vatCtx.branchSelected && !vatCtx.vatRegistered;
  const mainNav = hideVatMenus
    ? rawMainNav.filter((m) => m.key !== "tax-filing" && m.key !== "invoicing")
    : rawMainNav;

  const branchRows = withId(branches);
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

  const avatarLetter = profile.display_name.trim().slice(0, 1) || "?";
  const canPickBranch =
    profile.role === "admin" || profile.role === "super_admin" || branchOptions.length > 1;
  const allowAllBranches =
    profile.role === "super_admin" || (profile.role === "admin" && distinctTenantIds.size <= 1);
  const branchPicker = canPickBranch ? (
    <BranchPicker
      branches={branchOptions}
      selectedBranchId={selectedBranchId}
      allowAll={allowAllBranches}
    />
  ) : null;

  const alerts = { inventory: lowStockCount };

  return (
    <div
      id="app-shell"
      className="flex min-h-svh max-w-full flex-col overflow-x-clip bg-[#F7F6F2] text-[#1C1917] antialiased dark:bg-[#111312] dark:text-[#F5F5F0]"
    >
      <PwaProvider />
      <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur-md print:hidden">
        <div className="mx-auto flex h-15 max-w-7xl min-w-0 items-center gap-2.5 px-3 sm:gap-3 sm:px-6">
          <MobileNav
            items={mainNav}
            alerts={alerts}
            brandName="DD Care Studio"
            roleBadge={ROLE_LABEL[profile.role]}
            displayName={profile.display_name}
            branchPicker={
              branchPicker ? (
                <BranchPicker
                  branches={branchOptions}
                  selectedBranchId={selectedBranchId}
                  allowAll={allowAllBranches}
                  fullWidth
                />
              ) : null
            }
          />

          <Link href="/dashboard" className="flex min-w-0 items-center gap-2.5 group">
            <BrandMark size="md" />
            <span className="min-w-0">
              <span className="block truncate text-sm font-semibold tracking-tight text-foreground">
                DD Care Studio
              </span>
              <span className="hidden sm:block truncate text-[10px] leading-3 text-muted-foreground">
                Shoes · Bags · Hats · Luxury
              </span>
            </span>
          </Link>

          <div className="hidden min-w-0 flex-1 pl-2 lg:block">
            <MainNav items={mainNav} alerts={alerts} />
          </div>

          <div className="ml-auto flex shrink-0 items-center gap-1.5">
            {branchPicker ? <div className="hidden lg:block">{branchPicker}</div> : null}

            <Link
              href="/account"
              title="บัญชีของฉัน (เปลี่ยนรหัสผ่าน)"
              className="hidden h-9 items-center gap-2 rounded-lg border border-border bg-background px-2 transition-colors hover:bg-muted/70 md:flex"
            >
              <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-[#14532D] text-[11px] font-semibold text-white dark:bg-emerald-600">
                {avatarLetter}
              </span>
              <span className="max-w-28 truncate text-[13px] font-medium text-foreground">
                {profile.display_name}
              </span>
            </Link>

            <Link
              href="/account"
              title="บัญชีของฉัน (เปลี่ยนรหัสผ่าน)"
              className="flex h-9 w-9 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground md:hidden"
            >
              <UserCircle className="h-4 w-4" />
            </Link>

            <ThemeToggle />

            <form action={logout}>
              <Button
                type="submit"
                variant="ghost"
                size="sm"
                className="h-9 w-9 rounded-lg p-0 text-muted-foreground transition-colors hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/30 dark:hover:text-rose-400"
                title="ออกจากระบบ"
              >
                <LogOut className="h-4 w-4" />
              </Button>
            </form>
          </div>
        </div>
      </header>

      {/* ── Main Content (extra bottom space on mobile for MobileBottomNav) ── */}
      <main className="min-w-0 flex-1 overflow-x-clip px-3 py-4 pb-24 sm:px-6 sm:py-6 lg:pb-8">
        <div className="mx-auto min-w-0 max-w-7xl">{children}</div>
      </main>

      <MobileBottomNav items={mainNav} alerts={alerts} />
      <Toaster />
    </div>
  );
}
