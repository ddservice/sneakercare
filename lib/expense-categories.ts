export type ExpenseCategoryKey =
  | "payroll"
  | "building_rent"
  | "facility_utilities"
  | "supplies_cogs"
  | "marketing"
  | "tax_professional"
  | "admin_general"
  | "partner_share";

export interface ExpenseCategoryMeta {
  key: ExpenseCategoryKey;
  label: string;
  shortLabel: string;
  icon: string;
  description: string;
  colorClass: {
    badge: string;
    border: string;
    bg: string;
    text: string;
    bar: string;
  };
  presets: string[];
}

export const EXPENSE_CATEGORIES: Record<ExpenseCategoryKey, ExpenseCategoryMeta> = {
  payroll: {
    key: "payroll",
    label: "ค่าแรงและเงินเดือนพนักงาน (Staff & Payroll)",
    shortLabel: "ค่าแรง & เงินเดือน",
    icon: "👥",
    description: "เงินเดือนประจำ, ค่าแรงรายวันทดลองงาน, เบี้ยขยัน, OT, คอมมิชชั่น, ปกส.",
    colorClass: {
      badge: "bg-[#F5F4F0] text-[#1C1917] border-[#E5E1D8] dark:bg-[#232724] dark:text-[#E5E5DF] dark:border-[#313733]",
      border: "border-[#E5E1D8] dark:border-[#2B302C]",
      bg: "bg-[#FAF9F6] dark:bg-[#191C1A]",
      text: "text-[#14532D] dark:text-emerald-400",
      bar: "bg-[#14532D]",
    },
    presets: [
      "เงินเดือนพนักงานประจำ",
      "ค่าจ้างรายวันพนักงานทดลองงาน",
      "เบี้ยขยัน (Diligence)",
      "ค่าล่วงเวลา (OT)",
      "ค่าคอมมิชชั่นยอดขาย",
      "สมทบประกันสังคมนายจ้าง",
    ],
  },
  building_rent: {
    key: "building_rent",
    label: "ค่าเช่าอาคารและสถานที่ (Building Rent)",
    shortLabel: "ค่าเช่าอาคาร/สถานที่",
    icon: "🏠",
    description: "ค่าเช่าตึก/ร้านจ่ายเจ้าของอาคาร — หัก ณ ที่จ่าย 5% ได้ตอนบันทึก ไม่ใช่รายจ่ายแยก",
    colorClass: {
      badge: "bg-[#F5F4F0] text-[#1C1917] border-[#E5E1D8] dark:bg-[#232724] dark:text-[#E5E5DF] dark:border-[#313733]",
      border: "border-[#E5E1D8] dark:border-[#2B302C]",
      bg: "bg-[#FAF9F6] dark:bg-[#191C1A]",
      text: "text-[#B45309] dark:text-amber-400",
      bar: "bg-[#B45309]",
    },
    presets: [
      "ค่าเช่าอาคาร/สถานที่",
      "ค่าเช่าตึกประจำเดือน",
      "ค่าเช่าร้านจ่ายเจ้าของอาคาร",
    ],
  },
  facility_utilities: {
    key: "facility_utilities",
    label: "สาธารณูปโภค (Utilities)",
    shortLabel: "สาธารณูปโภค & ค่าเช่า",
    icon: "🏢",
    description: "ค่าน้ำประปา, ค่าไฟฟ้า, ค่าอินเทอร์เน็ต & POS, ค่าส่วนกลาง",
    colorClass: {
      badge: "bg-[#F5F4F0] text-[#1C1917] border-[#E5E1D8] dark:bg-[#232724] dark:text-[#E5E5DF] dark:border-[#313733]",
      border: "border-[#E5E1D8] dark:border-[#2B302C]",
      bg: "bg-[#FAF9F6] dark:bg-[#191C1A]",
      text: "text-[#78716C] dark:text-stone-300",
      bar: "bg-[#78716C]",
    },
    presets: [
      "ค่าน้ำประปาประจำเดือน",
      "ค่าไฟฟ้าประจำเดือน",
      "ค่าอินเทอร์เน็ตและโทรศัพท์",
      "ค่าส่วนกลางและบำรุงรักษาอาคาร",
      "ค่าซ่อมแซมอาคาร / ระบบน้ำ-ไฟฟ้า",
    ],
  },
  supplies_cogs: {
    key: "supplies_cogs",
    label: "ต้นทุนน้ำยาและวัสดุสิ้นเปลือง (Supplies & Chemicals)",
    shortLabel: "น้ำยา & วัสดุสิ้นเปลือง",
    icon: "🧪",
    description: "น้ำยาซักรองเท้า, สเปรย์กันน้ำ, น้ำยาแก้เหลือง, สีย้อม, กาวซ่อม, แปรง, กล่อง",
    colorClass: {
      badge: "bg-[#F5F4F0] text-[#1C1917] border-[#E5E1D8] dark:bg-[#232724] dark:text-[#E5E5DF] dark:border-[#313733]",
      border: "border-[#E5E1D8] dark:border-[#2B302C]",
      bg: "bg-[#FAF9F6] dark:bg-[#191C1A]",
      text: "text-[#0F766E] dark:text-teal-400",
      bar: "bg-[#0F766E]",
    },
    presets: [
      "น้ำยาซักรองเท้าพรีเมียม / โฟม",
      "สเปรย์เคลือบกันน้ำ (Waterproof)",
      "น้ำยาฟอกแก้ขอบยางเหลือง",
      "สีย้อมหนังและอะคริลิกเพ้นท์",
      "กาวซ่อมพื้นรองเท้า (Shoe Glue)",
      "แปรงขนม้า / ฟองน้ำ / ผ้าไมโครไฟเบอร์",
      "กล่องรองเท้า / ดันทรง / ถุงซิปล็อก",
    ],
  },
  marketing: {
    key: "marketing",
    label: "การตลาดและส่งเสริมการขาย (Marketing & PR)",
    shortLabel: "การตลาด & โฆษณา",
    icon: "📢",
    description: "โฆษณา Facebook/TikTok, บรอดแคสต์ LINE OA, ป้ายไวนิล, สติกเกอร์แบรนด์",
    colorClass: {
      badge: "bg-[#F5F4F0] text-[#1C1917] border-[#E5E1D8] dark:bg-[#232724] dark:text-[#E5E5DF] dark:border-[#313733]",
      border: "border-[#E5E1D8] dark:border-[#2B302C]",
      bg: "bg-[#FAF9F6] dark:bg-[#191C1A]",
      text: "text-[#1D4ED8] dark:text-blue-400",
      bar: "bg-[#1D4ED8]",
    },
    presets: [
      "ค่าโฆษณา Facebook Ads / TikTok Ads",
      "ค่าแพ็กเกจบรอดแคสต์ LINE Official Account",
      "ค่าพิมพ์ป้ายไวนิล / โบรชัวร์ / สติกเกอร์",
      "ค่าโปรโมชั่นและกิจกรรมการตลาด",
    ],
  },
  tax_professional: {
    key: "tax_professional",
    label: "ภาษี ค่าธรรมเนียม และบัญชี (Taxes & Professional)",
    shortLabel: "ภาษี & ค่าวิชาชีพ",
    icon: "⚖️",
    description: "ภาษีหัก ณ ที่จ่าย (ภ.ง.ด.), ภาษีป้าย, ค่าทำบัญชี/สอบบัญชี, ค่าธรรมเนียม EDC",
    colorClass: {
      badge: "bg-[#F5F4F0] text-[#1C1917] border-[#E5E1D8] dark:bg-[#232724] dark:text-[#E5E5DF] dark:border-[#313733]",
      border: "border-[#E5E1D8] dark:border-[#2B302C]",
      bg: "bg-[#FAF9F6] dark:bg-[#191C1A]",
      text: "text-[#BE123C] dark:text-rose-400",
      bar: "bg-[#BE123C]",
    },
    presets: [
      "ภาษีเงินได้หัก ณ ที่จ่าย (ภ.ง.ด.3 / ภ.ง.ด.53)",
      "ภาษีป้ายและภาษีที่ดินสิ่งปลูกสร้าง",
      "ค่าบริการทำบัญชีและผู้สอบบัญชี",
      "ค่าธรรมเนียมธนาคาร / รูดบัตร EDC",
    ],
  },
  admin_general: {
    key: "admin_general",
    label: "ดำเนินงานทั่วไปและเบ็ดเตล็ด (General & Admin)",
    shortLabel: "ดำเนินงาน & เบ็ดเตล็ด",
    icon: "☕",
    description: "ค่าน้ำมันรับ-ส่งรองเท้า, อุปกรณ์สำนักงาน, สวัสดิการเครื่องดื่ม, อบรมช่าง, คืนเงิน",
    colorClass: {
      badge: "bg-[#F5F4F0] text-[#1C1917] border-[#E5E1D8] dark:bg-[#232724] dark:text-[#E5E5DF] dark:border-[#313733]",
      border: "border-[#E5E1D8] dark:border-[#2B302C]",
      bg: "bg-[#FAF9F6] dark:bg-[#191C1A]",
      text: "text-[#57534E] dark:text-stone-300",
      bar: "bg-[#57534E]",
    },
    presets: [
      "ค่าน้ำมันและค่าเดินทางรับ-ส่งรองเท้า",
      "ค่าซ่อมแซมและบำรุงรักษาอุปกรณ์/เฟอร์นิเจอร์",
      "อุปกรณ์สำนักงาน / สลิปพิมพ์ / หมึก",
      "สวัสดิการน้ำดื่มและของใช้ส่วนกลาง",
      "ค่าฝึกอบรมและพัฒนาทักษะช่าง",
      "ค่าชดเชย / คืนเงินลูกค้ากรณีเคลม",
      "ค่าใช้จ่ายเบ็ดเตล็ดทั่วไป",
    ],
  },
  partner_share: {
    key: "partner_share",
    label: "ส่วนแบ่งกำไรหุ้นส่วน (Partner Profit Share)",
    // ⚠️ shortLabel ตัวนี้คือค่าที่ถูกเขียนลง sc_opex.category จริง ต้องตรงกับ
    // PARTNER_SHARE_CATEGORY ใน lib/expense-totals.ts เป๊ะ ไม่งั้นยอดจะไม่ถูกแยกออกมา
    shortLabel: "ส่วนแบ่งหุ้นส่วน",
    icon: "🤝",
    description: "เงินแบ่งกำไรให้หุ้นส่วนตามสัดส่วน (20% ของกำไรสุทธิ) — ไม่ใช่เงินเดือนหุ้นส่วนผู้จัดการ",
    colorClass: {
      badge: "bg-[#F5F4F0] text-[#1C1917] border-[#E5E1D8] dark:bg-[#232724] dark:text-[#E5E5DF] dark:border-[#313733]",
      border: "border-[#E5E1D8] dark:border-[#2B302C]",
      bg: "bg-[#FAF9F6] dark:bg-[#191C1A]",
      text: "text-[#1C1917] dark:text-stone-200",
      bar: "bg-[#1C1917]",
    },
    presets: ["ส่วนแบ่งกำไรหุ้นส่วน 20%"],
  },
};

