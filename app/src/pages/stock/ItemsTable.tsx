import { useMemo } from 'react';
import type { Item } from '../../lib/queries/items';
import { useToggleItemActive } from '../../lib/queries/items';
import { EmptyState } from '../../components/ui/Primitives';

export default function ItemsTable({
  items,
  onEdit,
  onDelete,
}: {
  items: Item[];
  onEdit: (item: Item) => void;
  onDelete: (item: Item) => void;
}) {
  const toggleActive = useToggleItemActive();

  const grouped = useMemo(() => {
    const map = new Map<string, Item[]>();
    items.forEach((i) => {
      const key = i.category || 'ไม่ระบุหมวดหมู่';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(i);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], 'th'));
  }, [items]);

  if (!items.length) {
    return <EmptyState title="ยังไม่มีสินค้าในแคตตาล็อก" hint='กด "เพิ่มสินค้าใหม่" ด้านบนเพื่อเริ่มต้น' />;
  }

  return (
    <>
      {/* Desktop Table (>= 768px) */}
      <div className="hidden md:block table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>ชื่อสินค้า</th>
              <th>ประเภท</th>
              <th>หมวดหมู่</th>
              <th>หน่วยฐาน</th>
              <th>หน่วยซื้อ</th>
              <th>สถานะ</th>
              <th style={{ textAlign: 'right' }}>จัดการ</th>
            </tr>
          </thead>
          <tbody>
            {items.map((i) => (
              <tr key={i.id}>
                <td className="font-semibold">{i.name}</td>
                <td>
                  <span className={'badge ' + (i.item_type === 'consumable' ? 'badge-amber' : 'badge-blue')}>
                    {i.item_type === 'consumable' ? 'สิ้นเปลือง' : 'คงคลัง'}
                  </span>
                </td>
                <td>{i.category}</td>
                <td>{i.base_unit}</td>
                <td className="num">{i.purchase_unit} (={i.purchase_unit_qty} {i.base_unit})</td>
                <td>
                  <span className={'badge ' + (i.is_active ? 'badge-green' : 'badge-red')}>
                    {i.is_active ? 'ใช้งานอยู่' : 'ปิดใช้งาน'}
                  </span>
                </td>
                <td>
                  <div className="flex items-center justify-end gap-1.5">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onEdit(i)}>แก้ไข</button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => toggleActive.mutate({ id: i.id, nextActive: !i.is_active })}
                    >
                      {i.is_active ? 'ปิดใช้งาน' : 'เปิดใช้งาน'}
                    </button>
                    <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => onDelete(i)}>ลบ</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile Grouped Cards (< 768px) */}
      <div className="md:hidden flex flex-col gap-4">
        {grouped.map(([category, catItems]) => (
          <div key={category}>
            <div className="flex items-center justify-between px-1 mb-2">
              <span className="text-xs font-bold text-[var(--muted)]">{category}</span>
              <span className="text-xs text-[var(--muted)] num">{catItems.length} รายการ</span>
            </div>
            <div className="mobile-list">
              {catItems.map((i) => (
                <div key={i.id} className="mobile-row-card">
                  <div className="font-semibold text-[15px]">{i.name}</div>
                  <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                    <span className={'badge ' + (i.item_type === 'consumable' ? 'badge-amber' : 'badge-blue')}>
                      {i.item_type === 'consumable' ? 'สิ้นเปลือง' : 'คงคลัง'}
                    </span>
                    <span className={'badge ' + (i.is_active ? 'badge-green' : 'badge-red')}>
                      {i.is_active ? 'ใช้งานอยู่' : 'ปิดใช้งาน'}
                    </span>
                  </div>
                  <div className="text-xs text-[var(--muted)] mt-2 num">
                    หน่วยฐาน: {i.base_unit} · ซื้อเป็น {i.purchase_unit} (={i.purchase_unit_qty} {i.base_unit})
                  </div>
                  <div className="grid grid-cols-3 gap-1.5 mt-3 pt-2.5 border-t border-[var(--border)]">
                    <button type="button" className="btn btn-secondary btn-sm" onClick={() => onEdit(i)}>แก้ไข</button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      onClick={() => toggleActive.mutate({ id: i.id, nextActive: !i.is_active })}
                    >
                      {i.is_active ? 'ปิดใช้' : 'เปิดใช้'}
                    </button>
                    <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => onDelete(i)}>ลบ</button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}
