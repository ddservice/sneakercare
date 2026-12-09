import { useState, type FormEvent } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { canManageStock } from '../../lib/types';
import { toPurchaseQty, type Item } from '../../lib/queries/items';
import type { Supplier } from '../../lib/queries/suppliers';
import { type PurchaseHistoryRow, useCorrectPurchase } from '../../lib/queries/purchaseHistory';
import { todayIso } from '../../lib/format';
import Modal from '../../components/ui/Modal';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

export default function CorrectPurchaseModal({
  row,
  item,
  suppliers,
  onClose,
}: {
  row: PurchaseHistoryRow;
  item: Item;
  suppliers: Supplier[];
  onClose: () => void;
}) {
  const { auth } = useAuth();
  const toast = useToast();
  const isManager = canManageStock(auth?.role);
  const save = useCorrectPurchase();

  const origQty = toPurchaseQty(item, Number(row.quantity_delta || 0));
  const [qty, setQty] = useState(origQty);
  const [total, setTotal] = useState(Number(row.total_cost || 0));
  const [supplierId, setSupplierId] = useState(row.supplier_id || '');
  const [date, setDate] = useState(row.transaction_date || todayIso());
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (qty <= 0) { setError('กรุณากรอกจำนวนให้ถูกต้อง'); return; }
    if (isNaN(total) || total < 0) { setError('กรุณากรอกยอดที่จ่ายให้ถูกต้อง'); return; }
    if (!reason.trim()) { setError('กรุณาระบุเหตุผลที่แก้ไข (จำเป็นสำหรับตรวจสอบย้อนหลัง)'); return; }
    try {
      await save.mutateAsync({
        original: row, item, newPurchaseQty: qty, newTotal: total,
        newSupplierId: supplierId || null, newDate: date, reason: reason.trim(),
        canManageStock: isManager, performedBy: auth!.userId,
      });
      toast.success('บันทึกการแก้ไขรายการซื้อเข้าเรียบร้อย');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'แก้ไขไม่สำเร็จ');
    }
  };

  return (
    <Modal title="แก้ไขรายการซื้อเข้า" onClose={onClose} maxWidth={480}>
      <form onSubmit={submit}>
        <div className="sub-panel mb-3.5 text-sm">
          <div className="font-semibold">{item.name}</div>
          <div className="text-xs text-[var(--muted)] mt-1 num">
            รายการเดิม: {origQty.toLocaleString('th-TH')} {item.purchase_unit} รวม{' '}
            {Number(row.total_cost || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })} ฿
          </div>
        </div>

        {!isManager && (
          <StatusBanner kind="info">
            ขั้นตอนยกเลิกจำนวนเดิมต้องรอ Admin อนุมัติก่อนจึงจะมีผลกับยอดคงเหลือ
          </StatusBanner>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label>
            จำนวนที่ถูกต้อง ({item.purchase_unit})
            <input type="number" inputMode="decimal" min={0.001} step={0.001} className="num" value={qty} onChange={(e) => setQty(+e.target.value)} />
          </label>
          <label>
            ยอดที่จ่ายจริง (บาท)
            <input type="number" inputMode="decimal" min={0} step={0.01} className="num" value={total} onChange={(e) => setTotal(+e.target.value)} />
          </label>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label>
            Supplier
            <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)}>
              <option value="">- ไม่ระบุ -</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </label>
          <label>
            วันที่ซื้อจริง
            <input type="date" max={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        <label>
          เหตุผลที่แก้ไข (จำเป็น)
          <input value={reason} onChange={(e) => setReason(e.target.value)} />
        </label>

        {error && <StatusBanner kind="err">{error}</StatusBanner>}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 mt-4">
          <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={onClose}>ยกเลิก</button>
          <button type="submit" className="btn btn-primary w-full sm:w-auto" disabled={save.isPending}>
            {save.isPending ? 'กำลังบันทึก...' : 'บันทึกการแก้ไข'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
