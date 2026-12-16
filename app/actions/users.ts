"use server";

import { revalidatePath } from "next/cache";
import { requireProfile, requireAdmin } from "@/lib/auth";
import { createAdminClient } from "@/lib/supabase/admin";
import { createClient } from "@/lib/supabase/server";
import { logAudit } from "@/lib/audit";
import type { UserRole } from "@/lib/supabase/database.types";
import { requireTenantId } from "@/lib/tenant";
import {
  ALL_MODULE_KEYS,
  canView as roleCanView,
  canWrite as roleCanWrite,
  type ModuleKey,
  type Role,
} from "@/lib/permissions";

export type UserActionState = { error?: string; success?: boolean } | undefined;

const ROLES: UserRole[] = ["admin", "co_admin", "staff"];

function parseRole(value: string): UserRole | null {
  return ROLES.includes(value as UserRole) ? (value as UserRole) : null;
}

export async function inviteUser(_prev: UserActionState, formData: FormData): Promise<UserActionState> {
  const profile = await requireProfile();
  requireAdmin(profile);
  // ⚠️ [แก้บั๊กจริง 2026-09-16] ต้องเป็น tenant เดียวกับ admin ที่เชิญเสมอ — ถ้าไม่ระบุตรงนี้
  // จะตกไปใช้ DEFAULT ของ 0028 (tenant #1 ตายตัว) ⇒ admin ของ tenant ไหนก็ตามเชิญคน จะได้
  // สมาชิกใหม่ไปโผล่ที่ tenant #1 เสมอ ไม่ใช่ tenant ของ admin คนนั้นเอง
  // ✅ [2026-09-17] super_admin เชิญได้แล้วเช่นกัน — ใช้ tenant ของสาขาที่เลือกไว้ที่หัวเว็บ
  // (`tenantFilter()`/`requireTenantId()` แก้ให้ resolve จากสาขาที่เลือกแล้ว) ถ้า super_admin
  // ยังไม่ได้เลือกสาขา จะได้ error ข้อความสุภาพจาก requireTenantId() เองแทนที่จะพัง 500
  const tenantId = await requireTenantId(profile);

  const email = String(formData.get("email") ?? "").trim().toLowerCase();
  const displayName = String(formData.get("display_name") ?? "").trim();
  const username = String(formData.get("username") ?? "").trim() || email.split("@")[0];
  const role = parseRole(String(formData.get("role") ?? ""));
  const branchIdRaw = String(formData.get("branch_id") ?? "").trim();
  const branchId = !branchIdRaw || branchIdRaw === "none" ? null : branchIdRaw;

  if (!email || !displayName || !role) {
    return { error: "กรุณากรอกอีเมล ชื่อที่แสดง และบทบาท" };
  }
  if (role !== "admin" && !branchId) {
    return { error: "Co-Admin และ Staff ต้องผูกกับสาขา" };
  }

  const admin = createAdminClient();
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || undefined;

  const { data, error } = await admin.auth.admin.inviteUserByEmail(email, {
    redirectTo: siteUrl ? `${siteUrl}/login` : undefined,
    data: { display_name: displayName, username, role, branch_id: branchId },
  });

  if (error || !data.user) {
    return { error: `เชิญไม่สำเร็จ: ${error?.message ?? "ไม่ได้รับ user id"}` };
  }

  const { error: profileError } = await admin.from("profiles").insert({
    id: data.user.id,
    username,
    display_name: displayName,
    role,
    branch_id: branchId,
    is_active: true,
    tenant_id: tenantId,
  });

  if (profileError) {
    await admin.auth.admin.deleteUser(data.user.id);
    return { error: `สร้างโปรไฟล์ไม่สำเร็จ: ${profileError.message}` };
  }

  revalidatePath("/admin/users");
  return { success: true };
}

