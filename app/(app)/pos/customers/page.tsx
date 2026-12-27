import { requireProfile, requireModuleView } from "@/lib/auth";
import { getSelectedBranchId } from "@/lib/branch";
import { tenantFilter } from "@/lib/tenant";
import { createClient } from "@/lib/supabase/server";
import { formatMoney, moneyString, parseMoney } from "@/lib/money";
import { num, text } from "@/lib/db-rows";
import { todayYmdBangkok } from "@/lib/order-urgency";
import { CustomersClient, type CustomerDirectoryEntry, type CustomerOrderSummary } from "./customers-client";

export const dynamic = "force-dynamic";

function normalizePhone(phone: string): string {
  return phone.replace(/[^0-9]/g, "");
}

function daysBetweenYmd(olderIso: string | null, todayYmd: string): number | null {
  if (!olderIso) return null;
  const ymd = olderIso.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(ymd)) return null;
  const a = Date.parse(`${ymd}T00:00:00Z`);
  const b = Date.parse(`${todayYmd}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((b - a) / 86400000));
}

export default async function PosCustomersPage() {
  const profile = await requireProfile();
  requireModuleView(profile, "pos");
  const selectedBranchId = await getSelectedBranchId(profile);
  const tenantId = await tenantFilter(profile);
  const supabase = await createClient();
  const todayYmd = todayYmdBangkok();

  let ordersQuery = supabase
    .from("service_orders")
    .select(
      "id, order_no, public_token, customer_id, customer_name, customer_phone, shoe_brand, shoe_model, shoe_size, status, payment_method, net_amount, received_at"
    )
    .order("received_at", { ascending: false })
    .limit(1500);

  if (selectedBranchId) {
    ordersQuery = ordersQuery.eq("branch_id", selectedBranchId);
  } else if (tenantId) {
    ordersQuery = ordersQuery.eq("tenant_id", tenantId);
  }

  let customersQuery = supabase
    .from("customers")
    .select("*")
    .order("updated_at", { ascending: false })
    .limit(2500);

  if (tenantId) {
    customersQuery = customersQuery.eq("tenant_id", tenantId);
  }

  const [{ data: orders }, { data: rawCustomers }] = await Promise.all([
    ordersQuery,
    customersQuery,
  ]);

  const map = new Map<
    string,
    {
      key: string;
      name: string;
      phone: string;
      orderCount: number;
      lifetimeSatang: bigint;
      lastVisitAt: string | null;
      customerTag: string | null;
      preferredLang: "th" | "en";
      orders: CustomerOrderSummary[];
    }
  >();

  // 1) เติมจากทะเบียน customers (รวมประวัติ legacy_visits / legacy_spent จาก POS เก่า)
  for (const c of rawCustomers ?? []) {
    const phoneRaw = text(c.phone).trim();
    const normPhone = normalizePhone(phoneRaw);
    const key = normPhone || c.id;
    const legacyVisits = Math.max(0, Math.floor(num(c.legacy_visits)));
    const legacySpent = Math.max(0, num(c.legacy_spent));
    const legacyLastVisit = text(c.legacy_last_visit) || null;
    const customerTag = text(c.customer_tag) || null;
    const preferredLang = c.preferred_lang === "en" ? "en" : "th";

    const existing = map.get(key);
    if (!existing) {
      map.set(key, {
        key,
        name: text(c.name).trim() || "ไม่ระบุชื่อ",
        phone: phoneRaw,
        orderCount: legacyVisits,
        lifetimeSatang: parseMoney(moneyString(legacySpent)),
        lastVisitAt: legacyLastVisit || c.created_at || null,
        customerTag,
        preferredLang,
        orders: [],
      });
    } else {
      existing.orderCount += legacyVisits;
      existing.lifetimeSatang += parseMoney(moneyString(legacySpent));
      if (legacyLastVisit && (!existing.lastVisitAt || legacyLastVisit > existing.lastVisitAt)) {
        existing.lastVisitAt = legacyLastVisit;
      }
      if (!existing.customerTag && customerTag) existing.customerTag = customerTag;
      if (preferredLang === "en") existing.preferredLang = "en";
    }
  }

  // 2) ทับ/รวมด้วยใบรับงานจริงในระบบใหม่ (service_orders)
  for (const o of orders ?? []) {
    const phoneRaw = text(o.customer_phone).trim();
    const normPhone = normalizePhone(phoneRaw);
    const key = normPhone || o.customer_id || `name:${text(o.customer_name).trim().toLowerCase()}`;
    const existing = map.get(key) ?? {
      key,
      name: text(o.customer_name).trim() || "ไม่ระบุชื่อ",
      phone: phoneRaw,
      orderCount: 0,
      lifetimeSatang: BigInt(0),
      lastVisitAt: null,
      customerTag: null,
      preferredLang: "th" as const,
      orders: [],
    };

    const status = text(o.status) || "received";
    const net = num(o.net_amount);
    const receivedAt = text(o.received_at);

    if (status !== "cancelled") {
      existing.orderCount += 1;
      existing.lifetimeSatang += parseMoney(moneyString(net));
    }
    if (!existing.lastVisitAt || (receivedAt && receivedAt > existing.lastVisitAt)) {
      existing.lastVisitAt = receivedAt || existing.lastVisitAt;
    }
    if (text(o.customer_name).trim()) {
      existing.name = text(o.customer_name).trim();
    }

    existing.orders.push({
      id: o.id,
      order_no: o.order_no,
      public_token: text(o.public_token) || null,
      shoe_brand: text(o.shoe_brand) || null,
      shoe_model: text(o.shoe_model) || null,
      shoe_size: text(o.shoe_size) || null,
      status,
      payment_method: text(o.payment_method) || "unpaid",
      net_amount: net,
      received_at: receivedAt,
    });

    map.set(key, existing);
  }

  const customers: CustomerDirectoryEntry[] = Array.from(map.values())
    .map((entry) => ({
      key: entry.key,
      name: entry.name,
      phone: entry.phone,
      orderCount: entry.orderCount,
      lifetimeSpend: Number(formatMoney(entry.lifetimeSatang)),
      lastVisitAt: entry.lastVisitAt,
      daysSinceLastVisit: daysBetweenYmd(entry.lastVisitAt, todayYmd),
      customerTag: entry.customerTag,
      preferredLang: entry.preferredLang,
      orders: entry.orders,
    }))
    .sort((a, b) => (b.lastVisitAt || "").localeCompare(a.lastVisitAt || ""));

  return (
    <CustomersClient
      customers={customers}
      showDailyEntry={tenantId === "00000000-0000-0000-0000-000000000001"}
    />
  );
}
