export type DropoffCommissionType = "percent" | "fixed_monthly" | "fixed_per_order";

export type DropoffPartner = {
  id: string;
  tenant_id: string;
  branch_id: string | null;
  name: string;
  commission_type: DropoffCommissionType;
  commission_rate: number;
  contact_name: string;
  phone: string;
  note: string;
  is_active: boolean;
};

export type DropoffPayout = {
  id: string;
  partner_id: string;
  period_ym: string;
  gross_sales: number;
  order_count: number;
  commission_amount: number;
  paid_date: string;
  pay_method: string;
  slip_url: string | null;
  note: string;
  opex_id: number | null;
};

export type DropoffOrderLite = {
  id: string;
  order_no: string;
  received_at: string;
  customer_name: string;
  net_amount: number;
  payment_method: string;
  payment_status: string;
  dropoff_partner_id: string | null;
  dropoff_partner_name: string | null;
  dropoff_commission_rate: number | null;
  dropoff_commission_amount: number;
};

export type PartnerMonthlySummary = {
  partner: DropoffPartner;
  orderCount: number;
  grossSales: number;
  calculatedCommission: number;
  payout: DropoffPayout | null;
  needsWhtWarning: boolean;
  orders: DropoffOrderLite[];
};

export type ExpressLineLite = {
  orderId: string;
  orderNo: string;
  receivedAt: string;
  customerName: string;
  serviceName: string;
  qty: number;
  unitCommission: number;
  totalCommission: number;
};

export type ExpressMonthlySummary = {
  totalQty: number;
  totalCommission: number;
  lines: ExpressLineLite[];
};

export const DROPOFF_COMMISSION_LABELS: Record<
  DropoffCommissionType,
  { label: string; short: string; rateUnit: string }
