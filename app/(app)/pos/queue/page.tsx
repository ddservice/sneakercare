import { requireProfile, requireModuleView } from "@/lib/auth";
import { num, text } from "@/lib/db-rows";
import { getSelectedBranchId } from "@/lib/branch";
import { tenantFilter } from "@/lib/tenant";
import { canWrite } from "@/lib/permissions";
import { createClient } from "@/lib/supabase/server";
import { fetchShopProfile } from "@/app/actions/shop-settings";
import { todayYmdBangkok } from "@/lib/order-urgency";
import { QueueClient, type QueueOrderItem } from "./queue-client";

export const dynamic = "force-dynamic";

function parsePhotos(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter((v): v is string => typeof v === "string" && v.startsWith("http"));
}

export default async function PosQueuePage() {
  const profile = await requireProfile();
  requireModuleView(profile, "pos");
  const selectedBranchId = await getSelectedBranchId(profile);
  const tenantId = await tenantFilter(profile);
  const supabase = await createClient();

  let ordersQuery = supabase
    .from("service_orders")
    .select("*")
    .order("received_at", { ascending: false })
    .limit(300);

  if (selectedBranchId) {
    ordersQuery = ordersQuery.eq("branch_id", selectedBranchId);
  } else if (tenantId) {
    ordersQuery = ordersQuery.eq("tenant_id", tenantId);
  }

  const [{ data: rawOrders }, shopProfile] = await Promise.all([
    ordersQuery,
    fetchShopProfile(),
  ]);

  const orderIds = (rawOrders ?? []).map((o) => o.id);
  const itemsByOrder = new Map<string, { name: string; price: number; quantity: number }[]>();

  if (orderIds.length > 0) {
    let linesQuery = supabase
      .from("service_order_items")
      .select("order_id, service_name, price, quantity")
      .in("order_id", orderIds);
    if (tenantId) linesQuery = linesQuery.eq("tenant_id", tenantId);
    const { data: lines } = await linesQuery;
    for (const line of lines ?? []) {
      const list = itemsByOrder.get(line.order_id) ?? [];
      list.push({
        name: text(line.service_name),
        price: num(line.price),
        quantity: Math.max(1, num(line.quantity || 1)),
      });
      itemsByOrder.set(line.order_id, list);
    }
  }

  const orders: QueueOrderItem[] = (rawOrders ?? []).map((o) => {
    const payMethod = (text(o.payment_method) || "unpaid") as QueueOrderItem["payment_method"];
    const payStatusRaw = text(o.payment_status);
    const paymentStatus: QueueOrderItem["payment_status"] =
      payStatusRaw === "partial"
        ? "partial"
        : payStatusRaw === "unpaid" || payMethod === "unpaid"
          ? "unpaid"
          : "paid";
    const netAmt = num(o.net_amount);
    const cashAmt = num(o.cash_amount);
    const transferAmt = num(o.transfer_amount);
    const amtPaid =
      o.amount_paid != null && Number(o.amount_paid) > 0
        ? num(o.amount_paid)
        : paymentStatus === "paid"
          ? netAmt
          : cashAmt + transferAmt;
    return {
      id: o.id,
      order_no: o.order_no,
      receipt_no: text(o.receipt_no) || null,
      paid_at: text(o.paid_at) || null,
      public_token: text(o.public_token) || null,
      customer_name: o.customer_name,
      customer_phone: o.customer_phone,
      shoe_brand: text(o.shoe_brand) || null,
      shoe_model: text(o.shoe_model) || null,
      shoe_color: text(o.shoe_color) || null,
      shoe_size: text(o.shoe_size) || null,
      status: (text(o.status) || "received") as QueueOrderItem["status"],
      payment_method: payMethod,
      payment_status: paymentStatus,
      gross_amount: num(o.total_amount),
      discount_amount: num(o.discount_amount),
      net_amount: netAmt,
      amount_paid: amtPaid,
      cash_amount: cashAmt,
      transfer_amount: transferAmt,
      cashier_name: text(o.cashier_name) || null,
      receipt_history: Array.isArray(o.receipt_history)
        ? (o.receipt_history as Array<Record<string, unknown>>)
        : [],
      received_at: text(o.received_at),
      due_date: o.due_date ? text(o.due_date).slice(0, 10) : null,
      notes: text(o.note) || null,
      before_photos: parsePhotos(o.before_photos),
      after_photos: parsePhotos(o.after_photos),
      services: itemsByOrder.get(o.id) ?? [],
    };
  });

  return (
    <QueueClient
      initialOrders={orders}
      shopProfile={shopProfile}
      todayYmd={todayYmdBangkok()}
      canEdit={canWrite(profile.role, "pos", profile.module_permissions)}
      showDailyEntry={tenantId === "00000000-0000-0000-0000-000000000001"}
      branchId={selectedBranchId}
    />
  );
}
