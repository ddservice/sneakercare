export type CapitalDirection = "in" | "out";

export type CapitalFundingSource = "bank" | "cash";

export const FUNDING_SOURCES: Record<
  CapitalFundingSource,
  { label: string; shortLabel: string }
> = {
  bank: { label: "บัญชีธนาคารบริษัท", shortLabel: "บัญชีธนาคาร" },
  cash: { label: "เงินสดของบริษัท", shortLabel: "เงินสดบริษัท" },
};

export type CapitalCategory =
  | "capital_in"
  | "director_loan_repay"
  | "other_in"
  | "reimburse_partner"
  | "intercompany_pay"
  | "operating_pay"
  | "director_loan_out"
  | "other_out";

export type CapitalMovementRow = {
  id: string;
  tenant_id: string;
  branch_id: string;
  movement_date: string;
  direction: CapitalDirection;
  funding_source: CapitalFundingSource;
  category: CapitalCategory;
  counterparty: string;
  for_partner: string | null;
  via_account: string | null;
  amount: number;
  title: string;
  note: string;
  slip_url: string | null;
  created_by_name: string;
  created_at: string;
};

export const CAPITAL_CATEGORIES: Record<
  CapitalCategory,
  { label: string; shortLabel: string; direction: CapitalDirection; description: string }
> = {
  capital_in: {
    label: "โอนทุน / ค่าหุ้นเข้าบัญชีบริษัท",
    shortLabel: "โอนทุนเข้า",
    direction: "in",
    description: "หุ้นส่วนโอนเงินค่าหุ้นหรือทุนหมุนเวียนเข้าบัญชีนิติบุคคล",
  },
  director_loan_repay: {
    label: "กรรมการโอนคืนเงินยืมบริษัท",
    shortLabel: "คืนเงินยืม กก.",
    direction: "in",
    description: "กรรมการหรือหุ้นส่วนโอนเงินคืนยอดที่ยืมจากบัญชีบริษัท (หักยอดค้างยืมอัตโนมัติ)",
  },
  other_in: {
    label: "เงินโอนเข้าอื่นๆ",
    shortLabel: "เงินเข้าอื่น",
    direction: "in",
    description: "รายรับโอนเข้าบัญชีบริษัทนอกเหนือจากทุนตั้งต้น (เช่น โอนคืนรายการฝากจ่าย)",
  },
  reimburse_partner: {
    label: "เบิกคืนเงินสำรองจ่ายให้หุ้นส่วน",
    shortLabel: "เบิกคืนหุ้นส่วน",
    direction: "out",
    description: "โอนจากบัญชีบริษัทคืนให้ผู้ที่สำรองจ่ายไปก่อนหน้า (หักยอดค้างเบิกคืนอัตโนมัติ)",
  },
  intercompany_pay: {
    label: "จ่ายค่าสินค้า/บิลให้บริษัทเกี่ยวข้องกัน",
    shortLabel: "จ่ายบริษัทเกี่ยวข้อง",
    direction: "out",
    description: "เช่น โอนจ่าย บจก. ดีดีเซอร์วิส2015 ตามใบกำกับภาษีขายต่อ (ระบุชื่อหุ้นส่วนเพื่อหักยอดค้างเบิกคืน)",
  },
  operating_pay: {
    label: "จ่ายค่าใช้จ่ายร้านจากบัญชีบริษัท",
    shortLabel: "จ่ายค่าใช้จ่าย",
    direction: "out",
    description: "เช่น ค่าเช่าสถานที่ ค่าน้ำ ค่าไฟ ค่าจ้าง ที่โอนออกจากบัญชีบริษัทโดยตรง",
  },
  director_loan_out: {
    label: "เงินให้กรรมการยืมชั่วคราว",
    shortLabel: "กก. ยืมชั่วคราว",
    direction: "out",
    description: "กรรมการยืมเงินจากบัญชีบริษัทชั่วคราว (ควรคืนหรือหักกลบให้จบก่อนปิดงบ 31 ธ.ค.)",
  },
  other_out: {
    label: "โอนออกอื่นๆ",
    shortLabel: "โอนออกอื่น",
    direction: "out",
    description: "รายการโอนออกจากบัญชีบริษัทประเภทอื่น",
  },
};

