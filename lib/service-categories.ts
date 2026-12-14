export type ItemTypeKey = "shoes" | "bag" | "hat" | "brandname";

export type ServiceCategoryId =
  | "package"
  | "shoe_spa"
  | "bag_spa"
  | "bag_repair"
  | "hat_care"
  | "brandname"
  | "addon"
  | "treatment"
  | "repair";

export type ServiceCategoryMeta = {
  id: ServiceCategoryId;
  label: string;
  shortLabel: string;
  itemType: ItemTypeKey | "all";
};

/** หมวดบริการที่เลือกได้เมื่อสร้างบริการใหม่ในร้าน */
export const SERVICE_CATEGORIES: readonly ServiceCategoryMeta[] = [
  { id: "package", label: "แพ็กเกจรองเท้า (S/M/L/XL)", shortLabel: "แพ็กเกจรองเท้า", itemType: "shoes" },
  { id: "shoe_spa", label: "ซัก / สปารองเท้า", shortLabel: "สปารองเท้า", itemType: "shoes" },
  { id: "bag_spa", label: "สปากระเป๋า", shortLabel: "สปากระเป๋า", itemType: "bag" },
  { id: "bag_repair", label: "ซ่อมกระเป๋า / ทำสี", shortLabel: "ซ่อมกระเป๋า", itemType: "bag" },
  { id: "hat_care", label: "ซัก / สปาหมวก", shortLabel: "หมวก", itemType: "hat" },
  { id: "brandname", label: "แบรนด์เนม & อื่นๆ", shortLabel: "แบรนด์เนม", itemType: "brandname" },
  { id: "addon", label: "บริการเสริม / อะไหล่", shortLabel: "บริการเสริม", itemType: "all" },
  { id: "treatment", label: "ทรีตเมนต์ / เคลือบกันน้ำ", shortLabel: "ทรีตเมนต์", itemType: "all" },
  { id: "repair", label: "ซ่อมแซมทั่วไป", shortLabel: "ซ่อมทั่วไป", itemType: "all" },
] as const;

export type ItemTypeConfig = {
  key: ItemTypeKey;
  label: string;
  shortLabel: string;
  prefix: string;
  brandLabel: string;
  modelLabel: string;
  modelPlaceholder: string;
  colorPlaceholder: string;
  sizeLabel: string;
  popularBrands: readonly string[];
  sizes: readonly string[];
  defaultBrand: string;
  defaultSize: string;
  serviceCategories: readonly string[];
};

export const ITEM_TYPES: readonly ItemTypeConfig[] = [
  {
    key: "shoes",
    label: "รองเท้า",
    shortLabel: "รองเท้า",
    prefix: "",
    brandLabel: "ยี่ห้อ / แบรนด์รองเท้า",
    modelLabel: "รุ่น (Model)",
    modelPlaceholder: "Air Force 1, Samba, 530 ฯลฯ",
    colorPlaceholder: "ขาวล้วน, ดำ-แดง, หนังกลับ ฯลฯ",
    sizeLabel: "ไซส์",
    popularBrands: ["Nike", "Adidas", "Jordan", "New Balance", "On Cloud", "Asics", "Converse", "Vans", "Gucci", "Hermès"],
    sizes: ["6", "7", "8", "9", "10", "11", "12", "อื่นๆ"],
    defaultBrand: "Nike",
    defaultSize: "8",
    serviceCategories: ["package", "shoe_spa", "treatment", "addon", "repair"],
  },
  {
    key: "bag",
    label: "กระเป๋า (สปา / ซ่อม)",
    shortLabel: "กระเป๋า",
    prefix: "[กระเป๋า]",
    brandLabel: "แบรนด์กระเป๋า",
    modelLabel: "รุ่น / ทรงกระเป๋า",
    modelPlaceholder: "Classic Flap, Neverfull, Birkin, Tote ฯลฯ",
    colorPlaceholder: "ดำ คาเวียร์, น้ำตาล โมโนแกรม ฯลฯ",
    sizeLabel: "ขนาดกระเป๋า",
    popularBrands: ["Chanel", "Hermès", "Louis Vuitton", "Dior", "Gucci", "Prada", "Celine", "Goyard", "Coach", "อื่นๆ"],
    sizes: ["Mini", "Small", "Medium", "Large", "XL", "อื่นๆ"],
    defaultBrand: "Chanel",
    defaultSize: "Medium",
    serviceCategories: ["bag_spa", "bag_repair", "brandname", "treatment", "addon", "repair"],
  },
  {
    key: "hat",
    label: "หมวก",
    shortLabel: "หมวก",
    prefix: "[หมวก]",
    brandLabel: "แบรนด์หมวก",
    modelLabel: "รุ่น / ทรงหมวก",
    modelPlaceholder: "Cap, Bucket Hat, Visor ฯลฯ",
    colorPlaceholder: "ดำ, ครีม, ยีนส์, ผ้าแคนวาส ฯลฯ",
    sizeLabel: "ขนาด",
    popularBrands: ["Celine", "Prada", "Gucci", "Dior", "New Era", "MLB", "Polo", "Nike", "อื่นๆ"],
    sizes: ["Free", "S/M", "L/XL", "อื่นๆ"],
    defaultBrand: "Celine",
    defaultSize: "Free",
    serviceCategories: ["hat_care", "brandname", "treatment", "addon"],
  },
  {
    key: "brandname",
    label: "แบรนด์เนม / อื่นๆ",
    shortLabel: "แบรนด์เนม",
    prefix: "[แบรนด์เนม]",
    brandLabel: "แบรนด์สินค้า",
    modelLabel: "ประเภท / รุ่นสินค้า",
    modelPlaceholder: "กระเป๋าสตางค์, เข็มขัด, แจ็กเก็ต, แอกเซสซอรี ฯลฯ",
    colorPlaceholder: "ดำ, เบจ, หนังลูกวัว ฯลฯ",
    sizeLabel: "ขนาด",
    popularBrands: ["Hermès", "Chanel", "Louis Vuitton", "Dior", "Gucci", "Prada", "Celine", "Loewe", "อื่นๆ"],
    sizes: ["Free", "เล็ก", "กลาง", "ใหญ่", "อื่นๆ"],
    defaultBrand: "Louis Vuitton",
    defaultSize: "Free",
    serviceCategories: ["brandname", "bag_spa", "bag_repair", "hat_care", "treatment", "addon", "repair"],
  },
] as const;