export async function updateUser(_prev: UserActionState, formData: FormData): Promise<UserActionState> {
  const profile = await requireProfile();
  requireAdmin(profile);

  const id = String(formData.get("id") ?? "");
  const displayName = String(formData.get("display_name") ?? "").trim();
  const role = parseRole(String(formData.get("role") ?? ""));
  const branchIdRaw = String(formData.get("branch_id") ?? "").trim();
  const branchId = !branchIdRaw || branchIdRaw === "none" ? null : branchIdRaw;
  const isActive = String(formData.get("is_active") ?? "") === "true";

  if (!id || !displayName || !role) {
    return { error: "กรุณากรอกข้อมูลให้ครบ" };
  }
  if (role !== "admin" && !branchId) {
    return { error: "Co-Admin และ Staff ต้องผูกกับสาขา" };
  }
  if (id === profile.id && (!isActive || role !== "admin")) {
    return { error: "ไม่สามารถปิดใช้งานหรือลดสิทธิ์บัญชีตัวเองได้" };
  }

  // ⚠️ ใช้ session client (ไม่ใช่ admin) โดยตั้งใจ — RLS ของ migration 0031 (profiles_update)
  // จะกันไม่ให้แก้ไขโปรไฟล์ของ tenant อื่นได้เองอยู่แล้ว แต่ RLS ที่ไม่แมตช์แถวใดเลยไม่ทำให้เกิด
  // error กลับมา (แค่ affected rows = 0) — ต้อง .select() แล้วเช็คว่ามีแถวจริงกลับมา ไม่งั้น
  // ถ้าใครหลุด id ของ tenant อื่นมาได้ ฟังก์ชันจะรายงาน "บันทึกสำเร็จ" ทั้งที่ไม่ได้แก้อะไรเลย
  const supabase = await createClient();
  const { data: updated, error } = await supabase
    .from("profiles")
    .update({
      display_name: displayName,
      role,
      branch_id: branchId,
      is_active: isActive,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id)
    .select("id");

  if (error) {
    return { error: `บันทึกไม่สำเร็จ: ${error.message}` };
  }
  if (!updated || updated.length === 0) {
    return { error: "ไม่พบผู้ใช้นี้ หรือไม่มีสิทธิ์แก้ไข" };
  }

  revalidatePath("/admin/users");
  return { success: true };
}

// ═══════════════════════════════════════════════════════════════════════════
// สิ่งที่ต้องมีก่อนเลิกใช้หน้าจัดการผู้ใช้ของระบบเดิม (ขั้นที่ 6 ของ
// docs/sc-opex-refactor-plan.md)
// ═══════════════════════════════════════════════════════════════════════════
//
// ระบบเดิม (Google Apps Script) มี 3 อย่างนี้ที่ระบบใหม่ยังไม่มี:
//   change_password · reset_user_password · delete_user
// ตราบใดที่ยังไม่มี เจ้าของก็ต้องเปิดหน้าเดิมค้างไว้ = เลิกใช้ `sc_opex` ไม่ได้สักที
//
// ⚠️ `delete_month` ของระบบเดิม (ลบข้อมูลทั้งเดือนรวดเดียว) **จงใจไม่ทำตาม** —
// เป็นการลบข้อมูลเงินหลายสิบแถวด้วยการกดปุ่มเดียวโดยไม่มีทางกู้คืน ระบบใหม่ลบทีละรายการ
// พร้อมเก็บค่าเดิมไว้ใน `sc_audit_logs` ทุกครั้ง ซึ่งปลอดภัยกว่ามาก

/**
 * ผู้ใช้เปลี่ยนรหัสผ่านของตัวเอง
 *
 * ⚠️ ต้องยืนยันรหัสผ่านเดิมก่อนเสมอ — ไม่งั้นใครที่ยืมเครื่องที่เปิดค้างไว้จะยึดบัญชีได้ทันที
 * ตรวจด้วยการ `signInWithPassword` ซ้ำ ซึ่งผ่าน rate limit ของ Supabase เองอีกชั้น
 */
export async function changeOwnPassword(_prev: UserActionState, formData: FormData): Promise<UserActionState> {
  const profile = await requireProfile();

  const current = String(formData.get("current_password") ?? "");
  const next = String(formData.get("new_password") ?? "");
  const confirm = String(formData.get("confirm_password") ?? "");

  if (!current || !next || !confirm) return { error: "กรุณากรอกให้ครบทุกช่อง" };
  if (next !== confirm) return { error: "รหัสผ่านใหม่ทั้งสองช่องไม่ตรงกัน" };
  if (next.length < 12) return { error: "รหัสผ่านใหม่ต้องยาวอย่างน้อย 12 ตัวอักษร" };
  if (next === current) return { error: "รหัสผ่านใหม่ต้องไม่ซ้ำกับรหัสผ่านเดิม" };

  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  const email = userData?.user?.email;
  if (!email) return { error: "ไม่พบอีเมลของบัญชีนี้ กรุณาเข้าสู่ระบบใหม่" };

  // ยืนยันรหัสผ่านเดิม
  const { error: verifyError } = await supabase.auth.signInWithPassword({ email, password: current });
  if (verifyError) return { error: "รหัสผ่านเดิมไม่ถูกต้อง" };

  const { error } = await supabase.auth.updateUser({ password: next });
  if (error) return { error: `เปลี่ยนรหัสผ่านไม่สำเร็จ: ${error.message}` };

  console.info(`[users] ${profile.username} เปลี่ยนรหัสผ่านของตัวเองสำเร็จ`);
  return { success: true };
}

/**
 * แอดมินส่งอีเมลตั้งรหัสผ่านใหม่ให้ผู้ใช้
 *
 * ⚠️ จงใจ **ไม่** ให้แอดมินตั้งรหัสผ่านให้คนอื่นตรงๆ (ซึ่งระบบเดิมทำได้) — วิธีนั้นแปลว่า
 * แอดมินรู้รหัสผ่านของพนักงาน แล้วเข้าระบบในนามคนอื่นได้โดยที่ audit log บันทึกเป็นชื่อคนนั้น
 * การส่งลิงก์ให้เจ้าตัวตั้งเองปลอดภัยกว่าและไม่มีใครรู้รหัสผ่านของใคร
 */
export async function sendPasswordReset(_prev: UserActionState, formData: FormData): Promise<UserActionState> {
  const profile = await requireProfile();
  requireAdmin(profile);

  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "ไม่พบผู้ใช้ที่ต้องการรีเซ็ต" };

  const admin = createAdminClient();
  // ⚠️ ใช้ admin client (bypass RLS) — ต้องเช็ค tenant เองตรงๆ ไม่งั้น admin ของ tenant ไหน
  // ก็ส่งอีเมลรีเซ็ตรหัสผ่านให้ผู้ใช้ของ tenant อื่นได้ถ้ารู้/เดา user id ถูก
  // ⚠️ [แก้บั๊กจริง 2026-09-17] super_admin ไม่มี tenant ของตัวเอง (requireTenantId เดิมจะ throw
  // ทันที) แต่ควรจัดการผู้ใช้ข้าม tenant ได้ทุกคนตามสิทธิ์ที่ออกแบบไว้ — ข้ามการเช็ค tenant สำหรับ
  // super_admin เท่านั้น ส่วน admin ปกติยังต้องตรงกับ tenant ตัวเองเหมือนเดิมทุกประการ
  const { data: targetProfile } = await admin
    .from("profiles")
    .select("tenant_id, role")
    .eq("id", id)
    .maybeSingle();
  if (!targetProfile) {
    return { error: "ไม่พบผู้ใช้นี้ในระบบ" };
  }
  if (profile.role !== "super_admin" && targetProfile.tenant_id !== (await requireTenantId(profile))) {
    return { error: "ไม่พบผู้ใช้นี้ในระบบของคุณ" };
  }

  if (profile.role !== "super_admin" && targetProfile.role === "super_admin") return { error: "เฉพาะผู้ดูแลระบบเท่านั้นที่จัดการบัญชีผู้ดูแลระบบได้" };

  const { data: target, error: getError } = await admin.auth.admin.getUserById(id);
  if (getError || !target?.user?.email) {
    return { error: `ไม่พบบัญชีนี้: ${getError?.message ?? "ไม่มีอีเมล"}` };
  }

  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL?.replace(/\/$/, "") || undefined;
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(target.user.email, {
    redirectTo: siteUrl ? `${siteUrl}/login` : undefined,
  });
  if (error) return { error: `ส่งอีเมลไม่สำเร็จ: ${error.message}` };

  await logAudit({
    action: "UPDATE",
    entity: "user",
    entity_id: id,
    actor_id: profile.id,
    actor_name: profile.display_name,
    detail: { action: "ส่งอีเมลตั้งรหัสผ่านใหม่", target_email: target.user.email },
  });

  revalidatePath("/admin/users");
  return { success: true };
}

