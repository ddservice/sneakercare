"use server";

import { createAdminClient } from "@/lib/supabase/admin";
import { requireProfile, requireModuleView, requireModuleWrite } from "@/lib/auth";
import { revalidatePath } from "next/cache";
import { logAudit } from "@/lib/audit";
import { calculateExpenseBreakdown, applyEntriesToBreakdown } from "@/lib/expense-totals";
import { SUPPLY_CATEGORIES, sumStockPurchases, monthBounds } from "@/lib/stock-purchases";
import { mirrorPayslip } from "@/lib/expense-mirror";
import { requireTenantId, tenantFilter } from "@/lib/tenant";
import { fetchStaffMonthlyStatSummary } from "@/app/actions/roster";
import { recordRentalWht } from "@/app/actions/wht";
import { settleWht } from "@/lib/wht";
import { financeRpc } from "@/lib/finance-rpc";
import { expenseCommandSchema, validationMessage } from "@/lib/finance-validation";
import { categoryKeyFor } from "@/lib/expense-categories";
import { parseExpenseForm } from "@/lib/expense-command";
import { assertPeriodOpen } from "@/lib/period-close-store";
import { storeSlipFile } from "@/lib/slip-upload";
import { checkThaiIdCard, normalizeThaiId } from "@/lib/thai-id";

/** เดือนปัจจุบันในรูปแบบ "MM/YYYY" ที่ตาราง sc_opex ใช้ทั้งไฟล์ */
function currentMonthMY(): string {
  const now = new Date();
  return `${String(now.getMonth() + 1).padStart(2, "0")}/${now.getFullYear()}`;
}

export type StaffPayslip = {
  /** Primary key จาก public.sc_employees — ใช้ระบุตัวพนักงานแบบแม่นยำไม่ซ้ำ/ไม่ทับกัน */
  employeeId?: number;
  employeeName: string;
  nickname?: string;
  idCardNo?: string;
  bankName?: string;
  accountNo?: string;
  month: string;
  employmentType: "monthly" | "probation_daily";
  dailyWage?: number;
  daysWorked?: number;
  baseSalary: number;
  diligence: number;
  ot: number;
  commPct?: number;
  commission: number;
  wht: number; // 3% of commission
  ssoDeduction: number; // 5% of base salary for monthly staff
  /** ยกเว้นประกันสังคม เช่น หุ้นส่วนผู้จัดการที่ไม่นับเป็น "ลูกจ้าง" ตาม พ.ร.บ.ประกันสังคม —
   * ไม่หัก ปกส. แม้จะเป็นพนักงานประจำ (employmentType === "monthly") ก็ตาม */
  ssoExempt?: boolean;
  otherDeductions: number;
  /** ค่าตำแหน่ง / ค่าเงินพิเศษอื่นๆ ที่กรอกรายละเอียดเพิ่มได้หลายรายการ */
  extraEarnings: number;
  extraEarningDetails?: Array<{ name: string; amount: number }>;
  /** โบนัสจากจำนวนคู่รองเท้าที่ทำ (pairsHandled จาก sc_staff_daily_stats × bonus_per_pair ของ
   * พนักงานคนนั้น) — เพิ่มเข้า netPay เป็นรายการแยกต่างหาก ไม่ปนกับ commission (% ยอดขายรวม)
   * เดิม — ตั้งใจแยกกันเพราะเป็นคนละฐานคำนวณ (จำนวนคู่ vs. ยอดขายบาท) ดู CLAUDE.md 2026-09-17 */
  pairBonus?: number;
  pairsHandled?: number;
  netPay: number;
  payMethod: string;
  employeeRole?: string;
  deductDetails?: Array<{ name: string; amount: number }>;
};

export type RealExpenseRecord = {
  id: string | number;
  month: string;
  category: string;
  name: string;
  amount: number;
  payMethod: string;
  recordedBy: string;
  key?: string;
  whtRate?: number;
  whtAmount?: number;
  whtCondition?: string;
  netPayment?: number;
  payeeName?: string;
  paidBy?: string | null;
  receiptUrl?: string | null;
};

export type RentalRecord = {
  id: number;
  roomId: number;
  roomName: string;
  tenantName: string;
  tenantTaxId: string;
  rentAmount: number;
  prevMeter: number;
  currMeter: number;
  electricCost: number;
  totalIncome: number;
  whtRate: number;
  whtWithheld: number;
  cashReceived: number;
  month: string;
};

export type WhtPayeeOption = {
  id: string;
  kind: "person" | "juristic";
  name: string;
  taxId: string;
  address: string;
};

export type ExpensesPayload = {
  timeRange: string;
  totalMonthlySales: number;
  totalPayroll: number;
  totalOpex: number;
  totalRentalIncome: number;
  /** ส่วนแบ่งกำไรหุ้นส่วน — รวมอยู่ใน totalOpex/netExpenses แล้ว แยกมาเพื่อแสดงผลเท่านั้น */
  totalPartnerShare: number;
  /**
   * ตัวเทียบ "ของที่ซื้อเข้าคลัง" กับ "ค่าใช้จ่ายหมวดของใช้" ของเดือนที่กำลังดู
   * ใช้เตือนบนหน้าจอเมื่อสองฝั่งไม่ตรงกัน (null = ดูแบบรวมทุกเดือน จึงเทียบไม่ได้)
   */
  stockCheck: { month: string; stockPurchases: number; supplyExpenses: number } | null;
  netExpenses: number;
  opexList: RealExpenseRecord[];
  payslips: StaffPayslip[];
  /** รายชื่อพนักงานที่ปิดใช้งาน/ลาออกแล้ว — เพื่อให้แอดมินเปิดกลับมาใช้งานได้ใน 1 คลิก */
  inactiveStaff: Array<{
    id: number;
    name: string;
    nickname: string;
    position: string;
    employmentType: "monthly" | "probation_daily";
  }>;
  miscExpenses: Array<{ name: string; amount: number; method: string; month: string }>;
  rentals: RentalRecord[];
  payees: WhtPayeeOption[];
};

export type ExpenseActionState = {
  warning?: string;
  certificateIssued?: boolean;
  error?: string;
  success?: boolean;
};

const T1_ID = "00000000-0000-0000-0000-000000000001";

/**
 * จับคู่ชื่อพนักงานดั้งเดิมของสาขาหลัก (3 คนแรก) อย่างปลอดภัย
 * ⚠️ ห้ามใช้ .includes("เจ") แบบหยาบๆ เพราะจะไปทับพนักงานคนอื่นที่นามสกุลมีคำว่า "เจ"
 *    เช่น "นายเกียรติภูมิ เจยุรัตน์" (กอล์ฟ) — ให้เช็คเฉพาะคำที่ระบุตัว "เจ" จริงๆ เท่านั้น
 */
function isLegacyJayName(raw: string): boolean {
  const s = raw.trim();
  if (!s) return false;
  return (
    s === "เจ" ||
    s.startsWith("เจ ") ||
    s.startsWith("เจ(") ||
    s.includes("(เจ)") ||
    s.includes("วรานนท์")
  );
}

function isLegacyChiangName(raw: string): boolean {
  const s = raw.trim();
  if (!s) return false;
  return s.includes("ธีรภัทร") || s === "เชียง" || s.includes("(เชียง)");
}

function isLegacyMilkName(raw: string): boolean {
  const s = raw.trim();
  if (!s) return false;
  return s.includes("สุทธินันท์") || s === "มิ้ว" || s.includes("(มิ้ว)");
}

function resolveLegacyOpexKey(raw: string): string {
  const s = raw.trim();
  if (isLegacyChiangName(s)) return "นายธีรภัทร ทาแผ";
  if (isLegacyMilkName(s)) return "น.ส.สุทธินันท์ นนทจันทร์";
  if (isLegacyJayName(s)) return "เจ";
  return s;
}

function resolveLegacyStaffMapKey(raw: string, nickname?: string | null): string | null {
  const s = raw.trim();
  const nick = (nickname ?? "").trim();
  if (isLegacyChiangName(s) || nick === "เชียง") return "นายธีรภัทร ทาแผ (เชียง)";
  if (isLegacyMilkName(s) || nick === "มิ้ว") return "น.ส.สุทธินันท์ นนทจันทร์ (มิ้ว)";
  if (isLegacyJayName(s) || nick === "เจ") return "เจ (พนักงานทดลองงาน)";
  return null;
}

function extractCleanEmployeeName(key: string, name: string): string | null {
  if (name && name.startsWith("เงินจ่ายพนักงาน: ")) {
    return name.replace("เงินจ่ายพนักงาน: ", "").trim();
  }
  if (!key) return null;
  const prefixes = [
    "empd_base_sal_",
    "empd_comm_pct_",
    "empd_diligence_",
    "empd_ot_",
    "empd_wht_",
    "empd_deduct_total_",
    "empd_deduct_items_",
    "empd_deduct_json_",
    "empd_extra_total_",
    "empd_extra_items_",
    "empd_profile_",
    "emp_",
  ];
  for (const p of prefixes) {
    if (key.startsWith(p)) {
      const extracted = key.slice(p.length).trim();
      if (extracted) return extracted;
    }
  }
  return null;
}

