export type TaxFilingCalendarSummary = {
  /** งวดที่กำลังดู เช่น "2026-11" */
  periodYm: string;
  /** งวดเดือนถัดไปที่ต้องยื่น เช่น "2026-12" */
  filingYm: string;
  /** วันที่ครบกำหนดยื่นออนไลน์ (วันที่ 15 ของเดือนถัดไป เลื่อนเป็นจันทร์หากตรง ส./อา.) */
  onlineDueYmd: string;
  onlineDueThai: string;
  wasShiftedForWeekend: boolean;
  /** ภ.ง.ด.3 (หักบุคคลธรรมดา เช่น ค่าเช่า) */
  pnd3Amount: number;
  /** ภ.ง.ด.53 (หักนิติบุคคล) */
  pnd53Amount: number;
  /** ภ.ง.ด.1 (จำนวนพนักงานเงินเดือนประจำที่มีสิทธิ์ยื่น) */
  pnd1StaffCount: number;
  pnd1GrossSalary: number;
  /** ประกันสังคม ม.33 (สมทบลูกจ้าง + นายจ้าง 2 เท่าของยอดหักลูกจ้าง) */
  ssoEmployeeTotal: number;
  ssoEmployerTotal: number;
  ssoTotalRemittance: number;
};

const THAI_MONTHS_SHORT = [
  "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
  "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค.",
] as const;

export function nextMonthFilingDate(periodYm: string): {
  filingYm: string;
  dueYmd: string;
  dueThai: string;
  shifted: boolean;
} {
  const [y, m] = periodYm.split("-").map(Number);
  const nextYear = m === 12 ? y + 1 : y;
  const nextMonth = m === 12 ? 1 : m + 1;
  const filingYm = `${nextYear}-${String(nextMonth).padStart(2, "0")}`;

  // 15th of next month (UTC noon avoids timezone drift)
  const d = new Date(Date.UTC(nextYear, nextMonth - 1, 15, 12, 0, 0));
  const dow = d.getUTCDay(); // 0=Sun, 6=Sat
  let shifted = false;
  if (dow === 6) {
    d.setUTCDate(17);
    shifted = true;
  } else if (dow === 0) {
    d.setUTCDate(16);
    shifted = true;
  }
  const dy = d.getUTCFullYear();
  const dm = d.getUTCMonth() + 1;
  const dd = d.getUTCDate();
  const dueYmd = `${dy}-${String(dm).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
  const dueThai = `${dd} ${THAI_MONTHS_SHORT[dm - 1]} ${(dy + 543)}`;
  return { filingYm, dueYmd, dueThai, shifted };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function buildMonthlyTaxCalendar(input: {
  periodYm: string;
  pnd3Amount: number;
  pnd53Amount: number;
  payslips: ReadonlyArray<{
    employmentType: "monthly" | "probation_daily";
    baseSalary: number;
    ssoDeduction: number;
    ssoExempt?: boolean;
  }>;
}): TaxFilingCalendarSummary {
  const { filingYm, dueYmd, dueThai, shifted } = nextMonthFilingDate(input.periodYm);
  let pnd1StaffCount = 0;
  let pnd1GrossSalary = 0;
  let ssoEmployeeTotal = 0;

  for (const p of input.payslips) {
    if (p.baseSalary > 0) {
      pnd1StaffCount += 1;
      pnd1GrossSalary += p.baseSalary;
    }
    if (!p.ssoExempt && p.ssoDeduction > 0) {
      ssoEmployeeTotal += p.ssoDeduction;
    }
  }

  const empSso = round2(ssoEmployeeTotal);
  return {
    periodYm: input.periodYm,
    filingYm,
    onlineDueYmd: dueYmd,
    onlineDueThai: dueThai,
    wasShiftedForWeekend: shifted,
    pnd3Amount: round2(input.pnd3Amount),
    pnd53Amount: round2(input.pnd53Amount),
    pnd1StaffCount,
    pnd1GrossSalary: round2(pnd1GrossSalary),
    ssoEmployeeTotal: empSso,
    ssoEmployerTotal: empSso,
    ssoTotalRemittance: round2(empSso * 2),
  };
}
