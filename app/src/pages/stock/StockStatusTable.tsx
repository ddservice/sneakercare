import { useMemo, useState } from 'react';
import { canManageStock } from '../../lib/types';
import { useAuth } from '../../lib/AuthContext';
import { useUiVisible } from '../../lib/queries/uiPermissions';
import { type ItemStock, useSetAlertMuted, useUpdateMinStock } from '../../lib/queries/items';
import { IconSearch } from '../../components/Icons';
import { EmptyState, StatusBanner } from '../../components/ui/Primitives';

function statusBadge(s: ItemStock) {
  if (s.alert_muted && s.current_qty <= s.min_stock_level) return <span className="badge badge-gray">ปิดแจ้งเตือน</span>;
  if (s.current_qty === 0) return <span className="badge badge-red">สินค้าหมด</span>;
  if (s.current_qty <= s.min_stock_level) return <span className="badge badge-amber">ใกล้หมดสต๊อก</span>;
  return <span className="badge badge-green">ปกติ</span>;
}

function MinStockInput({ s, canSeeCost, onSave }: { s: ItemStock; canSeeCost: boolean; onSave: (val: number) => void }) {
  if (!canSeeCost) return <span className="num text-xs text-[var(--muted)]">{s.min_stock_level}</span>;
  return (
    <input
      type="number"
      inputMode="numeric"
      aria-label={`จุดสั่งซื้อขั้นต่ำของ ${s.name}`}
      defaultValue={s.min_stock_level}
      className="num text-center"
      style={{ width: 72, minHeight: 36, padding: '0.25rem 0.5rem' }}
      onBlur={(e) => {
        const val = Number(e.target.value);
        if (!isNaN(val) && val >= 0 && val !== s.min_stock_level) onSave(val);
      }}
    />
  );
}

function MuteAlertButton({ s, canSeeCost, onToggle }: { s: ItemStock; canSeeCost: boolean; onToggle: (nextMuted: boolean) => void }) {
  if (!canSeeCost) return null;
  return (
    <button
      type="button"
      className={`btn btn-sm ${s.alert_muted ? 'btn-soft' : 'btn-secondary'}`}
      onClick={() => onToggle(!s.alert_muted)}
      title={s.alert_muted ? 'เปิดแจ้งเตือนสต๊อกต่ำสำหรับสินค้านี้อีกครั้ง' : 'ปิดแจ้งเตือนสต๊อกต่ำสำหรับสินค้านี้'}
    >
      {s.alert_muted ? 'เปิดแจ้งเตือน' : 'ปิดแจ้งเตือน'}
    </button>
  );
}