export async function fetchAllExpensesData(timeRange: string = "this_month"): Promise<ExpensesPayload> {
  const profile = await requireProfile();
  requireModuleView(profile, "expenses");
  const supabase = createAdminClient();
  // ⚠️ ใช้ service_role — bypass RLS ทั้งหมด ต้องกรอง tenant_id เองทุก query ในไฟล์นี้
  const tenantId = await tenantFilter(profile);

  // Fetch all records from sc_opex
  // (ยังไม่ await ตรงนี้ — รวมไปยิงพร้อมกับ query อื่นด้านล่าง ดูคอมเมนต์ "ยิง query พร้อมกัน")
  let opexQuery = supabase.from("sc_opex")
    .select("*")
    .order("id", { ascending: false });
  if (tenantId) opexQuery = opexQuery.eq("tenant_id", tenantId);

  // Determine target month or all-time
  //
  // ⚠️ (แก้ 2026-09-02) เดิมค่า "เดือนนี้"/"วันนี้"/"เมื่อวาน"/"สัปดาห์นี้" ทุกตัวถูก hardcode เป็น
  // "08/2026" ตรงๆ — เดือนสิงหาคมคือเดือนที่เขียนโค้ดนี้ครั้งแรก แต่พอเดือนเปลี่ยนไปเรื่อยๆ หน้า
  // /expenses จะค้างแสดงข้อมูลสิงหาคมตลอดกาล ไม่ขยับตามวันที่จริงเลย ทำให้ยอดเงินที่เห็นไม่ตรงกับ
  // ที่บันทึกไว้จริงในเดือนปัจจุบัน (ผู้ใช้รายงานปัญหานี้เมื่อเข้าเดือนกันยายน) แก้ให้คำนวณจากวันที่
  // จริงบนเซิร์ฟเวอร์แทน
  const now = new Date();
  const thisMonthMY = currentMonthMY();
  const thisMonthISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;

  /** เลื่อนคีย์เดือนแบบ "MM/YYYY" ไปข้างหน้า/ถอยหลัง คืนทั้งรูปแบบ MM/YYYY และ YYYY-MM */
  function shiftMonthMY(monthYear: string, delta: number): { my: string; iso: string } {
    const [m, y] = monthYear.split("/").map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    return {
      my: `${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()}`,
      iso: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
    };
  }

  const isAllTime = timeRange === "all";
  let targetMonthFilter: string = thisMonthMY;
  let targetSalesMonth: string = thisMonthISO;

  if (isAllTime) {
    targetMonthFilter = "all";
    targetSalesMonth = "all";
  } else if (timeRange === "this_month" || timeRange === "today" || timeRange === "yesterday" || timeRange === "this_week") {
    targetMonthFilter = thisMonthMY;
    targetSalesMonth = thisMonthISO;
  } else if (timeRange === "last_month") {
    const prev = shiftMonthMY(thisMonthMY, -1);
    targetMonthFilter = prev.my;
    targetSalesMonth = prev.iso;
  } else if (timeRange.includes("/")) {
    targetMonthFilter = timeRange;
    const [m, y] = timeRange.split("/");
    targetSalesMonth = `${y}-${m}`;
  } else if (timeRange.includes("-")) {
    const [y, m] = timeRange.split("-");
    targetMonthFilter = `${m}/${y}`;
    targetSalesMonth = `${y}-${m}`;
  }

  // ══ ยิง query พร้อมกัน (2026-09-08) ══════════════════════════════════════
  // ทั้ง 5 ตัวไม่ได้ใช้ผลลัพธ์ของกันและกันเลย แต่เดิมเขียนเป็น `await` ทีละตัวไล่ลงมา
  // ⇒ รอเน็ตทีละรอบซ้อนกัน 5 รอบ · Supabase อยู่ที่โซล วัดจริงจาก VPS ได้ ~230 ms/รอบ
  // ⇒ เสียเวลาไปเปล่าๆ ประมาณ 1 วินาทีทุกครั้งที่เปิดหน้านี้ โดยไม่ได้อะไรตอบแทน
  //
  // ⚠️ **ต้องรวมใน `Promise.all` เท่านั้น** — query builder ของ Supabase เป็น thenable
  // ที่ยิง HTTP ตอนถูก await ไม่ใช่ตอนสร้าง ⇒ ถ้าแค่ประกาศตัวแปรไว้แล้วไล่ `await` ทีละตัว
  // มันจะยังทำงานแบบเรียงกันเหมือนเดิมทุกประการ (ดูเหมือนขนานแต่ไม่ขนาน)
  //
  // ⚠️ rental กับ stock ห่อ `.catch()` ไว้ เพราะของเดิมอยู่ใน try/catch ที่จงใจไม่ให้ทั้งหน้าพัง
  //    เวลาสองตัวนี้ล้ม (ตัวหนึ่งเป็น fallback อีกตัวเป็นแค่แถบเตือน) — ถ้าใส่ดิบๆ ใน Promise.all
  //    error จากตัวใดตัวหนึ่งจะทำให้ทั้งหน้าล้มแทน ซึ่งแย่กว่าเดิม
  const failSoft = <T,>(q: PromiseLike<T> | null, label: string): Promise<T | null> =>
    q === null ? Promise.resolve(null) : Promise.resolve(q).catch((err) => {
      console.error(`[expenses] ${label} ล้มเหลว:`, err);
      return null;
    });

  let salesQuery = supabase.from("sc_sales").select("date, total_revenue, grand_total, discount");
  if (!isAllTime) {
    salesQuery = salesQuery.gte("date", `${targetSalesMonth}-01`).lte("date", `${targetSalesMonth}-31`);
  }
  if (tenantId) salesQuery = salesQuery.eq("tenant_id", tenantId);

  let rentalQuery = isAllTime
    ? null
    : supabase
        .from("sc_rental_records")
        .select("id, month, room_index, room_name, prev_meter, curr_meter, rent_amount, income_amount, tenant_name, tenant_tax_id, wht_rate, wht_withheld")
        .eq("month", targetMonthFilter)
        .order("room_index");
  if (rentalQuery && tenantId) rentalQuery = rentalQuery.eq("tenant_id", tenantId);

  const stockBounds = isAllTime ? null : monthBounds(targetMonthFilter);
  let stockQuery = stockBounds
    ? supabase
        .from("inv_stock_transactions")
        .select("id, txn_type, status, corrects_txn_id, total_cost")
        .gte("transaction_date", stockBounds.gte)
        .lt("transaction_date", stockBounds.lt)
    : null;
  if (stockQuery && tenantId) stockQuery = stockQuery.eq("tenant_id", tenantId);

  let employeesQuery = supabase.from("sc_employees").select("*");
  if (tenantId) employeesQuery = employeesQuery.eq("tenant_id", tenantId);

  // ✅ [LUXSU 2026-09-17] สรุปขาด/ลา/มาสาย/OT/จำนวนคู่ของเดือนนี้ต่อพนักงาน (sc_staff_daily_stats
  // — migration 0037) ใช้ auto-fill OT และคำนวณโบนัสจำนวนคู่ตอนปิดเงินเดือนด้านล่าง ไม่มีผลอะไร
  // กับยอดเดิมถ้าไม่มีใครบันทึกข้อมูลไว้เลย (ได้ object ว่าง)
  const statsSummaryPromise = isAllTime
    ? Promise.resolve({} as Record<string, { absentDays: number; leaveDays: number; lateDays: number; totalOtHours: number; totalPairs: number }>)
    : fetchStaffMonthlyStatSummary(targetSalesMonth);

  let payeeQuery = supabase.from("sc_wht_payees").select("id, kind, name, tax_id, address").eq("is_active", true).order("name");
  if (tenantId) payeeQuery = payeeQuery.eq("tenant_id", tenantId);

  let certQuery = isAllTime
    ? null
    : supabase
        .from("sc_wht_certificates")
        .select("legacy_opex_id, wht_rate, tax_amount, net_payment, condition_code, payee_id")
        .eq("direction", "payable");
  if (certQuery && tenantId) certQuery = certQuery.eq("tenant_id", tenantId);

  const [opexRes, salesRes, employeeRes, rentalRes, stockRes, staffStatsSummary, payeeRes, certRes] = await Promise.all([
    opexQuery,
    salesQuery,
    employeesQuery,
    failSoft(rentalQuery, "อ่าน sc_rental_records"),
    failSoft(stockQuery, "เทียบกับ ledger คลังสินค้า"),
    statsSummaryPromise,
    failSoft(payeeQuery, "อ่าน sc_wht_payees"),
    failSoft(certQuery, "อ่าน sc_wht_certificates"),
  ]);

  const allRows = opexRes.data || [];
  const salesRows = salesRes.data;

  const totalMonthlySales = (salesRows || []).reduce(
    (sum: number, r) => sum + Number(r.total_revenue || (Number(r.grand_total || 0) - Number(r.discount || 0))),
    0
  );

  // Filter rows by month
  const filteredRows = isAllTime ? allRows : allRows.filter((r) => r.month === targetMonthFilter);

  // ข้อมูลโปรไฟล์พนักงาน (เลขบัตร/บัญชีธนาคาร/ชื่อเล่น/ประเภทการจ้าง) เป็นข้อมูลถาวรของคน
  // ไม่ใช่ตัวเลขรายเดือน แต่ถูกบันทึกปนอยู่ใน sc_opex แถวเดียวกับตัวเลขเงินเดือนที่ผูกกับเดือน —
  // ถ้ากรองด้วย targetMonthFilter เดียวกัน พอเปลี่ยนไปดูเดือนอื่น (เช่น เดือนที่ยังไม่เคยบันทึก
  // เงินเดือนเลย) ข้อมูลโปรไฟล์นี้จะหายไปทั้งหมดทันที ทั้งที่ควรอยู่ติดกับพนักงานเสมอไม่ว่าจะดู
  // เดือนไหน — ดึงแยกจากทุกเดือน เอาแถวล่าสุดต่อ key (saveStaffProfileInfo ลบแถวเก่าแล้ว insert
  // ใหม่ทุกครั้งที่แก้ไข ปกติมีแถวเดียวต่อคนอยู่แล้ว แต่กันเหนียวด้วย id สูงสุดเผื่อมีซ้ำ)
  const profileRowsLatest = new Map<string, (typeof allRows)[number]>();
  for (const r of allRows) {
    if (!r.key?.startsWith("empd_profile_") || !r.name) continue;
    const existing = profileRowsLatest.get(r.key);
    if (!existing || Number(r.id ?? 0) > Number(existing.id ?? 0)) {
      profileRowsLatest.set(r.key, r);
    }
  }
  const profileRows = [...profileRowsLatest.values()];

  // ⚠️ (แก้ 2026-09-02) เดิม filter เช็ค r.category !== "rental_meter" แต่ข้อมูลรายรับห้องเช่าจริง
  // ในตารางใช้ category = "rental_income" (คนละคำกับที่ filter เช็ค) — ไม่เคยถูกกรองออกเลยสักแถว
  // ผลคือ "รายรับ" ห้องเช่าถูกนับรวมเป็น "รายจ่าย" ในยอดค่าดำเนินการ (OPEX) มาตลอด ทำให้ยอดค่าใช้จ่าย
  // รวมพองขึ้นผิดๆ ด้วยรายรับ ไม่ใช่รายจ่ายจริง ผู้ใช้สังเกตเห็นจากรายการ "รายรับห้องเช่า" โผล่อยู่ใน
  // หมวดค่าดำเนินการ แก้ให้กรองออกด้วยชื่อ category ที่ถูกต้อง และแยกไปคำนวณเป็น totalRentalIncome
  // /rentals ต่างหาก ไม่ปนกับค่าใช้จ่าย

  // 1. Process Operating Expenses (Excluding internal detail, rental income/meter, and
  //    per-employee net-pay rows already counted in totalPayroll)
  //
  // ⚠️ (แก้ 2026-09-02) พบว่า OPEX เดิมรวมยอด "รวมค่าใช้จ่ายทั้งหมด" นับซ้ำอย่างน้อย 2 เรื่องใหญ่:
  //  1. rental_meter (แถวมิเตอร์ไฟ/ค่าเช่าที่ตั้งค่าไว้ — ข้อมูลภายในสำหรับคำนวณ ไม่ใช่รายจ่ายจริง)
  //     กับ rental_income (แถวรายรับค่าเช่าจริง) เป็นคนละ category กัน ต้องกันทั้งคู่ออก —
  //     พลาดแก้ตอนแรกโดยเอา rental_meter ออกแล้วใส่แค่ rental_income เข้าไปแทน (แก้แล้ว)
  //  2. category "ค่าแรงพนักงาน" (แถว key เช่น "emp_ชื่อพนักงาน" ที่ saveStaffPayrollAdjustment
  //     บันทึกยอด netPay ไว้) ถูกนับเข้า OPEX ด้วย ทั้งที่ยอดเดียวกันนี้ถูกนับใน totalPayroll
  //     (จาก payslips.reduce(netPay)) อยู่แล้ว — เดือน ส.ค. 69 เพียงเดือนเดียวเงินเดือนถูกนับซ้ำ
  //     ไปถึง ฿27,275 ทำให้ "รวมค่าใช้จ่ายทั้งหมด" สูงเกินจริงมาตลอด (ไม่ใช่แค่เดือนนี้ — ทุกเดือนที่
  //     เคยบันทึกเงินเดือนผ่านหน้านี้) — กันออกด้วย category ตรงๆ (คนละ string กับหมวด "ค่าแรง &
  //     เงินเดือน" ที่ใช้ตอนกดเพิ่มรายจ่ายทั่วไปแบบ manual ผ่าน /expenses ซึ่งยังนับปกติ)
  //  ยอด ภาษี/ประกันสังคม (sso_employee, sso_employer) ยังคงนับต่อไปตามเดิม — เป็นเงินสดจริงที่ร้าน
  //  ต้องจ่ายให้ประกันสังคมนอกเหนือจาก netPay ที่จ่ายให้พนักงาน ไม่ใช่การนับซ้ำ
  // ⚠️ (แก้ 2026-09-06) ตรรกะ "อะไรนับเป็นค่าใช้จ่าย" ทั้งหมดย้ายไปอยู่ที่ lib/expense-totals.ts
  // แล้ว — เดิมหน้านี้กับหน้าภาพรวม (/dashboard) เขียนกฎกันคนละชุด ทำให้ยอดของเดือนเดียวกัน
  // ไม่ตรงกันมาตลอด (ส.ค. 2569 ต่างกัน ฿6,600.51) ตอนนี้ทั้งสองหน้าเรียกฟังก์ชันเดียวกัน
  // และมี npm run test:expenses ล็อกพฤติกรรมไว้ — **ห้ามเขียนกฎกรองซ้ำที่นี่อีก**
  const legacyBreakdown = calculateExpenseBreakdown(filteredRows, (rowId, err) => {
    // ข้ามแถวที่ JSON เสียแถวเดียว ไม่ให้ทั้งหน้าพัง แต่ต้องไม่เงียบ — id ช่วยตามไปดูใน sc_opex ได้
    console.error(`[expenses] parse misc_items_json ล้มเหลว (row id=${rowId}):`, err);
  });

  // ── ขั้นที่ 4 ของ docs/sc-opex-refactor-plan.md: อ่านฝั่ง OPEX จาก sc_expense_entries ──
  //
  // เงินเดือน/รายรับห้องเช่ายังมาจาก sc_opex เหมือนเดิม (ยังไม่ย้าย จนกว่าจะถึงขั้นที่ 5)
  // **ถ้าอ่านตารางใหม่ไม่ได้ จะตกกลับไปใช้ sc_opex ทั้งก้อนเหมือนเดิม** — ยอมให้ตัวเลขมาจาก
  // แหล่งเก่าดีกว่าให้หน้าค่าใช้จ่ายพังหรือแสดงยอดขาด (พิสูจน์แล้วว่าสองแหล่งให้ยอดเท่ากันทุกเดือน
  // ด้วย npm run check:expense-mirror)
  let breakdown = legacyBreakdown;
  const entryMetaByRef = new Map<string, { paidBy: string | null; receiptUrl: string | null }>();
  try {
    let entryQuery = supabase
      .from("sc_expense_entries")
      .select("id, entry_date, amount, category, title, pay_method, legacy_ref, paid_by, receipt_url");
    if (!isAllTime) {
      const b = monthBounds(targetMonthFilter);
      if (b) entryQuery = entryQuery.gte("entry_date", b.gte).lt("entry_date", b.lt);
    }
    if (tenantId) entryQuery = entryQuery.eq("tenant_id", tenantId);
    const { data: entryRows, error: entryError } = await entryQuery;
    if (entryError) {
      console.error("[expenses] อ่าน sc_expense_entries ไม่สำเร็จ ใช้ sc_opex แทน:", entryError.message);
    } else {
      for (const e of entryRows ?? []) {
        const ref = String(e.legacy_ref ?? e.id ?? "");
        if (ref && (e.paid_by || e.receipt_url)) {
          entryMetaByRef.set(ref, {
            paidBy: e.paid_by ?? null,
            receiptUrl: e.receipt_url ?? null,
          });
        }
      }
      breakdown = applyEntriesToBreakdown(legacyBreakdown, entryRows ?? [], filteredRows);
    }
  } catch (err) {
    console.error("[expenses] อ่าน sc_expense_entries ล้มเหลว ใช้ sc_opex แทน:", err);
  }

  const opexList: RealExpenseRecord[] = breakdown.opexLines.map((line) => {
    const meta = entryMetaByRef.get(String(line.id));
    const cert = (certRes?.data ?? []).find((c) => Number(c.legacy_opex_id) === Number(line.id));
    if (!cert && !meta) return line;
    const payee = cert ? (payeeRes?.data ?? []).find((p) => p.id === cert.payee_id) : undefined;
    return {
      ...line,
      ...(meta ? { paidBy: meta.paidBy, receiptUrl: meta.receiptUrl } : {}),
      ...(cert
        ? {
            whtRate: Number(cert.wht_rate),
            whtAmount: Number(cert.tax_amount),
            whtCondition: cert.condition_code ?? "1",
            netPayment: Number(cert.net_payment),
            payeeName: payee?.name,
          }
        : {}),
    };
  });
  const totalOpex = breakdown.totalOpex;

  // 2. Process Staff Payslips
  const staffMap: Record<string, StaffPayslip> = {};

  // เดือนใหม่ตั้งแต่ 01/2027 เป็นต้นไป: ไม่ใช้ค่า hardcode เก่า (OT 675 / 8 วัน / เบี้ยขยัน 500)
  // เพื่อให้ขึ้นงวดใหม่สะอาดพร้อมกรอกจริง แต่ยังคงความเข้ากันได้กับงวดปี 2569 ที่ปิดงบไปแล้ว
  const isModernMonth =
    !isAllTime &&
    /^\d{2}\/\d{4}$/.test(targetMonthFilter) &&
    Number(targetMonthFilter.split("/")[1]) >= 2027;
  const defaultDailyDays = isModernMonth ? 26 : 8;

  // เฉพาะ tenant #1 ในงวดเก่า (<= 12/2026) เท่านั้นที่ยังคง seed เดิมเพื่อไม่ให้ยอดประวัติเปลี่ยน
  const isT1 = !tenantId || tenantId === T1_ID;
  if (isT1 && !isModernMonth) {
  // 1. นายธีรภัทร ทาแผ (เชียง): พนักงานประจำ (ข้อมูลบัตร/บัญชีอ่านจาก sc_employees เสมอ ไม่ฝังในโค้ด)
  staffMap["นายธีรภัทร ทาแผ (เชียง)"] = {
    employeeName: "นายธีรภัทร ทาแผ (เชียง)",
    nickname: "เชียง",
    idCardNo: "",
    bankName: "กสิกรไทย (KBANK)",
    accountNo: "-",
    month: targetMonthFilter,
    employmentType: "monthly",
    baseSalary: 12000,
    diligence: 500,
    ot: 675,
    commPct: 0,
    commission: 0,
    wht: 0,
    ssoDeduction: 600,
    otherDeductions: 0,
    extraEarnings: 0,
    netPay: 12575, // 12000 + 500 + 675 - 600
    payMethod: "บัญชีร้าน (โอน)",
    employeeRole: "พนักงานประจำ / ช่างสปาหลัก",
  };

  // 2. น.ส.สุทธินันท์ นนทจันทร์ (มิ้ว): พนักงานประจำ
  staffMap["น.ส.สุทธินันท์ นนทจันทร์ (มิ้ว)"] = {
    employeeName: "น.ส.สุทธินันท์ นนทจันทร์ (มิ้ว)",
    nickname: "มิ้ว",
    idCardNo: "",
    bankName: "กสิกรไทย (KBANK)",
    accountNo: "-",
    month: targetMonthFilter,
    employmentType: "monthly",
    baseSalary: 12000,
    diligence: 500,
    ot: 0,
    commPct: 0,
    commission: 0,
    wht: 0,
    ssoDeduction: 600,
    otherDeductions: 0,
    extraEarnings: 0,
    netPay: 11900, // 12000 + 500 - 600
    payMethod: "บัญชีร้าน (โอน)",
    employeeRole: "พนักงานประจำ / ผู้จัดการหน้าร้าน",
  };

  // 3. เจ (พนักงานทดลองงาน): เริ่มงาน 24 ส.ค. 2569
  staffMap["เจ (พนักงานทดลองงาน)"] = {
    employeeName: "เจ (พนักงานทดลองงาน)",
    nickname: "เจ",
    idCardNo: "",
    bankName: "กสิกรไทย / พร้อมเพย์",
    accountNo: "-",
    month: targetMonthFilter,
    employmentType: "probation_daily",
    dailyWage: 350,
    daysWorked: 8,
    baseSalary: 2800,
    diligence: 0,
    ot: 0,
    commPct: 0,
    commission: 0,
    wht: 0,
    ssoDeduction: 0,
    otherDeductions: 0,
    extraEarnings: 0,
    netPay: 2800,
    payMethod: "บัญชีร้าน (โอน)",
    employeeRole: "ช่างสปารองเท้า (ทดลองงาน)",
  };
  } // ปิด if (isT1 && !isModernMonth)

  // ใช้ sc_employees เป็น Single Source of Truth สำหรับพนักงานที่ยังทำงานอยู่ (Active)
  const dbEmployees = (employeeRes.data || []).slice().sort((a, b) => Number(a.id) - Number(b.id));
  const inactiveStaff: ExpensesPayload["inactiveStaff"] = [];
  const inactiveNames = new Set<string>();
  const employeeIdToMapKey = new Map<number, string>();

  dbEmployees.forEach((emp) => {
    const empNameTrim = String(emp.name ?? "").trim();
    const empNickTrim = String(emp.nickname ?? "").trim();
    if (!empNameTrim) return;

    const isDaily =
      emp.employment_type === "probation_daily" ||
      (emp.employment_type !== "monthly" &&
        (Boolean(emp.position?.includes("ทดลองงาน")) ||
          (Number(emp.salary ?? 0) > 0 && Number(emp.salary ?? 0) < 1000)));
    const employmentType: "monthly" | "probation_daily" = isDaily ? "probation_daily" : "monthly";

    const isInactive = String(emp.status ?? "Active").toLowerCase() === "inactive";
    if (isInactive) {
      inactiveStaff.push({
        id: emp.id,
        name: empNameTrim,
        nickname: empNickTrim,
        position: emp.position || (isDaily ? "พนักงานทดลองงาน" : "พนักงานประจำ"),
        employmentType,
      });
      inactiveNames.add(empNameTrim);
      if (isT1) {
        const legacyKey = resolveLegacyStaffMapKey(empNameTrim, empNickTrim);
        if (legacyKey) inactiveNames.add(legacyKey);
      }
      return;
    }

    const legacyKey = isT1 ? resolveLegacyStaffMapKey(empNameTrim, empNickTrim) : null;
    const matchedKey =
      (legacyKey && staffMap[legacyKey] ? legacyKey : undefined) ??
      Object.keys(staffMap).find((k) => {
        const cur = staffMap[k];
        if (cur.employeeId && cur.employeeId === emp.id) return true;
        if (k === empNameTrim || cur.employeeName === empNameTrim) return true;
        if (empNickTrim && cur.nickname && cur.nickname.trim() === empNickTrim) return true;
        return false;
      });

    const empDailyWage =
      Number(emp.daily_wage ?? 0) > 0
        ? Number(emp.daily_wage)
        : Number(emp.salary ?? 0) > 0 && Number(emp.salary ?? 0) < 1000
          ? Number(emp.salary)
          : 350;
    const empMonthlySalary =
      Number(emp.salary ?? 0) >= 1000 ? Number(emp.salary) : 12000;
    const ssoExempt = !!emp.sso_exempt;

    if (matchedKey) {
      const cur = staffMap[matchedKey];
      cur.employeeId = emp.id;
      cur.employeeName = empNameTrim;
      if (empNickTrim) cur.nickname = empNickTrim;
      if (emp.id_card_no) cur.idCardNo = emp.id_card_no;
      if (emp.bank) cur.bankName = emp.bank;
      if (emp.account) cur.accountNo = emp.account;
      if (emp.position) cur.employeeRole = emp.position;
      cur.ssoExempt = ssoExempt;
      cur.employmentType = employmentType;
      if (isDaily) {
        cur.dailyWage = empDailyWage;
      } else {
        cur.baseSalary = empMonthlySalary;
      }
      employeeIdToMapKey.set(emp.id, matchedKey);
      return;
    }

    const days = defaultDailyDays;
    const baseSalary = isDaily ? empDailyWage * days : empMonthlySalary;
    const sso = isDaily || ssoExempt ? 0 : 600;
    const mapKey = legacyKey ?? empNameTrim;

    staffMap[mapKey] = {
      employeeId: emp.id,
      employeeName: empNameTrim,
      nickname: empNickTrim,
      idCardNo: emp.id_card_no || "ยังไม่ได้ระบุ",
      bankName: emp.bank || "กสิกรไทย",
      accountNo: emp.account || "-",
      month: targetMonthFilter,
      employmentType,
      dailyWage: isDaily ? empDailyWage : undefined,
      daysWorked: isDaily ? days : undefined,
      baseSalary,
      diligence: 0,
      ot: 0,
      commPct: Number(emp.comm_rate || 0),
      commission: 0,
      wht: 0,
      ssoDeduction: sso,
      ssoExempt,
      otherDeductions: 0,
      extraEarnings: 0,
      netPay: baseSalary - sso,
      payMethod: "บัญชีร้าน (โอน)",
      employeeRole: emp.position || (isDaily ? "พนักงานทดลองงาน" : "พนักงานประจำ"),
    };
    employeeIdToMapKey.set(emp.id, mapKey);
  });

  // Merge any saved custom records from sc_opex
  // (ต่อท้ายด้วย profileRows เฉพาะพนักงานที่อยู่ใน staffMap แล้ว เพื่อไม่ให้พนักงานที่ปิดใช้งาน/ลาออก
  // ถูกดึงกลับมาแสดงในเดือนใหม่ที่ยังไม่มีบันทึกเงินเดือนจริง)
  const activePayrollKeysInMonth = new Set<string>();
  for (const r of filteredRows) {
    if (r.key?.startsWith("empd_profile_")) continue;
    const rawEmp = extractCleanEmployeeName(r.key || "", r.name || "");
    if (!rawEmp) continue;
    const legacyMapKey = isT1 ? resolveLegacyStaffMapKey(rawEmp) : null;
    activePayrollKeysInMonth.add(legacyMapKey ?? rawEmp);
  }

  [...filteredRows, ...profileRows].forEach((r) => {
    const rawEmp = extractCleanEmployeeName(r.key || "", r.name || "");
    if (!rawEmp) return;

    const legacyMapKey = isT1 ? resolveLegacyStaffMapKey(rawEmp) : null;
    const empName = legacyMapKey ?? rawEmp;

    // หากเป็นแถวโปรไฟล์ของพนักงานที่ปิดใช้งาน (Inactive) และงวดนี้ไม่มีการจ่ายเงินเดือนจริง ให้ข้าม
    if (
      r.key?.startsWith("empd_profile_") &&
      !staffMap[empName] &&
      (inactiveNames.has(empName) || inactiveNames.has(rawEmp)) &&
      !activePayrollKeysInMonth.has(empName)
    ) {
      return;
    }

    if (!staffMap[empName]) {
      staffMap[empName] = {
        employeeName: empName,
        month: r.month || targetMonthFilter,
        employmentType: "monthly",
        baseSalary: 12000,
        diligence: isModernMonth ? 0 : 500,
        ot: 0,
        commPct: 0,
        commission: 0,
        wht: 0,
        ssoDeduction: 600,
        otherDeductions: 0,
        extraEarnings: 0,
        netPay: isModernMonth ? 11400 : 11900,
        payMethod: "บัญชีร้าน (โอน)",
        employeeRole: "พนักงานประจำ",
      };
    }

    const p = staffMap[empName];
    const amt = Number(r.amount || 0);

    if (r.key?.startsWith("empd_base_sal_")) {
      p.baseSalary = amt;
    } else if (r.key?.startsWith("empd_diligence_")) {
      p.diligence = amt;
    } else if (r.key?.startsWith("empd_ot_")) {
      p.ot = amt;
    } else if (r.key?.startsWith("empd_comm_pct_")) {
      // commission/wht คำนวณจริงในรอบ "Calculate Net Pay for all staff" ด้านล่างเท่านั้น
      // (สูตรเดียวกัน คำนวณซ้ำสองรอบไม่มีประโยชน์ — เอาออกกันงงว่าใครชนะ)
      p.commPct = amt;
    } else if (r.key?.startsWith("empd_wht_")) {
      p.wht = amt;
    } else if (r.key?.startsWith("empd_extra_total_")) {
      p.extraEarnings = amt;
    } else if (r.key?.startsWith("empd_extra_items_") && r.name) {
      try {
        const items = JSON.parse(r.name);
        if (Array.isArray(items)) {
          p.extraEarningDetails = items;
          p.extraEarnings = items.reduce((sum: number, i) => sum + Number(i.amount || 0), 0);
        }
      } catch (err) {
        console.error(`[expenses] parse empd_extra_items JSON ล้มเหลว (key=${r.key}):`, err);
      }
    } else if (r.key?.startsWith("empd_deduct_total_")) {
      // fallback สำหรับข้อมูลเก่าที่บันทึกเป็นยอดหักก้อนเดียว ไม่มีรายละเอียด (ไม่มี
      // empd_deduct_items_ คู่กัน) — ถ้ามี empd_deduct_items_ จะถูกเขียนทับด้วยค่าที่ถูกต้องด้านล่าง
      p.otherDeductions = amt;
    } else if (r.key?.startsWith("empd_deduct_items_") && r.name) {
      try {
        const items = JSON.parse(r.name);
        if (Array.isArray(items)) {
          p.deductDetails = items;
          p.otherDeductions = items.reduce((sum: number, i) => sum + Number(i.amount || 0), 0);
        }
      } catch (err) {
        console.error(`[expenses] parse empd_deduct_items JSON ล้มเหลว (key=${r.key}):`, err);
      }
    } else if (r.key?.startsWith("empd_deduct_json_") && r.name) {
      // ข้อมูลเก่าจากฟีเจอร์รายการหักย่อยรุ่นก่อน (schema {type, detail, minutes, rate, amount} —
      // ละเอียดกว่าที่ใช้ตอนนี้ แต่ไม่เคยถูกอ่านย้อนกลับมาแสดงที่ไหนเลย เจอตอนไล่หา key
      // "empd_deduct_total_" 2026-09-02) แปลงเป็นรูปแบบเดียวกับ deductDetails ปัจจุบันเพื่อไม่ให้
      // ข้อมูลเดือนเก่า (มี.ค.–มิ.ย. 69) หายไปจากหน้าจอ — ใช้เป็น fallback เท่านั้น
      // empd_deduct_items_ (คีย์ใหม่) จะทับค่านี้อีกทีถ้ามีอยู่คู่กัน
      if (!p.deductDetails || p.deductDetails.length === 0) {
        try {
          const legacyItems = JSON.parse(r.name);
          if (Array.isArray(legacyItems) && legacyItems.length > 0) {
            p.deductDetails = legacyItems.map((i) => ({
              name: [i.type, i.detail].filter(Boolean).join(" ") || "อื่นๆ",
              amount: Number(i.amount || 0),
            }));
            p.otherDeductions = p.deductDetails.reduce((sum, i) => sum + i.amount, 0);
          }
        } catch (err) {
          console.error(`[expenses] parse empd_deduct_json (รูปแบบเก่า) ล้มเหลว (key=${r.key}):`, err);
        }
      }
    } else if (r.key?.startsWith("empd_profile_") && r.name) {
      try {
        const parsed = JSON.parse(r.name);
        if (parsed.fullName && String(parsed.fullName).trim()) {
          p.employeeName = String(parsed.fullName).trim();
        }
        if (parsed.idCardNo) p.idCardNo = parsed.idCardNo;
        if (parsed.bankName) p.bankName = parsed.bankName;
        if (parsed.accountNo) p.accountNo = parsed.accountNo;
        if (parsed.nickname) p.nickname = parsed.nickname;
        if (parsed.employeeRole) p.employeeRole = parsed.employeeRole;
        p.ssoExempt = !!parsed.ssoExempt;
        if (parsed.employmentType) {
          p.employmentType = parsed.employmentType;
          if (parsed.employmentType === "monthly") {
            p.ssoDeduction = 600;
            p.baseSalary = parsed.baseSalary || 12000;
            p.dailyWage = undefined;
            p.daysWorked = undefined;
          } else {
            p.ssoDeduction = 0;
            p.dailyWage = parsed.dailyWage || p.dailyWage || 350;
            // สำหรับงวดใหม่ (>= 01/2027) ที่ยังไม่ได้บันทึกเงินเดือน ให้ใช้วันทำงานมาตรฐาน 26 วันแทนเลข 8 วันเก่า
            const profileDays =
              isModernMonth && !activePayrollKeysInMonth.has(empName)
                ? defaultDailyDays
                : parsed.daysWorked || defaultDailyDays;
            p.daysWorked = profileDays;
            p.baseSalary = (p.dailyWage || 350) * profileDays;
          }
        }
      } catch (err) {
        // ข้ามแถวนี้แถวเดียว ไม่ให้ทั้งหน้าพัง แต่ต้อง log ไว้ ไม่งั้นข้อมูลโปรไฟล์พัง
        // (เช่น เลขบัญชีธนาคารหาย) จะเงียบเหมือนที่เคยเกิดกับ audit log มาก่อน
        console.error(`[expenses] parse empd_profile JSON ล้มเหลว (key=${r.key}):`, err);
      }
    }
  });

  // ✅ [LUXSU 2026-09-17] อัตราโบนัสต่อคู่ ต่อพนักงาน — lookup ทั้งจากชื่อเต็มและชื่อเล่น
  // เพื่อให้ match กับ key ของ staffMap ได้ไม่ว่าจะมาจาก seed เดิมหรือ sc_employees จริง
  const bonusRateByKey = new Map<string, number>();
  for (const emp of dbEmployees || []) {
    const rate = Number(emp.bonus_per_pair ?? 0);
    if (rate > 0) {
      bonusRateByKey.set(emp.name, rate);
      if (emp.nickname) bonusRateByKey.set(emp.nickname, rate);
    }
  }

  // Calculate Net Pay for all staff
  const payslips = Object.values(staffMap).map((p) => {
    if (p.commPct && p.commPct > 0) {
      p.commission = Math.round((totalMonthlySales * p.commPct) / 100);
      p.wht = Math.round(p.commission * 0.03);
    }

    // ยกเว้น ปกส. ได้แม้เป็นพนักงานประจำ — สำหรับหุ้นส่วนผู้จัดการที่ไม่นับเป็น "ลูกจ้าง"
    // ตาม พ.ร.บ.ประกันสังคม (ดู CLAUDE.md 2026-09-02)
    if (p.employmentType === "monthly" && !p.ssoExempt) {
      p.ssoDeduction = 600;
    } else {
      p.ssoDeduction = 0;
    }

    // ✅ [LUXSU 2026-09-17] บันทึกขาด/ลา/มาสาย/OT/จำนวนคู่รายวัน (sc_staff_daily_stats — migration
    // 0037) — match ด้วยชื่อเล่นก่อน (ตรงกับที่ /roster บันทึกไว้) แล้วค่อยลองชื่อเต็ม
    const dailyStat = (p.nickname && staffStatsSummary[p.nickname]) || staffStatsSummary[p.employeeName];
    if (dailyStat) {
      // เติม OT อัตโนมัติจากบันทึกรายวัน **เฉพาะตอนที่ยังไม่มีใครกรอก OT ด้วยมือ** (p.ot === 0)
      // กัน override ค่าที่แอดมินเคยกรอกเองไว้แล้วในเดือนก่อนๆ ที่ยังไม่ได้ใช้ฟีเจอร์บันทึกรายวัน
      if (p.ot === 0 && dailyStat.totalOtHours > 0) {
        p.ot = dailyStat.totalOtHours;
      }
      p.pairsHandled = dailyStat.totalPairs;
      const rate = bonusRateByKey.get(p.employeeName) ?? (p.nickname ? bonusRateByKey.get(p.nickname) : undefined) ?? 0;
      p.pairBonus = Math.round(dailyStat.totalPairs * rate);
    }

    p.netPay =
      p.baseSalary +
      p.diligence +
      p.ot +
      p.commission +
      (p.pairBonus ?? 0) +
      (p.extraEarnings ?? 0) -
      p.ssoDeduction -
      p.wht -
      p.otherDeductions;

    return p;
  });

  const totalPayroll = payslips.reduce((sum, p) => sum + p.netPay, 0);

  // Miscellaneous expenses
  //
  // ⚠️ (แก้ 2026-09-02 — แก้ 2 รอบ รอบแรกเข้าใจผิด) รอบแรกคิดว่ายอด misc หายไปจากยอดรวมเพราะ
  // filter เดิมเช็ค r.category === "misc_items_json" ผิด (ของจริง category="payslip_detail",
  // key="misc_items_json") เลย "แก้" ด้วยการดันรายการย่อยเข้า opexList/totalOpex — ที่จริงแล้ว
  // มีแถวสรุป key="misc" (category="ค่าดำเนินการ") เก็บยอดรวมเดียวกันนี้ไว้อยู่แล้ว และแถวนั้น
  // "ผ่าน" filter หลักตั้งแต่แรกอยู่แล้ว (ตรวจสอบยอดตรงกันทุกเดือนย้อนหลังทั้งหมดแล้ว ไม่ใช่คนละยอด)
  // การดันรายการย่อยเข้าไปอีกจึงกลายเป็นนับซ้ำสอง — แก้จริงคือ: กันแถวสรุป key="misc" ออกจาก
  // filter หลัก (ดูด้านบน) แล้วใช้รายการย่อยจาก misc_items_json เป็นแหล่งเดียวทั้งยอดรวมและ
  // รายละเอียดที่แสดงในตาราง (เดิม data.miscExpenses ไม่มีใครอ่านฝั่ง client เลยด้วย)
  // รายการย่อยของรายจ่ายเบ็ดเตล็ด — มาจากสูตรกลางชุดเดียวกับ opexList จึงไม่มีทางนับไม่ตรงกันอีก
  const miscExpenses = breakdown.miscItems;

  // Rental Income (Dormitory/Rooms) — category "rental_income" ถูกกรองออกจาก opexList ไปแล้วข้างบน
  // ตรงนี้ดึงมาแสดงแยกต่างหาก ไม่ปนกับค่าใช้จ่าย (ยังไม่มีข้อมูลเลขมิเตอร์ไฟ/ชื่อผู้เช่าจริงในตาราง
  // sc_opex ปัจจุบัน — ใส่ค่าว่าง/0 ไว้ก่อน ถ้าจะทำระบบมิเตอร์ไฟเต็มรูปแบบต้องเพิ่ม schema แยก)
  // ── ขั้นที่ 5 ของ docs/sc-opex-refactor-plan.md: อ่านห้องเช่าจาก sc_rental_records ──
  //
  // ของเดิมอ่านจากแถว category="rental_income" ใน sc_opex ซึ่งมีแต่ "ยอดรายรับ" ก้อนเดียว
  // เลขมิเตอร์/ค่าเช่าอยู่คนละ category (rental_meter) และไม่เคยถูกอ่านมาแสดงเลย —
  // ทุกช่องจึงถูกใส่ 0 ไว้ตายตัว และ rentAmount ถูกใส่ด้วย "ยอดรายรับ" ซึ่งไม่ใช่ค่าเช่าจริง
  // ตารางใหม่รวมทั้งสามอย่างไว้แถวเดียวแล้ว จึงแสดงได้ครบตามความจริง
  //
  // **ถ้าอ่านตารางใหม่ไม่ได้ จะตกกลับไปใช้ sc_opex เหมือนเดิม** — ยอมให้ตัวเลขมาจากแหล่งเก่า
  // ดีกว่าให้รายรับห้องเช่าหายไปจากกำไรสุทธิ (พิสูจน์แล้วว่าสองแหล่งให้ยอดเท่ากันทุกเดือน
  // ด้วย npm run check:payroll-mirror)
  const legacyRentals: RentalRecord[] = filteredRows
    .filter((r) => r.category === "rental_income")
    .map((r, idx: number) => ({
      id: 0,
      roomId: idx,
      roomName: r.name || `ห้องเช่า ${idx + 1}`,
      tenantName: "",
      tenantTaxId: "",
      rentAmount: Number(r.amount || 0),
      prevMeter: 0,
      currMeter: 0,
      electricCost: 0,
      totalIncome: Number(r.amount || 0),
      whtRate: 0,
      whtWithheld: 0,
      cashReceived: Number(r.amount || 0),
      month: r.month ?? "",
    }));

  let rentals: RentalRecord[] = legacyRentals;
  if (!isAllTime) {
    {
      const rentalRows = rentalRes?.data ?? null;
      const rentalError = rentalRes?.error ?? null;
      if (rentalError) {
        console.error("[expenses] อ่าน sc_rental_records ไม่สำเร็จ ใช้ sc_opex แทน:", rentalError.message);
      } else if (rentalRows && rentalRows.length > 0) {
        rentals = rentalRows.map((r) => {
          const income = Number(r.income_amount || 0);
          const rent = Number(r.rent_amount || 0);
          const withheld = Number(r.wht_withheld || 0);
          return {
            id: Number(r.id),
            roomId: Number(r.room_index),
            roomName: r.room_name || `ห้องเช่า ${Number(r.room_index) + 1}`,
            tenantName: r.tenant_name || "",
            tenantTaxId: r.tenant_tax_id || "",
            rentAmount: rent,
            prevMeter: Number(r.prev_meter || 0),
            currMeter: Number(r.curr_meter || 0),
            electricCost: Math.max(0, income - rent),
            totalIncome: income,
            whtRate: Number(r.wht_rate || 0),
            whtWithheld: withheld,
            cashReceived: Math.max(0, income - withheld),
            month: String(r.month),
          };
        });
      }
    }
  }
  const totalRentalIncome = rentals.reduce((sum, r) => sum + r.totalIncome, 0);

  // ── เทียบกับ ledger คลังสินค้า ────────────────────────────────────────────
  // ของที่ซื้อเข้าร้านต้องบันทึกทั้งฝั่งคลัง (ตัดสต๊อก) และฝั่ง sc_opex (เงินที่จ่ายออก)
  // ถ้าลงแค่ฝั่งคลัง เงินก้อนนั้นจะหายจากยอดค่าใช้จ่ายเงียบๆ — เคยขาดรวมกันเกือบ ฿21,000
  // ในช่วง ก.พ.–ก.ค. 69 โดยไม่มีใครรู้จนต้องกระทบยอดกับ Excel ทีละบรรทัด
  let stockCheck: ExpensesPayload["stockCheck"] = null;
  if (stockRes) {
    const supplyExpenses = filteredRows
      .filter((r) => SUPPLY_CATEGORIES.has(String(r.category ?? "")))
      .reduce((sum, r) => sum + Number(r.amount || 0), 0);
    stockCheck = {
      month: targetMonthFilter,
      stockPurchases: sumStockPurchases(stockRes.data ?? []),
      supplyExpenses: Math.round(supplyExpenses * 100) / 100,
    };
  }

  return {
    timeRange,
    totalMonthlySales,
    totalPayroll,
    totalOpex,
    totalRentalIncome,
    totalPartnerShare: breakdown.totalPartnerShare,
    stockCheck,
    netExpenses: totalOpex + totalPayroll,
    opexList,
    payslips,
    inactiveStaff,
    miscExpenses,
    rentals,
    payees: (payeeRes?.data ?? []).map((p) => ({
      id: p.id,
      kind: p.kind === "juristic" ? "juristic" as const : "person" as const,
      name: p.name,
      taxId: p.tax_id,
      address: p.address ?? "",
    })),
  };
}

