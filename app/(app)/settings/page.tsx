import { text } from "@/lib/db-rows";
import { requireProfile, requireAdmin, requireModuleView } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Send,
  Key,
  DatabaseBackup,
  ChevronDown,
  SlidersHorizontal,
  ShieldCheck,
} from "lucide-react";
import { TelegramTokenForm } from "../admin/settings/telegram-token-form";
import { BranchChatIdForm } from "../admin/settings/branch-chat-id-form";
import { PermissionMatrix } from "../admin/settings/permission-matrix";
import { fetchShopProfile, fetchBackupHeartbeatEnabled } from "@/app/actions/shop-settings";
import { fetchManagedBranches } from "@/app/actions/branch";
import { fetchUsageCatalog, fetchUsageConfig } from "@/app/actions/service-usage";
import { fetchSlipVerifierStatus } from "@/app/actions/pos-slip";
import { ShopProfileForm } from "./shop-profile-form";
import { ServiceUsageForm } from "./service-usage-form";
import { BackupNotifyForm } from "./backup-notify-form";
import { SlipVerifierForm } from "./slip-verifier-form";
import { QrStandeeCard } from "@/components/qr-standee-card";
import { BranchManager } from "@/components/branch-manager";
import { PageHeader } from "@/components/page-header";
import { SettingsNav } from "@/components/settings-nav";

export default async function SettingsPage() {
  const profile = await requireProfile();
  requireAdmin(profile);
  requireModuleView(profile, "settings");

  const supabase = await createClient();
  const [{ data: statusRows }, { data: branches }, shopProfile, backupNotifyEnabled, managed, usageConfig, usageCatalog, slipStatus] = await Promise.all([
    supabase.rpc("fn_integration_secret_status", { p_key: "telegram_bot_token" }),
    supabase.from("branches").select("id, name, telegram_chat_id").eq("is_active", true).order("name"),
    fetchShopProfile(),
    fetchBackupHeartbeatEnabled(),
    fetchManagedBranches(),
    fetchUsageConfig(),
    fetchUsageCatalog(),
    fetchSlipVerifierStatus(),
  ]);

  const status = statusRows?.[0] ?? { is_set: false, value_suffix: null, updated_at: null };

  return (
    <div className="space-y-6">
      <PageHeader
        title="ตั้งค่า"
        description="ข้อมูลร้าน โลโก้ เลขผู้เสียภาษี PromptPay สาขา และการแจ้งเตือนระบบ"
      />
      <SettingsNav role={profile.role} permissions={profile.module_permissions} />

      {/* ── Core Settings: Shop Branding, Tax & PromptPay ── */}
      <ShopProfileForm initialProfile={shopProfile} />

      {/* ── Printable Counter QR Payment Standee (Static PromptPay QR) ── */}
      <QrStandeeCard profile={shopProfile} />

      {/* ── Branches & Tenants ── */}
      <BranchManager
        branches={managed.branches}
        tenants={managed.tenants}
        isSuperAdmin={profile.role === "super_admin"}
      />

      {/* ── Slip Verification (SlipOK / EasySlip) ── */}
      <details className="group rounded-xl border border-border bg-card">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-sm font-semibold text-foreground select-none hover:bg-muted/40">
          <span className="flex items-center gap-2.5">
            <ShieldCheck className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
            <span>ตรวจสลิปโอนเงินอัตโนมัติหน้า POS (SlipOK / EasySlip)</span>
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="border-t border-border p-5">
          <SlipVerifierForm initialStatus={slipStatus} />
        </div>
      </details>

      {/* ── Notifications & Backups (Collapsible Disclosure) ── */}
      <details className="group rounded-xl border border-border bg-card">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-sm font-semibold text-foreground select-none hover:bg-muted/40">
          <span className="flex items-center gap-2.5">
            <Send className="h-4 w-4 text-[#14532D] dark:text-emerald-400" />
            <span>การแจ้งเตือน Telegram และสำรองข้อมูลอัตโนมัติ</span>
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="grid gap-6 border-t border-border p-5 lg:grid-cols-2">
          <Card className="border-border shadow-none">
            <CardHeader className="border-b border-border pb-3">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <Send className="h-4 w-4 text-muted-foreground" />
                แจ้งเตือนสต๊อกต่ำ — Telegram Bot
              </CardTitle>
              <CardDescription className="text-xs">
                ส่งข้อความเข้ากลุ่มสาขาอัตโนมัติเมื่อสินค้าที่เปิดแจ้งเตือนต่ำกว่าขั้นต่ำ
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-5 p-4">
              <TelegramTokenForm status={status} />
              <div className="space-y-3 border-t border-border pt-4">
                <div className="text-xs font-semibold text-muted-foreground">
                  Chat ID ของกลุ่ม Telegram ต่อสาขา
                </div>
                {(branches ?? []).map((branch) => (
                  <BranchChatIdForm
                    key={branch.id}
                    branchId={text(branch.id)}
                    branchName={text(branch.name)}
                    currentChatId={branch.telegram_chat_id}
                  />
                ))}
                {(!branches || branches.length === 0) && (
                  <p className="text-xs text-muted-foreground">ยังไม่มีสาขาในระบบ</p>
                )}
              </div>
            </CardContent>
          </Card>

          <Card className="border-border shadow-none">
            <CardHeader className="border-b border-border pb-3">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <DatabaseBackup className="h-4 w-4 text-muted-foreground" />
                แจ้งเตือนสำรองข้อมูลกลางดึก
              </CardTitle>
              <CardDescription className="text-xs">
                ระบบสำรองฐานข้อมูลอัตโนมัติทุกคืนตี 3 และส่งออก CSV รายเดือนตี 4
              </CardDescription>
            </CardHeader>
            <CardContent className="p-4">
              <BackupNotifyForm initialEnabled={backupNotifyEnabled} />
            </CardContent>
          </Card>
        </div>
      </details>

      {/* ── Advanced & Reference (Collapsed by Default) ── */}
      <details className="group rounded-xl border border-border bg-card">
        <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-sm font-semibold text-foreground select-none hover:bg-muted/40">
          <span className="flex items-center gap-2.5">
            <SlidersHorizontal className="h-4 w-4 text-muted-foreground" />
            <span>ตั้งค่าขั้นสูงและแผนผังสิทธิ์ (RBAC / สูตรตัดสต๊อกฉบับร่าง)</span>
          </span>
          <ChevronDown className="h-4 w-4 shrink-0 text-muted-foreground transition-transform group-open:rotate-180" />
        </summary>
        <div className="space-y-6 border-t border-border p-5">
          <ServiceUsageForm
            initialConfig={usageConfig}
            services={usageCatalog.services}
            items={usageCatalog.items}
          />
          <Card className="border-border shadow-none">
            <CardHeader className="border-b border-border pb-3">
              <CardTitle className="flex items-center gap-2 text-sm font-semibold">
                <Key className="h-4 w-4 text-muted-foreground" />
                แผนผังสิทธิ์การใช้งานตามบทบาท (RBAC)
              </CardTitle>
              <CardDescription className="text-xs">
                สิทธิ์พื้นฐานระดับฐานข้อมูล (PostgreSQL RLS) — กำหนดสิทธิ์รายเมนูเพิ่มเติมได้ที่แท็บ «ผู้ใช้และสิทธิ์»
              </CardDescription>
            </CardHeader>
            <CardContent className="overflow-x-auto p-4">
              <PermissionMatrix />
            </CardContent>
          </Card>
        </div>
      </details>
    </div>
  );
}