export function getItemTypeConfig(key: ItemTypeKey): ItemTypeConfig {
  return ITEM_TYPES.find((t) => t.key === key) ?? ITEM_TYPES[0];
}

export function categoryLabel(category: string): string {
  const found = SERVICE_CATEGORIES.find((c) => c.id === category);
  return found ? found.shortLabel : category;
}

/** แนบแท็กประเภทสิ่งของไว้ต้นชื่อรุ่นสำหรับกระเป๋า/หมวก/แบรนด์เนม โดยไม่กระทบข้อมูลรองเท้าเดิม */
export function encodeItemModel(itemType: ItemTypeKey, rawModel: string): string {
  const trimmed = rawModel.trim();
  const cfg = getItemTypeConfig(itemType);
  if (!cfg.prefix) return trimmed;
  if (trimmed.startsWith(cfg.prefix)) return trimmed;
  return trimmed ? `${cfg.prefix} ${trimmed}` : cfg.prefix;
}

/** แยกแท็กประเภทสิ่งของออกจากชื่อรุ่นเพื่อแสดง badge บนการ์ดงาน */
export function parseItemModel(rawModel: string | null | undefined): {
  itemType: ItemTypeKey;
  typeLabel: string;
  cleanModel: string;
} {
  const text = (rawModel ?? "").trim();
  for (const cfg of ITEM_TYPES) {
    if (cfg.prefix && text.startsWith(cfg.prefix)) {
      return {
        itemType: cfg.key,
        typeLabel: cfg.shortLabel,
        cleanModel: text.slice(cfg.prefix.length).trim(),
      };
    }
  }
  return {
    itemType: "shoes",
    typeLabel: "รองเท้า",
    cleanModel: text,
  };
}

/** ชุดบริการแนะนำสำหรับกดสร้างไวในร้าน (สปากระเป๋า / ซ่อมกระเป๋า / หมวก / แบรนด์เนม) */
export const STARTER_LUXURY_SERVICES: readonly {
  name: string;
  category: ServiceCategoryId;
  basePrice: number;
  code: string;
}[] = [
  { name: "สปากระเป๋า Size S / Mini (ทำความสะอาด + บำรุงหนัง)", category: "bag_spa", basePrice: 1200, code: "bag_spa_s" },
  { name: "สปากระเป๋า Size M (ทำความสะอาด + ฆ่าเชื้อ + บำรุงหนัง)", category: "bag_spa", basePrice: 1800, code: "bag_spa_m" },
  { name: "สปากระเป๋า Size L / Oversize", category: "bag_spa", basePrice: 2500, code: "bag_spa_l" },
  { name: "เคลือบกันน้ำนาโนกระเป๋าแบรนด์เนม", category: "bag_spa", basePrice: 600, code: "bag_nano" },
  { name: "ซ่อมขอบยาแนว / เก็บสีมุมกระเป๋า", category: "bag_repair", basePrice: 1500, code: "bag_edge" },
  { name: "ทำสีกระเป๋าทั้งใบ (Re-color)", category: "bag_repair", basePrice: 3500, code: "bag_recolor" },
  { name: "ซ่อมซิป / อะไหล่ / สายกระเป๋า", category: "bag_repair", basePrice: 900, code: "bag_hardware" },
  { name: "สปาหมวก + ดัดทรง + ขจัดคราบเหงื่อ", category: "hat_care", basePrice: 350, code: "hat_spa" },
  { name: "สปาหมวกแบรนด์เนม + เคลือบกันน้ำ", category: "hat_care", basePrice: 550, code: "hat_luxury" },
  { name: "สปาเครื่องหนังขนาดเล็ก (กระเป๋าสตางค์ / เข็มขัด)", category: "brandname", basePrice: 800, code: "slg_spa" },
] as const;

/** ตัวเลือกด่วนสำหรับหน้ายอดขายรายวัน กรณีร้านยังไม่ได้สร้างบริการหมวดกระเป๋า/หมวกไว้ในฐานข้อมูล */
export const DAILY_QUICK_CARE_TEMPLATES: readonly {
  id: string;
  name: string;
  price: number;
  category: ServiceCategoryId;
}[] = [
  { id: "tpl-bag-spa-s", name: "สปากระเป๋า S", price: 1200, category: "bag_spa" },
  { id: "tpl-bag-spa-m", name: "สปากระเป๋า M", price: 1800, category: "bag_spa" },
  { id: "tpl-bag-spa-l", name: "สปากระเป๋า L", price: 2500, category: "bag_spa" },
  { id: "tpl-bag-edge", name: "ซ่อมขอบยาแนว / เก็บมุม", price: 1500, category: "bag_repair" },
  { id: "tpl-bag-recolor", name: "ทำสีกระเป๋า", price: 3500, category: "bag_repair" },
  { id: "tpl-hat-spa", name: "สปาหมวก + ดัดทรง", price: 350, category: "hat_care" },
  { id: "tpl-slg-spa", name: "สปาเครื่องหนัง / แบรนด์เนม", price: 800, category: "brandname" },
] as const;
