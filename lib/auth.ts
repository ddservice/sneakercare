import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import {
  ALL_MODULE_KEYS,
  canView,
  canWrite,
  firstAllowedHref,
  type ModuleKey,
  type ModulePermissionMap,
} from "@/lib/permissions";

/**
 * `redirect()` ของ Next.js ทำงานด้วยการ throw error พิเศษที่มี `digest` ขึ้นต้นด้วย
 * `NEXT_REDIRECT` — ถ้า `catch` ไหนกลืนมันไว้ การ redirect จะเงียบหายไปทั้งอัน
 * จึงต้องเช็คแล้วโยนต่อเสมอในทุก try/catch ที่ครอบ redirect เอาไว้
 */
export function isNextRedirectError(err: unknown): boolean {
  const digest = (err as { digest?: unknown } | null)?.digest;
  return typeof digest === "string" && digest.startsWith("NEXT_REDIRECT");
}

export type Profile = {
  id: string;
  username: string;
  display_name: string;
  role: "admin" | "co_admin" | "staff" | "super_admin";
  branch_id: string | null;
  // null เฉพาะ super_admin (ดู migration 0030) — ทุก role อื่นมีค่าเสมอ
  tenant_id: string | null;
  /** สิทธิ์รายเมนูที่ Super Admin กำหนดเฉพาะบุคคล (migration 0057) — ว่าง = ใช้ค่าเริ่มต้นของ Role */
  module_permissions?: ModulePermissionMap;
};

export const requireProfile = cache(async (): Promise<Profile> => {
  try {
    const supabase = await createClient();
    let user = null;

    try {
      const { data, error } = await supabase.auth.getUser();
      if (!error && data?.user) {
        user = data.user;
      }
    } catch {
      // Stale refresh token or auth error -> redirect to login
      user = null;
    }

    if (!user) {
      redirect("/login");
    }

    const { data: profile, error } = await supabase
      .from("profiles")
      .select("id, username, display_name, role, branch_id, tenant_id, is_active")
      .eq("id", user.id)
      .single();

    if (error || !profile || !profile.is_active) {
      try {
        await supabase.auth.signOut();
      } catch {
        // ignore
      }
      redirect("/login");
    }

    // ⚠️ ต้องเช็ค super_admin ตรงๆ ในนี้ ไม่งั้นจะร่วงไปตกกับ else สุดท้ายเป็น "staff"
    // (role ที่ต่ำสุด) เงียบๆ — ไม่มี error ให้เห็น เหมือนบั๊ก "ไม่รู้จัก role แล้วเดาเป็นอันที่
    // แคบสุด" ที่เคยเจอกับ staff ไม่ได้ branch_id มาก่อน (0023)
    const rawRole = String(profile.role ?? "staff").toLowerCase().replace("-", "_");
    const role: "admin" | "co_admin" | "staff" | "super_admin" =
      rawRole === "super_admin"
        ? "super_admin"
        : rawRole === "admin"
          ? "admin"
          : rawRole === "co_admin"
            ? "co_admin"
            : "staff";

    let modulePermissions: ModulePermissionMap | undefined;
    if (role !== "super_admin") {
      try {
        const { data: permRows } = await supabase
          .from("user_module_permissions")
          .select("module_key, can_view, can_write")
          .eq("user_id", profile.id);
        if (permRows && permRows.length > 0) {
          const validKeys = new Set<string>(ALL_MODULE_KEYS);
          const map: ModulePermissionMap = {};
          for (const row of permRows) {
            if (validKeys.has(row.module_key)) {
              map[row.module_key as ModuleKey] = {
                can_view: Boolean(row.can_view),
                can_write: Boolean(row.can_write),
              };
            }
          }
          if (Object.keys(map).length > 0) modulePermissions = map;
        }
      } catch {
        // กรณีฐานข้อมูลทดสอบ/fixture ยังไม่มีตาราง 0057 ให้ใช้ค่าเริ่มต้นของ Role
      }
    }

    return {
      id: profile.id,
      username: profile.username,
      display_name: profile.display_name || profile.username || "ผู้ใช้",
      role,
      branch_id: profile.branch_id,
      tenant_id: profile.tenant_id,
      ...(modulePermissions ? { module_permissions: modulePermissions } : {}),
    };
  } catch (err: unknown) {
    // Next.js สั่ง redirect ด้วยการ throw error ที่มี digest ขึ้นต้นว่า NEXT_REDIRECT
    // ถ้ากลืนไว้ redirect("/login") ข้างบนจะไม่ทำงาน — ต้องโยนต่อเสมอ
    if (isNextRedirectError(err)) throw err;
    redirect("/login");
  }
});

export function requireAdmin(profile: Profile) {
  if (profile.role !== "admin" && profile.role !== "super_admin") {
    redirect(firstAllowedHref(profile.role, profile.module_permissions));
  }
}

export function requireModuleView(profile: Profile, key: ModuleKey) {
  if (!canView(profile.role, key, profile.module_permissions)) {
    const fallback = firstAllowedHref(profile.role, profile.module_permissions);
    // กัน redirect วนซ้ำหากหน้าปลายทางตรงกับโมดูลที่ถูกปิดพอดี
    redirect(fallback === `/${key}` ? "/account" : fallback);
  }
}

export function requireModuleWrite(profile: Profile, key: ModuleKey) {
  if (!canWrite(profile.role, key, profile.module_permissions)) {
    const fallback = firstAllowedHref(profile.role, profile.module_permissions);
    redirect(fallback === `/${key}` ? "/account" : fallback);
  }
}
