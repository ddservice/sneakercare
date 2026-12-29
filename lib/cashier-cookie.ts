import "server-only";
import { cookies } from "next/headers";
import type { Profile } from "@/lib/auth";

export const ACTIVE_CASHIER_COOKIE = "sc_active_cashier";

/**
 * อ่านชื่อพนักงานแคชเชียร์จาก httpOnly cookie ที่ผ่านการยืนยัน PIN แล้วเท่านั้น
 * หากสาขาไม่ได้ใช้ PIN หรือยังไม่ได้สลับกะ จะตกกลับไปใช้ชื่อบัญชีที่ล็อกอินอยู่โดยอัตโนมัติ
 * (ใช้งานสะดวกเหมือนเดิม แต่ป้องกันการปลอมชื่อแคชเชียร์จากฝั่ง Client)
 */
export async function resolveVerifiedCashierName(profile: Profile): Promise<string> {
  try {
    const jar = await cookies();
    const fromCookie = jar.get(ACTIVE_CASHIER_COOKIE)?.value?.trim();
    if (fromCookie) return fromCookie.slice(0, 80);
  } catch {
    // ignore outside request context
  }
  return (profile.display_name || profile.username || "").slice(0, 80);
}
