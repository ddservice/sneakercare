import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export function escapeTelegramHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/**
 * ส่งข้อความแจ้งเตือนเข้ากลุ่ม Telegram ของสาขา (ฝั่งเซิร์ฟเวอร์เท่านั้น — ห้ามคืน Bot Token ออกไปที่ client)
 * คืน false เงียบๆ หากยังไม่ได้ตั้งค่า token หรือ chat_id หรือเครือข่ายมีปัญหา
 */
export async function sendBranchTelegramMessage(
  tenantId: string,
  branchId: string,
  htmlText: string
): Promise<boolean> {
  try {
    const admin = createAdminClient();
    const [secretRes, branchRes] = await Promise.all([
      admin
        .from("inv_integration_secrets")
        .select("value")
        .eq("tenant_id", tenantId)
        .eq("key", "telegram_bot_token")
        .maybeSingle(),
      admin
        .from("inv_branches")
        .select("telegram_chat_id")
        .eq("id", branchId)
        .eq("tenant_id", tenantId)
        .maybeSingle(),
    ]);

    const botToken = String(secretRes.data?.value ?? "").trim();
    const chatId = String(branchRes.data?.telegram_chat_id ?? "").trim();
    if (!botToken || !chatId) return false;

    const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        chat_id: chatId,
        text: htmlText,
        parse_mode: "HTML",
        disable_web_page_preview: true,
      }),
      signal: AbortSignal.timeout(4000),
    });

    if (!res.ok) {
      console.warn(`[telegram] sendMessage ล้มเหลว (HTTP ${res.status})`);
      return false;
    }
    return true;
  } catch (err) {
    console.warn("[telegram] ส่งข้อความแจ้งเตือนไม่สำเร็จ:", err instanceof Error ? err.message : err);
    return false;
  }
}
