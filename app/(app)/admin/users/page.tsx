import { requireProfile, requireAdmin, requireModuleView } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActiveBranches } from "@/lib/branch";
import {
  ALL_MODULE_KEYS,
  APP_MODULES,
  ROLE_LABEL,
  type ModuleKey,
  type ModulePermissionMap,
  type Role,
} from "@/lib/permissions";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import {
  BranchAccessForm,
  EditUserForm,
  InviteUserForm,
  ModulePermissionsForm,
  UserAccountActions,
  type BranchOption,
  type UserRow,
} from "./user-forms";
import { withId, text, bool } from "@/lib/db-rows";
import { PageHeader } from "@/components/page-header";
import { SettingsNav } from "@/components/settings-nav";

export default async function AdminUsersPage() {
  const profile = await requireProfile();
  requireAdmin(profile);
  requireModuleView(profile, "users");
  const isSuperAdmin = profile.role === "super_admin";

  const supabase = await createClient();
  let users: UserRow[] = [];
  let branches: BranchOption[] = [];

  try {
    const [{ data: userRows }, branchRows] = await Promise.all([
      supabase
        .from("profiles")
        .select("id, username, display_name, role, branch_id, tenant_id, is_active")
        .order("display_name"),
      getActiveBranches().catch(() => []),
    ]);

    const emailById = new Map<string, string>();
    const accessByUser = new Map<string, string[]>();
    const permsByUser = new Map<string, ModulePermissionMap>();
    const tenantNameById = new Map<string, string>();

    try {
      const admin = createAdminClient();
      const [{ data: authList }, accessRes, tenantRes, permRes] = await Promise.all([
        admin.auth.admin.listUsers({ perPage: 1000 }),
        isSuperAdmin
          ? admin.from("user_branch_access").select("user_id, branch_id")
          : Promise.resolve({ data: [] as { user_id: string; branch_id: string }[] }),
        isSuperAdmin
          ? admin.from("tenants").select("id, name")
          : Promise.resolve({ data: [] as { id: string; name: string }[] }),
        isSuperAdmin
          ? admin.from("user_module_permissions").select("user_id, module_key, can_view, can_write")
          : Promise.resolve({
              data: [] as { user_id: string; module_key: string; can_view: boolean; can_write: boolean }[],
            }),
      ]);
      for (const u of authList?.users ?? []) {
        if (u.email) emailById.set(u.id, u.email);
      }
      for (const row of accessRes.data ?? []) {
        const list = accessByUser.get(row.user_id) ?? [];
        list.push(row.branch_id);
        accessByUser.set(row.user_id, list);
      }
      const validKeySet = new Set<string>(ALL_MODULE_KEYS);
      for (const row of permRes.data ?? []) {
        if (!validKeySet.has(row.module_key)) continue;
        const map = permsByUser.get(row.user_id) ?? {};
        map[row.module_key as ModuleKey] = {
          can_view: Boolean(row.can_view),
          can_write: Boolean(row.can_write),
        };
        permsByUser.set(row.user_id, map);
      }
      for (const t of tenantRes.data ?? []) {
        tenantNameById.set(t.id, t.name);
      }
    } catch {
      // non-fatal
    }

    users = (userRows ?? []).map((u) => ({
      id: u.id,
      username: text(u.username),
      display_name: text(u.display_name) || text(u.username) || "ผู้ใช้",
      role: (u.role ?? "staff") as UserRow["role"],
      branch_id: u.branch_id,
      tenant_id: u.tenant_id ?? null,
      is_active: bool(u.is_active, true),
      email: emailById.get(u.id) ?? null,
      granted_branch_ids: accessByUser.get(u.id) ?? [],
      module_permissions: permsByUser.get(u.id) ?? {},
    }));
    branches = withId(branchRows).map((b) => ({
      id: b.id,
      name: text(b.name),
      tenantName: b.tenant_id ? tenantNameById.get(b.tenant_id) : undefined,
    }));
  } catch {
    users = [];
    branches = [];
  }

  const branchById = new Map(branches.map((branch) => [branch.id, branch]));

  function renderBranchAccessSummary(user: UserRow) {
    if (user.role === "super_admin") {
      return (
        <Badge variant="outline" className="border-[#D5E6DA] bg-[#EEF5F0] text-[11px] text-[#14532D] dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300">
          ทุกสาขา (Super Admin)
        </Badge>
      );
    }
    if (user.granted_branch_ids.length > 0) {
      return (
        <div className="flex flex-wrap gap-1">
          {user.granted_branch_ids.map((bid) => (
            <Badge
              key={bid}
              variant="outline"
              className="border-[#D5E6DA] bg-[#EEF5F0] text-[11px] font-medium text-[#14532D] dark:border-emerald-800/60 dark:bg-emerald-950/50 dark:text-emerald-300"
            >
              {branchById.get(bid)?.name ?? "สาขา"}
            </Badge>
          ))}
        </div>
      );
    }
    const homeName = user.branch_id ? branchById.get(user.branch_id)?.name : null;
    return (
      <span className="text-xs text-muted-foreground">
        {homeName ? `${homeName} (ค่าเริ่มต้น)` : "ทุกสาขาในกิจการ"}
      </span>
    );
  }

  const moduleLabelByKey = new Map<string, string>(
    APP_MODULES.map((m) => [m.key, m.key === "audit" ? "ประวัติการใช้งาน" : m.label])
  );

  function renderModulePermSummary(user: UserRow) {
    if (user.role === "super_admin") {
      return <span className="text-xs text-muted-foreground">ทุกเมนู</span>;
    }
    const entries = Object.entries(user.module_permissions);
    if (entries.length === 0) {
      return <span className="text-xs text-muted-foreground">ตามบทบาท</span>;
    }
    const hidden = entries
      .filter(([, p]) => p && !p.can_view)
      .map(([k]) => moduleLabelByKey.get(k) ?? k);
    const readonly = entries
      .filter(([, p]) => p && p.can_view && !p.can_write)
      .map(([k]) => moduleLabelByKey.get(k) ?? k);
    return (
      <div className="flex flex-wrap gap-1">
        {hidden.length > 0 && (
          <Badge
            variant="outline"
            className="border-rose-200 bg-rose-50 text-[11px] font-medium text-rose-700 dark:border-rose-900 dark:bg-rose-950/40 dark:text-rose-300"
          >
            ซ่อน: {hidden.length <= 2 ? hidden.join(", ") : `${hidden.length} เมนู`}
          </Badge>
        )}
        {readonly.length > 0 && (
          <Badge
            variant="outline"
            className="border-amber-200 bg-amber-50 text-[11px] font-medium text-amber-800 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-300"
          >
            ดูอย่างเดียว: {readonly.length <= 2 ? readonly.join(", ") : `${readonly.length} เมนู`}
          </Badge>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <PageHeader
        title="ผู้ใช้และสิทธิ์"
        description={
          isSuperAdmin
            ? "เชิญบัญชี กำหนดบทบาท สาขาที่มองเห็น และสิทธิ์เข้าถึงเมนูรายบุคคล"
            : "เชิญบัญชี กำหนดบทบาท และสาขาของกิจการนี้"
        }
        actions={<InviteUserForm branches={branches} />}
      />
      <SettingsNav role={profile.role} permissions={profile.module_permissions} />
      <Card>
        <CardContent className="p-0 sm:pt-4">
          {/* Mobile Card View (< md) */}
          <div className="divide-y divide-border md:hidden">
            {users.map((user) => (
              <div key={user.id} className="space-y-2.5 p-4">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-semibold text-sm text-foreground">{user.display_name}</div>
                    <div className="truncate text-xs text-muted-foreground">
                      {user.email ?? user.username} · {ROLE_LABEL[user.role as Role] ?? user.role}
                    </div>
                  </div>
                  <Badge variant={user.is_active ? "default" : "outline"}>
                    {user.is_active ? "ใช้งานอยู่" : "ปิดใช้งาน"}
                  </Badge>
                </div>
                <div className="space-y-1">
                  <div className="text-[11px] font-medium text-muted-foreground">สาขาที่มองเห็นได้</div>
                  {renderBranchAccessSummary(user)}
                </div>
                {isSuperAdmin && (
                  <div className="space-y-1">
                    <div className="text-[11px] font-medium text-muted-foreground">สิทธิ์เมนู</div>
                    {renderModulePermSummary(user)}
                  </div>
                )}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {isSuperAdmin && user.role !== "super_admin" && (
                    <>
                      <BranchAccessForm user={user} branches={branches} />
                      <ModulePermissionsForm user={user} />
                    </>
                  )}
                  <EditUserForm user={user} branches={branches} />
                  <UserAccountActions user={user} />
                </div>
              </div>
            ))}
            {users.length === 0 && (
              <div className="px-4 py-10 text-center text-sm text-muted-foreground">
                ยังไม่มีผู้ใช้
              </div>
            )}
          </div>

          {/* Desktop Table View (>= md) */}
          <div className="hidden overflow-x-auto md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>ชื่อ</TableHead>
                  <TableHead>อีเมล / ชื่อผู้ใช้</TableHead>
                  <TableHead>บทบาท</TableHead>
                  <TableHead>สาขาที่มองเห็นได้</TableHead>
                  {isSuperAdmin && <TableHead>สิทธิ์เมนู</TableHead>}
                  <TableHead>สถานะ</TableHead>
                  <TableHead className="text-right">จัดการ</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {users.map((user) => (
                  <TableRow key={user.id}>
                    <TableCell className="font-medium">{user.display_name}</TableCell>
                    <TableCell>
                      <div className="text-sm">{user.email ?? "—"}</div>
                      <div className="text-xs text-muted-foreground">{user.username}</div>
                    </TableCell>
                    <TableCell>{ROLE_LABEL[user.role as Role] ?? user.role}</TableCell>
                    <TableCell>{renderBranchAccessSummary(user)}</TableCell>
                    {isSuperAdmin && <TableCell>{renderModulePermSummary(user)}</TableCell>}
                    <TableCell>
                      <Badge variant={user.is_active ? "default" : "outline"}>
                        {user.is_active ? "ใช้งานอยู่" : "ปิดใช้งาน"}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right">
                      <div className="flex flex-wrap items-center justify-end gap-2">
                        {isSuperAdmin && user.role !== "super_admin" && (
                          <>
                            <BranchAccessForm user={user} branches={branches} />
                            <ModulePermissionsForm user={user} />
                          </>
                        )}
                        <EditUserForm user={user} branches={branches} />
                        <UserAccountActions user={user} />
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
                {users.length === 0 && (
                  <TableRow>
                    <TableCell colSpan={isSuperAdmin ? 7 : 6} className="text-center text-muted-foreground">
                      ยังไม่มีผู้ใช้
                    </TableCell>
                  </TableRow>
                )}
              </TableBody>
            </Table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
