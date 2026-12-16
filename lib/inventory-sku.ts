export type SkuPrefix = "STK" | "EQP" | "DEC" | "DEP";

/**
 * ตรวจสอบว่าเป็นหมวดเงินมัดจำ / เงินประกันสถานที่ (สินทรัพย์ที่ได้คืนเมื่อครบสัญญา) หรือไม่
 */
export function isDepositCategory(category: string | null | undefined): boolean {
  const c = (category || "").trim().toLowerCase();
  return (
    c.includes("มัดจำ") ||
    c.includes("ประกันสถานที่") ||
    c.includes("ประกันเช่า") ||
    c.includes("เงินประกัน")
  );
}

/**
 * กำหนดรหัสนำหน้า (Prefix) อัตโนมัติตามหมวดหมู่และประเภทสินค้า:
 *  - เงินมัดจำ/ประกันสถานที่                  → DEP-001
 *  - งานตกแต่ง/ก่อสร้างร้าน / เฟอร์นิเจอร์  → DEC-001
 *  - ครุภัณฑ์/เครื่องใช้ไฟฟ้า หรือประเภท inventory → EQP-001
 *  - วัสดุสิ้นเปลือง / น้ำยา / อุปกรณ์ซัก       → STK-001
 */
export function skuPrefixFor(category: string, itemType: string): SkuPrefix {
  const c = (category || "").trim().toLowerCase();
  if (isDepositCategory(c)) {
    return "DEP";
  }
  if (c.includes("ตกแต่ง") || c.includes("ก่อสร้าง") || c.includes("เฟอร์นิเจอร์")) {
    return "DEC";
  }
  if (c.includes("ครุภัณฑ์") || c.includes("ไฟฟ้า") || c.includes("เครื่อง")) {
    return "EQP";
  }
  if (itemType === "inventory") {
    return "EQP";
  }
  return "STK";
}

/**
 * คำนวณเลขรหัสถัดไปจากรายการ SKU ที่มีอยู่แล้วของกิจการนั้น เช่น STK-042 → STK-043
 */
export function nextSkuForPrefix(
  existingSkus: readonly (string | null | undefined)[],
  prefix: SkuPrefix
): string {
  const re = new RegExp(`^${prefix}-(\\d+)$`, "i");
  let maxNum = 0;
  for (const raw of existingSkus) {
    if (!raw) continue;
    const m = raw.trim().match(re);
    if (!m) continue;
    const n = Number(m[1]);
    if (Number.isFinite(n) && n > maxNum) maxNum = n;
  }
  return `${prefix}-${String(maxNum + 1).padStart(3, "0")}`;
}

export function suggestNextSku(
  existingSkus: readonly (string | null | undefined)[],
  category: string,
  itemType: string
): string {
  return nextSkuForPrefix(existingSkus, skuPrefixFor(category, itemType));
}