/**
 * แอดมินลบผู้ใช้
 *
 * ⚠️ **ต้องเช็ค ledger ก่อนเสมอ** — `inv_audit_logs.performed_by` และ
 * `inv_stock_transactions.performed_by` มี FK มาที่บัญชีผู้ใช้ ถ้าบัญชีนั้นเคยทำรายการไว้
 * การลบทิ้งเท่ากับไปแก้ไข audit ย้อนหลัง ซึ่งผิดกฎข้อ 1 และ 2 ใน CLAUDE.md
 * (เคยเจอจริงกับบัญชี `rlsverify35...` ที่ Postgres บล็อกไว้ให้เอง)
 * กรณีนั้นให้ "ปิดใช้งาน" แทนการลบ ซึ่งกันเข้าระบบได้ผลเท่ากันโดยไม่แตะประวัติ
 */
export async function deleteUser(_prev: UserActionState, formData: FormData): Promise<UserActionState> {
  const profile = await requireProfile();
  requireAdmin(profile);

  const id = String(formData.get("id") ?? "");
  if (!id) return { error: "ไม่พบผู้ใช้ที่ต้องการลบ" };
  if (id === profile.id) return { error: "ลบบัญชีตัวเองไม่ได้" };

  const admin = createAdminClient();

  // ⚠️ ใช้ admin client (bypass RLS) — ต้องเช็ค tenant เองก่อนเสมอ ไม่งั้น admin ของ tenant
  // ไหนก็ตามลบผู้ใช้ของ tenant อื่นได้ถ้ารู้/เดา user id ถูก
  // ⚠️ [แก้บั๊กจริง 2026-09-17] super_admin ไม่มี tenant ของตัวเอง (requireTenantId เดิมจะ throw
  // ทันที) แต่ควรจัดการผู้ใช้ข้าม tenant ได้ทุกคนตามสิทธิ์ที่ออกแบบไว้ — ข้ามการเช็ค tenant สำหรับ
  // super_admin เท่านั้น ส่วน admin ปกติยังต้องตรงกับ tenant ตัวเองเหมือนเดิมทุกประการ
  const { data: targetCheck } = await admin.from("profiles").select("tenant_id, role").eq("id", id).maybeSingle();
  if (!targetCheck) {
    return { error: "ไม่พบผู้ใช้นี้ในระบบ" };
  }
  if (profile.role !== "super_admin" && targetCheck.role === "super_admin") {
    return { error: "เฉพาะผู้ดูแลระบบเท่านั้นที่ลบบัญชีผู้ดูแลระบบได้" };
  }
  const tenantId = profile.role === "super_admin" ? targetCheck.tenant_id : await requireTenantId(profile);
  if (profile.role !== "super_admin" && targetCheck.tenant_id !== tenantId) {
    return { error: "ไม่พบผู้ใช้นี้ในระบบของคุณ" };
  }

  const [{ count: auditCount }, { count: txnCount }] = await Promise.all([
    admin.from("inv_audit_logs").select("*", { count: "exact", head: true }).eq("performed_by", id),
    admin.from("inv_stock_transactions").select("*", { count: "exact", head: true }).eq("performed_by", id),
  ]);
  if ((auditCount ?? 0) > 0 || (txnCount ?? 0) > 0) {
    return {
      error:
        `ลบไม่ได้เพราะบัญชีนี้เคยทำรายการไว้ในระบบคลังสินค้าแล้ว ` +
        `(บันทึกตรวจสอบ ${auditCount ?? 0} รายการ · ความเคลื่อนไหวสต๊อก ${txnCount ?? 0} รายการ) ` +
        `— การลบเท่ากับแก้ไขประวัติย้อนหลัง ให้ใช้ "ปิดใช้งาน" แทน ซึ่งกันเข้าระบบได้เหมือนกัน`,
    };
  }

  const { data: doomed } = await admin
    .from("profiles")
    .select("username, display_name, role, branch_id")
    .eq("id", id)
    .maybeSingle();

  // .eq("tenant_id", ...) เป็น defense-in-depth ซ้ำ (เช็ค tenant ไปแล้วข้างบน) — ข้ามได้เฉพาะกรณี
  // tenantId เป็น null จริงๆ (super_admin ลบ super_admin คนอื่นซึ่งก็ไม่มี tenant เหมือนกัน)
  let deleteQuery = admin.from("profiles").delete().eq("id", id);
  if (tenantId) deleteQuery = deleteQuery.eq("tenant_id", tenantId);
  const { error: profileError } = await deleteQuery;
  if (profileError) return { error: `ลบโปรไฟล์ไม่สำเร็จ: ${profileError.message}` };

  const { error: authError } = await admin.auth.admin.deleteUser(id);

  await logAudit({
    action: "DELETE",
    entity: "user",
    entity_id: id,
    actor_id: profile.id,
    actor_name: profile.display_name,
    detail: { ...(doomed ?? {}), auth_deleted: !authError, auth_error: authError?.message ?? null },
  });

  revalidatePath("/admin/users");
  return authError
    ? { error: `ลบโปรไฟล์แล้วแต่ลบบัญชีเข้าระบบไม่สำเร็จ: ${authError.message}` }
    : { success: true };
}

