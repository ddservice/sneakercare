"use client";

import { useActionState, useState } from "react";
import {
  inviteUser,
  updateUser,
  updateUserBranchAccess,
  sendPasswordReset,
  deleteUser,
  type UserActionState,
} from "@/app/actions/users";
import { Building2 } from "lucide-react";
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
