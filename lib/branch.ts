import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import type { Profile } from "@/lib/auth";
import { createClient } from "@/lib/supabase/server";

export const ACTIVE_BRANCH_COOKIE = "sc_active_branch";

/**
 * รายชื่อสาขาที่ active และผู้ใช้คนปัจจุบันมีสิทธิ์มองเห็นจริงตาม RLS
 * (migration 0055: inv_p_branches_select ใช้ public.fn_can_access_branch(id)
 * ทำให้ super_admin กำหนดได้ต่อบัญชีว่าใครเห็นสาขาใดบ้าง ทั้งในกิจการเดียวหรือข้ามกิจการ)
 */
export const getActiveBranches = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase
    .from("branches")
    .select("id, name, tenant_id")
    .eq("is_active", true)
    .order("name");
  return data ?? [];
});

/**
 * สาขาที่กำลังทำงานอยู่:
 * - super_admin: ใช้คุกกี้ที่เลือก (ว่าง = ดูทุกสาขา)
 * - role อื่น: ถ้ามีสิทธิ์มากกว่า 1 สาขา ใช้คุกกี้ที่เลือก (ต้องอยู่ในรายการที่ RLS อนุญาตเท่านั้น)
 *   • ถ้ามีสาขาเดียวที่เข้าถึงได้ → คืนสาขานั้นทันที
 *   • ถ้าเข้าถึงหลายสาขาข้ามกิจการและยังไม่ได้เลือกคุกกี้ → เริ่มที่สาขาหลักของตัวเอง (หรือสาขาแรกในสิทธิ์)
 *     เพื่อไม่ให้ตัวเลขของสองกิจการไหลมารวมกันโดยไม่ได้ตั้งใจ
 *   • ถ้าเป็น admin ที่มีหลายสาขาในกิจการเดียวกันและไม่ได้เลือกคุกกี้ → คืน null (ดูรวมทุกสาขาในกิจการ)
 */
export const getSelectedBranchId = cache(async (profile: Profile): Promise<string | null> => {
  const cookieStore = await cookies();
  const cookieVal = cookieStore.get(ACTIVE_BRANCH_COOKIE)?.value?.trim() ?? "";

  if (profile.role === "super_admin") {
    return cookieVal || null;
  }

  const branches = await getActiveBranches();
  const allowedIds = new Set(branches.map((b) => b.id).filter((id): id is string => Boolean(id)));

  if (cookieVal && allowedIds.has(cookieVal)) {
    return cookieVal;
  }

  if (branches.length === 1 && branches[0]?.id) {
    return branches[0].id;
  }

  if (branches.length > 1) {
    const distinctTenants = new Set(
      branches.map((b) => b.tenant_id).filter((t): t is string => Boolean(t))
    );
    if (distinctTenants.size > 1 || profile.role !== "admin") {
      if (profile.branch_id && allowedIds.has(profile.branch_id)) {
        return profile.branch_id;
      }
      return branches[0]?.id ?? null;
    }
    return null;
  }

  return profile.branch_id;
});

export async function assertWritableBranch(
  profile: Profile,
  branchId: string
): Promise<string | null> {
  if (!branchId) {
    return "กรุณาเลือกสาขาก่อนทำรายการ";
  }
  if (profile.role === "super_admin") {
    return null;
  }
  const branches = await getActiveBranches();
  const allowed = branches.some((b) => b.id === branchId);
  if (!allowed) {
    return "ไม่มีสิทธิ์ทำรายการของสาขานี้";
  }
  return null;
}