export const CATEGORY_LIST = Object.values(EXPENSE_CATEGORIES);

/**
 * แผนที่ `shortLabel` → `key` ของหมวด
 *
 * ⚠️ ทำไมต้องมี: `sc_opex.category` เก็บ **shortLabel** (เช่น "น้ำยา & วัสดุสิ้นเปลือง")
 * ส่วนตารางใหม่ `sc_expense_entries.category` เก็บ **key** (เช่น "supplies_cogs") ที่มี FK
 * ไป `sc_expense_categories` — ระหว่างช่วงเขียนสองที่ (ขั้น 2 ของ docs/sc-opex-refactor-plan.md)
 * ต้องแปลงไปมาได้อย่างแน่นอน ไม่ใช่เดาเอา
 */
export const CATEGORY_KEY_BY_SHORT_LABEL: ReadonlyMap<string, ExpenseCategoryKey> = new Map(
  CATEGORY_LIST.map((c) => [c.shortLabel, c.key])
);

/**
 * หา `key` ของหมวดจากค่าที่เก็บไว้ใน `sc_opex.category` (ซึ่งเป็น free-text)
 *
 * ลำดับการหา: ตรงกับ shortLabel เป๊ะ → ตรงกับ key อยู่แล้ว → เดาจากชื่อด้วย
 * `classifyExpenseCategory()` (ตัวสุดท้ายไม่มีทางคืน null จึงปลอดภัยเสมอ)
 */
