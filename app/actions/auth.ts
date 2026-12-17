"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { logAudit } from "@/lib/audit";

export type LoginState = { error?: string } | undefined;

// ── In-memory rate limiter (per-process, resets on server restart) ──
// ใช้ทั้ง IP + username (5 ครั้ง/5 นาที) และ IP อย่างเดียว (20 ครั้ง/5 นาที)
// เพื่อกันทั้งการสาดรหัสผ่านใส่หลายบัญชี และการแกล้งล็อกชื่อผู้ใช้คนอื่นจากคนละ IP
const loginAttempts = new Map<string, { count: number; resetAt: number }>();

const MAX_ATTEMPTS_PAIR = 5;
const MAX_ATTEMPTS_IP = 20;
const LOCKOUT_MS = 5 * 60 * 1000; // 5 minutes
const MAX_TRACKED_KEYS = 5000;

function pruneAttempts(now: number): void {
  if (loginAttempts.size < 200) return;
  for (const [k, v] of loginAttempts) {
    if (now > v.resetAt) loginAttempts.delete(k);
  }
  while (loginAttempts.size >= MAX_TRACKED_KEYS) {
    const oldest = loginAttempts.keys().next().value;
    if (!oldest) break;
    loginAttempts.delete(oldest);
  }
}

async function getClientIp(): Promise<string> {
  try {
    const h = await headers();
    const realIp = h.get("x-real-ip")?.trim();
    if (realIp) return realIp.slice(0, 64);
    const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
    if (forwarded) return forwarded.slice(0, 64);
  } catch {
    // ignore outside request context
  }
  return "unknown";
}

function escapeIlike(raw: string): string {
  return raw.replace(/[\\%_]/g, "\\$&");
}

function getRateLimitKey(ip: string, identifier: string): string {
  return `login:${ip}:${identifier.toLowerCase().trim()}`;
}

function getIpRateLimitKey(ip: string): string {
  return `login-ip:${ip}`;
}

function checkRateLimit(key: string, maxAttempts: number): { blocked: boolean; remaining: number; resetAt: number } {
  const now = Date.now();
  const entry = loginAttempts.get(key);

  if (!entry || now > entry.resetAt) {
    if (entry) loginAttempts.delete(key);
    return { blocked: false, remaining: maxAttempts, resetAt: now + LOCKOUT_MS };
  }

  if (entry.count >= maxAttempts) {
    return { blocked: true, remaining: 0, resetAt: entry.resetAt };
  }

  return { blocked: false, remaining: maxAttempts - entry.count, resetAt: entry.resetAt };
}

function recordFailedAttempt(key: string, maxAttempts: number): number {
  const now = Date.now();
  pruneAttempts(now);
  const entry = loginAttempts.get(key);

  if (!entry || now > entry.resetAt) {
    loginAttempts.set(key, { count: 1, resetAt: now + LOCKOUT_MS });
    return maxAttempts - 1;
  }

  const newCount = entry.count + 1;
  loginAttempts.set(key, { count: newCount, resetAt: entry.resetAt });
  return Math.max(0, maxAttempts - newCount);
}

function clearAttempts(key: string): void {
  loginAttempts.delete(key);
}

