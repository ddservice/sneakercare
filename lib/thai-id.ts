/**
 * ตรวจสอบความถูกต้องของเลขประจำตัวประชาชนไทย 13 หลัก (Mod-11 Check Digit)
 * - อนุญาตให้เว้นว่างหรือใส่ "-" / "ยังไม่ได้ระบุ" (ไม่เพิ่มภาระตอนรับพนักงานใหม่ด่วน)
 * - หากผู้ใช้กรอกตัวเลขเข้ามา จะตรวจว่าครบ 13 หลักและเลขหลักสุดท้ายถูกต้องตามสูตรกรมการปกครอง
 */
export function normalizeThaiId(raw: string | null | undefined): string {
  return String(raw ?? "").replace(/[^0-9]/g, "");
}

export function formatThaiIdDisplay(raw: string | null | undefined): string {
  const d = normalizeThaiId(raw);
  if (d.length !== 13) return String(raw ?? "").trim();
  return `${d[0]}-${d.slice(1, 5)}-${d.slice(5, 10)}-${d.slice(10, 12)}-${d[12]}`;
}

export type ThaiIdCheckResult =
  | { status: "empty"; digits: "" }
  | { status: "valid"; digits: string }
  | { status: "invalid"; digits: string; message: string };

export function checkThaiIdCard(raw: string | null | undefined): ThaiIdCheckResult {
  const trimmed = String(raw ?? "").trim();
  if (!trimmed || trimmed === "-" || trimmed === "ยังไม่ได้ระบุ") {
    return { status: "empty", digits: "" };
  }

  const digits = normalizeThaiId(trimmed);
  if (digits.length !== 13) {
    return {
      status: "invalid",
      digits,
      message: `เลขบัตรประชาชนต้องมีครบ 13 หลัก (ตอนนี้กรอก ${digits.length} หลัก)`,
    };
  }

  let sum = 0;
  for (let i = 0; i < 12; i++) {
    sum += Number(digits[i]) * (13 - i);
  }
  const expectedCheckDigit = (11 - (sum % 11)) % 10;
  if (expectedCheckDigit !== Number(digits[12])) {
    return {
      status: "invalid",
      digits,
      message: "เลขบัตรประชาชน 13 หลักไม่ถูกต้อง (เลขตรวจสอบหลักสุดท้ายไม่ตรง กรุณาตรวจทาน)",
    };
  }

  return { status: "valid", digits };
}
