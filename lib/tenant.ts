import "server-only";
import { cache } from "react";
import type { Profile } from "@/lib/auth";
import { getActiveBranches, getSelectedBranchId } from "@/lib/branch";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * tenant_id ที่ต้องใช้กรอง query — รองรับทั้ง super_admin และผู้ใช้ที่ super_admin
 * กำหนดสิทธิ์ให้เห็นหลายสาขา (migration 0055: user_branch_access)
 *
 * - ถ้ามีสาขาที่กำลังเลือกอยู่ (และผ่านการตรวจสิทธิ์ RLS จาก getActiveBranches แล้ว)
 *   จะคืน tenant_id ของสาขานั้น เพื่อให้ทุกโมดูลแยกข้อมูลตามสาขา/กิจการที่เลือก 100%
 * - ถ้าเป็น super_admin ที่ยังไม่เลือกสาขา ("ทุกสาขา") → คืน null (เห็นภาพรวมข้ามทุกกิจการ)
 * - กรณีอื่น → คืน profile.tenant_id ของตัวเองตามเดิม
 */
export const tenantFilter = cache(async (profile: Profile): Promise<string | null> => {
  const selectedBranchId = await getSelectedBranchId(profile);

  if (profile.role === "super_admin") {
    if (!selectedBranchId) return null;
    const admin = createAdminClient();
    const { data } = await admin
      .from("branches")
      .select("tenant_id")
      .eq("id", selectedBranchId)
      .maybeSingle();
    return data?.tenant_id ?? null;
  }

  if (selectedBranchId) {
    const branches = await getActiveBranches();
    const match = branches.find((b) => b.id === selectedBranchId);
    if (match?.tenant_id) return match.tenant_id;
  }

  return profile.tenant_id;
});

/**
 * ใช้ก่อน insert/update เสมอเมื่อต้องระบุ tenant_id ตรงๆ ใน payload — throw ถ้าไม่มี tenant
 */
export async function requireTenantId(profile: Profile): Promise<string> {
  const t = await tenantFilter(profile);
  if (!t) {
    throw new Error(
      profile.role === "super_admin"
        ? "super_admin ต้องเลือกสาขาที่หัวเว็บก่อน ระบบถึงจะรู้ว่าจะเขียนข้อมูลนี้ให้ tenant ไหน"
        : "บัญชีนี้ไม่มี tenant_id — ติดต่อผู้ดูแลระบบ"
    );
  }
  return t;
}
