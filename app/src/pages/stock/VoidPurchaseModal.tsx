import { useState, type FormEvent } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { canManageStock } from '../../lib/types';
import { toPurchaseQty, type Item } from '../../lib/queries/items';
import { type PurchaseHistoryRow, useVoidPurchase } from '../../lib/queries/purchaseHistory';
import Modal from '../../components/ui/Modal';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

export default function VoidPurchaseModal({
  row,
  item,
  onClose,
}: {
  row: PurchaseHistoryRow;
  item: Item;
  onClose: () => void;
}) {
  const { auth } = useAuth();
  const toast = useToast();
  const isManager = canManageStock(auth?.role);
  const save = useVoidPurchase();

  const qty = toPurchaseQty(item, Number(row.quantity_delta || 0));
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!reason.trim()) { setError('กรุณาระบุเหตุผลที่ลบรายการนี้ (จำเป็นสำหรับตรวจสอบย้อนหลัง)'); return; }
    try {
      await save.mutateAsync({ original: row, item, reason: reason.trim(), canManageStock: isManager, performedBy: auth!.userId });
      toast.success(isManager ? 'ยกเลิกรายการซื้อเข้าแล้ว' : 'ส่งคำขอลบไปรออนุมัติแล้ว');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'ลบไม่สำเร็จ');
    }
  };

  return (
    <Modal title="ลบรายการซื้อเข้า" onClose={onClose}>
      <form onSubmit={submit}>
        <div className="sub-panel mb-3 text-sm">
          <div className="font-semibold">{item.name}</div>
          <div className="text-xs text-[var(--muted)] mt-1 num">
            จำนวน {qty.toLocaleString('th-TH')} {item.purchase_unit} · รวม{' '}
            {Number(row.total_cost || 0).toLocaleString('th-TH', { minimumFractionDigits: 2 })} ฿
          </div>
        </div>

        <StatusBanner kind="warn">
          {isManager
            ? 'ยอดคงเหลือและมูลค่าจะถูกหักออกทันที'
            : 'รายการนี้ต้องรอ Admin อนุมัติก่อน ยอดคงเหลือจะยังไม่ถูกหักออกจนกว่าจะอนุมัติ'}
        </StatusBanner>

        <label>
          เหตุผลที่ลบ (จำเป็น)
          <input value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
        </label>

        {error && <StatusBanner kind="err">{error}</StatusBanner>}

        <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 mt-4">
          <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={onClose}>ยกเลิก</button>
          <button type="submit" className="btn btn-danger w-full sm:w-auto" disabled={save.isPending}>
            {save.isPending ? 'กำลังลบ...' : 'ยืนยันลบรายการ'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
