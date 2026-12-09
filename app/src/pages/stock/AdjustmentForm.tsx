import { useState, type FormEvent } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { canManageStock } from '../../lib/types';
import { useItems } from '../../lib/queries/items';
import { useSaveAdjustment } from '../../lib/queries/stockTransactions';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

export default function AdjustmentForm() {
  const { auth } = useAuth();
  const toast = useToast();
  const { data: items } = useItems();
  const isManager = canManageStock(auth?.role);
  const save = useSaveAdjustment(isManager);

  const [itemId, setItemId] = useState('');
  const [direction, setDirection] = useState<'increase' | 'decrease'>('increase');
  const [qty, setQty] = useState(1);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);

  const activeItems = (items ?? []).filter((i) => i.is_active);
  const item = activeItems.find((i) => i.id === itemId);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!itemId) { setError('กรุณาเลือกสินค้า'); return; }
    if (qty <= 0) { setError('กรุณากรอกจำนวนให้ถูกต้อง'); return; }
    if (!reason.trim()) { setError('กรุณากรอกเหตุผล'); return; }

    try {
      await save.mutateAsync({ itemId, direction, qty, reason: reason.trim(), performedBy: auth!.userId });
      toast.success(
        isManager ? 'บันทึกการปรับปรุงสต๊อกเรียบร้อย' : 'ส่งคำขอปรับปรุงสต๊อกไปรออนุมัติแล้ว',
      );
      setQty(1); setReason('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  return (
    <div className="card max-w-xl">
      <h2 className="mb-3">ปรับปรุงสต๊อก (จากตรวจนับ)</h2>
      {!isManager && (
        <StatusBanner kind="info">
          รายการนี้จะถูกส่งไปรออนุมัติจาก Admin ก่อน ยอดคงเหลือจะยังไม่เปลี่ยนจนกว่าจะได้รับการอนุมัติ
        </StatusBanner>
      )}
      <form onSubmit={submit}>
        <label>
          สินค้า
          <select value={itemId} onChange={(e) => setItemId(e.target.value)}>
            <option value="">- เลือกสินค้า -</option>
            {activeItems.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label>
            ทิศทาง
            <select value={direction} onChange={(e) => setDirection(e.target.value as 'increase' | 'decrease')}>
              <option value="increase">ปรับเพิ่ม (พบของเกิน)</option>
              <option value="decrease">ปรับลด (พบของขาด/เสียหาย)</option>
            </select>
          </label>
          <label>
            จำนวน ({item ? item.base_unit : 'หน่วยฐาน'})
            <input type="number" inputMode="decimal" min={0.001} step={0.001} className="num" value={qty} onChange={(e) => setQty(+e.target.value)} />
          </label>
        </div>
        <label>
          เหตุผล (จำเป็น)
          <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="เช่น ตรวจนับสต๊อกปลายเดือน / ขวดแตก" />
        </label>
        {error && <StatusBanner kind="err">{error}</StatusBanner>}
        <button type="submit" className="btn btn-primary w-full sm:w-auto mt-1" disabled={save.isPending}>
          {save.isPending ? 'กำลังบันทึก...' : 'บันทึกการปรับปรุง'}
        </button>
      </form>
    </div>
  );
}
