import Link from "next/link";
import { text } from "@/lib/db-rows";
import { requireProfile, requireAdmin, requireModuleView } from "@/lib/auth";
import { canView } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Users,
  ShieldCheck,
  Send,
  PackagePlus,
  Key,
  DatabaseBackup,
} from "lucide-react";
import { TelegramTokenForm } from "../admin/settings/telegram-token-form";
import { BranchChatIdForm } from "../admin/settings/branch-chat-id-form";
import { PermissionMatrix } from "../admin/settings/permission-matrix";
import { fetchShopProfile, fetchBackupHeartbeatEnabled } from "@/app/actions/shop-settings";
import { fetchManagedBranches } from "@/app/actions/branch";
import { fetchUsageCatalog, fetchUsageConfig } from "@/app/actions/service-usage";
import { ShopProfileForm } from "./shop-profile-form";
import { ServiceUsageForm } from "./service-usage-form";
import { BackupNotifyForm } from "./backup-notify-form";
import { BranchManager } from "@/components/branch-manager";
import { PageHeader } from "@/components/page-header";
import { SettingsNav } from "@/components/settings-nav";

export default async function SettingsPage() {
  const profile = await requireProfile();
  requireAdmin(profile);
  requireModuleView(profile, "settings");
  const canViewUsers = canView(profile.role, "users", profile.module_permissions);
  const canViewAudit = canView(profile.role, "audit", profile.module_permissions);
  const canViewItems = canView(profile.role, "items", profile.module_permissions);

  const supabase = await createClient();
  const [{ data: statusRows }, { data: branches }, shopProfile, backupNotifyEnabled, managed, usageConfig, usageCatalog] = await Promise.all([
    supabase.rpc("fn_integration_secret_status", { p_key: "telegram_bot_token" }),
    supabase.from("branches").select("id, name, telegram_chat_id").eq("is_active", true).order("name"),
    fetchShopProfile(),
    fetchBackupHeartbeatEnabled(),
    fetchManagedBranches(),
    fetchUsageConfig(),
    fetchUsageCatalog(),
  ]);

  const status = statusRows?.[0] ?? { is_set: false, value_suffix: null, updated_at: null };

  return (
    <div className="space-y-6">
      <PageHeader
        title="ตั้งค่า"
        description="ข้อมูลร้าน หัวบิล เลขผู้เสียภาษี สาขา ผู้ใช้ และการแจ้งเตือน"
      />
      <SettingsNav role={profile.role} permissions={profile.module_permissions} />

      {/* ── Shop Branding & Tax Profile Form ── */}
      <ShopProfileForm initialProfile={shopProfile} />

      <ServiceUsageForm initialConfig={usageConfig} services={usageCatalog.services} items={usageCatalog.items} />

      <BranchManager
        branches={managed.branches}
        tenants={managed.tenants}
        isSuperAdmin={profile.role === "super_admin"}
      />

      {/* ── Quick Admin Links ── */}
      {(canViewUsers || canViewAudit || canViewItems) && (
      <div className="grid gap-4 sm:grid-cols-3">
        {canViewUsers && (
        <Link href="/admin/users" className="group">
          <Card className="border-slate-200 p-5 transition-all hover:border-teal-400 hover:shadow-sm dark:border-slate-800">
            <div className="flex items-center gap-3.5">
              <div className="rounded-xl bg-teal-50 p-3 text-teal-600 group-hover:bg-teal-600 group-hover:text-white transition-all dark:bg-teal-950 dark:text-teal-400">
                <Users className="h-6 w-6" />
              </div>
              <div>
                <div className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-teal-600">
                  จัดการผู้ใช้ & สิทธิ์
                </div>
                <div className="text-xs text-slate-500">เชิญพนักงาน กำหนดสิทธิ์ และสาขา</div>
              </div>
            </div>
          </Card>
        </Link>
        )}

        {canViewAudit && (
        <Link href="/admin/audit" className="group">
          <Card className="border-slate-200 p-5 transition-all hover:border-teal-400 hover:shadow-sm dark:border-slate-800">
            <div className="flex items-center gap-3.5">
              <div className="rounded-xl bg-teal-50 p-3 text-teal-600 group-hover:bg-teal-600 group-hover:text-white transition-all dark:bg-teal-950 dark:text-teal-400">
                <ShieldCheck className="h-6 w-6" />
              </div>
              <div>
                <div className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-teal-600">
                  Audit Log ตรวจสอบ
                </div>
                <div className="text-xs text-slate-500">ประวัติความปลอดภัยที่ลบ/แก้ไม่ได้</div>
              </div>
            </div>
          </Card>
        </Link>
        )}

        {canViewItems && (
        <Link href="/admin/items" className="group">
          <Card className="border-slate-200 p-5 transition-all hover:border-teal-400 hover:shadow-sm dark:border-slate-800">
            <div className="flex items-center gap-3.5">
              <div className="rounded-xl bg-teal-50 p-3 text-teal-600 group-hover:bg-teal-600 group-hover:text-white transition-all dark:bg-teal-950 dark:text-teal-400">
                <PackagePlus className="h-6 w-6" />
              </div>
              <div>
                <div className="font-bold text-sm text-slate-900 dark:text-white group-hover:text-teal-600">
                  แคตตาล็อกสินค้ากลาง
                </div>
                <div className="text-xs text-slate-500">เพิ่ม/แก้ไขรายการสินค้าและน้ำยา</div>
              </div>
            </div>
          </Card>
        </Link>
        )}
      </div>
      )}

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Telegram Low-Stock Notification (7 cols) */}
        <div className="lg:col-span-7 space-y-6">
          <Card className="border-slate-200 shadow-xs dark:border-slate-800">
            <CardHeader className="border-b border-slate-100 dark:border-slate-800 pb-4">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Send className="h-4 w-4 text-teal-600" />
                การแจ้งเตือนสต๊อกต่ำ — Telegram Bot
              </CardTitle>
              <CardDescription>
                ระบบจะส่งข้อความเข้ากลุ่มพนักงานอัตโนมัติเมื่อสินค้ามีจำนวนต่ำกว่าเกณฑ์
              </CardDescription>
            </CardHeader>
            <CardContent className="p-6 space-y-6">
              <TelegramTokenForm status={status} />

              <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
                <div className="text-xs font-bold uppercase tracking-wider text-slate-500">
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
                  <p className="text-sm text-slate-400">ยังไม่มีสาขาในระบบ</p>
                )}
              </div>
            </CardContent>
          </Card>

          {/* แจ้งเตือนสำรองข้อมูลกลางดึก — คนละเรื่องกับแจ้งเตือนสต๊อกต่ำด้านบน */}
          <Card className="border-slate-200 shadow-xs dark:border-slate-800">
            <CardHeader className="border-b border-slate-100 dark:border-slate-800 pb-4">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <DatabaseBackup className="h-4 w-4 text-teal-600" />
                การแจ้งเตือนสำรองข้อมูลกลางดึก
              </CardTitle>
              <CardDescription>
                ระบบสำรองฐานข้อมูลอัตโนมัติทุกคืนตี 3 และส่งออก CSV รายเดือนตี 4 —
                ตั้งได้ว่าจะให้ส่งข้อความตอน “สำเร็จ” เข้ากลุ่มพนักงานหรือไม่
              </CardDescription>
            </CardHeader>
            <CardContent className="p-6">
              <BackupNotifyForm initialEnabled={backupNotifyEnabled} />
            </CardContent>
          </Card>
        </div>

        {/* Permission Matrix (5 cols) */}
        <div className="lg:col-span-5 space-y-6">
          <Card className="border-slate-200 shadow-xs dark:border-slate-800">
            <CardHeader className="border-b border-slate-100 dark:border-slate-800 pb-4">
              <CardTitle className="text-base font-bold flex items-center gap-2">
                <Key className="h-4 w-4 text-teal-600" />
                แผนผังสิทธิ์การใช้งาน (RBAC)
              </CardTitle>
              <CardDescription>สิทธิ์ระดับฐานข้อมูล (PostgreSQL RLS)</CardDescription>
            </CardHeader>
            <CardContent className="p-4">
              <PermissionMatrix />
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
