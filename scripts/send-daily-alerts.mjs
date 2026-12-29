#!/usr/bin/env node
/**
 * รันแจ้งเตือนประจำวัน (ภาษี, งานค้างส่ง, ตรวจนับสต๊อก, เงินยืมกรรมการ)
 * ⚠️ ส่งเฉพาะไปที่ `owner_telegram_chat_id` (แชตส่วนตัวเจ้าของ/กลุ่มผู้บริหารเท่านั้น)
 * ห้ามส่งเข้า `inv_branches.telegram_chat_id` ซึ่งเป็นกลุ่มพนักงานเด็ดขาด!
 */
import fs from "node:fs";
import path from "node:path";
import { createClient } from "@supabase/supabase-js";

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, "utf8");
  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq <= 0) continue;
    const k = line.slice(0, eq).trim();
    let v = line.slice(eq + 1).trim();
    if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) {
      v = v.slice(1, -1);
    }
    if (!process.env[k]) process.env[k] = v;
  }
}

loadEnvFile(path.resolve(process.cwd(), ".env.local"));

const SUPABASE_URL = process.env.NEXT_PUBLIC_SUPABASE_URL;
const SERVICE_ROLE = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!SUPABASE_URL || !SERVICE_ROLE) {
  console.error("[daily-alerts] Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY");
  process.exit(1);
}

const admin = createClient(SUPABASE_URL, SERVICE_ROLE, {
  auth: { autoRefreshToken: false, persistSession: false },
});

const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
];

function escapeHtml(s) {
  return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function bangkokToday() {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date());
}

function daysBetween(fromYmd, toYmd) {
  return Math.round((Date.parse(`${toYmd}T00:00:00Z`) - Date.parse(`${fromYmd}T00:00:00Z`)) / 86400000);
}

function nextMonthFiling(periodYm) {
  const [y, m] = periodYm.split("-").map(Number);
  const ny = m === 12 ? y + 1 : y;
  const nm = m === 12 ? 1 : m + 1;
  const d = new Date(Date.UTC(ny, nm - 1, 15, 12, 0, 0));
  if (d.getUTCDay() === 6) d.setUTCDate(17);
  else if (d.getUTCDay() === 0) d.setUTCDate(16);
  const dy = d.getUTCFullYear();
  const dm = d.getUTCMonth() + 1;
  const dd = d.getUTCDate();
  return {
    dueYmd: `${dy}-${String(dm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`,
    dueThai: `${dd} ${THAI_MONTHS_SHORT[dm - 1]} ${dy + 543}`,
  };
}

async function sendTelegram(botToken, chatId, html) {
  const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: chatId,
      text: html,
      parse_mode: "HTML",
      disable_web_page_preview: true,
    }),
    signal: AbortSignal.timeout(8000),
  });
  return res.ok;
}

const todayYmd = bangkokToday();
const [ty, tm] = todayYmd.split("-").map(Number);
const prevYm = tm === 1 ? `${ty - 1}-12` : `${ty}-${String(tm - 1).padStart(2, "0")}`;
const filing = nextMonthFiling(prevYm);
const daysToTax = daysBetween(todayYmd, filing.dueYmd);
const dtNow = new Date(`${todayYmd}T12:00:00Z`);
const isDecember = dtNow.getUTCMonth() === 11;
const isMonday = dtNow.getUTCDay() === 1;

// ดึงเฉพาะ tenant ที่ตั้งค่า owner_telegram_chat_id (แชตผู้บริหาร) ไว้เท่านั้น — ไม่แตะกลุ่มพนักงานเด็ดขาด!
const { data: ownerSecrets, error: sErr } = await admin
  .from("inv_integration_secrets")
  .select("tenant_id, key, value")
  .in("key", ["telegram_bot_token", "owner_telegram_chat_id"]);

if (sErr) {
  console.error("[daily-alerts] Failed to fetch secrets:", sErr.message);
  process.exit(1);
}

