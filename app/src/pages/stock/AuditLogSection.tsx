import { useAuth } from '../../lib/AuthContext';
import { useStockAuditLog } from '../../lib/queries/auditLog';
import { useItems } from '../../lib/queries/items';
import { SkeletonRows } from '../../components/Skeleton';
import { EmptyState } from '../../components/ui/Primitives';

const TYPE_LABEL: Record<string, string> = {
  stock_in: 'รับของเข้า',
  stock_out: 'เบิกใช้งาน',
  adjustment_increase: 'ปรับเพิ่ม',
  adjustment_decrease: 'ปรับลด',
  waste: 'ของเสีย',
};

export default function AuditLogSection() {
  const { auth } = useAuth();
  const { data: rows, isLoading } = useStockAuditLog();
  const { data: items } = useItems();

  return (
    <div className="card">
      <div className="mb-4">
        <h2>ประวัติดิบทุกการเปลี่ยนแปลง (Audit Log)</h2>
        <p className="helper-text mt-1">
          แสดงรายการบันทึกตอน insert เท่านั้น — หากต้องการดูสถานะล่าสุดหลังอนุมัติ/ปฏิเสธ ให้ดูที่แท็บ "ประวัติซื้อเข้า"
        </p>
      </div>

      {isLoading ? (
        <SkeletonRows rows={5} />
      ) : !rows?.length ? (
        <EmptyState title="ยังไม่มีประวัติการเคลื่อนไหว" />
      ) : (
        <>
          <div className="hidden md:block table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>เวลา</th>
                  <th>ประเภท</th>
                  <th>สินค้า</th>
                  <th style={{ textAlign: 'right' }}>จำนวน</th>
                  <th>หมายเหตุ</th>
                  <th>โดย</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => {
                  const d = row.after_data || {};
                  const item = items?.find((i) => i.id === d.item_id);
                  const when = row.performed_at
                    ? new Date(row.performed_at).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })
                    : '';
                  const delta = Number(d.quantity_delta ?? 0);
                  return (
                    <tr key={row.id}>
                      <td className="text-xs whitespace-nowrap num text-[var(--muted)]">{when}</td>
                      <td>
                        <span className={`badge ${delta >= 0 ? 'badge-green' : 'badge-amber'}`}>
                          {(d.txn_type && TYPE_LABEL[d.txn_type]) || d.txn_type || '-'}
                        </span>
                      </td>
                      <td className="font-medium">{item ? item.name : '-'}</td>
                      <td className="num font-semibold" style={{ textAlign: 'right', color: delta >= 0 ? 'var(--green)' : 'var(--red)' }}>
                        {delta > 0 ? `+${delta}` : delta}
                      </td>
                      <td className="text-xs text-[var(--muted)]">{d.reason || d.reference_note || '-'}</td>
                      <td className="text-xs text-[var(--muted)]">
                        {row.performed_by === auth?.userId ? auth.displayName : row.performed_by || '-'}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="md:hidden mobile-list">
            {rows.map((row) => {
              const d = row.after_data || {};
              const item = items?.find((i) => i.id === d.item_id);
              const when = row.performed_at
                ? new Date(row.performed_at).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' })
                : '';
              const delta = Number(d.quantity_delta ?? 0);
              return (
                <div key={row.id} className="mobile-row-card">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="font-semibold text-sm truncate">{item ? item.name : '-'}</div>
                      <div className="flex items-center gap-1.5 mt-1">
                        <span className={`badge ${delta >= 0 ? 'badge-green' : 'badge-amber'}`}>
                          {(d.txn_type && TYPE_LABEL[d.txn_type]) || d.txn_type || '-'}
                        </span>
                        <span className="text-xs text-[var(--muted)] num">{when}</span>
                      </div>
                    </div>
                    <span className="font-bold num shrink-0" style={{ color: delta >= 0 ? 'var(--green)' : 'var(--red)' }}>
                      {delta > 0 ? `+${delta}` : delta}
                    </span>
                  </div>
                  {(d.reason || d.reference_note) && (
                    <div className="text-xs text-[var(--muted)] mt-2 pt-2 border-t border-[var(--border)]">
                      {d.reason || d.reference_note}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