export function categoryKeyFor(rawCategory: string, name = ""): ExpenseCategoryKey {
  const cat = String(rawCategory ?? "").trim();
  const exact = CATEGORY_KEY_BY_SHORT_LABEL.get(cat);
  if (exact) return exact;
  if (cat in EXPENSE_CATEGORIES) return cat as ExpenseCategoryKey;
  return classifyExpenseCategory(cat, name);
}

/**
 * Intelligent categorization of raw expense category or name into 1 of the 6 standard buckets
 */
export function classifyExpenseCategory(rawCategory: string = "", name: string = ""): ExpenseCategoryKey {
  const cat = (rawCategory || "").toLowerCase().trim();
  const title = (name || "").toLowerCase().trim();
  const combined = `${cat} ${title}`;

  // 0. ส่วนแบ่งกำไรหุ้นส่วน — ต้องเช็คก่อน payroll เพราะชื่อรายการมักมีคำว่า "เงิน"/"ค่า" ปนอยู่
  //    เงื่อนไขต้องแคบ: "เงินเดือนหุ้นส่วนผู้จัดการ" คือเงินเดือน และ "คืนเงินหุ้นส่วน" คือคืนทุน
  //    ทั้งคู่ต้อง **ไม่** เข้าหมวดนี้ จึงบังคับให้ต้องมี % หรือคำว่า "ส่วนแบ่ง" กำกับด้วย
  if (
    cat.includes("ส่วนแบ่งหุ้นส่วน") ||
    (combined.includes("หุ้นส่วน") && /(\d+\s*%|ส่วนแบ่ง)/.test(combined))
  ) {
    return "partner_share";
  }

  // 1. Staff & Payroll
  if (
    cat.includes("ค่าแรง") ||
    cat.includes("เงินเดือน") ||
    cat.includes("payroll") ||
    cat.includes("staff") ||
    title.includes("เงินจ่ายพนักงาน") ||
    title.includes("เงินเดือน") ||
    title.includes("ค่าจ้าง") ||
    title.includes("เบี้ยขยัน") ||
    title.includes("ประกันสังคม") ||
    title.includes("ค่าแรง")
  ) {
    return "payroll";
  }

  // 2. ค่าเช่าอาคาร/ตึก — แยกจากค่าน้ำ-ค่าไฟ เพราะมีหัก ณ ที่จ่าย 5%
  //    shortLabel เดิม "สาธารณูปโภค & ค่าเช่า" ยัง map เป็น facility_utilities ผ่าน
  //    CATEGORY_KEY_BY_SHORT_LABEL อยู่แล้ว แถวเก่าจึงไม่ถูกย้ายหมวด
  if (
    cat.includes("ค่าเช่าอาคาร") ||
    cat.includes("ค่าเช่าตึก") ||
    cat.includes("building_rent") ||
    title.includes("ค่าเช่าอาคาร") ||
    title.includes("ค่าเช่าตึก") ||
    title.includes("ค่าเช่าสถานที่") ||
    title.includes("เจ้าของอาคาร") ||
    title.includes("เจ้าของตึก")
  ) {
    return "building_rent";
  }

  // 3. Utilities (ไฟ/น้ำ/เน็ต — ไม่รวมค่าเช่าตึกก้อนใหม่)
  if (
    cat.includes("ค่าเช่า") ||
    cat.includes("ค่าน้ำ") ||
    cat.includes("ค่าไฟ") ||
    cat.includes("อินเทอร์เน็ต") ||
    cat.includes("utilities") ||
    cat.includes("rent") ||
    title.includes("ค่าน้ำ") ||
    title.includes("ค่าไฟ") ||
    title.includes("ค่าเช่า") ||
    title.includes("เน็ต") ||
    title.includes("wifi") ||
    title.includes("3bb") ||
    title.includes("ais") ||
    title.includes("true") ||
    title.includes("ประปา") ||
    title.includes("ไฟฟ้า")
  ) {
    return "facility_utilities";
  }

  // 3. Supplies & Chemical COGS
  if (
    cat.includes("น้ำยา") ||
    cat.includes("เคมี") ||
    cat.includes("supplies") ||
    cat.includes("cogs") ||
    cat.includes("วัสดุ") ||
    title.includes("น้ำยา") ||
    title.includes("เคมี") ||
    title.includes("สเปรย์") ||
    title.includes("แปรง") ||
    title.includes("กาว") ||
    title.includes("สีย้อม") ||
    title.includes("กล่อง") ||
    title.includes("ดันทรง") ||
    title.includes("ผ้า") ||
    title.includes("โฟม") ||
    title.includes("shoe goo") ||
    title.includes("angelus") ||
    title.includes("crep") ||
    title.includes("reshoevn8r") ||
    title.includes("saphir") ||
    title.includes("tarrago")
  ) {
    return "supplies_cogs";
  }

  // 4. Marketing & PR
  if (
    cat.includes("การตลาด") ||
    cat.includes("โฆษณา") ||
    cat.includes("marketing") ||
    cat.includes("ads") ||
    title.includes("การตลาด") ||
    title.includes("โฆษณา") ||
    title.includes("facebook") ||
    title.includes("tiktok") ||
    title.includes("line oa") ||
    title.includes("บรอดแคสต์") ||
    title.includes("ยิงแอด") ||
    title.includes("ป้าย") ||
    title.includes("สติกเกอร์") ||
    title.includes("โบรชัวร์")
  ) {
    return "marketing";
  }

  // 5. Taxes & Professional
  if (
    cat.includes("ภาษี") ||
    cat.includes("tax") ||
    cat.includes("บัญชี") ||
    cat.includes("audit") ||
    cat.includes("ธรรมเนียม") ||
    title.includes("ภาษี") ||
    title.includes("ภ.ง.ด.") ||
    title.includes("ภาษีป้าย") ||
    title.includes("ภาษีที่ดิน") ||
    title.includes("ค่าสอบบัญชี") ||
    title.includes("ค่าทำบัญชี") ||
    title.includes("ธรรมเนียมธนาคาร") ||
    title.includes("edc")
  ) {
    return "tax_professional";
  }

  // 6. General & Admin (Default fallback)
  return "admin_general";
}
