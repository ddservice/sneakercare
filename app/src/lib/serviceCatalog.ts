import type { SaleRow } from './queries/sales';

export type ServiceCategory = 'bag_spa' | 'bag_repair' | 'hat' | 'brandname';

export interface ServiceCategoryMeta {
  key: ServiceCategory;
  label: string;
  shortLabel: string;
  badgeClass: string;
  chartColor: string;
}

export const SERVICE_CATEGORIES: readonly ServiceCategoryMeta[] = [
  { key: 'bag_spa', label: 'สปากระเป๋า', shortLabel: 'สปากระเป๋า', badgeClass: 'badge-green', chartColor: 'var(--chart-2)' },
  { key: 'bag_repair', label: 'ซ่อมกระเป๋า', shortLabel: 'ซ่อมกระเป๋า', badgeClass: 'badge-amber', chartColor: 'var(--chart-3)' },
  { key: 'hat', label: 'หมวก', shortLabel: 'หมวก', badgeClass: 'badge-blue', chartColor: 'var(--chart-5)' },
  { key: 'brandname', label: 'แบรนด์เนม & อื่นๆ', shortLabel: 'แบรนด์เนม/อื่นๆ', badgeClass: 'badge-gray', chartColor: 'var(--chart-4)' },
] as const;

export const SERVICE_CATEGORY_MAP: Record<ServiceCategory, ServiceCategoryMeta> = {
  bag_spa: SERVICE_CATEGORIES[0],
  bag_repair: SERVICE_CATEGORIES[1],
  hat: SERVICE_CATEGORIES[2],
  brandname: SERVICE_CATEGORIES[3],
};

export interface ServicePreset {
  id: string;
  category: ServiceCategory;
  name: string;
  price: number;
}

export interface SaleExtraLine {
  name: string;
  price: number;
  qty?: number;
  category?: ServiceCategory;
}

/** รายการบริการมาตรฐานเริ่มต้น — Admin/Co-Admin ปรับแก้/เพิ่ม/ลบเองได้ในหน้าตั้งค่า (เก็บลง sc_settings) */
export const DEFAULT_SERVICE_CATALOG: ServicePreset[] = [
  // สปากระเป๋า
  { id: 'bag_spa_s', category: 'bag_spa', name: 'สปากระเป๋า Size S', price: 1200 },
  { id: 'bag_spa_m', category: 'bag_spa', name: 'สปากระเป๋า Size M', price: 1800 },
  { id: 'bag_spa_l', category: 'bag_spa', name: 'สปากระเป๋า Size L', price: 2500 },
  { id: 'bag_waterproof', category: 'bag_spa', name: 'เคลือบกันน้ำ / กันคราบกระเป๋า', price: 600 },
  { id: 'bag_lining', category: 'bag_spa', name: 'ทำความสะอาดซับในกระเป๋า', price: 500 },
  // ซ่อมกระเป๋า
  { id: 'bag_recolor_corner', category: 'bag_repair', name: 'ทำสี / เก็บมุมกระเป๋า', price: 1500 },
  { id: 'bag_edge_paint', category: 'bag_repair', name: 'ยาแนวขอบกระเป๋า', price: 900 },
  { id: 'bag_hardware', category: 'bag_repair', name: 'ซ่อมสาย / เปลี่ยนซิป / อะไหล่', price: 1200 },
  { id: 'bag_recolor_full', category: 'bag_repair', name: 'ทำสีกระเป๋าทั้งใบ', price: 3500 },
  // หมวก
  { id: 'hat_spa', category: 'hat', name: 'ซัก / สปาหมวกแก๊ป', price: 350 },
  { id: 'hat_shape', category: 'hat', name: 'สปา + อบทรงหมวกแบรนด์เนม', price: 550 },
  { id: 'hat_waterproof', category: 'hat', name: 'เคลือบกันน้ำหมวก', price: 250 },
  // แบรนด์เนม & อื่นๆ
  { id: 'bn_wallet_belt', category: 'brandname', name: 'สปาเข็มขัด / กระเป๋าสตางค์', price: 800 },
  { id: 'bn_unyellow', category: 'brandname', name: 'ฟอกพื้นเหลืองรองเท้า', price: 300 },
  { id: 'bn_sole_glue', category: 'brandname', name: 'ซ่อมพื้น / ติดกาวรองเท้า', price: 400 },
  { id: 'bn_shoe_waterproof', category: 'brandname', name: 'เคลือบกันน้ำรองเท้า', price: 250 },
];

