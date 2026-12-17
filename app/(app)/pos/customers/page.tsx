import { requireProfile, requireModuleView } from "@/lib/auth";
import { getSelectedBranchId } from "@/lib/branch";
import { tenantFilter } from "@/lib/tenant";
import { createClient } from "@/lib/supabase/server";
import { formatMoney, moneyString, parseMoney } from "@/lib/money";
import { num, text } from "@/lib/db-rows";
import { CustomersClient, type CustomerDirectoryEntry, type CustomerOrderSummary } from "./customers-client";

export const dynamic = "force-dynamic";

function normalizePhone(phone: string): string {
  return phone.replace(/[^0-9]/g, "");
}

export default async function PosCustomersPage() {
  const profile = await requireProfile();
  requireModuleView(profile, "pos");
  const selectedBranchId = await getSelectedBranchId(profile);
  const tenantId = await tenantFilter(profile);
  const supabase = await createClient();

  let ordersQuery = supabase
    .from("service_orders")
    .select(
      "id, order_no, public_token, customer_id, customer_name, customer_phone, shoe_brand, shoe_model, shoe_size, status, payment_method, net_amount, received_at"
    )
    .order("received_at", { ascending: false })
    .limit(1000);

  if (selectedBranchId) {
    ordersQuery = ordersQuery.eq("branch_id", selectedBranchId);
  } else if (tenantId) {
    ordersQuery = ordersQuery.eq("tenant_id", tenantId);
  }

  let customersQuery = supabase
    .from("customers")
    .select("id, name, phone, created_at")
    .order("updated_at", { ascending: false })
    .limit(1000);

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
      orders: CustomerOrderSummary[];
    }
  >();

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

  // เพิ่มลูกค้าจากทะเบียน customers ที่ยังไม่มีใบงานในสาขา/ช่วงนี้ (เฉพาะตอนดูระดับกิจการหรือยังไม่มีใน map)
  if (!selectedBranchId) {
    for (const c of rawCustomers ?? []) {
      const phoneRaw = text(c.phone).trim();
      const normPhone = normalizePhone(phoneRaw);
      const key = normPhone || c.id;
      if (!map.has(key)) {
        map.set(key, {
          key,
          name: text(c.name).trim() || "ไม่ระบุชื่อ",
          phone: phoneRaw,
          orderCount: 0,
          lifetimeSatang: BigInt(0),
          lastVisitAt: c.created_at ?? null,
          orders: [],
        });
      }
    }
  }

  const directory: CustomerDirectoryEntry[] = [...map.values()]
    .map((entry) => ({
      key: entry.key,
      name: entry.name,
      phone: entry.phone,
      orderCount: entry.orderCount,
      lifetimeSpend: Number(formatMoney(entry.lifetimeSatang)),
      lastVisitAt: entry.lastVisitAt,
      orders: entry.orders,
    }))
    .sort((a, b) => (b.lastVisitAt || "").localeCompare(a.lastVisitAt || ""));

  return <CustomersClient customers={directory} showDailyEntry={tenantId === "00000000-0000-0000-0000-000000000001"} />;
}
