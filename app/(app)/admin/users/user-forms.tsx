"use client";

import { useActionState, useState } from "react";
import {
  inviteUser,
  updateUser,
  updateUserBranchAccess,
  updateUserModulePermissions,
  sendPasswordReset,
  deleteUser,
  type UserActionState,
} from "@/app/actions/users";
import { Building2, Shield } from "lucide-react";
import {
  APP_MODULES,
  MODULE_PERMISSION_GROUPS,
  ROLE_LABEL,
  canView as roleCanView,
  canWrite as roleCanWrite,
  type ModuleKey,
  type ModulePermissionMap,
  type Role,
} from "@/lib/permissions";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import type { UserRole } from "@/lib/supabase/database.types";

export type BranchOption = { id: string; name: string; tenantName?: string };

export type UserRow = {
  id: string;
  username: string;
  display_name: string;
  role: UserRole;
  branch_id: string | null;
  tenant_id: string | null;
  is_active: boolean;
  email: string | null;
  granted_branch_ids: string[];
  module_permissions: ModulePermissionMap;
};

function BranchFields({
  branches,
  defaultRole,
  defaultBranchId,
}: {
  branches: BranchOption[];
  defaultRole?: UserRole;
  defaultBranchId?: string | null;
}) {
  return (
    <>
      <div className="flex flex-col gap-2">
        <Label htmlFor="role">บทบาท</Label>
        <Select name="role" required defaultValue={defaultRole ?? "staff"}>
          <SelectTrigger id="role" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="admin">Admin</SelectItem>
            <SelectItem value="co_admin">Co-Admin</SelectItem>
            <SelectItem value="staff">Staff</SelectItem>
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label htmlFor="branch_id">สาขา (Admin ปล่อยว่างได้)</Label>
        <Select name="branch_id" defaultValue={defaultBranchId ?? "none"}>
          <SelectTrigger id="branch_id" className="w-full">
            <SelectValue placeholder="ไม่ผูกสาขา" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="none">ไม่ผูกสาขา (Admin)</SelectItem>
            {branches.map((branch) => (
              <SelectItem key={branch.id} value={branch.id}>
                {branch.tenantName && branch.tenantName !== branch.name
                  ? `${branch.name} (${branch.tenantName})`
                  : branch.name}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </>
  );
}

export function InviteUserForm({ branches }: { branches: BranchOption[] }) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<UserActionState, FormData>(inviteUser, undefined);
  const [prev, setPrev] = useState(state);
  if (state !== prev) {
    setPrev(state);
    if (state?.success) setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button>เชิญผู้ใช้ใหม่</Button>} />
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>เชิญผู้ใช้ทางอีเมล</DialogTitle>
        </DialogHeader>
        <form action={action} className="flex flex-col gap-4">
          <div className="flex flex-col gap-2">
            <Label htmlFor="email">อีเมล</Label>
            <Input id="email" name="email" type="email" required />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="display_name">ชื่อที่แสดง</Label>
            <Input id="display_name" name="display_name" required />
          </div>
          <div className="flex flex-col gap-2">
            <Label htmlFor="username">ชื่อผู้ใช้ (ไม่กรอกจะใช้ส่วนหน้าอีเมล)</Label>
            <Input id="username" name="username" />
          </div>
          <BranchFields branches={branches} />
          {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
          <Button type="submit" disabled={pending}>
            {pending ? "กำลังส่งคำเชิญ..." : "ส่งคำเชิญ"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export function BranchAccessForm({
  user,
  branches,
}: {
  user: UserRow;
  branches: BranchOption[];
}) {
  const [open, setOpen] = useState(false);
  const initialSelected =
    user.granted_branch_ids.length > 0
      ? user.granted_branch_ids
      : user.branch_id
        ? [user.branch_id]
        : [];
  const [selected, setSelected] = useState<string[]>(initialSelected);
  const [state, action, pending] = useActionState<UserActionState, FormData>(
    updateUserBranchAccess,
    undefined
  );
  const [prev, setPrev] = useState(state);
  if (state !== prev) {
    setPrev(state);
    if (state?.success) setOpen(false);
  }

  function toggleBranch(id: string) {
    setSelected((cur) =>
      cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setSelected(initialSelected);
      }}
    >
      <DialogTrigger
        render={
          <Button size="sm" variant="outline" className="gap-1.5">
            <Building2 className="h-3.5 w-3.5" /> กำหนดสาขา
          </Button>
        }
      />
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>กำหนดสาขาที่เห็นได้ — {user.display_name}</DialogTitle>
        </DialogHeader>
        <div className="space-y-4">
          <p className="text-xs leading-relaxed text-muted-foreground">
            ติ๊กเลือกสาขาที่อนุญาตให้บัญชีนี้มองเห็นและสลับใช้งานได้ (หากไม่ติ๊กสาขาใด บัญชีนี้จะไม่เห็นสาขานั้นและไม่สามารถเข้าถึงข้อมูลได้)
          </p>

          <form action={action} className="space-y-4">
            <input type="hidden" name="user_id" value={user.id} />
            <input type="hidden" name="mode" value="custom" />
            <div className="max-h-64 space-y-1.5 overflow-y-auto pr-1">
              {branches.map((branch) => {
                const checked = selected.includes(branch.id);
                return (
                  <label
                    key={branch.id}
                    className={`flex cursor-pointer items-center gap-3 rounded-xl border px-3 py-2.5 text-sm transition-colors ${
                      checked
                        ? "border-[#14532D] bg-[#EEF5F0]/70 dark:border-emerald-500 dark:bg-emerald-950/35"
                        : "border-border bg-card hover:bg-muted/50"
                    }`}
                  >
                    <input
                      type="checkbox"
                      name="branch_ids"
                      value={branch.id}
                      checked={checked}
                      onChange={() => toggleBranch(branch.id)}
                      className="h-4 w-4 accent-[#14532D]"
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium text-foreground">
                        {branch.name}
                      </span>
                      {branch.tenantName && branch.tenantName !== branch.name && (
                        <span className="block truncate text-[11px] text-muted-foreground">
                          {branch.tenantName}
                        </span>
                      )}
                    </span>
                  </label>
                );
              })}
            </div>

            {state?.error && <p className="text-xs text-destructive">{state.error}</p>}

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <Button
                type="submit"
                disabled={pending || selected.length === 0}
                className="flex-1 bg-[#14532D] text-white hover:bg-[#166534] dark:bg-emerald-500 dark:text-[#0C1610]"
              >
                {pending ? "กำลังบันทึก..." : `บันทึกสิทธิ์ (${selected.length} สาขา)`}
              </Button>
            </div>
          </form>

          {user.granted_branch_ids.length > 0 && (
            <form action={action} className="border-t border-border pt-3">
              <input type="hidden" name="user_id" value={user.id} />
              <input type="hidden" name="mode" value="default" />
              <Button
                type="submit"
                variant="ghost"
                size="sm"
                disabled={pending}
                className="w-full text-xs text-muted-foreground hover:text-foreground"
              >
                รีเซ็ตกลับเป็นค่าเริ่มต้นตามกิจการหลัก
              </Button>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

const MODULE_DISPLAY_LABEL: Partial<Record<ModuleKey, string>> = {
  audit: "ประวัติการใช้งาน (Audit Log)",
  history: "ประวัติเคลื่อนไหวคลัง",
  "stock-in": "รับของเข้าคลัง",
  "purchase-history": "ประวัติซื้อ / ต้นทุนรวม",
  "stock-out": "เบิกใช้งาน / ของเสีย",
  adjustments: "ตรวจนับ / ปรับปรุงสต๊อก",
  settings: "ตั้งค่าร้านและเอกสาร",
  users: "จัดการผู้ใช้และสิทธิ์",
  items: "แคตตาล็อกสินค้ากลาง",
  reports: "รายงานและส่งออกบัญชี",
};

function buildInitialPermissionState(role: Role, overrides: ModulePermissionMap): Record<ModuleKey, { can_view: boolean; can_write: boolean }> {
  const result = {} as Record<ModuleKey, { can_view: boolean; can_write: boolean }>;
  for (const mod of APP_MODULES) {
    const canV = roleCanView(role, mod.key, overrides);
    const canW = roleCanWrite(role, mod.key, overrides);
    result[mod.key] = { can_view: canV, can_write: canW };
  }
  return result;
}

export function ModulePermissionsForm({ user }: { user: UserRow }) {
  const [open, setOpen] = useState(false);
  const role = user.role as Role;
  const [matrix, setMatrix] = useState(() =>
    buildInitialPermissionState(role, user.module_permissions)
  );
  const [state, action, pending] = useActionState<UserActionState, FormData>(
    updateUserModulePermissions,
    undefined
  );
  const [prev, setPrev] = useState(state);
  if (state !== prev) {
    setPrev(state);
    if (state?.success) setOpen(false);
  }

  const hasSavedOverrides = Object.keys(user.module_permissions).length > 0;

  let hiddenCount = 0;
  let readonlyCount = 0;
  for (const mod of APP_MODULES) {
    const defV = roleCanView(role, mod.key);
    const defW = roleCanWrite(role, mod.key);
    if (!defV) continue;
    const cur = matrix[mod.key];
    if (!cur?.can_view) hiddenCount += 1;
    else if (defW && !cur.can_write) readonlyCount += 1;
  }

  function setModuleAccess(key: ModuleKey, level: "hidden" | "view" | "write") {
    setMatrix((cur) => ({
      ...cur,
      [key]: {
        can_view: level !== "hidden",
        can_write: level === "write",
      },
    }));
  }

  function resetMatrixInUi() {
    setMatrix(buildInitialPermissionState(role, {}));
  }

  function applyPreset(preset: "pos_only" | "branch_manager_novat" | "full") {
    if (preset === "full") {
      resetMatrixInUi();
      return;
    }
    const allowedSet =
      preset === "pos_only"
        ? new Set<ModuleKey>(["pos", "inventory", "stock-out", "roster"])
        : null;
    const hiddenSet =
      preset === "branch_manager_novat"
        ? new Set<ModuleKey>(["invoicing", "tax-filing", "audit"])
        : null;

    const next = buildInitialPermissionState(role, {});
    for (const mod of APP_MODULES) {
      const defV = roleCanView(role, mod.key);
      const defW = roleCanWrite(role, mod.key);
      if (!defV) {
        next[mod.key] = { can_view: false, can_write: false };
        continue;
      }
      const keep = allowedSet
        ? allowedSet.has(mod.key)
        : hiddenSet
          ? !hiddenSet.has(mod.key)
          : true;
      next[mod.key] = {
        can_view: keep,
        can_write: keep && defW,
      };
    }
    setMatrix(next);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setMatrix(buildInitialPermissionState(role, user.module_permissions));
      }}
    >
      <DialogTrigger
        render={
          <Button size="sm" variant="outline" className="gap-1.5">
            <Shield className="h-3.5 w-3.5" /> กำหนดเมนู
          </Button>
        }
      />
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle className="flex flex-wrap items-center gap-2">
            <span>กำหนดสิทธิ์เมนู — {user.display_name}</span>
            <span className="rounded-md bg-muted px-2 py-0.5 text-xs font-medium text-muted-foreground">
              {ROLE_LABEL[role] ?? role}
            </span>
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-3.5">
          <div className="space-y-2">
            <p className="text-xs text-muted-foreground">
              เลือกชุดสิทธิ์ด่วน หรือกำหนดเองทีละเมนูด้านล่าง (ซ่อน / ดูอย่างเดียว / ดู + แก้ไข)
            </p>
            <div className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => applyPreset("pos_only")}
                className="h-8 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:border-[#14532D] hover:bg-[#EEF5F0] dark:hover:bg-emerald-950/40"
              >
                หน้าร้าน POS เท่านั้น
              </button>
              <button
                type="button"
                onClick={() => applyPreset("branch_manager_novat")}
                className="h-8 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-foreground transition-colors hover:border-[#14532D] hover:bg-[#EEF5F0] dark:hover:bg-emerald-950/40"
              >
                ผู้จัดการสาขา (ไม่จด VAT)
              </button>
              <button
                type="button"
                onClick={() => applyPreset("full")}
                className="h-8 rounded-lg border border-border bg-card px-2.5 text-xs font-medium text-[#14532D] transition-colors hover:bg-[#EEF5F0] dark:text-emerald-400 dark:hover:bg-emerald-950/40"
              >
                เปิดครบตามบทบาท
              </button>
            </div>
          </div>

          <form action={action} className="space-y-4">
            <input type="hidden" name="user_id" value={user.id} />
            <input type="hidden" name="mode" value="custom" />
            <input type="hidden" name="permissions_json" value={JSON.stringify(matrix)} />

            <div className="max-h-[55vh] space-y-4 overflow-y-auto pr-1">
              {MODULE_PERMISSION_GROUPS.map((group) => (
                <div key={group.id} className="space-y-1.5">
                  <div className="text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                    {group.label}
                  </div>
                  <div className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
                    {group.keys.map((key) => {
                      const mod = APP_MODULES.find((m) => m.key === key);
                      if (!mod) return null;
                      const defV = roleCanView(role, key);
                      const defW = roleCanWrite(role, key);
                      const cur = matrix[key] ?? { can_view: defV, can_write: defW };
                      const level: "hidden" | "view" | "write" = !cur.can_view
                        ? "hidden"
                        : cur.can_write
                          ? "write"
                          : "view";
                      const label = MODULE_DISPLAY_LABEL[key] ?? mod.label;

                      return (
                        <div
                          key={key}
                          className={`flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 text-xs ${
                            !defV ? "bg-muted/35 opacity-60" : ""
                          }`}
                        >
                          <div className="min-w-0 flex-1">
                            <span className="font-medium text-foreground">{label}</span>
                          </div>

                          {!defV ? (
                            <span className="shrink-0 rounded-md bg-muted px-2 py-1 text-[11px] text-muted-foreground">
                              {(mod.viewRoles as readonly string[]).includes("co_admin")
                                ? "ผู้ช่วย/แอดมินขึ้นไป"
                                : "เฉพาะแอดมิน"}
                            </span>
                          ) : defW ? (
                            <div className="inline-flex shrink-0 rounded-lg border border-border bg-muted/50 p-0.5 text-[11px]">
                              {(
                                [
                                  { id: "hidden", text: "ซ่อน" },
                                  { id: "view", text: "ดูอย่างเดียว" },
                                  { id: "write", text: "ดู + แก้ไข" },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => setModuleAccess(key, opt.id)}
                                  className={`h-7 rounded-md px-2 font-medium transition-colors ${
                                    level === opt.id
                                      ? opt.id === "hidden"
                                        ? "bg-rose-600 text-white"
                                        : opt.id === "view"
                                          ? "bg-amber-500 text-white"
                                          : "bg-[#14532D] text-white dark:bg-emerald-600"
                                      : "text-muted-foreground hover:text-foreground"
                                  }`}
                                >
                                  {opt.text}
                                </button>
                              ))}
                            </div>
                          ) : (
                            <div className="inline-flex shrink-0 rounded-lg border border-border bg-muted/50 p-0.5 text-[11px]">
                              {(
                                [
                                  { id: "hidden", text: "ซ่อน" },
                                  { id: "view", text: "ดูได้" },
                                ] as const
                              ).map((opt) => (
                                <button
                                  key={opt.id}
                                  type="button"
                                  onClick={() => setModuleAccess(key, opt.id)}
                                  className={`h-7 rounded-md px-2.5 font-medium transition-colors ${
                                    level === opt.id
                                      ? opt.id === "hidden"
                                        ? "bg-rose-600 text-white"
                                        : "bg-[#14532D] text-white dark:bg-emerald-600"
                                      : "text-muted-foreground hover:text-foreground"
                                  }`}
                                >
                                  {opt.text}
                                </button>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}
            </div>

            {state?.error && <p className="text-xs text-destructive">{state.error}</p>}

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
              <span className="text-xs text-muted-foreground tabular-nums">
                {hiddenCount === 0 && readonlyCount === 0
                  ? "เปิดครบตามค่าเริ่มต้นของบทบาท"
                  : [
                      hiddenCount > 0 ? `ซ่อน ${hiddenCount} เมนู` : null,
                      readonlyCount > 0 ? `ดูอย่างเดียว ${readonlyCount} เมนู` : null,
                    ]
                      .filter(Boolean)
                      .join(" · ")}
              </span>
              <Button
                type="submit"
                disabled={pending}
                className="bg-[#14532D] text-white hover:bg-[#166534] dark:bg-emerald-600 dark:hover:bg-emerald-500"
              >
                {pending ? "กำลังบันทึก..." : "บันทึกสิทธิ์เมนู"}
              </Button>
            </div>
          </form>

          {hasSavedOverrides && (
            <form action={action} className="border-t border-border pt-2.5">
              <input type="hidden" name="user_id" value={user.id} />
              <input type="hidden" name="mode" value="default" />
              <Button
                type="submit"
                variant="ghost"
                size="sm"
                disabled={pending}
                className="w-full text-xs text-muted-foreground hover:text-foreground"
              >
                รีเซ็ตสิทธิ์เมนูกลับเป็นค่าเริ่มต้นของบทบาท
              </Button>
            </form>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export function EditUserForm({
  user,
  branches,
}: {
  user: UserRow;
  branches: BranchOption[];
}) {
  const [open, setOpen] = useState(false);
  const [state, action, pending] = useActionState<UserActionState, FormData>(updateUser, undefined);
  const [prev, setPrev] = useState(state);
  if (state !== prev) {
    setPrev(state);
    if (state?.success) setOpen(false);
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button size="sm" variant="outline">แก้ไข</Button>} />
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>แก้ไข {user.display_name}</DialogTitle>
        </DialogHeader>
        <form action={action} className="flex flex-col gap-4">
          <input type="hidden" name="id" value={user.id} />
          <div className="flex flex-col gap-2">
            <Label htmlFor={`display_name_${user.id}`}>ชื่อที่แสดง</Label>
            <Input
              id={`display_name_${user.id}`}
              name="display_name"
              defaultValue={user.display_name}
              required
            />
          </div>
          <BranchFields branches={branches} defaultRole={user.role} defaultBranchId={user.branch_id} />
          <div className="flex flex-col gap-2">
            <Label htmlFor={`is_active_${user.id}`}>สถานะ</Label>
            <Select name="is_active" required defaultValue={user.is_active ? "true" : "false"}>
              <SelectTrigger id={`is_active_${user.id}`} className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="true">ใช้งานอยู่</SelectItem>
                <SelectItem value="false">ปิดใช้งาน</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {state?.error && <p className="text-sm text-destructive">{state.error}</p>}
          <Button type="submit" disabled={pending}>
            {pending ? "กำลังบันทึก..." : "บันทึก"}
          </Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * ปุ่มจัดการบัญชีที่ระบบเดิม (Google Apps Script) มีแต่ระบบใหม่ยังไม่มี
 * — ตราบใดที่ยังไม่มี เจ้าของก็ต้องเปิดหน้าเดิมค้างไว้ (ดู docs/sc-opex-refactor-plan.md ขั้นที่ 6)
 */
export function UserAccountActions({ user }: { user: UserRow }) {
  const [resetState, resetAction, resetPending] = useActionState<UserActionState, FormData>(
    sendPasswordReset,
    undefined
  );
  const [delOpen, setDelOpen] = useState(false);
  const [delState, delAction, delPending] = useActionState<UserActionState, FormData>(deleteUser, undefined);
  const [prevDel, setPrevDel] = useState(delState);
  if (delState !== prevDel) {
    setPrevDel(delState);
    if (delState?.success) setDelOpen(false);
  }

  return (
    <div className="flex items-center gap-2">
      {/* ส่งลิงก์ให้เจ้าตัวตั้งรหัสเอง — จงใจไม่ให้แอดมินตั้งรหัสให้คนอื่นตรงๆ
          ไม่งั้นแอดมินจะเข้าระบบในนามคนอื่นได้โดยที่ audit log บันทึกเป็นชื่อคนนั้น */}
      <form action={resetAction}>
        <input type="hidden" name="id" value={user.id} />
        <Button type="submit" size="sm" variant="outline" disabled={resetPending}>
          {resetPending ? "กำลังส่ง…" : "ส่งลิงก์ตั้งรหัสใหม่"}
        </Button>
      </form>

      <Dialog open={delOpen} onOpenChange={setDelOpen}>
        <DialogTrigger
          render={
            <Button size="sm" variant="outline" className="border-rose-300 text-rose-700 hover:bg-rose-50">
              ลบ
            </Button>
          }
        />
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>ลบบัญชี {user.display_name}?</DialogTitle>
          </DialogHeader>
          <form action={delAction} className="flex flex-col gap-4">
            <input type="hidden" name="id" value={user.id} />
            <p className="text-xs text-slate-600 leading-relaxed">
              การลบนี้ย้อนกลับไม่ได้ · ถ้าบัญชีนี้เคยทำรายการในระบบคลังสินค้าไว้ ระบบจะปฏิเสธ
              และให้ใช้ <strong>&ldquo;ปิดใช้งาน&rdquo;</strong> แทน เพราะการลบเท่ากับแก้ไขประวัติย้อนหลัง
            </p>
            {delState?.error && (
              <p className="rounded-lg bg-rose-50 p-3 text-xs text-rose-700 leading-relaxed">{delState.error}</p>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" size="sm" onClick={() => setDelOpen(false)}>
                ยกเลิก
              </Button>
              <Button type="submit" size="sm" variant="destructive" disabled={delPending}>
                {delPending ? "กำลังลบ…" : "ยืนยันลบ"}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      {resetState?.success && <span className="text-[11px] text-emerald-700 font-semibold">ส่งอีเมลแล้ว</span>}
      {resetState?.error && <span className="text-[11px] text-rose-700">{resetState.error}</span>}
    </div>
  );
}