/**
 * Save / update staff profile details and employment type
 */
/**
 * ปิดบังเลขบัตรประชาชน/เลขบัญชีก่อนเขียนลง audit log
 * audit ต้องบอกได้ว่า "มีการแก้ไขข้อมูลนี้" โดยไม่กลายเป็นแหล่งรวม PII เสียเอง
 */
function maskId(value: string | undefined | null): string {
  const raw = String(value ?? "").replace(/s|-/g, "");
  if (!raw) return "—";
  if (raw.length <= 4) return "*".repeat(raw.length);
  return "*".repeat(raw.length - 4) + raw.slice(-4);
}

export async function saveStaffProfileInfo(payload: {
  employeeId?: number;
  employeeKeyName: string;
  fullName: string;
  nickname: string;
  idCardNo: string;
  bankName: string;
  accountNo: string;
  employeeRole: string;
  employmentType: "monthly" | "probation_daily";
  baseSalary?: number;
  dailyWage?: number;
  daysWorked?: number;
  /** ยกเว้นประกันสังคม เช่น หุ้นส่วนผู้จัดการที่ไม่นับเป็นลูกจ้างตาม พ.ร.บ.ประกันสังคม */
  ssoExempt?: boolean;
}): Promise<ExpenseActionState> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "expenses");
  const supabase = createAdminClient();
  const tenantId = await requireTenantId(profile);
  const closedProfile = await assertPeriodOpen(tenantId, currentMonthMY());
  if (closedProfile) return { error: closedProfile };

  const fullNameTrim = payload.fullName.trim();
  if (!fullNameTrim) {
    return { error: "กรุณาระบุชื่อ-นามสกุลพนักงาน" };
  }

  const idCheck = checkThaiIdCard(payload.idCardNo);
  if (idCheck.status === "invalid") {
    return { error: idCheck.message };
  }
  const cleanIdCard = idCheck.status === "valid" ? idCheck.digits : "";

  const cleanKeyName = resolveLegacyOpexKey(payload.employeeKeyName);

  // ค้นหาพนักงานใน sc_employees ด้วย employeeId เป็นลำดับแรก (100% แม่นยำ ไม่ซ้ำ/ไม่ทับกัน)
  const { data: tenantEmps } = await supabase
    .from("sc_employees")
    .select("id, name, nickname, id_card_no")
    .eq("tenant_id", tenantId);

  const keyNameTrim = payload.employeeKeyName.trim();
  const nickTrim = payload.nickname.trim();
  const existingEmp =
    (payload.employeeId
      ? (tenantEmps ?? []).find((e) => e.id === payload.employeeId)
      : undefined) ??
    (tenantEmps ?? []).find((e) => String(e.name ?? "").trim() === keyNameTrim) ??
    (tenantEmps ?? []).find((e) => String(e.name ?? "").trim() === fullNameTrim) ??
    (nickTrim
      ? (tenantEmps ?? []).find((e) => String(e.nickname ?? "").trim() === nickTrim)
      : undefined) ??
    (tenantEmps ?? []).find(
      (e) => resolveLegacyOpexKey(String(e.name ?? "")) === cleanKeyName
    );

  // กันเลขบัตรประชาชนซ้ำกับพนักงานคนอื่น
  if (cleanIdCard) {
    const dupId = (tenantEmps ?? []).find(
      (e) => e.id !== existingEmp?.id && normalizeThaiId(e.id_card_no) === cleanIdCard
    );
    if (dupId) {
      return { error: `เลขบัตรประชาชนนี้ซ้ำกับพนักงาน "${dupId.name}" ที่มีอยู่ในระบบแล้ว` };
    }
  }

  const effectiveDailyWage = payload.dailyWage && payload.dailyWage > 0 ? payload.dailyWage : 350;
  const effectiveDaysWorked = payload.daysWorked && payload.daysWorked > 0 ? payload.daysWorked : 26;
  const effectiveMonthlySalary = payload.baseSalary && payload.baseSalary > 0 ? payload.baseSalary : 12000;

  const profileData = {
    fullName: fullNameTrim,
    nickname: nickTrim,
    idCardNo: cleanIdCard || payload.idCardNo.trim(),
    bankName: payload.bankName.trim(),
    accountNo: payload.accountNo.trim(),
    employeeRole: payload.employeeRole.trim(),
    employmentType: payload.employmentType,
    baseSalary:
      payload.employmentType === "monthly"
        ? effectiveMonthlySalary
        : effectiveDailyWage * effectiveDaysWorked,
    dailyWage: effectiveDailyWage,
    daysWorked: effectiveDaysWorked,
    ssoExempt: !!payload.ssoExempt,
  };

  const key = `empd_profile_${cleanKeyName}`;

  // Delete existing profile entry
  await supabase.from("sc_opex")
    .delete()
    .eq("key", key)
    .eq("tenant_id", tenantId);

  // Insert updated profile entry
  await supabase.from("sc_opex").insert({
    month: currentMonthMY(),
    category: "payslip_detail",
    key,
    name: JSON.stringify(profileData),
    amount: 0,
    pay_method: "-",
    recorded_by: profile.display_name,
    last_updated: new Date().toISOString(),
    tenant_id: tenantId,
  });

  if (existingEmp) {
    await supabase.from("sc_employees")
      .update({
        name: fullNameTrim,
        nickname: nickTrim || fullNameTrim,
        position: payload.employeeRole.trim(),
        bank: payload.bankName.trim(),
        account: payload.accountNo.trim(),
        employment_type: payload.employmentType,
        daily_wage: effectiveDailyWage,
        id_card_no: cleanIdCard || null,
        salary:
          payload.employmentType === "monthly"
            ? effectiveMonthlySalary
            : effectiveDailyWage,
        sso_exempt: payload.employmentType === "probation_daily" || !!payload.ssoExempt,
        last_updated: new Date().toISOString(),
      })
      .eq("id", existingEmp.id)
      .eq("tenant_id", tenantId);
  }

  await logAudit({
    action: "UPDATE",
    entity: "roster_employee",
    entity_id: existingEmp ? String(existingEmp.id) : cleanKeyName,
    actor_id: profile.id,
    actor_name: profile.display_name,
    detail: {
      employee_id: existingEmp?.id ?? null,
      employee: cleanKeyName,
      full_name: fullNameTrim,
      nickname: nickTrim,
      role: payload.employeeRole.trim(),
      employment_type: payload.employmentType,
      sso_exempt: !!payload.ssoExempt,
      base_salary: profileData.baseSalary,
      daily_wage: profileData.dailyWage,
      days_worked: profileData.daysWorked,
      bank: payload.bankName.trim(),
      account_no: maskId(payload.accountNo),
      id_card_no: maskId(cleanIdCard || payload.idCardNo),
    },
  });

  revalidatePath("/", "layout");
  revalidatePath("/roster");
  return { success: true };
}

