import { nextMonthFilingDate } from "./tax-calendar";

export type BranchAlertDigestInput = {
  branchName: string;
  todayYmd: string; // YYYY-MM-DD (Asia/Bangkok)
  overdueOrders: Array<{
    order_no: string;
    customer_name: string;
    due_date: string;
  }>;
  dueTodayOrders: Array<{
    order_no: string;
    customer_name: string;
  }>;
  lowStockItems: Array<{
    name: string;
    current_qty: number;
    min_stock_level: number;
    base_unit: string;
  }>;
  lastStockCountYmd: string | null;
  outstandingLoanTotal: number;
  outstandingLoanBank: number;
  outstandingLoanCash: number;
  includeAllClear?: boolean;
};

function escapeHtml(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

function daysBetweenYmd(fromYmd: string, toYmd: string): number {
  const a = Date.parse(`${fromYmd}T00:00:00Z`);
  const b = Date.parse(`${toYmd}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return 0;
  return Math.round((b - a) / 86_400_000);
}

function prevMonthYm(todayYmd: string): string {
  const [y, m] = todayYmd.split("-").map(Number);
  if (m === 1) return `${y - 1}-12`;
  return `${y}-${String(m - 1).padStart(2, "0")}`;
}

export function buildBranchDigestHtml(input: BranchAlertDigestInput): {
  hasAlerts: boolean;
  alertCount: number;
  html: string;
} {
  const sections: string[] = [];

  // 1) แจ้งเตือนภาษี / ประกันสังคม (ล่วงหน้า 5 วันก่อนถึงกำหนดยื่นของงวดเดือนก่อน)
  const prevYm = prevMonthYm(input.todayYmd);
  const filing = nextMonthFilingDate(prevYm);
  const daysToTax = daysBetweenYmd(input.todayYmd, filing.dueYmd);
  if (daysToTax >= 0 && daysToTax <= 5) {
    const urgency =
      daysToTax === 0
        ? "ครบกำหนดวันนี้!"
        : `เหลืออีก ${daysToTax} วัน`;
    sections.push(
      `📅 <b>เตือนยื่นภาษี & ประกันสังคม (${urgency})</b>\n` +
        `• งวด ${escapeHtml(prevYm)} ครบกำหนดยื่นออนไลน์: <b>${escapeHtml(filing.dueThai)}</b>\n` +
        `• รายการที่ต้องตรวจ: ภ.ง.ด.1 / ภ.ง.ด.3 (ค่าเช่า) / ประกันสังคม ม.33`
    );
  }

  // 2) งานซักเลยกำหนด / ครบกำหนดวันนี้
  if (input.overdueOrders.length > 0 || input.dueTodayOrders.length > 0) {
    const lines: string[] = [];
    if (input.overdueOrders.length > 0) {
      lines.push(`• เลยกำหนดส่ง: <b>${input.overdueOrders.length} งาน</b>`);
      for (const o of input.overdueOrders.slice(0, 5)) {
        lines.push(
          `   - ${escapeHtml(o.order_no)} (${escapeHtml(o.customer_name)}) กำหนด ${escapeHtml(o.due_date)}`
        );
      }
    }
    if (input.dueTodayOrders.length > 0) {
      lines.push(`• ครบกำหนดส่งวันนี้: <b>${input.dueTodayOrders.length} งาน</b>`);
    }
    sections.push(`👟 <b>งานค้างส่งลูกค้า</b>\n${lines.join("\n")}`);
  }

  // 3) สต๊อกต่ำกว่าขั้นต่ำ
  if (input.lowStockItems.length > 0) {
    const lines = input.lowStockItems
      .slice(0, 6)
      .map(
        (it) =>
          `• ${escapeHtml(it.name)}: เหลือ <b>${it.current_qty}</b> ${escapeHtml(it.base_unit)} (ขั้นต่ำ ${it.min_stock_level})`
      );
    if (input.lowStockItems.length > 6) {
      lines.push(`• ...และอีก ${input.lowStockItems.length - 6} รายการ`);
    }
    sections.push(
      `📦 <b>สต๊อกใกล้หมด (${input.lowStockItems.length} รายการ)</b>\n${lines.join("\n")}`
    );
  }

  // 4) เตือนตรวจนับสต๊อก (ยังไม่เคยนับ หรือเกิน 30 วัน)
  if (!input.lastStockCountYmd) {
    sections.push(
      `📋 <b>ยังไม่มีประวัติตรวจนับสต๊อก</b>\n• แนะนำเข้าเมนู «ตรวจนับ» (/adjustments) เพื่อเช็กสต๊อกให้ตรงกับของจริง`
    );
  } else {
    const staleDays = daysBetweenYmd(input.lastStockCountYmd, input.todayYmd);
    if (staleDays >= 30) {
      sections.push(
        `📋 <b>ครบกำหนดตรวจนับสต๊อก</b>\n• ตรวจนับครั้งล่าสุดเมื่อ ${escapeHtml(input.lastStockCountYmd)} (${staleDays} วันที่แล้ว)`
      );
    }
  }

  // 5) เงินยืมกรรมการคงค้าง (เตือนทุกวันในเดือน ธ.ค. หรือทุกวันจันทร์ หรือเมื่อกดทดสอบ)
  const dt = new Date(`${input.todayYmd}T12:00:00Z`);
  const isDecember = dt.getUTCMonth() === 11;
  const isMonday = dt.getUTCDay() === 1;
  if (
    input.outstandingLoanTotal > 0 &&
    (isDecember || isMonday || input.includeAllClear)
  ) {
    const fmt = (n: number) =>
      n.toLocaleString("th-TH", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    sections.push(
      `💰 <b>เงินยืมกรรมการคงค้างคืนบริษัท</b>\n` +
        `• ยอดคงค้างรวม: <b>฿${fmt(input.outstandingLoanTotal)}</b> (บช.ธนาคาร ฿${fmt(input.outstandingLoanBank)} · เงินสด ฿${fmt(input.outstandingLoanCash)})` +
        (isDecember ? `\n• ⚠️ ใกล้ปิดงบ 31 ธ.ค. ควรโอนคืนหรือทำใบสำคัญหักกลบให้จบก่อนสิ้นปี` : "")
    );
  }

  const hasAlerts = sections.length > 0;
  const header = `🔔 <b>สรุปแจ้งเตือนประจำวัน — ${escapeHtml(input.branchName)}</b>\nวันที่ ${escapeHtml(input.todayYmd)}`;

  if (!hasAlerts) {
    return {
      hasAlerts: false,
      alertCount: 0,
      html: `${header}\n\n✅ ปกติทั้งหมด ไม่มีงานเลยกำหนด ไม่มีสต๊อกใกล้หมด และครบถ้วนตามกำหนดครับ`,
    };
  }

  return {
    hasAlerts: true,
    alertCount: sections.length,
    html: `${header}\n\n${sections.join("\n\n")}`,
  };
}
