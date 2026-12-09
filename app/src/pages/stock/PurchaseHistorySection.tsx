import { useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { useItems } from '../../lib/queries/items';
import { useSuppliers } from '../../lib/queries/suppliers';
import { type PurchaseHistoryRow, reductionStatusFor, usePurchaseHistory } from '../../lib/queries/purchaseHistory';
import CorrectPurchaseModal from './CorrectPurchaseModal';
import VoidPurchaseModal from './VoidPurchaseModal';
import { SkeletonRows } from '../../components/Skeleton';
import { EmptyState } from '../../components/ui/Primitives';

function reductionBadge(row: PurchaseHistoryRow, reduction: ReturnType<typeof reductionStatusFor>, reductionRaw: string | undefined) {
  if (row.reference_type === 'correction') return <span className="badge badge-amber">แก้ไขจากรายการเดิม</span>;
  if (reduction === 'pending_approval') return <span className="badge badge-amber">รออนุมัติลบ/แก้ไข</span>;
  if (reduction === 'approved') return <span className="badge badge-red">ถูกลบ/แก้ไขแล้ว</span>;
  if (reductionRaw === 'rejected') return <span className="badge badge-red">คำขอถูกปฏิเสธ</span>;
  return null;
}

export default function PurchaseHistorySection() {
  const { auth } = useAuth();
  const { data, isLoading } = usePurchaseHistory();
  const { data: items } = useItems();
  const { data: suppliers } = useSuppliers();

  const [correctTarget, setCorrectTarget] = useState<PurchaseHistoryRow | null>(null);
  const [voidTarget, setVoidTarget] = useState<PurchaseHistoryRow | null>(null);

  const rows = data?.rows ?? [];
  const reductionsByTarget = data?.reductionsByTarget ?? new Map<string, string>();

  const itemFor = (id: string) => items?.find((i) => i.id === id);
  const supplierFor = (id: string | null) => (id ? suppliers?.find((s) => s.id === id) : undefined);

  return (
    <div className="card">
      <div className="card-head">
        <h2>ประวัติการซื้อเข้า</h2>
        {rows.length > 0 && <span className="text-xs text-[var(--muted)] num">{rows.length} รายการ</span>}
      </div>

      {isLoading ? (
        <SkeletonRows rows={5} />
      ) : !rows.length ? (
        <EmptyState title="ยังไม่มีประวัติการซื้อเข้า" />
      ) : (
        <>
          {/* Desktop Table (>= 768px) */}
          <div className="hidden md:block table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>วันที่</th>
                  <th>สินค้า</th>
                  <th style={{ textAlign: 'right' }}>จำนวน</th>
                  <th style={{ textAlign: 'right' }}>ต้นทุน/หน่วย</th>
                  <th style={{ textAlign: 'right' }}>รวม</th>
                  <th>Supplier</th>
                  <th>หมายเหตุ</th>
                  <th>บันทึกโดย</th>
                  <th style={{ textAlign: 'right' }}>จัดการ</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((d) => {
                  const item = itemFor(d.item_id);
                  const supplier = supplierFor(d.supplier_id);
                  const when = d.transaction_date
                    ? new Date(d.transaction_date + 'T00:00:00').toLocaleDateString('th-TH', { dateStyle: 'short' })
                    : new Date(d.created_at).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' });
                  const unitCost = Number(d.unit_cost_snapshot || 0);
                  const total = Number(d.total_cost || Number(d.quantity_delta || 0) * unitCost);
                  const reductionRaw = reductionsByTarget.get(d.id);
                  const reduction = reductionStatusFor(reductionsByTarget, d.id);
                  const struckThrough = reduction === 'approved';

                  return (
                    <tr key={d.id} className={struckThrough ? 'opacity-55 line-through' : undefined}>
                      <td className="text-xs whitespace-nowrap num">{when}</td>
                      <td>
                        <div className="font-semibold">{item ? item.name : '-'}</div>
                        <div className="mt-1">{reductionBadge(d, reduction, reductionRaw)}</div>
                      </td>
                      <td className="num" style={{ textAlign: 'right' }}>
                        {Number(d.quantity_delta || 0).toLocaleString('th-TH')} {item?.base_unit}
                      </td>
                      <td className="num" style={{ textAlign: 'right' }}>
                        {unitCost.toLocaleString('th-TH', { minimumFractionDigits: 2 })} ฿
                      </td>
                      <td className="num font-semibold" style={{ textAlign: 'right' }}>
                        {total.toLocaleString('th-TH', { minimumFractionDigits: 2 })} ฿
                      </td>
                      <td className="text-xs">{supplier ? supplier.name : '-'}</td>
                      <td className="text-xs text-[var(--muted)]">{d.reference_note || '-'}</td>
                      <td className="text-xs text-[var(--muted)]">
                        {d.performed_by === auth?.userId ? auth.displayName : d.performed_by || '-'}
                      </td>
                      <td>
                        {!reduction && item && (
                          <div className="flex items-center justify-end gap-1.5">
                            <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCorrectTarget(d)}>แก้ไข</button>
                            <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => setVoidTarget(d)}>ลบ</button>
                          </div>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* Mobile Cards (< 768px) */}
          <div className="md:hidden mobile-list">
            {rows.map((d) => {
              const item = itemFor(d.item_id);
              const supplier = supplierFor(d.supplier_id);
              const when = d.transaction_date
                ? new Date(d.transaction_date + 'T00:00:00').toLocaleDateString('th-TH', { dateStyle: 'short' })
                : new Date(d.created_at).toLocaleString('th-TH', { dateStyle: 'short', timeStyle: 'short' });
              const unitCost = Number(d.unit_cost_snapshot || 0);
              const total = Number(d.total_cost || Number(d.quantity_delta || 0) * unitCost);
              const reductionRaw = reductionsByTarget.get(d.id);
              const reduction = reductionStatusFor(reductionsByTarget, d.id);
              const struckThrough = reduction === 'approved';
              const badge = reductionBadge(d, reduction, reductionRaw);

              return (
                <div key={d.id} className={`mobile-row-card${struckThrough ? ' opacity-60' : ''}`}>
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className={`font-semibold text-[15px]${struckThrough ? ' line-through' : ''}`}>
                        {item ? item.name : '-'}
                      </div>
                      <div className="text-xs text-[var(--muted)] mt-0.5 num">
                        {when}{supplier ? ` · ${supplier.name}` : ''}
                      </div>
                    </div>
                    <div className="text-right shrink-0 num">
                      <div className="font-bold">{total.toLocaleString('th-TH', { minimumFractionDigits: 2 })} ฿</div>
                      <div className="text-xs text-[var(--muted)]">
                        +{Number(d.quantity_delta || 0).toLocaleString('th-TH')} {item?.base_unit}
                      </div>
                    </div>
                  </div>

                  {badge && <div className="mt-2">{badge}</div>}

                  <div className="flex items-center justify-between gap-2 text-xs text-[var(--muted)] mt-2 pt-2 border-t border-[var(--border)] num">
                    <span>{unitCost.toLocaleString('th-TH', { minimumFractionDigits: 2 })} ฿/{item?.base_unit || 'หน่วย'}</span>
                    <span className="truncate">{d.reference_note || (d.performed_by === auth?.userId ? auth.displayName : '')}</span>
                  </div>

                  {!reduction && item && (
                    <div className="grid grid-cols-2 gap-2 mt-3">
                      <button type="button" className="btn btn-secondary btn-sm" onClick={() => setCorrectTarget(d)}>แก้ไข</button>
                      <button type="button" className="btn btn-danger-soft btn-sm" onClick={() => setVoidTarget(d)}>ลบรายการ</button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </>
      )}

      {correctTarget && itemFor(correctTarget.item_id) && (
        <CorrectPurchaseModal
          row={correctTarget}
          item={itemFor(correctTarget.item_id)!}
          suppliers={suppliers ?? []}
          onClose={() => setCorrectTarget(null)}
        />
      )}
      {voidTarget && itemFor(voidTarget.item_id) && (
        <VoidPurchaseModal row={voidTarget} item={itemFor(voidTarget.item_id)!} onClose={() => setVoidTarget(null)} />
      )}
    </div>
  );
}