/**
 * Create a new staff member (e.g. 4th, 5th employee)
 */
export async function createStaffMember(payload: {
  fullName: string;
  nickname: string;
  idCardNo: string;
  bankName: string;
  accountNo: string;
  position: string;
  employmentType: "monthly" | "probation_daily";
  salary: number;
  /** ยกเว้นประกันสังคม เช่น หุ้นส่วนผู้จัดการที่ไม่นับเป็นลูกจ้างตาม พ.ร.บ.ประกันสังคม */
  ssoExempt?: boolean;
}): Promise<ExpenseActionState> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "expenses");
  const supabase = createAdminClient();
  const tenantId = await requireTenantId(profile);
  const closedProfile = await assertPeriodOpen(tenantId, currentMonthMY());
  if (closedProfile) return { error: closedProfile };

  const fullNameTrim = payload.fullName.trim();
  if (!fullNameTrim) {
    return { error: "กรุณาระบุชื่อพนักงาน" };
  }

  const idCheck = checkThaiIdCard(payload.idCardNo);
  if (idCheck.status === "invalid") {
    return { error: idCheck.message };
  }
  const cleanIdCard = idCheck.status === "valid" ? idCheck.digits : "";

  // กันเพิ่มพนักงานซ้ำ (ชื่อ-นามสกุล หรือ เลขบัตรประชาชน 13 หลัก)
  const { data: existingList } = await supabase
    .from("sc_employees")
    .select("id, name, nickname, id_card_no, status")
    .eq("tenant_id", tenantId);

  const normalizedName = fullNameTrim.replace(/\s+/g, " ").toLowerCase();
  const dupByName = (existingList ?? []).find(
    (e) => String(e.name ?? "").trim().replace(/\s+/g, " ").toLowerCase() === normalizedName
  );
  if (dupByName) {
    const isInactive = String(dupByName.status ?? "Active").toLowerCase() === "inactive";
    return {
      error: isInactive
        ? `มีพนักงานชื่อ "${dupByName.name}" อยู่ในรายการที่ปิดใช้งานแล้ว — กดเปิดใช้งานใหม่ด้านล่างได้เลย`
        : `มีพนักงานชื่อ "${dupByName.name}" อยู่ในระบบแล้ว`,
    };
  }

  if (cleanIdCard) {
    const dupById = (existingList ?? []).find(
      (e) => normalizeThaiId(e.id_card_no) === cleanIdCard
    );
    if (dupById) {
      return {
        error: `เลขบัตรประชาชนนี้ซ้ำกับพนักงาน "${dupById.name}" ที่มีอยู่ในระบบแล้ว`,
      };
    }
  }

  const isDaily = payload.employmentType === "probation_daily";
  const dailyWage = isDaily ? (payload.salary > 0 ? payload.salary : 350) : 350;
  const monthlySalary = !isDaily ? (payload.salary > 0 ? payload.salary : 12000) : dailyWage;

  // 1. Insert into sc_employees
  const { data: inserted, error: empError } = await supabase
    .from("sc_employees")
    .insert({
      name: fullNameTrim,
      nickname: payload.nickname.trim() || fullNameTrim,
      position: payload.position.trim() || (isDaily ? "พนักงานทดลองงาน" : "พนักงานประจำ"),
      bank: payload.bankName.trim() || "กสิกรไทย",
      account: payload.accountNo.trim() || "-",
      employment_type: payload.employmentType,
      daily_wage: dailyWage,
      id_card_no: cleanIdCard || null,
      salary: monthlySalary,
      status: "Active",
      comm_rate: 0,
      sso_exempt: isDaily || !!payload.ssoExempt,
      last_updated: new Date().toISOString(),
      tenant_id: tenantId,
    })
    .select("id")
    .single();

  if (empError) {
    return { error: "ไม่สามารถบันทึกพนักงานได้: " + empError.message };
  }

  // 2. Insert profile into sc_opex
  const profileData = {
    fullName: fullNameTrim,
    nickname: payload.nickname.trim(),
    idCardNo: cleanIdCard || payload.idCardNo.trim(),
    bankName: payload.bankName.trim(),
    accountNo: payload.accountNo.trim(),
    employeeRole: payload.position.trim(),
    employmentType: payload.employmentType,
    baseSalary: isDaily ? dailyWage * 26 : monthlySalary,
    dailyWage,
    daysWorked: 26,
    ssoExempt: !!payload.ssoExempt,
  };

  await supabase.from("sc_opex").insert({
    month: currentMonthMY(),
    category: "payslip_detail",
    key: `empd_profile_${fullNameTrim}`,
    name: JSON.stringify(profileData),
    amount: 0,
    pay_method: "-",
    recorded_by: profile.display_name,
    last_updated: new Date().toISOString(),
    tenant_id: tenantId,
  });

  await logAudit({
    action: "CREATE",
    entity: "roster_employee",
    entity_id: inserted?.id ? String(inserted.id) : fullNameTrim,
    actor_id: profile.id,
    actor_name: profile.display_name,
    detail: {
      employee_id: inserted?.id ?? null,
      full_name: fullNameTrim,
      nickname: payload.nickname.trim(),
      position: payload.position.trim(),
      employment_type: payload.employmentType,
      sso_exempt: !!payload.ssoExempt,
      salary: payload.salary,
      bank: payload.bankName.trim(),
      account_no: maskId(payload.accountNo),
      id_card_no: maskId(cleanIdCard || payload.idCardNo),
    },
  });

  revalidatePath("/", "layout");
  revalidatePath("/roster");
  return { success: true };
}