> = {
  percent: {
    label: "เปอร์เซ็นต์จากยอดขาย (%)",
    short: "% ยอดขาย",
    rateUnit: "%",
  },
  fixed_monthly: {
    label: "เหมาจ่ายคงที่รายเดือน (บาท/เดือน)",
    short: "เหมาจ่าย/เดือน",
    rateUnit: "บาท/เดือน",
  },
  fixed_per_order: {
    label: "คงที่ต่อบิล/ออเดอร์ (บาท/บิล)",
    short: "บาท/บิล",
    rateUnit: "บาท/บิล",
  },
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

/**
 * คำนวณค่าคอมมิชชัน Drop-off สำหรับออเดอร์ 1 บิล (สำหรับเก็บ snapshot ตอนรับงาน)
 * หมายเหตุ: แบบ fixed_monthly จะคำนวณรวมตอนปิดเดือน จึงคืน 0 ระดับออเดอร์
 */
export function calculateOrderDropoffCommission(
  partner: Pick<DropoffPartner, "commission_type" | "commission_rate">,
  orderNetAmount: number
): number {
  const net = Math.max(0, Number(orderNetAmount) || 0);
  const rate = Math.max(0, Number(partner.commission_rate) || 0);
  if (partner.commission_type === "percent") {
    return round2((net * rate) / 100);
  }
  if (partner.commission_type === "fixed_per_order") {
    return round2(rate);
  }
  return 0;
}

export function formatCommissionRate(
  type: DropoffCommissionType,
  rate: number
): string {
  const num = Number(rate) || 0;
  if (type === "percent") return `${num % 1 === 0 ? num : num.toFixed(2)}%`;
  if (type === "fixed_monthly") return `฿${num.toLocaleString("th-TH")}/เดือน`;
  return `฿${num.toLocaleString("th-TH")}/บิล`;
}

/**
 * รวมยอดขายและค่าคอมมิชชัน Drop-off รายเดือนของทุกจุดฝากรับ
 * ตามประมวลรัษฎากร ค่านายหน้า (ม.40(2)) ที่จ่ายครั้งละ >= 1,000 บาท ต้องหัก ณ ที่จ่าย 3%
 */
export function summarizePartnerMonth(
  partners: readonly DropoffPartner[],
  orders: readonly DropoffOrderLite[],
  payouts: readonly DropoffPayout[]
): {
  items: PartnerMonthlySummary[];
  totalGrossSales: number;
  totalOrderCount: number;
  totalCommissionDue: number;
  totalCommissionPaid: number;
  totalCommissionPending: number;
} {
  const payoutByPartner = new Map(payouts.map((p) => [p.partner_id, p]));
  const ordersByPartner = new Map<string, DropoffOrderLite[]>();
  for (const o of orders) {
    if (!o.dropoff_partner_id) continue;
    const list = ordersByPartner.get(o.dropoff_partner_id) ?? [];
    list.push(o);
    ordersByPartner.set(o.dropoff_partner_id, list);
  }

  const items: PartnerMonthlySummary[] = partners
    .filter((p) => p.is_active || ordersByPartner.has(p.id) || payoutByPartner.has(p.id))
    .map((partner) => {
      const pOrders = ordersByPartner.get(partner.id) ?? [];
      const orderCount = pOrders.length;
      const grossSales = round2(pOrders.reduce((s, o) => s + (Number(o.net_amount) || 0), 0));
      let calculatedCommission = 0;
      if (partner.commission_type === "fixed_monthly") {
        calculatedCommission = round2(Math.max(0, Number(partner.commission_rate) || 0));
      } else if (partner.commission_type === "fixed_per_order") {
        calculatedCommission = round2(orderCount * Math.max(0, Number(partner.commission_rate) || 0));
      } else {
        calculatedCommission = round2((grossSales * Math.max(0, Number(partner.commission_rate) || 0)) / 100);
      }

      const payout = payoutByPartner.get(partner.id) ?? null;
      const effectiveAmount = payout ? Number(payout.commission_amount) || 0 : calculatedCommission;
      return {
        partner,
        orderCount,
        grossSales,
        calculatedCommission,
        payout,
        needsWhtWarning: effectiveAmount >= 1000,
        orders: pOrders,
      };
    });

  const totalGrossSales = round2(items.reduce((s, i) => s + i.grossSales, 0));
  const totalOrderCount = items.reduce((s, i) => s + i.orderCount, 0);
  const totalCommissionDue = round2(
    items.reduce((s, i) => s + (i.payout ? i.payout.commission_amount : i.calculatedCommission), 0)
  );
  const totalCommissionPaid = round2(
    items.reduce((s, i) => s + (i.payout ? i.payout.commission_amount : 0), 0)
  );
  const totalCommissionPending = round2(Math.max(0, totalCommissionDue - totalCommissionPaid));

  return {
    items,
    totalGrossSales,
    totalOrderCount,
    totalCommissionDue,
    totalCommissionPaid,
    totalCommissionPending,
  };
}

/**
 * แยกจำนวนชิ้นจากชื่อรายการที่ POS สร้าง เช่น "บริการเสริม: ซักด่วน ×2" → 2
 */
export function parseLineQty(name: string): number {
  const m = /[×x]\s*(\d+)\s*$/i.exec(name.trim());
  if (!m) return 1;
  const n = Number(m[1]);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

/**
 * ตรวจว่ารายการบริการเป็นงานซักด่วนหรือไม่ (จาก flag is_express หรือชื่อมีคำว่า "ซักด่วน" / "express")
 */
export function isExpressServiceLine(
  serviceName: string,
  serviceMeta?: { isExpress?: boolean; staffCommissionAmount?: number } | null
): boolean {
  if (serviceMeta?.isExpress) return true;
  return /ซักด่วน|\bexpress\b/i.test(serviceName);
}

export function resolveExpressUnitCommission(
  serviceMeta?: { isExpress?: boolean; staffCommissionAmount?: number } | null,
  fallbackRate = 50
): number {
  if (serviceMeta && typeof serviceMeta.staffCommissionAmount === "number" && serviceMeta.staffCommissionAmount > 0) {
    return serviceMeta.staffCommissionAmount;
  }
  return fallbackRate;
}