export async function login(_prevState: LoginState, formData: FormData): Promise<LoginState> {
  const identifier = String(formData.get("identifier") ?? formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");

  if (!identifier || !password) {
    return { error: "กรุณากรอกชื่อผู้ใช้หรืออีเมล และรหัสผ่าน" };
  }

  // ── Dual rate limit check (IP + identifier และ IP) ──
  const clientIp = await getClientIp();
  const rlKey = getRateLimitKey(clientIp, identifier);
  const ipKey = getIpRateLimitKey(clientIp);
  const rl = checkRateLimit(rlKey, MAX_ATTEMPTS_PAIR);
  const ipRl = checkRateLimit(ipKey, MAX_ATTEMPTS_IP);

  if (rl.blocked || ipRl.blocked) {
    const resetAt = rl.blocked ? rl.resetAt : ipRl.resetAt;
    const minutesLeft = Math.max(1, Math.ceil((resetAt - Date.now()) / 60000));
    return {
      error: `ลองเข้าสู่ระบบบ่อยเกินไป กรุณาลองใหม่ในอีก ${minutesLeft} นาที`,
    };
  }

  let email = identifier;

  // หากไม่มี @ ให้ค้นหา email จาก profiles.username (escape % และ _ กัน wildcard)
  if (!identifier.includes("@")) {
    try {
      const admin = createAdminClient();
      const { data: profile, error: profileError } = await admin
        .from("profiles")
        .select("id")
        .ilike("username", escapeIlike(identifier))
        .maybeSingle();

      if (profileError || !profile) {
        recordFailedAttempt(ipKey, MAX_ATTEMPTS_IP);
        const remaining = recordFailedAttempt(rlKey, MAX_ATTEMPTS_PAIR);
        const hint =
          remaining > 0
            ? ` (เหลือ ${remaining} ครั้งก่อนถูกล็อก)`
            : " — บัญชีถูกล็อกชั่วคราว 5 นาที";
        return { error: `ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง${hint}` };
      }

      const { data: userData, error: userError } = await admin.auth.admin.getUserById(profile.id);
      if (userError || !userData?.user?.email) {
        recordFailedAttempt(ipKey, MAX_ATTEMPTS_IP);
        const remaining = recordFailedAttempt(rlKey, MAX_ATTEMPTS_PAIR);
        const hint =
          remaining > 0
            ? ` (เหลือ ${remaining} ครั้งก่อนถูกล็อก)`
            : " — บัญชีถูกล็อกชั่วคราว 5 นาที";
        return { error: `ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง${hint}` };
      }

      email = userData.user.email;
    } catch (err) {
      // ผู้ใช้เห็นแค่ข้อความทั่วไป (ไม่บอกรายละเอียดเพื่อความปลอดภัย) แต่ log ไว้ฝั่งเซิร์ฟเวอร์
      // เพราะ error ตรงนี้อาจเป็นบั๊กจริง (เช่น service_role key ผิด) ไม่ใช่แค่ "หา user ไม่เจอ"
      console.error("[login] ตรวจสอบชื่อผู้ใช้ล้มเหลว:", err);
      return { error: "เกิดข้อผิดพลาดในการตรวจสอบชื่อผู้ใช้" };
    }
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({ email, password });

  if (error) {
    recordFailedAttempt(ipKey, MAX_ATTEMPTS_IP);
    const remaining = recordFailedAttempt(rlKey, MAX_ATTEMPTS_PAIR);
    const hint =
      remaining > 0
        ? ` (เหลือ ${remaining} ครั้งก่อนถูกล็อก)`
        : " — บัญชีถูกล็อกชั่วคราว 5 นาที";
    return { error: `ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง${hint}` };
  }

  // ── Login success — clear rate limit counter ──
  clearAttempts(rlKey);

  try {
    const { data: authData } = await supabase.auth.getUser();
    const uid = authData.user?.id;
    if (uid) {
      const admin = createAdminClient();
      const { data: p } = await admin
        .from("profiles")
        .select("id, display_name, username, tenant_id")
        .eq("id", uid)
        .maybeSingle();
      await logAudit({
        action: "LOGIN",
        entity: "user",
        entity_id: uid,
        actor_id: uid,
        actor_name: p?.display_name || p?.username || email,
        tenant_id: p?.tenant_id,
        detail: { method: "password" },
      });
    }
  } catch (err) {
    console.error("[login] เขียน audit ไม่สำเร็จ:", err);
  }

  redirect("/dashboard");
}

export async function logout() {
  const supabase = await createClient();
  try {
    const { data: authData } = await supabase.auth.getUser();
    const uid = authData.user?.id;
    if (uid) {
      const admin = createAdminClient();
      const { data: p } = await admin
        .from("profiles")
        .select("id, display_name, username, tenant_id")
        .eq("id", uid)
        .maybeSingle();
      await logAudit({
        action: "LOGOUT",
        entity: "user",
        entity_id: uid,
        actor_id: uid,
        actor_name: p?.display_name || p?.username || "ผู้ใช้",
        tenant_id: p?.tenant_id,
      });
    }
  } catch (err) {
    console.error("[logout] เขียน audit ไม่สำเร็จ:", err);
  }
  await supabase.auth.signOut();
  redirect("/login");
}