/**
 * ปิดใช้งาน (ลาออก) หรือเปิดกลับมาใช้งานพนักงาน (Soft-delete — เก็บประวัติเงินเดือนเดือนเก่าครบ 100%)
 */
export async function setStaffActiveStatus(
  employeeId: number,
  active: boolean
): Promise<ExpenseActionState> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "expenses");
  if (!Number.isInteger(employeeId) || employeeId <= 0) {
    return { error: "ไม่พบรหัสพนักงาน" };
  }

  const supabase = createAdminClient();
  const tenantId = await requireTenantId(profile);
  const nextStatus = active ? "Active" : "Inactive";

  const { data: updated, error } = await supabase
    .from("sc_employees")
    .update({
      status: nextStatus,
      last_updated: new Date().toISOString(),
    })
    .eq("id", employeeId)
    .eq("tenant_id", tenantId)
    .select("id, name, nickname")
    .maybeSingle();

  if (error || !updated) {
    return { error: "ไม่สามารถอัปเดตสถานะพนักงานได้ กรุณาลองใหม่" };
  }

  await logAudit({
    action: "UPDATE",
    entity: "roster_employee",
    entity_id: String(updated.id),
    actor_id: profile.id,
    actor_name: profile.display_name,
    detail: {
      action: active ? "reactivate_staff" : "deactivate_staff",
      name: updated.name,
      nickname: updated.nickname,
      status: nextStatus,
    },
  });

  revalidatePath("/", "layout");
  revalidatePath("/roster");
  return { success: true };
}