export const IN_CATEGORIES: CapitalCategory[] = [
  "capital_in",
  "director_loan_repay",
  "other_in",
];
export const OUT_CATEGORIES: CapitalCategory[] = [
  "reimburse_partner",
  "intercompany_pay",
  "operating_pay",
  "director_loan_out",
  "other_out",
];

export type PartnerLedgerSummary = {
  partner: string;
  /** ยอดสำรองจ่ายจากทะเบียนคลังสินค้าและต้นทุน */
  spentInInventory: number;
  /** จำนวนรายการในคลังที่ระบุชื่อผู้จ่ายนี้ */
  inventoryCount: number;
  /** ยอดที่โอนเข้าบัญชีบริษัทแล้ว (capital_in) */
  capitalTransferredIn: number;
  /** ยอดที่บริษัทโอนเบิกคืน / จ่ายแทนให้บริษัทเกี่ยวข้องกันแล้ว */
  reimbursedOut: number;
  /** สำรองจ่ายคงค้างที่บริษัทยังไม่ได้โอนคืน */
  unreimbursedBalance: number;
  /** ยอดที่กรรมการยืมจากบริษัท (director_loan_out) */
  loanTakenOut: number;
  /** ยอดที่กรรมการโอนคืนแล้ว (director_loan_repay) */
  loanRepaidIn: number;
  /** ยอดเงินยืมกรรมการคงค้างคืนให้บริษัท (รวมธนาคาร + เงินสด) */
  outstandingLoan: number;
  /** ยอดเงินยืมกรรมการคงค้างส่วนบัญชีธนาคาร */
  outstandingLoanBank: number;
  /** ยอดเงินยืมกรรมการคงค้างส่วนเงินสดบริษัท */
  outstandingLoanCash: number;
  /** ลงเงินสุทธิรวมทั้งหมด (สำรองจ่าย + โอนเข้า บช. บริษัท − เบิกคืนแล้ว) */
  netContributed: number;
};