export default function StockStatusTable({ stock }: { stock: ItemStock[] }) {
  const { auth } = useAuth();
  const canSee = useUiVisible();
  // ต้นทุนจริงถูกบังคับด้วย RLS ที่ฐานข้อมูลอยู่แล้ว (migration 0032) — เช็คคู่กันทั้ง role และ ui_permissions
  const canSeeCost = canManageStock(auth?.role) && canSee('inv_cost_col_head', true);
  const updateMin = useUpdateMinStock();
  const setAlertMuted = useSetAlertMuted();
  const [search, setSearch] = useState('');

  const lowStock = stock.filter((s) => s.current_qty <= s.min_stock_level && !s.alert_muted);
  const rows = stock.filter(
    (s) => !search || s.name.toLowerCase().includes(search.toLowerCase()) || s.category.toLowerCase().includes(search.toLowerCase()),
  );

  const grouped = useMemo(() => {
    const map = new Map<string, ItemStock[]>();
    rows.forEach((s) => {
      const key = s.category || 'ไม่ระบุหมวดหมู่';
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(s);
    });
    return [...map.entries()].sort((a, b) => a[0].localeCompare(b[0], 'th'));
  }, [rows]);

  return (
    <div>
      {lowStock.length > 0 && (
        <StatusBanner kind="warn">
          <span>
            วัสดุใกล้หมด/หมดสต๊อก ({lowStock.length} รายการ):{' '}
            <strong>{lowStock.map((s) => `${s.name} (${s.current_qty} ${s.base_unit})`).join(', ')}</strong>
          </span>
        </StatusBanner>
      )}

      <div className="search-field mb-4">
        <IconSearch />
        <input
          placeholder="ค้นหาชื่อสินค้า / หมวดหมู่..."
          value={search}
          onChange={(e) => setSearch(e.target.value)}
        />
      </div>

      {!rows.length ? (
        <EmptyState title="ไม่พบรายการสินค้า" hint={search ? 'ลองเปลี่ยนคำค้นหา' : 'ยังไม่มีสินค้าในคลัง'} />
      ) : (
        <>
          {/* Desktop Table (>= 768px) */}
          <div className="hidden md:block table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>ชื่อสินค้า</th>
                  <th>ประเภท</th>
                  <th>หมวดหมู่</th>
                  <th style={{ textAlign: 'right' }}>คงเหลือ</th>
                  {canSeeCost && <th style={{ textAlign: 'right' }}>ต้นทุนเฉลี่ย</th>}
                  <th>ขั้นต่ำ</th>
                  <th>สถานะ</th>
                  {canSeeCost && <th>แจ้งเตือน</th>}
                </tr>
              </thead>
              <tbody>
                {rows.map((s) => (
                  <tr key={s.item_id}>
                    <td className="font-semibold">{s.name}</td>
                    <td>
                      <span className={'badge ' + (s.item_type === 'consumable' ? 'badge-amber' : 'badge-blue')}>
                        {s.item_type === 'consumable' ? 'สิ้นเปลือง' : 'คงคลัง'}
                      </span>
                    </td>
                    <td><span className="badge badge-gray">{s.category}</span></td>
                    <td className="num font-bold" style={{ textAlign: 'right' }}>
                      {s.current_qty.toLocaleString('th-TH')} {s.base_unit}
                    </td>
                    {canSeeCost && (
                      <td className="num" style={{ textAlign: 'right' }}>
                        {s.avg_unit_cost.toLocaleString('th-TH', { minimumFractionDigits: 2 })} ฿
                      </td>
                    )}
                    <td>
                      <MinStockInput s={s} canSeeCost={canSeeCost} onSave={(val) => updateMin.mutate({ itemId: s.item_id, newMin: val })} />
                    </td>
                    <td>{statusBadge(s)}</td>
                    {canSeeCost && (
                      <td>
                        <MuteAlertButton s={s} canSeeCost={canSeeCost} onToggle={(muted) => setAlertMuted.mutate({ itemId: s.item_id, muted })} />
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Mobile Grouped Cards (< 768px) */}
          <div className="md:hidden flex flex-col gap-4">
            {grouped.map(([category, items]) => (
              <div key={category}>
                <div className="flex items-center justify-between px-1 mb-2">
                  <span className="text-xs font-bold text-[var(--muted)]">{category}</span>
                  <span className="text-xs text-[var(--muted)] num">{items.length} รายการ</span>
                </div>
                <div className="mobile-list">
                  {items.map((s) => (
                    <div key={s.item_id} className="mobile-row-card">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="font-semibold text-[15px] leading-snug">{s.name}</div>
                          <div className="flex items-center gap-1.5 flex-wrap mt-1.5">
                            <span className={'badge ' + (s.item_type === 'consumable' ? 'badge-amber' : 'badge-blue')}>
                              {s.item_type === 'consumable' ? 'สิ้นเปลือง' : 'คงคลัง'}
                            </span>
                            {statusBadge(s)}
                          </div>
                        </div>
                        <div className="text-right shrink-0 num">
                          <div className="text-base font-bold">{s.current_qty.toLocaleString('th-TH')} {s.base_unit}</div>
                          {canSeeCost && (
                            <div className="text-xs text-[var(--muted)]">
                              {s.avg_unit_cost.toLocaleString('th-TH', { minimumFractionDigits: 2 })} ฿/{s.base_unit}
                            </div>
                          )}
                        </div>
                      </div>

                      {canSeeCost && (
                        <div className="flex items-center justify-between gap-2 flex-wrap pt-2.5 mt-2.5 border-t border-[var(--border)]">
                          <div className="flex items-center gap-2 text-xs text-[var(--muted)]">
                            <span>ขั้นต่ำ</span>
                            <MinStockInput s={s} canSeeCost={canSeeCost} onSave={(val) => updateMin.mutate({ itemId: s.item_id, newMin: val })} />
                          </div>
                          <MuteAlertButton s={s} canSeeCost={canSeeCost} onToggle={(muted) => setAlertMuted.mutate({ itemId: s.item_id, muted })} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}