export function isServiceCategory(val: unknown): val is ServiceCategory {
  return val === 'bag_spa' || val === 'bag_repair' || val === 'hat' || val === 'brandname';
}

/** เดาหมวดหมู่อัตโนมัติสำหรับข้อมูลเก่าใน sc_sales.extra_items ที่ยังไม่ได้บันทึก field category */
export function inferServiceCategory(name: string): ServiceCategory {
  const s = name.toLowerCase();
  if (s.includes('หมวก') || s.includes('hat') || s.includes('cap')) return 'hat';
  if (
    s.includes('ซ่อมกระเป๋า') ||
    s.includes('ยาแนว') ||
    s.includes('เก็บมุม') ||
    s.includes('เปลี่ยนซิป') ||
    s.includes('อะไหล่') ||
    (s.includes('กระเป๋า') && (s.includes('ซ่อม') || s.includes('ทำสี') || s.includes('สาย')))
  ) {
    return 'bag_repair';
  }
  if (s.includes('กระเป๋า') || s.includes('ซับใน') || s.includes('bag')) return 'bag_spa';
  return 'brandname';
}

export function lineQty(line: SaleExtraLine): number {
  const q = Number(line.qty);
  return Number.isFinite(q) && q > 0 ? q : 1;
}

export function lineSubtotal(line: SaleExtraLine): number {
  return Math.max(Number(line.price) || 0, 0) * lineQty(line);
}

/** อ่าน sc_sales.extra_items อย่างปลอดภัย รองรับทั้ง format ใหม่ (มี qty/category) และ format เก่า ({ name, price }) */
export function parseExtraItems(raw: string | null | undefined): SaleExtraLine[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is Record<string, unknown> => Boolean(x && typeof x === 'object' && typeof (x as Record<string, unknown>).name === 'string'))
      .map((x) => {
        const name = String(x.name).trim();
        const price = Math.max(Number(x.price) || 0, 0);
        const qty = Number(x.qty) > 0 ? Number(x.qty) : 1;
        const category = isServiceCategory(x.category) ? x.category : inferServiceCategory(name);
        return { name, price, qty, category };
      })
      .filter((x) => x.name.length > 0);
  } catch {
    return [];
  }
}

export interface CategoryRevenueSummary {
  shoes: { count: number; revenue: number };
  bag_spa: { count: number; revenue: number };
  bag_repair: { count: number; revenue: number };
  hat: { count: number; revenue: number };
  brandname: { count: number; revenue: number };
  totalItems: number;
  topServices: { name: string; category: ServiceCategory; count: number; revenue: number }[];
}

/** สรุปรายได้และจำนวนชิ้นงานแยกตามหมวดบริการจาก sc_sales */
export function summarizeSalesByCategory(rows: SaleRow[]): CategoryRevenueSummary {
  const summary: CategoryRevenueSummary = {
    shoes: { count: 0, revenue: 0 },
    bag_spa: { count: 0, revenue: 0 },
    bag_repair: { count: 0, revenue: 0 },
    hat: { count: 0, revenue: 0 },
    brandname: { count: 0, revenue: 0 },
    totalItems: 0,
    topServices: [],
  };
  const serviceMap = new Map<string, { name: string; category: ServiceCategory; count: number; revenue: number }>();

  for (const r of rows) {
    const shoePairs = (r.size_s || 0) + (r.size_m || 0) + (r.size_l || 0) + (r.size_xl || 0);
    const extras = parseExtraItems(r.extra_items);
    let extraRev = 0;

    for (const line of extras) {
      const cat = line.category ?? inferServiceCategory(line.name);
      const q = lineQty(line);
      const sub = lineSubtotal(line);
      extraRev += sub;
      summary[cat].count += q;
      summary[cat].revenue += sub;
      summary.totalItems += q;

      const key = `${cat}:${line.name}`;
      const prev = serviceMap.get(key) ?? { name: line.name, category: cat, count: 0, revenue: 0 };
      prev.count += q;
      prev.revenue += sub;
      serviceMap.set(key, prev);
    }

    const shoeRev = Math.max((r.total_revenue || 0) - extraRev, 0);
    summary.shoes.count += shoePairs;
    summary.shoes.revenue += shoeRev;
    summary.totalItems += shoePairs;
  }

  summary.topServices = [...serviceMap.values()]
    .sort((a, b) => b.revenue - a.revenue || b.count - a.count)
    .slice(0, 8);

  return summary;
}