export type CapitalLedgerSummary = {
  totalIn: number;
  totalOut: number;
  bankIn: number;
  bankOut: number;
  bankBalance: number;
  cashIn: number;
  cashOut: number;
  cashBalance: number;
  totalInventorySpent: number;
  totalReimbursed: number;
  totalUnreimbursed: number;
  totalOutstandingLoans: number;
  totalOutstandingLoansBank: number;
  totalOutstandingLoansCash: number;
  partners: PartnerLedgerSummary[];
};

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function summarizeCapitalLedger(
  movements: readonly (Pick<
    CapitalMovementRow,
    "direction" | "category" | "counterparty" | "for_partner" | "amount"
  > & { funding_source?: CapitalFundingSource | null })[],
  inventoryPayers: readonly { payer: string; count: number; totalValue: number }[]
): CapitalLedgerSummary {
  let bankIn = 0;
  let bankOut = 0;
  let cashIn = 0;
  let cashOut = 0;

  const partnerMap = new Map<
    string,
    {
      partner: string;
      spentInInventory: number;
      inventoryCount: number;
      capitalTransferredIn: number;
      reimbursedOut: number;
      loanTakenOut: number;
      loanRepaidIn: number;
      loanTakenBank: number;
      loanRepaidBank: number;
      loanTakenCash: number;
      loanRepaidCash: number;
    }
  >();

  const getOrCreate = (rawName: string) => {
    const clean = rawName.trim();
    const key = clean.toLowerCase();
    const existing = partnerMap.get(key);
    if (existing) return existing;
    const fresh = {
      partner: clean,
      spentInInventory: 0,
      inventoryCount: 0,
      capitalTransferredIn: 0,
      reimbursedOut: 0,
      loanTakenOut: 0,
      loanRepaidIn: 0,
      loanTakenBank: 0,
      loanRepaidBank: 0,
      loanTakenCash: 0,
      loanRepaidCash: 0,
    };
    partnerMap.set(key, fresh);
    return fresh;
  };

  let totalInventorySpent = 0;
  for (const p of inventoryPayers) {
    const name = (p.payer || "").trim();
    const val = Number(p.totalValue) || 0;
    totalInventorySpent += val;
    if (!name || name === "ไม่ระบุผู้จ่าย" || name === "บัญชีร้าน") continue;
    const row = getOrCreate(name);
    row.spentInInventory = round2(row.spentInInventory + val);
    row.inventoryCount += p.count || 0;
  }

  for (const m of movements) {
    const amt = Number(m.amount) || 0;
    const isCash = m.funding_source === "cash";
    if (m.direction === "in") {
      if (isCash) cashIn += amt;
      else bankIn += amt;
      if (m.category === "capital_in") {
        const who = (m.for_partner || m.counterparty || "").trim();
        if (who) {
          const row = getOrCreate(who);
          row.capitalTransferredIn = round2(row.capitalTransferredIn + amt);
        }
      } else if (m.category === "director_loan_repay") {
        const who = (m.for_partner || m.counterparty || "").trim();
        if (who) {
          const row = getOrCreate(who);
          row.loanRepaidIn = round2(row.loanRepaidIn + amt);
          if (isCash) row.loanRepaidCash = round2(row.loanRepaidCash + amt);
          else row.loanRepaidBank = round2(row.loanRepaidBank + amt);
        }
      }
    } else {
      if (isCash) cashOut += amt;
      else bankOut += amt;
      if (m.category === "director_loan_out") {
        const who = (m.for_partner || m.counterparty || "").trim();
        if (who) {
          const row = getOrCreate(who);
          row.loanTakenOut = round2(row.loanTakenOut + amt);
          if (isCash) row.loanTakenCash = round2(row.loanTakenCash + amt);
          else row.loanTakenBank = round2(row.loanTakenBank + amt);
        }
      } else if (m.category === "reimburse_partner") {
        const who = (m.for_partner || m.counterparty || "").trim();
        if (who) {
          const row = getOrCreate(who);
          row.reimbursedOut = round2(row.reimbursedOut + amt);
        }
      } else if (m.for_partner && m.for_partner.trim()) {
        // เช่น intercompany_pay ให้ บจก. ดีดีเซอร์วิส2015 จำกัด แต่ระบุ for_partner = "เอ็ม"
        const row = getOrCreate(m.for_partner);
        row.reimbursedOut = round2(row.reimbursedOut + amt);
      }
    }
  }

  const partners: PartnerLedgerSummary[] = Array.from(partnerMap.values())
    .map((p) => {
      const unreimbursedBalance = round2(Math.max(0, p.spentInInventory - p.reimbursedOut));
      const outstandingLoan = round2(Math.max(0, p.loanTakenOut - p.loanRepaidIn));
      const outstandingLoanBank = round2(Math.max(0, p.loanTakenBank - p.loanRepaidBank));
      const outstandingLoanCash = round2(Math.max(0, p.loanTakenCash - p.loanRepaidCash));
      const netContributed = round2(p.spentInInventory + p.capitalTransferredIn - p.reimbursedOut);
      return {
        partner: p.partner,
        spentInInventory: p.spentInInventory,
        inventoryCount: p.inventoryCount,
        capitalTransferredIn: p.capitalTransferredIn,
        reimbursedOut: p.reimbursedOut,
        unreimbursedBalance,
        loanTakenOut: p.loanTakenOut,
        loanRepaidIn: p.loanRepaidIn,
        outstandingLoan,
        outstandingLoanBank,
        outstandingLoanCash,
        netContributed,
      };
    })
    .sort((a, b) => b.netContributed - a.netContributed);

  const totalReimbursed = round2(partners.reduce((s, p) => s + p.reimbursedOut, 0));
  const totalUnreimbursed = round2(partners.reduce((s, p) => s + p.unreimbursedBalance, 0));
  const totalOutstandingLoans = round2(partners.reduce((s, p) => s + p.outstandingLoan, 0));
  const totalOutstandingLoansBank = round2(partners.reduce((s, p) => s + p.outstandingLoanBank, 0));
  const totalOutstandingLoansCash = round2(partners.reduce((s, p) => s + p.outstandingLoanCash, 0));

  return {
    totalIn: round2(bankIn + cashIn),
    totalOut: round2(bankOut + cashOut),
    bankIn: round2(bankIn),
    bankOut: round2(bankOut),
    bankBalance: round2(bankIn - bankOut),
    cashIn: round2(cashIn),
    cashOut: round2(cashOut),
    cashBalance: round2(cashIn - cashOut),
    totalInventorySpent: round2(totalInventorySpent),
    totalReimbursed,
    totalUnreimbursed,
    totalOutstandingLoans,
    totalOutstandingLoansBank,
    totalOutstandingLoansCash,
    partners,
  };
}