const secretsByTenant = new Map();
for (const row of ownerSecrets ?? []) {
  const cur = secretsByTenant.get(row.tenant_id) ?? { botToken: "", ownerChatId: "" };
  if (row.key === "telegram_bot_token") cur.botToken = String(row.value ?? "").trim();
  if (row.key === "owner_telegram_chat_id") cur.ownerChatId = String(row.value ?? "").trim();
  secretsByTenant.set(row.tenant_id, cur);
}

const { data: branches, error: bErr } = await admin
  .from("inv_branches")
  .select("id, tenant_id, name")
  .eq("is_active", true);

if (bErr) {
  console.error("[daily-alerts] Failed to fetch branches:", bErr.message);
  process.exit(1);
}

let sentCount = 0;

for (const branch of branches ?? []) {
  const sec = secretsByTenant.get(branch.tenant_id);
  // ส่งเฉพาะเมื่อเจ้าของตั้งค่า owner_telegram_chat_id แยกไว้แล้วเท่านั้น
  if (!sec || !sec.botToken || !sec.ownerChatId) continue;

  const [ordersRes, stockRes, itemsRes, countRes, capRes] = await Promise.all([
    admin
      .from("service_orders")
      .select("order_no, customer_name, due_date")
      .eq("tenant_id", branch.tenant_id)
      .eq("branch_id", branch.id)
      .not("status", "in", "(delivered,cancelled)")
      .not("due_date", "is", null)
      .lte("due_date", `${todayYmd}T23:59:59+07:00`)
      .order("due_date", { ascending: true })
      .limit(50),
    admin
      .from("v_item_stock")
      .select("item_id, current_qty, min_stock_level, alert_muted")
      .eq("branch_id", branch.id),
    admin
      .from("inv_items")
      .select("id, name, base_unit")
      .eq("tenant_id", branch.tenant_id)
      .eq("is_active", true),
    admin
      .from("inv_stock_count_sessions")
      .select("counted_at")
      .eq("tenant_id", branch.tenant_id)
      .eq("branch_id", branch.id)
      .order("counted_at", { ascending: false })
      .limit(1)
      .maybeSingle(),
    admin
      .from("inv_capital_movements")
      .select("direction, funding_source, category, amount")
      .eq("tenant_id", branch.tenant_id)
      .eq("branch_id", branch.id),
  ]);

  const sections = [];

  if (daysToTax >= 0 && daysToTax <= 5) {
    const urg = daysToTax === 0 ? "ครบกำหนดวันนี้!" : `เหลืออีก ${daysToTax} วัน`;
    sections.push(
      `📅 <b>เตือนยื่นภาษี & ประกันสังคม (${urg})</b>\n` +
        `• งวด ${escapeHtml(prevYm)} ครบกำหนดยื่นออนไลน์: <b>${escapeHtml(filing.dueThai)}</b>\n` +
        `• รายการที่ต้องตรวจ: ภ.ง.ด.1 / ภ.ง.ด.3 (ค่าเช่า) / ประกันสังคม ม.33`
    );
  }

  const overdue = [];
  const dueToday = [];
  for (const o of ordersRes.data ?? []) {
    const dy = String(o.due_date ?? "").slice(0, 10);
    if (dy < todayYmd) overdue.push({ ...o, dy });
    else if (dy === todayYmd) dueToday.push(o);
  }
  if (overdue.length || dueToday.length) {
    const lines = [];
    if (overdue.length) {
      lines.push(`• เลยกำหนดส่ง: <b>${overdue.length} งาน</b>`);
      for (const o of overdue.slice(0, 5)) {
        lines.push(`   - ${escapeHtml(o.order_no)} (${escapeHtml(o.customer_name)}) กำหนด ${o.dy}`);
      }
    }
    if (dueToday.length) lines.push(`• ครบกำหนดส่งวันนี้: <b>${dueToday.length} งาน</b>`);
    sections.push(`👟 <b>งานค้างส่งลูกค้า</b>\n${lines.join("\n")}`);
  }

  const itemMeta = new Map(
    (itemsRes.data ?? []).map((it) => [it.id, { name: it.name, base_unit: it.base_unit || "หน่วย" }])
  );
  const lowItems = (stockRes.data ?? [])
    .filter(
      (s) =>
        !s.alert_muted &&
        Number(s.min_stock_level ?? 0) > 0 &&
        Number(s.current_qty ?? 0) <= Number(s.min_stock_level ?? 0) &&
        itemMeta.has(s.item_id)
    )
    .map((s) => ({
      ...itemMeta.get(s.item_id),
      current_qty: s.current_qty,
      min_stock_level: s.min_stock_level,
    }));

  if (lowItems.length) {
    const lines = lowItems
      .slice(0, 6)
      .map(
        (i) =>
          `• ${escapeHtml(i.name)}: เหลือ <b>${i.current_qty}</b> ${escapeHtml(i.base_unit)} (ขั้นต่ำ ${i.min_stock_level})`
      );
    if (lowItems.length > 6) lines.push(`• ...และอีก ${lowItems.length - 6} รายการ`);
    sections.push(`📦 <b>สต๊อกใกล้หมด (${lowItems.length} รายการ)</b>\n${lines.join("\n")}`);
  }

  const lastCount = countRes.data?.counted_at
    ? new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Bangkok",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date(countRes.data.counted_at))
    : null;
  if (!lastCount) {
    sections.push(
      `📋 <b>ยังไม่มีประวัติตรวจนับสต๊อก</b>\n• แนะนำเข้าเมนู «ตรวจนับ» (/adjustments) เพื่อเช็กสต๊อกให้ตรงของจริง`
    );
  } else {
    const stale = daysBetween(lastCount, todayYmd);
    if (stale >= 30) {
      sections.push(
        `📋 <b>ครบกำหนดตรวจนับสต๊อก</b>\n• ตรวจนับครั้งล่าสุดเมื่อ ${lastCount} (${stale} วันที่แล้ว)`
      );
    }
  }

  let loanBank = 0;
  let loanCash = 0;
  for (const m of capRes.data ?? []) {
    const amt = Number(m.amount ?? 0);
    const isCash = m.funding_source === "cash";
    if (m.category === "director_loan_out") {
      if (isCash) loanCash += amt;
      else loanBank += amt;
    } else if (m.category === "director_loan_repay") {
      if (isCash) loanCash -= amt;
      else loanBank -= amt;
    }
  }
  const loanOutBank = Math.max(0, Math.round(loanBank * 100) / 100);
  const loanOutCash = Math.max(0, Math.round(loanCash * 100) / 100);
  const loanTotal = Math.round((loanOutBank + loanOutCash) * 100) / 100;
  if (loanTotal > 0 && (isDecember || isMonday)) {
    const fmt = (n) => n.toLocaleString("th-TH", { minimumFractionDigits: 2 });
    sections.push(
      `💰 <b>เงินยืมกรรมการคงค้างคืนบริษัท</b>\n` +
        `• ยอดคงค้างรวม: <b>฿${fmt(loanTotal)}</b> (บช.ธนาคาร ฿${fmt(loanOutBank)} · เงินสด ฿${fmt(loanOutCash)})` +
        (isDecember
          ? `\n• ⚠️ ใกล้ปิดงบ 31 ธ.ค. ควรโอนคืนหรือทำใบสำคัญหักกลบให้จบก่อนสิ้นปี`
          : "")
    );
  }

  if (sections.length === 0) continue;

  const html = `🔔 <b>สรุปผู้บริหารประจำวัน — ${escapeHtml(branch.name)}</b>\nวันที่ ${todayYmd}\n\n${sections.join("\n\n")}`;
  const ok = await sendTelegram(sec.botToken, sec.ownerChatId, html);
  if (ok) {
    sentCount++;
    console.log(`[daily-alerts] Sent ${sections.length} alert(s) for ${branch.name} to owner chat`);
  } else {
    console.warn(`[daily-alerts] Failed to send for ${branch.name}`);
  }
}

console.log(`[daily-alerts] Done (${todayYmd}) — sent to ${sentCount} owner chat(s)`);
