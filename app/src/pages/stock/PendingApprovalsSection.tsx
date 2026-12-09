import { useAuth } from '../../lib/AuthContext';
import { useItems } from '../../lib/queries/items';
import { useApproveAdjustment, usePendingAdjustments } from '../../lib/queries/pending';
import { SkeletonRows } from '../../components/Skeleton';
import { EmptyState } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

export default function PendingApprovalsSection() {
  const { auth } = useAuth();
  const toast = useToast();
  const { data: pending, isLoading } = usePendingAdjustments();
  const { data: items } = useItems();
  const approve = useApproveAdjustment();

  const handleAction = (txnId: string, ok: boolean) => {
    approve.mutate(
      { txnId, approve: ok },
      { onSuccess: () => toast.success(ok ? 'อนุมัติรายการปรับสต๊อกแล้ว' : 'ปฏิเสธคำขอแล้ว') },
    );
  };

  return (
    <div className="card">
      <div className="card-head">
        <h2>รายการรออนุมัติ</h2>
        {pending && pending.length > 0 && <span className="badge badge-amber num">{pending.length} รายการ</span>}
      </div>
      {isLoading ? (
        <SkeletonRows rows={4} />
      ) : !pending?.length ? (
        <EmptyState title="ไม่มีรายการรออนุมัติ" hint="คำขอปรับปรุงสต๊อกที่รอตรวจสอบจะแสดงที่นี่" />
      ) : (
        <>
          <div className="hidden md:block table-scroll">
            <table className="data-table">
              <thead>
                <tr>
                  <th>สินค้า</th>
                  <th>ประเภท</th>
                  <th style={{ textAlign: 'right' }}>จำนวน</th>
                  <th>เหตุผล</th>
                  <th>ส่งโดย</th>
                  <th style={{ textAlign: 'right' }}>ดำเนินการ</th>
                </tr>
              </thead>
              <tbody>
                {pending.map((r) => {
                  const item = items?.find((i) => i.id === r.item_id);
                  const isInc = r.txn_type === 'adjustment_increase';
                  return (
                    <tr key={r.id}>
                      <td className="font-semibold">{item ? item.name : '-'}</td>
                      <td>
                        <span className={`badge ${isInc ? 'badge-green' : 'badge-red'}`}>
                          {isInc ? 'ปรับเพิ่ม' : 'ปรับลด'}
                        </span>
                      </td>
                      <td className="num font-semibold" style={{ textAlign: 'right' }}>
                        {isInc ? '+' : '-'}{Math.abs(r.quantity_delta)} {item?.base_unit}
                      </td>
                      <td className="text-sm">{r.reason || '-'}</td>
                      <td className="text-xs text-[var(--muted)]">
                        {r.performed_by === auth?.userId ? auth.displayName : r.performed_by}
                      </td>
                      <td>
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            className="btn btn-primary btn-sm"
                            disabled={approve.isPending}
                            onClick={() => handleAction(r.id, true)}
                          >
                            อนุมัติ
                          </button>
                          <button
                            type="button"
                            className="btn btn-danger-soft btn-sm"
                            disabled={approve.isPending}
                            onClick={() => handleAction(r.id, false)}
                          >
                            ปฏิเสธ
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="md:hidden mobile-list">
            {pending.map((r) => {
              const item = items?.find((i) => i.id === r.item_id);
              const isInc = r.txn_type === 'adjustment_increase';
              return (
                <div key={r.id} className="mobile-row-card">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-semibold">{item ? item.name : '-'}</div>
                      <div className="text-xs text-[var(--muted)] mt-0.5">
                        ส่งโดย {r.performed_by === auth?.userId ? auth.displayName : r.performed_by}
                      </div>
                    </div>
                    <span className={`badge num ${isInc ? 'badge-green' : 'badge-red'}`}>
                      {isInc ? '+' : '-'}{Math.abs(r.quantity_delta)} {item?.base_unit}
                    </span>
                  </div>
                  {r.reason && <p className="text-sm mt-2 mb-0">{r.reason}</p>}
                  <div className="grid grid-cols-2 gap-2 mt-3 pt-2.5 border-t border-[var(--border)]">
                    <button
                      type="button"
                      className="btn btn-danger-soft btn-sm"
                      disabled={approve.isPending}
                      onClick={() => handleAction(r.id, false)}
                    >
                      ปฏิเสธ
                    </button>
                    <button
                      type="button"
                      className="btn btn-primary btn-sm"
                      disabled={approve.isPending}
                      onClick={() => handleAction(r.id, true)}
                    >
                      อนุมัติ
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
}
