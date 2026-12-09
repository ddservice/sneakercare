import { useItemStock } from '../../lib/queries/items';
import { SkeletonRows } from '../../components/Skeleton';
import { EmptyState, StatusBanner } from '../../components/ui/Primitives';

function urgencyOf(qty: number, minAlert: number) {
  const ratio = minAlert > 0 ? qty / minAlert : 99;
  if (qty === 0) return 0;
  if (ratio <= 1) return 1;
  if (ratio <= 2) return 2;
  return 3;
}

const BADGE: Record<number, { cls: string; rec: string }> = {
  0: { cls: 'badge-red', rec: 'สั่งซื้อด่วนที่สุด' },
  1: { cls: 'badge-amber', rec: 'ควรสั่งซื้อเพิ่ม' },
  2: { cls: 'badge-blue', rec: 'ติดตามสต๊อก' },
  3: { cls: 'badge-green', rec: '—' },
};
const LABEL: Record<number, string> = { 0: 'สินค้าหมด', 1: 'ใกล้หมด', 2: 'เฝ้าระวัง', 3: 'ปกติ' };

export default function MaterialAnalysisTable() {
  const { data: stock, isLoading } = useItemStock();

  if (isLoading) return <SkeletonRows rows={4} />;

  const rows = (stock ?? [])
    .map((s) => ({ ...s, urgency: s.alert_muted ? 3 : urgencyOf(s.current_qty, s.min_stock_level) }))
    .sort((a, b) => a.urgency - b.urgency);
  const needReorder = rows.filter((r) => r.urgency < 3).length;

  if (!rows.length) {
    return <EmptyState title="ไม่มีข้อมูลวัสดุ" hint="เพิ่มสินค้าในแท็บคลังสินค้าเพื่อดูการวิเคราะห์" />;
  }

  const renderBadge = (r: typeof rows[number]) =>
    r.alert_muted && urgencyOf(r.current_qty, r.min_stock_level) < 3 ? (
      <span className="badge badge-gray">ปิดแจ้งเตือน</span>
    ) : (
      <span className={'badge ' + BADGE[r.urgency].cls}>{LABEL[r.urgency]}</span>
    );

  return (
    <div>
      {needReorder > 0 && (
        <StatusBanner kind="warn">
          มีวัสดุที่ต้องติดตาม/สั่งซื้อเพิ่ม <strong>{needReorder} รายการ</strong>
        </StatusBanner>
      )}

      <div className="hidden md:block table-scroll">
        <table className="data-table">
          <thead>
            <tr>
              <th>ชื่อวัสดุ</th>
              <th>หมวดหมู่</th>
              <th style={{ textAlign: 'right' }}>คงเหลือ</th>
              <th style={{ textAlign: 'right' }}>จุดสั่งซื้อขั้นต่ำ</th>
              <th>สถานะ</th>
              <th>คำแนะนำ</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.item_id}>
                <td className="font-semibold">{r.name}</td>
                <td><span className="badge badge-gray">{r.category}</span></td>
                <td className="num font-semibold" style={{ textAlign: 'right' }}>{r.current_qty} {r.base_unit}</td>
                <td className="num text-[var(--muted)]" style={{ textAlign: 'right' }}>{r.min_stock_level} {r.base_unit}</td>
                <td>{renderBadge(r)}</td>
                <td className="text-xs text-[var(--muted)]">{r.alert_muted ? '—' : BADGE[r.urgency].rec}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="md:hidden mobile-list">
        {rows.map((r) => (
          <div key={r.item_id} className="mobile-row-card">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <div className="font-semibold text-sm">{r.name}</div>
                <div className="text-xs text-[var(--muted)] mt-0.5">{r.category}</div>
              </div>
              {renderBadge(r)}
            </div>
            <div className="flex items-center justify-between gap-2 text-xs mt-2 pt-2 border-t border-[var(--border)] num">
              <span>คงเหลือ <strong>{r.current_qty}</strong> / ขั้นต่ำ {r.min_stock_level} {r.base_unit}</span>
              <span className="text-[var(--muted)]">{r.alert_muted ? '—' : BADGE[r.urgency].rec}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