/**
 * คัดลอก "ค่าตำแหน่ง / เงินประจำ" จากเดือนก่อนหน้ามายังเดือนปัจจุบัน (ยกเว้นรายการโบนัสครั้งเดียว)
 * เพื่อให้ขึ้นเดือนใหม่ไม่ต้องคีย์ค่าตำแหน่งซ้ำทีละคน
 */
export async function copyPrevMonthPositionAllowances(
  targetMonth: string
): Promise<
  | { success: true; copiedCount: number; message: string }
  | { success: false; error: string }
> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "expenses");
  if (!/^\d{2}\/\d{4}$/.test(targetMonth)) {
    return { success: false, error: "กรุณาเลือกเดือนที่ต้องการยกยอดก่อน" };
  }

  const tenantId = await requireTenantId(profile);
  const closedMsg = await assertPeriodOpen(tenantId, targetMonth);
  if (closedMsg) return { success: false, error: closedMsg };

  const [mm, yyyy] = targetMonth.split("/").map(Number);
  const prevDate = new Date(yyyy, mm - 2, 1);
  const prevMonth = `${String(prevDate.getMonth() + 1).padStart(2, "0")}/${prevDate.getFullYear()}`;

  const supabase = createAdminClient();
  const [prevRes, curRes] = await Promise.all([
    supabase
      .from("sc_opex")
      .select("key, name, amount")
      .eq("tenant_id", tenantId)
      .eq("month", prevMonth)
      .like("key", "empd_extra_items_%"),
    supabase
      .from("sc_opex")
      .select("key, name")
      .eq("tenant_id", tenantId)
      .eq("month", targetMonth)
      .like("key", "empd_extra_items_%"),
  ]);

  const prevRows = prevRes.data ?? [];
  if (prevRows.length === 0) {
    return { success: false, error: `ไม่พบรายการค่าตำแหน่ง/เงินพิเศษในงวด ${prevMonth}` };
  }

  const existingByKey = new Map<string, Array<{ name: string; amount: number }>>();
  for (const r of curRes.data ?? []) {
    if (!r.key || !r.name) continue;
    try {
      const arr = JSON.parse(r.name);
      if (Array.isArray(arr)) existingByKey.set(r.key, arr);
    } catch {
      // ignore invalid json
    }
  }

  const isOneOffBonus = (label: string) => /โบนัส|bonus|ครั้งเดียว/i.test(label);
  let copiedCount = 0;

  for (const row of prevRows) {
    if (!row.key || !row.name) continue;
    let prevItems: Array<{ name: string; amount: number }> = [];
    try {
      const parsed = JSON.parse(row.name);
      if (Array.isArray(parsed)) prevItems = parsed;
    } catch {
      continue;
    }

    const recurring = prevItems.filter(
      (i) => i && typeof i.name === "string" && i.name.trim() && Number(i.amount) > 0 && !isOneOffBonus(i.name)
    );
    if (recurring.length === 0) continue;

    const currentItems = existingByKey.get(row.key) ?? [];
    const existingNames = new Set(currentItems.map((i) => i.name.trim().toLowerCase()));
    const toAdd = recurring.filter((i) => !existingNames.has(i.name.trim().toLowerCase()));
    if (toAdd.length === 0) continue;

    const merged = [...currentItems, ...toAdd];
    const mergedTotal = merged.reduce((s, i) => s + Number(i.amount || 0), 0);
    const empSuffix = row.key.replace("empd_extra_items_", "");
    const totalKey = `empd_extra_total_${empSuffix}`;

    await supabase
      .from("sc_opex")
      .delete()
      .eq("tenant_id", tenantId)
      .eq("month", targetMonth)
      .in("key", [row.key, totalKey]);

    await supabase.from("sc_opex").insert([
      {
        month: targetMonth,
        category: "payslip_detail",
        key: totalKey,
        name: `${totalKey}: ${empSuffix}`,
        amount: mergedTotal,
        pay_method: "บัญชีร้าน",
        recorded_by: profile.display_name,
        last_updated: new Date().toISOString(),
        tenant_id: tenantId,
      },
      {
        month: targetMonth,
        category: "payslip_detail",
        key: row.key,
        name: JSON.stringify(merged),
        amount: 0,
        pay_method: "บัญชีร้าน",
        recorded_by: profile.display_name,
        last_updated: new Date().toISOString(),
        tenant_id: tenantId,
      },
    ]);
    copiedCount += toAdd.length;
  }

  if (copiedCount === 0) {
    return {
      success: false,
      error: `ไม่มีรายการค่าตำแหน่งประจำใหม่ให้ยกยอดจากงวด ${prevMonth} (หรือยกยอดไว้ครบแล้ว)`,
    };
  }

  await logAudit({
    action: "CREATE",
    entity: "payroll",
    entity_id: `${targetMonth}:copy_position_allowances`,
    actor_id: profile.id,
    actor_name: profile.display_name,
    detail: { from_month: prevMonth, to_month: targetMonth, copied_items: copiedCount },
  });

  revalidatePath("/expenses");
  return {
    success: true,
    copiedCount,
    message: `ยกยอดค่าตำแหน่งประจำ ${copiedCount} รายการ จากงวด ${prevMonth} เรียบร้อยแล้ว`,
  };
}

export async function saveStaffPayrollAdjustment(payload: {
  month: string;
  employeeName: string;
  employmentType: "monthly" | "probation_daily";
  baseSalary: number;
  diligence: number;
  ot: number;
  commPct: number;
  commission: number;
  wht: number;
  ssoDeduction: number;
  otherDeductions: number;
  /** รายการหักย่อย เช่น "มาสาย", "ลากิจไม่แจ้งล่วงหน้า" — ถ้าใส่มา otherDeductions จะถูกคำนวณ
   * เป็นผลรวมของรายการเหล่านี้แทนที่จะใช้ค่า otherDeductions ตรงๆ */
  deductDetails?: Array<{ name: string; amount: number }>;
  /** รายการรับเพิ่ม เช่น "ค่าตำแหน่ง", "ค่าเงินพิเศษ", "ค่าคอมซักด่วน" */
  extraEarnings?: number;
  extraEarningDetails?: Array<{ name: string; amount: number }>;
  netPay: number;
  payMethod: string;
}): Promise<ExpenseActionState> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "expenses");
  const supabase = createAdminClient();
  const tenantId = await requireTenantId(profile);
  const closedPayroll = await assertPeriodOpen(tenantId, payload.month);
  if (closedPayroll) return { error: closedPayroll };

  const m = payload.month;
  const cleanKeyName = resolveLegacyOpexKey(payload.employeeName);

  // ถ้ามีรายการหักย่อยส่งมา ยอดรวมต้องมาจากผลรวมของรายการเหล่านั้นเสมอ ไม่ใช่ payload.otherDeductions
  // ตรงๆ — กันกรณี client คำนวณผลรวมพลาดแล้วสองค่าไม่ตรงกัน (ตัวเลขในสองคีย์ sc_opex ต้องซิงค์กันเสมอ)
  const deductItems = (payload.deductDetails || []).filter((d) => d.name.trim() && d.amount > 0);
  const deductTotal = deductItems.length > 0
    ? deductItems.reduce((sum, d) => sum + Number(d.amount || 0), 0)
    : payload.otherDeductions;

  const extraItems = (payload.extraEarningDetails || []).filter((d) => d.name.trim() && d.amount > 0);
  const extraTotal = extraItems.length > 0
    ? extraItems.reduce((sum, d) => sum + Number(d.amount || 0), 0)
    : Number(payload.extraEarnings || 0);

  const keysToSave = [
    { key: `emp_${cleanKeyName}`, name: `เงินจ่ายพนักงาน: ${cleanKeyName}`, amount: payload.netPay, category: "ค่าแรงพนักงาน" },
    { key: `empd_base_sal_${cleanKeyName}`, name: `empd_base_sal_${cleanKeyName}: ${cleanKeyName}`, amount: payload.baseSalary, category: "payslip_detail" },
    { key: `empd_diligence_${cleanKeyName}`, name: `empd_diligence_${cleanKeyName}: ${cleanKeyName}`, amount: payload.diligence, category: "payslip_detail" },
    { key: `empd_ot_${cleanKeyName}`, name: `empd_ot_${cleanKeyName}: ${cleanKeyName}`, amount: payload.ot, category: "payslip_detail" },
    { key: `empd_comm_pct_${cleanKeyName}`, name: `empd_comm_pct_${cleanKeyName}: ${cleanKeyName}`, amount: payload.commPct, category: "payslip_detail" },
    { key: `empd_wht_${cleanKeyName}`, name: `empd_wht_${cleanKeyName}: ${cleanKeyName}`, amount: payload.wht, category: "payslip_detail" },
    { key: `empd_deduct_total_${cleanKeyName}`, name: `empd_deduct_total_${cleanKeyName}: ${cleanKeyName}`, amount: deductTotal, category: "payslip_detail" },
    { key: `empd_deduct_items_${cleanKeyName}`, name: JSON.stringify(deductItems), amount: 0, category: "payslip_detail" },
    { key: `empd_extra_total_${cleanKeyName}`, name: `empd_extra_total_${cleanKeyName}: ${cleanKeyName}`, amount: extraTotal, category: "payslip_detail" },
    { key: `empd_extra_items_${cleanKeyName}`, name: JSON.stringify(extraItems), amount: 0, category: "payslip_detail" },
  ];

  for (const item of keysToSave) {
    await supabase.from("sc_opex")
      .delete()
      .eq("month", m)
      .eq("key", item.key)
      .eq("tenant_id", tenantId);

    await supabase.from("sc_opex").insert({
      month: m,
      category: item.category,
      key: item.key,
      name: item.name,
      amount: item.amount,
      pay_method: payload.payMethod || "บัญชีร้าน",
      recorded_by: profile.display_name,
      last_updated: new Date().toISOString(),
      tenant_id: tenantId,
    });
  }

  // เขียนตัวเลขเงินเดือนทั้งชุดลง audit — ฟังก์ชันนี้ลบแถวเดิมแล้ว insert ทับ
  // ถ้าไม่บันทึกไว้ตรงนี้ ยอดเดิมจะหายไปโดยไม่มีร่องรอยเลย
  await logAudit({
    action: "UPDATE",
    entity: "payroll",
    entity_id: `${m}:${cleanKeyName}`,
    actor_id: profile.id,
    actor_name: profile.display_name,
    detail: {
      month: m,
      employee: cleanKeyName,
      employment_type: payload.employmentType,
      base_salary: payload.baseSalary,
      diligence: payload.diligence,
      ot: payload.ot,
      commission_pct: payload.commPct,
      commission: payload.commission,
      wht: payload.wht,
      sso_deduction: payload.ssoDeduction,
      other_deductions: deductTotal,
      extra_earnings: extraTotal,
      extra_earning_details: extraItems,
      net_pay: payload.netPay,
      pay_method: payload.payMethod || "บัญชีร้าน",
    },
  });

  // เขียนกระจกเงาลง sc_payslips/sc_payslip_deductions ด้วย (ขั้นที่ 5 ของแผน)
  //
  // ⚠️ เจ้าของเลือกไม่สลับการอ่านเงินเดือน (2026-09-08) หน้าเว็บจึงยังอ่านจาก sc_opex
  // เหมือนเดิม — แต่ถ้าไม่เขียนตาม ตารางใหม่จะค้างอยู่ที่ข้อมูลวันที่ backfill แล้วเก่าลง
  // ทุกครั้งที่มีคนบันทึกเงินเดือน กลายเป็น "ตารางเงินที่ดูเหมือนใช้ได้แต่ผิด"
  // ซึ่งอันตรายกว่าไม่มีตารางเลย · ตัวนี้ไม่ throw จึงไม่มีทางทำให้การบันทึกของผู้ใช้ล้ม
  await mirrorPayslip({
    month: m,
    employeeName: cleanKeyName,
    baseSalary: payload.baseSalary,
    diligence: payload.diligence,
    ot: payload.ot,
    commissionPct: payload.commPct,
    wht: payload.wht,
    deductionTotal: deductTotal,
    netPay: payload.netPay,
    deductions: deductItems,
    createdBy: profile.id,
    tenantId,
  });

  revalidatePath("/", "layout");
  return { success: true };
}

