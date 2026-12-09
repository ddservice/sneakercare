import { describe, expect, it } from 'vitest';
import {
  inferServiceCategory,
  lineSubtotal,
  parseExtraItems,
  summarizeSalesByCategory,
} from './serviceCatalog';
import type { SaleRow } from './queries/sales';

const makeSale = (overrides: Partial<SaleRow>): SaleRow => ({
  date: '2026-12-09',
  extra_items: null,
  size_s: 0,
  size_m: 0,
  size_l: 0,
  size_xl: 0,
  total_revenue: 0,
  cash_amount: 0,
  transfer_amount: 0,
  recorded_by: 'Admin',
  discount: 0,
  grand_total: 0,
  payment_status: 'ชำระครบ',
  amount_paid: 0,
  ...overrides,
});

describe('serviceCatalog', () => {
  it('infers categories cleanly for legacy extra items without category field', () => {
    expect(inferServiceCategory('สปากระเป๋า Size M')).toBe('bag_spa');
    expect(inferServiceCategory('ทำสี / เก็บมุมกระเป๋า')).toBe('bag_repair');
    expect(inferServiceCategory('ซักหมวกแก๊ป')).toBe('hat');
    expect(inferServiceCategory('ฟอกพื้นเหลือง')).toBe('brandname');
  });

  it('parses both legacy {name, price} and new {name, price, qty, category} JSON', () => {
    const parsed = parseExtraItems(JSON.stringify([
      { name: 'สปากระเป๋า Size S', price: 1200 },
      { name: 'สปาหมวกแก๊ป', price: 350, qty: 2, category: 'hat' },
    ]));
    expect(parsed).toEqual([
      { name: 'สปากระเป๋า Size S', price: 1200, qty: 1, category: 'bag_spa' },
      { name: 'สปาหมวกแก๊ป', price: 350, qty: 2, category: 'hat' },
    ]);
    expect(lineSubtotal(parsed[1])).toBe(700);
  });

  it('returns empty array on null or invalid JSON', () => {
    expect(parseExtraItems(null)).toEqual([]);
    expect(parseExtraItems('not-json')).toEqual([]);
  });

  it('summarizes revenue and counts across shoes and all 4 luxury service categories', () => {
    const rows: SaleRow[] = [
      makeSale({
        size_s: 2,
        size_m: 1,
        total_revenue: 3300, // 800 shoes + 1800 bag_spa + 700 hat (2x350)
        extra_items: JSON.stringify([
          { name: 'สปากระเป๋า Size M', price: 1800, qty: 1, category: 'bag_spa' },
          { name: 'ซัก / สปาหมวกแก๊ป', price: 350, qty: 2, category: 'hat' },
        ]),
      }),
      makeSale({
        date: '2026-12-08',
        total_revenue: 2300, // 1500 bag_repair + 800 brandname
        extra_items: JSON.stringify([
          { name: 'ทำสี / เก็บมุมกระเป๋า', price: 1500, qty: 1, category: 'bag_repair' },
          { name: 'สปาเข็มขัด', price: 800, qty: 1, category: 'brandname' },
        ]),
      }),
    ];

    const s = summarizeSalesByCategory(rows);
    expect(s.shoes).toEqual({ count: 3, revenue: 800 });
    expect(s.bag_spa).toEqual({ count: 1, revenue: 1800 });
    expect(s.bag_repair).toEqual({ count: 1, revenue: 1500 });
    expect(s.hat).toEqual({ count: 2, revenue: 700 });
    expect(s.brandname).toEqual({ count: 1, revenue: 800 });
    expect(s.totalItems).toBe(8);
    expect(s.topServices[0].name).toBe('สปากระเป๋า Size M');
  });
});