/**
 * Super Admin กำหนดสิทธิ์รายสาขาต่อผู้ใช้ (migration 0055: public.user_branch_access)
 * - mode = "custom": ระบุรายชื่อสาขาที่อนุญาตให้เห็นและเข้าถึงได้ (เลือกได้ 1 หรือหลายสาขา ข้ามกิจการได้)
 * - mode = "default": ลบแถวกำหนดเอง กลับไปใช้สิทธิ์เริ่มต้นตาม tenant_id / branch_id ในโปรไฟล์
 */
export async function updateUserBranchAccess(
  _prev: UserActionState,
  formData: FormData
): Promise<UserActionState> {
  const profile = await requireProfile();
  requireAdmin(profile);
  if (profile.role !== "super_admin") {
    return { error: "เฉพาะผู้ดูแลระบบ (Super Admin) เท่านั้นที่กำหนดสิทธิ์รายสาขาได้" };
  }

  const userId = String(formData.get("user_id") ?? "").trim();
  const mode = String(formData.get("mode") ?? "custom").trim();
  if (!userId) return { error: "ไม่พบผู้ใช้ที่ต้องการกำหนดสิทธิ์" };

  const admin = createAdminClient();
  const { data: target } = await admin
    .from("profiles")
    .select("id, display_name, role, tenant_id")
    .eq("id", userId)
    .maybeSingle();
  if (!target) return { error: "ไม่พบผู้ใช้นี้ในระบบ" };
  if (target.role === "super_admin") {
    return { error: "Super Admin เห็นได้ทุกสาขาอยู่แล้ว ไม่ต้องกำหนดรายสาขา" };
  }

  if (mode === "default") {
    const { error: delErr } = await admin
      .from("user_branch_access")
      .delete()
      .eq("user_id", userId);
    if (delErr) return { error: `รีเซ็ตสิทธิ์สาขาไม่สำเร็จ: ${delErr.message}` };

    await logAudit({
      action: "UPDATE",
      entity: "user",
      entity_id: userId,
      actor_id: profile.id,
      actor_name: profile.display_name,
      tenant_id: target.tenant_id ?? undefined,
      detail: { action: "reset_branch_access", target_name: target.display_name },
    });
    revalidatePath("/admin/users");
    revalidatePath("/", "layout");
    return { success: true };
  }

  const rawIds = formData
    .getAll("branch_ids")
    .map((v) => String(v).trim())
    .filter(Boolean);
  const uniqueBranchIds = [...new Set(rawIds)];
  if (uniqueBranchIds.length === 0) {
    return { error: "กรุณาเลือกอย่างน้อย 1 สาขา หรือกดรีเซ็ตเป็นค่าเริ่มต้น" };
  }

  const { data: validBranches, error: branchErr } = await admin
    .from("inv_branches")
    .select("id, name")
    .in("id", uniqueBranchIds)
    .eq("is_active", true);
  if (branchErr) return { error: `ตรวจสาขาไม่สำเร็จ: ${branchErr.message}` };
  if (!validBranches || validBranches.length !== uniqueBranchIds.length) {
    return { error: "พบสาขาที่ไม่ถูกต้องหรือถูกปิดใช้งาน" };
  }

  const { error: clearErr } = await admin
    .from("user_branch_access")
    .delete()
    .eq("user_id", userId);
  if (clearErr) return { error: `ล้างสิทธิ์เดิมไม่สำเร็จ: ${clearErr.message}` };

  const { error: insErr } = await admin.from("user_branch_access").insert(
    uniqueBranchIds.map((branchId) => ({
      user_id: userId,
      branch_id: branchId,
      granted_by: profile.id,
    }))
  );
  if (insErr) return { error: `บันทึกสิทธิ์สาขาไม่สำเร็จ: ${insErr.message}` };

  await logAudit({
    action: "UPDATE",
    entity: "user",
    entity_id: userId,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: target.tenant_id ?? undefined,
    detail: {
      action: "set_branch_access",
      target_name: target.display_name,
      branches: validBranches.map((b) => ({ id: b.id, name: b.name })),
    },
  });

  revalidatePath("/admin/users");
  revalidatePath("/", "layout");
  return { success: true };
}