export async function uploadExpenseSlip(
  formData: FormData
): Promise<{ success: true; url: string } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "expenses");
  const tenantId = await requireTenantId(profile);
  return storeSlipFile(tenantId, "expenses", formData.get("file"));
}

export async function addExpense(
  _prevState: ExpenseActionState | undefined,
  formData: FormData
): Promise<ExpenseActionState> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "expenses");
  const tenantId = await requireTenantId(profile);
  const requestId = String(formData.get("request_id") ?? "");
  if (!requestId || requestId.length > 120) return { error: "ไม่พบคีย์รายการ กรุณาโหลดหน้าใหม่" };
  const paidBy = String(formData.get("paid_by") ?? "").trim().slice(0, 80);
  const receiptUrl = String(formData.get("receipt_url") ?? "").trim();
  if (receiptUrl && (receiptUrl.length > 500 || !/^https:\/\/\S+$/.test(receiptUrl))) {
    return { error: "ลิงก์รูปสลิป/ใบเสร็จไม่ถูกต้อง" };
  }
  const parsed = parseExpenseForm(formData);
  if (!parsed.success) return { error: validationMessage(parsed.error) };
  try {
    const result = await financeRpc("rrs_create_expense", { p_actor: profile.id, p_tenant: tenantId, p_request: requestId, p_data: parsed.data });
    let warning: string | undefined;
    const entryId = Number(result.entry_id);
    if (result.replay !== true && Number.isSafeInteger(entryId) && entryId > 0 && (paidBy || receiptUrl)) {
      const supabase = createAdminClient();
      const { error: metaErr } = await supabase
        .from("sc_expense_entries")
        .update({
          ...(paidBy ? { paid_by: paidBy } : {}),
          ...(receiptUrl ? { receipt_url: receiptUrl } : {}),
        })
        .eq("id", entryId)
        .eq("tenant_id", tenantId);
      if (metaErr) {
        console.error("[expenses] อัปเดตผู้จ่าย/สลิปไม่สำเร็จ:", metaErr.message);
        warning = "บันทึกค่าใช้จ่ายแล้ว แต่ไม่สามารถแนบชื่อผู้จ่ายหรือสลิปได้ในขณะนี้";
      }
    }
    revalidatePath("/", "layout");
    revalidatePath("/tax-filing");
    return { success: true, certificateIssued: result.certificateIssued === true, ...(warning ? { warning } : {}) };
  } catch (error) {
    return { error: error instanceof Error ? error.message : "บันทึกไม่สำเร็จ กรุณาลองซ้ำด้วยรายการเดิม" };
  }
}

export async function deleteExpense(id: string | number) {
  const profile = await requireProfile();
  requireModuleWrite(profile, "expenses");
  const tenantId = await requireTenantId(profile);
  const numericId = Number(id);
  if (!Number.isSafeInteger(numericId) || numericId <= 0) throw new Error("รหัสรายการค่าใช้จ่ายไม่ถูกต้อง");
  await financeRpc("rrs_delete_expense", { p_actor: profile.id, p_tenant: tenantId, p_request: `expense-delete:${numericId}`, p_data: { id: numericId } });
  revalidatePath("/", "layout");
  revalidatePath("/tax-filing");
  return { success: true };
}

/**
 * ลบรายการหนึ่งรายการออกจากรายจ่ายเบ็ดเตล็ด (misc_items_json)
 *
 * ทำไมต้องมี action แยก: หน้า /expenses แสดงรายการย่อยของ misc_items_json เป็นแถวๆ ในตาราง
 * ค่าใช้จ่าย (ดู fetchAllExpensesData) โดยใช้ id สังเคราะห์แบบ "${rowId}-misc-${itemIndex}"
 * เพราะรายการเหล่านี้ไม่มีแถว sc_opex ของตัวเอง — เป็นแค่ item หนึ่งตัวใน array JSON ที่เก็บรวมกัน
 * ในแถวเดียว ถ้าใช้ deleteExpense(id) ตรงๆ กับ id สังเคราะห์นี้จะพังทันที (id column เป็น bigint
 * ใส่ string แบบนี้เข้าไปไม่ได้) ต้อง "แก้ไข JSON แล้วเขียนทับ" แทนการลบทั้งแถว
 *
 * มีแถวคู่กันเสมอ: key="misc" (ยอดรวมก้อนเดียว) กับ key="misc_items_json" (รายละเอียด) สอง
 * แถวนี้ต้องมียอดตรงกันเสมอ (ดูคอมเมนต์ที่ fetchAllExpensesData) ฟังก์ชันนี้จึงต้องอัปเดตทั้งคู่
 */
export async function deleteMiscExpenseItem(rowId: number, itemIndex: number) {
  const profile = await requireProfile();
  requireModuleWrite(profile, "expenses");
  const supabase = createAdminClient();
  const tenantId = await requireTenantId(profile);

  const { data: row, error: fetchError } = await supabase.from("sc_opex")
    .select("id, month, name")
    .eq("id", rowId)
    .eq("key", "misc_items_json")
    .eq("tenant_id", tenantId)
    .maybeSingle();

  if (fetchError || !row) {
    throw new Error(`ไม่พบรายการรายจ่ายเบ็ดเตล็ดแถวนี้: ${fetchError?.message || "row not found"}`);
  }

  const closedMisc = await assertPeriodOpen(tenantId, row.month);
  if (closedMisc) throw new Error(closedMisc);

  let items: Array<{ name: string; amount: number; method?: string }>;
  try {
    // name เก็บ JSON array ไว้ — view/ตารางคืนเป็น nullable ต้องกันก่อน parse
    items = JSON.parse(row.name ?? "[]");
    if (!Array.isArray(items)) throw new Error("ข้อมูลไม่ใช่ array");
  } catch (err) {
    throw new Error(`อ่านข้อมูลรายจ่ายเบ็ดเตล็ดไม่สำเร็จ: ${err instanceof Error ? err.message : String(err)}`);
  }

  if (itemIndex < 0 || itemIndex >= items.length) {
    throw new Error("ไม่พบรายการย่อยที่ตำแหน่งนี้ — ข้อมูลอาจถูกแก้ไปแล้วจากที่อื่น ลองรีเฟรชหน้าอีกครั้ง");
  }

  const removed = items[itemIndex];
  const nextItems = items.filter((_, i) => i !== itemIndex);
  const nextTotal = nextItems.reduce((sum, i) => sum + Number(i.amount || 0), 0);

  const { error: updateItemsError } = await supabase.from("sc_opex")
    .update({ name: JSON.stringify(nextItems), last_updated: new Date().toISOString() })
    .eq("id", rowId)
    .eq("tenant_id", tenantId);

  if (updateItemsError) {
    throw new Error(`ลบรายการไม่สำเร็จ: ${updateItemsError.message}`);
  }

  // ซิงค์แถวสรุป key="misc" ให้ยอดตรงกับ items ที่เหลือเสมอ
  await supabase.from("sc_opex")
    .update({ amount: nextTotal, last_updated: new Date().toISOString() })
    .eq("month", row.month)
    .eq("key", "misc")
    .eq("tenant_id", tenantId);

  await logAudit({
    action: "DELETE",
    entity: "expense",
    entity_id: `${rowId}-misc-${itemIndex}`,
    actor_id: profile.id,
    actor_name: profile.display_name,
    detail: { month: row.month, removed_item: removed, remaining_total: nextTotal },
  });

  revalidatePath("/", "layout");
  return { success: true };
}

export async function saveRentalIncome(input: {
  month: string;
  roomName?: string;
  tenantName: string;
  tenantTaxId?: string;
  amount: number;
  whtRate?: number;
}): Promise<{ success: true; warning?: string } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "expenses");
  const supabase = createAdminClient();
  const tenantId = await requireTenantId(profile);

  let warning: string | undefined;
  const month = input.month.trim();
  if (!/^(0[1-9]|1[0-2])\/\d{4}$/.test(month)) {
    return { success: false, error: "เลือกงวดเดือนก่อน จึงจะบันทึกรายได้ค่าเช่าห้องได้" };
  }
  const tenantName = input.tenantName.trim();
  if (!tenantName) return { success: false, error: "กรุณาระบุชื่อผู้เช่า / ผู้จ่ายค่าเช่า" };
  const amount = Number(input.amount);
  if (!Number.isFinite(amount) || amount <= 0) {
    return { success: false, error: "กรุณาระบุยอดค่าเช่าที่ถูกต้อง" };
  }
  const closedRent = await assertPeriodOpen(tenantId, month);
  if (closedRent) return { success: false, error: closedRent };

  const { data: lastRoom } = await supabase
    .from("sc_rental_records")
    .select("room_index")
    .eq("month", month)
    .eq("tenant_id", tenantId)
    .order("room_index", { ascending: false })
    .limit(1)
    .maybeSingle();
  const roomIndex = Number(lastRoom?.room_index ?? -1) + 1;
  const roomName = input.roomName?.trim() || `ห้องเช่า ${roomIndex + 1}`;
  const settlement = settleWht({
    baseAmount: amount,
    whtRate: Number(input.whtRate) || 0,
    category: "rental_income",
  });
  const taxId = String(input.tenantTaxId ?? "").replace(/[^0-9]/g, "");
  if (settlement.whtAmount > 0 && taxId.length !== 13) {
    return { success: false, error: "ถ้าผู้เช่าหักภาษีไว้ ต้องมีเลขผู้เสียภาษี 13 หลัก" };
  }

  const { data: inserted, error } = await supabase
    .from("sc_rental_records")
    .insert({
      month,
      room_index: roomIndex,
      room_name: roomName,
      rent_amount: settlement.grossAmount,
      income_amount: settlement.grossAmount,
      tenant_name: tenantName,
      tenant_tax_id: taxId.length === 13 ? taxId : null,
      wht_rate: settlement.whtRate,
      wht_withheld: settlement.whtAmount,
      legacy_ref: `${month}|${roomIndex}`,
      tenant_id: tenantId,
    })
    .select("id")
    .maybeSingle();
  if (error || !inserted) {
    return { success: false, error: error?.message ?? "บันทึกค่าเช่าห้องไม่สำเร็จ" };
  }

  const { error: opexError } = await supabase.from("sc_opex").insert({
    month,
    category: "rental_income",
    name: `ค่าเช่าห้อง — ${tenantName}`,
    amount: settlement.grossAmount,
    pay_method: "โอน",
    recorded_by: profile.display_name,
    key: `room_income_${Date.now()}`,
    last_updated: new Date().toISOString(),
    tenant_id: tenantId,
  });
  if (opexError) {
    console.error("[expenses] บันทึก sc_opex รายได้ค่าเช่าไม่สำเร็จ:", opexError.message);
    return { success: false, error: opexError.message };
  }

  if (settlement.whtAmount > 0) {
    const withheld = await recordRentalWht({
      rentalId: Number(inserted.id),
      tenantName,
      tenantTaxId: taxId,
      whtRate: settlement.whtRate,
    });
    if (!withheld.success) {
      warning = "บันทึกรายได้ค่าเช่าแล้ว แต่ยังบันทึกหลักฐานหัก ณ ที่จ่ายไม่สำเร็จ กรุณาให้ผู้ทำบัญชีตรวจรายการนี้ ห้ามบันทึกค่าเช่าซ้ำ";
      console.error("[expenses] บันทึก WHT รายได้ค่าเช่าไม่สำเร็จ:", withheld.error);
    }
  }

  await logAudit({
    action: "CREATE",
    entity: "expense",
    entity_id: inserted.id,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: {
      type: "rental_income",
      month,
      tenant_name: tenantName,
      amount: settlement.grossAmount,
      wht_amount: settlement.whtAmount,
    },
  });

  revalidatePath("/", "layout");
  revalidatePath("/tax-filing");
  return { success: true, warning };
}

export type RecurringExpensePreviewItem = {
  sourceId: number;
  title: string;
  category: string;
  amount: number;
  payMethod: string;
  whtRate: number;
  whtCondition: "1" | "2";
  payeeId: string | null;
  payeeName: string | null;
  isLikelyRecurring: boolean;
  alreadyExists: boolean;
};

export type RecurringRentalPreviewItem = {
  sourceId: number;
  roomName: string;
  tenantName: string;
  tenantTaxId: string;
  rentAmount: number;
  whtRate: number;
  alreadyExists: boolean;
};

export type CopyPrevMonthPreview = {
  targetMonthMY: string;
  prevMonthMY: string;
  expenses: RecurringExpensePreviewItem[];
  rentals: RecurringRentalPreviewItem[];
};

const RECURRING_EXPENSE_RE =
  /ค่าเช่า|ค่าน้ำ|ค่าไฟ|อินเตอร์?เน็ต|ประกันสังคม|บรอดแคส|กรองน้ำ|ค่าทำบัญชี|บัญชี|หุ้นส่วน|เซิฟเวอร์|server|ตำแหน่งพิเศษ/i;

function computePrevMonthMY(monthMY: string): string | null {
  const m = /^(\d{2})\/(\d{4})$/.exec(monthMY.trim());
  if (!m) return null;
  const month = Number(m[1]);
  const year = Number(m[2]);
  if (month < 1 || month > 12 || year < 2000 || year > 2100) return null;
  const prev = new Date(year, month - 2, 1);
  return `${String(prev.getMonth() + 1).padStart(2, "0")}/${prev.getFullYear()}`;
}

export async function previewCopyPreviousMonthExpenses(
  targetMonthMY: string
): Promise<{ success: true; data: CopyPrevMonthPreview } | { success: false; error: string }> {
  const profile = await requireProfile();
  requireModuleView(profile, "expenses");

  const prevMonthMY = computePrevMonthMY(targetMonthMY);
  if (!prevMonthMY) {
    return { success: false, error: "กรุณาเลือกงวดบัญชีรายเดือนก่อน (ไม่สามารถใช้กับโหมดสะสมทุกงวด)" };
  }

  let tenantId: string;
  try {
    tenantId = await requireTenantId(profile);
  } catch {
    return { success: false, error: "กรุณาเลือกสาขาของกิจการก่อน" };
  }

  const supabase = createAdminClient();
  const [prevOpexRes, targetOpexRes, prevRentalsRes, targetRentalsRes, whtRes] = await Promise.all([
    supabase
      .from("sc_opex")
      .select("id, category, name, amount, pay_method, key")
      .eq("tenant_id", tenantId)
      .eq("month", prevMonthMY)
      .order("id", { ascending: true }),
    supabase
      .from("sc_opex")
      .select("name, category")
      .eq("tenant_id", tenantId)
      .eq("month", targetMonthMY),
    supabase
      .from("sc_rental_records")
      .select("id, room_name, tenant_name, tenant_tax_id, rent_amount, wht_rate")
      .eq("tenant_id", tenantId)
      .eq("month", prevMonthMY)
      .order("room_index", { ascending: true }),
    supabase
      .from("sc_rental_records")
      .select("tenant_name, room_name")
      .eq("tenant_id", tenantId)
      .eq("month", targetMonthMY),
    supabase
      .from("sc_wht_certificates")
      .select("legacy_opex_id, payee_id, wht_rate, condition_code, sc_wht_payees(name)")
      .eq("tenant_id", tenantId)
      .not("legacy_opex_id", "is", null),
  ]);

  const targetOpexNames = new Set(
    (targetOpexRes.data ?? []).map((r) => String(r.name ?? "").trim().toLowerCase())
  );
  const targetRentalKeys = new Set(
    (targetRentalsRes.data ?? []).map(
      (r) => `${String(r.room_name ?? "").trim().toLowerCase()}|${String(r.tenant_name ?? "").trim().toLowerCase()}`
    )
  );
  const whtByOpexId = new Map<
    number,
    { payeeId: string | null; payeeName: string | null; whtRate: number; whtCondition: "1" | "2" }
  >();
  for (const w of whtRes.data ?? []) {
    if (!w.legacy_opex_id) continue;
    const payeeRel = Array.isArray(w.sc_wht_payees) ? w.sc_wht_payees[0] : w.sc_wht_payees;
    whtByOpexId.set(Number(w.legacy_opex_id), {
      payeeId: w.payee_id ?? null,
      payeeName: payeeRel?.name ?? null,
      whtRate: Number(w.wht_rate || 0),
      whtCondition: w.condition_code === "2" ? "2" : "1",
    });
  }

  const skipCats = new Set(["payslip_detail", "rental_income", "payroll", "salary", "misc_expense"]);
  const expenses: RecurringExpensePreviewItem[] = (prevOpexRes.data ?? [])
    .filter((r) => {
      const cat = String(r.category ?? "").trim().toLowerCase();
      const key = String(r.key ?? "").trim().toLowerCase();
      if (skipCats.has(cat)) return false;
      if (key.startsWith("empd_") || key.startsWith("room_income_")) return false;
      if (Number(r.amount || 0) <= 0) return false;
      return true;
    })
    .map((r) => {
      const title = String(r.name ?? "").trim();
      const cat = String(r.category ?? "").trim();
      const wht = whtByOpexId.get(Number(r.id));
      const alreadyExists = targetOpexNames.has(title.toLowerCase());
      const isLikelyRecurring =
        Boolean(wht) ||
        RECURRING_EXPENSE_RE.test(title) ||
        RECURRING_EXPENSE_RE.test(cat);
      return {
        sourceId: Number(r.id),
        title,
        category: cat || "ค่าดำเนินการ",
        amount: Number(r.amount || 0),
        payMethod: String(r.pay_method ?? "โอน").trim() || "โอน",
        whtRate: wht?.whtRate ?? 0,
        whtCondition: wht?.whtCondition ?? "1",
        payeeId: wht?.payeeId ?? null,
        payeeName: wht?.payeeName ?? null,
        isLikelyRecurring,
        alreadyExists,
      };
    });

  const rentals: RecurringRentalPreviewItem[] = (prevRentalsRes.data ?? [])
    .filter((r) => Number(r.rent_amount || 0) > 0 && String(r.tenant_name ?? "").trim().length > 0)
    .map((r) => {
      const roomName = String(r.room_name ?? "").trim();
      const tenantName = String(r.tenant_name ?? "").trim();
      const key = `${roomName.toLowerCase()}|${tenantName.toLowerCase()}`;
      return {
        sourceId: Number(r.id),
        roomName,
        tenantName,
        tenantTaxId: String(r.tenant_tax_id ?? ""),
        rentAmount: Number(r.rent_amount || 0),
        whtRate: Number(r.wht_rate || 0),
        alreadyExists: targetRentalKeys.has(key),
      };
    });

  return {
    success: true,
    data: { targetMonthMY, prevMonthMY, expenses, rentals },
  };
}

export async function applyCopyPreviousMonthExpenses(payload: {
  targetMonthMY: string;
  paymentDate: string;
  expenses: Array<{
    title: string;
    category: string;
    amount: number;
    payMethod: string;
    whtRate: number;
    whtCondition: "1" | "2";
    payeeId: string | null;
  }>;
  rentals: Array<{
    roomName: string;
    tenantName: string;
    tenantTaxId: string;
    rentAmount: number;
    whtRate: number;
  }>;
}): Promise<
  | { success: true; createdExpenses: number; createdRentals: number }
  | { success: false; error: string }
> {
  const profile = await requireProfile();
  requireModuleWrite(profile, "expenses");

  if (!/^\d{2}\/\d{4}$/.test(payload.targetMonthMY)) {
    return { success: false, error: "งวดบัญชีปลายทางไม่ถูกต้อง" };
  }
  const paymentDate = /^\d{4}-\d{2}-\d{2}$/.test(payload.paymentDate)
    ? payload.paymentDate
    : new Intl.DateTimeFormat("en-CA", {
        timeZone: "Asia/Bangkok",
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
      }).format(new Date());

  let tenantId: string;
  try {
    tenantId = await requireTenantId(profile);
  } catch {
    return { success: false, error: "กรุณาเลือกสาขาของกิจการก่อน" };
  }

  const closedErr = await assertPeriodOpen(tenantId, payload.targetMonthMY);
  if (closedErr) return { success: false, error: closedErr };

  const supabase = createAdminClient();
  const payeeIds = Array.from(
    new Set(payload.expenses.map((e) => e.payeeId).filter((id): id is string => Boolean(id)))
  );
  const payeeById = new Map<
    string,
    { id: string; kind: "person" | "juristic"; name: string; tax_id: string; address: string }
  >();
  if (payeeIds.length > 0) {
    const { data: payeeRows } = await supabase
      .from("sc_wht_payees")
      .select("id, kind, name, tax_id, address")
      .eq("tenant_id", tenantId)
      .in("id", payeeIds);
    for (const p of payeeRows ?? []) {
      payeeById.set(p.id, {
        id: p.id,
        kind: p.kind === "juristic" ? "juristic" : "person",
        name: p.name,
        tax_id: p.tax_id,
        address: p.address ?? "",
      });
    }
  }

  let createdExpenses = 0;
  for (const item of payload.expenses) {
    const title = item.title.trim();
    const amount = Math.round(Math.max(0, Number(item.amount) || 0) * 100) / 100;
    if (!title || amount <= 0) continue;
    const payee = item.payeeId ? payeeById.get(item.payeeId) : undefined;
    const withhold = Boolean(payee && Number(item.whtRate) > 0);
    const parsedExp = expenseCommandSchema.safeParse({
      date: paymentDate,
      title,
      category_key: categoryKeyFor(item.category),
      amount,
      pay_method: item.payMethod.trim() || "โอน",
      withhold,
      vat_rate: 0,
      wht_rate: withhold ? Number(item.whtRate) || 0 : 0,
      ...(withhold && item.whtCondition === "2" ? { wht_condition: "2" as const } : {}),
      payee_id: withhold && payee ? payee.id : "",
      payee_kind: payee?.kind ?? "person",
      payee_name: withhold && payee ? payee.name : "",
      payee_tax_id: withhold && payee ? payee.tax_id : "",
      payee_address: withhold && payee ? payee.address : "",
    });
    if (!parsedExp.success) {
      return { success: false, error: `${title}: ${validationMessage(parsedExp.error)}` };
    }
    await financeRpc("rrs_create_expense", {
      p_actor: profile.id,
      p_tenant: tenantId,
      p_request: crypto.randomUUID(),
      p_data: parsedExp.data,
    });
    createdExpenses += 1;
  }

  let createdRentals = 0;
  for (const r of payload.rentals) {
    const rentAmount = Math.round(Math.max(0, Number(r.rentAmount) || 0) * 100) / 100;
    if (!r.tenantName.trim() || rentAmount <= 0) continue;
    const saved = await saveRentalIncome({
      month: payload.targetMonthMY,
      roomName: r.roomName,
      tenantName: r.tenantName,
      tenantTaxId: r.tenantTaxId,
      amount: rentAmount,
      whtRate: r.whtRate,
    });
    if (saved.success) createdRentals += 1;
  }

  await logAudit({
    action: "CREATE",
    entity: "expense",
    entity_id: `copy-${payload.targetMonthMY}`,
    actor_id: profile.id,
    actor_name: profile.display_name,
    tenant_id: tenantId,
    detail: {
      kind: "copy_previous_month",
      targetMonthMY: payload.targetMonthMY,
      createdExpenses,
      createdRentals,
    },
  });

  revalidatePath("/expenses");
  revalidatePath("/expenses/monthly-sheet");
  revalidatePath("/tax-filing");
  return { success: true, createdExpenses, createdRentals };
}