/**
 * Super Admin กำหนดสิทธิ์การเข้าถึงรายเมนู/โมดูลต่อผู้ใช้ (migration 0057: public.user_module_permissions)
 * - mode = "default": ลบ override ทั้งหมด กลับไปใช้สิทธิ์เริ่มต้นของบทบาท (Role)
 * - mode = "custom": บันทึกเฉพาะรายการที่ต่างจากค่าเริ่มต้นของบทบาท (จำกัดภายในเพดานสิทธิ์ของบทบาทนั้นเพื่อไม่ให้ขัดกับ RLS)
 */
export async function updateUserModulePermissions(
  _prev: UserActionState,
  formData: FormData
): Promise<UserActionState> {
  const profile = await requireProfile();
  requireAdmin(profile);
  if (profile.role !== "super_admin") {
    return { error: "เฉพาะผู้ดูแลระบบ (Super Admin) เท่านั้นที่กำหนดสิทธิ์เมนูรายบุคคลได้" };
  }

  const userId = String(formData.get("user_id") ?? "").trim();
  const mode = String(formData.get("mode") ?? "custom").trim();
  if (!userId) return { error: "ไม่พบผู้ใช้ที่ต้องการกำหนดสิทธิ์" };

  const admin = createAdminClient();
  const { data: target } = await admin
    .from("profiles")
    .select("id, display_name, role, tenant_id")
    .eq("id", userId)
    .maybeSingle();
  if (!target) return { error: "ไม่พบผู้ใช้นี้ในระบบ" };

  const targetRole = String(target.role ?? "staff").toLowerCase().replace("-", "_") as Role;
  if (targetRole === "super_admin") {
    return { error: "Super Admin เข้าถึงได้ทุกเมนูอยู่แล้ว ไม่ต้องกำหนดรายเมนู" };
  }

  if (mode === "default") {
    const { error: delErr } = await admin
      .from("user_module_permissions")
      .delete()
      .eq("user_id", userId);
    if (delErr) return { error: `รีเซ็ตสิทธิ์เมนูไม่สำเร็จ: ${delErr.message}` };

    await logAudit({
      action: "UPDATE",
      entity: "user",
      entity_id: userId,
      actor_id: profile.id,
      actor_name: profile.display_name,
      tenant_id: target.tenant_id ?? undefined,
      detail: { action: "reset_module_permissions", target_name: target.display_name },
    });
    revalidatePath("/admin/users");
    revalidatePath("/", "layout");
    return { success: true };
  }

  const rawJson = String(formData.get("permissions_json") ?? "{}");
  let parsed: Record<string, { can_view?: unknown; can_write?: unknown }>;
  try {
    const obj = JSON.parse(rawJson);
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
      return { error: "รูปแบบข้อมูลสิทธิ์เมนูไม่ถูกต้อง" };
    }
    parsed = obj as Record<string, { can_view?: unknown; can_write?: unknown }>;
  } catch {
    return { error: "อ่านข้อมูลสิทธิ์เมนูไม่สำเร็จ" };
  }

  const rowsToInsert: {
    user_id: string;
    module_key: ModuleKey;
    can_view: boolean;
    can_write: boolean;
    granted_by: string;
  }[] = [];

  for (const key of ALL_MODULE_KEYS) {
    const defaultView = roleCanView(targetRole, key);
    const defaultWrite = roleCanWrite(targetRole, key);
    if (!defaultView) continue; // บังคับตามเพดาน Role ไม่ให้ UI ขัดกับ Postgres RLS

    const entry = parsed[key];
    const nextView = entry ? Boolean(entry.can_view) : defaultView;
    const nextWrite = nextView && defaultWrite ? Boolean(entry?.can_write ?? defaultWrite) : false;

    // เก็บเฉพาะแถวที่ต่างจากค่าเริ่มต้นของบทบาท เพื่อให้จัดการง่ายและอัตโนมัติเมื่อเพิ่มโมดูลใหม่
    if (nextView !== defaultView || nextWrite !== defaultWrite) {
      rowsToInsert.push({
        user_id: userId,
        module_key: key,
        can_view: nextView,
        can_write: nextWrite,
        granted_by: profile.id,
      });
    }
  }

  const { error: clearErr } = await admin
    .from("user_module_permissions")
    .delete()
    .eq("user_id", userId);
  if (clearErr) return { error: `ล้างสิทธิ์เมนูเดิมไม่สำเร็จ: ${clearErr.message}` };

  if (rowsToInsert.length > 0) {
    const { error: insErr } = await admin
      .from("user_module_permissions")
      .insert(rowsToInsert);
    if (insErr) return { error: `บันทึกสิทธิ์เมนูไม่สำเร็จ: ${insErr.message}` };
  }

  await logAudit({
    action: "UPDATE",
    entity: "user",
    entity_id: userId,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: target.tenant_id ?? undefined,
    detail: {
      action: "set_module_permissions",
      target_name: target.display_name,
      hidden_modules: rowsToInsert.filter((r) => !r.can_view).map((r) => r.module_key),
      readonly_modules: rowsToInsert.filter((r) => r.can_view && !r.can_write).map((r) => r.module_key),
    },
  });

  revalidatePath("/admin/users");
  revalidatePath("/", "layout");
  return { success: true };
}
