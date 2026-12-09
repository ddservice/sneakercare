import { useState } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { useSavePayment } from '../../lib/queries/sales';
import { fc, todayIso } from '../../lib/format';
import Modal from '../../components/ui/Modal';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

export default function CollectPaymentModal({
  saleDate,
  outstanding,
  alreadyReceived,
  onClose,
}: {
  saleDate: string;
  outstanding: number;
  alreadyReceived: number;
  onClose: () => void;
}) {
  const { auth } = useAuth();
  const toast = useToast();
  const save = useSavePayment();
  const [receivedDate, setReceivedDate] = useState(todayIso());
  const [amount, setAmount] = useState(outstanding);
  const [method, setMethod] = useState('เงินสด');
  const [error, setError] = useState('');

  const submit = async () => {
    if (!receivedDate) { setError('กรุณาระบุวันที่รับ'); return; }
    if (amount <= 0) { setError('กรุณาระบุจำนวนเงิน'); return; }
    try {
      await save.mutateAsync({
        saleDate, receivedDate, amount, payMethod: method,
        recordedBy: auth?.displayName || auth?.username || 'Staff',
      });
      toast.success(`บันทึกการรับชำระ ${fc(amount)} ฿ เรียบร้อย`);
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  return (
    <Modal title="รับชำระเงินเพิ่ม" onClose={onClose}>
      <div className="sub-panel mb-4 text-sm">
        <div className="flex justify-between">
          <span className="text-[var(--muted)]">งานวันที่</span>
          <span className="font-semibold num">{saleDate}</span>
        </div>
        <div className="flex justify-between mt-1">
          <span className="text-[var(--muted)]">ยอดค้างชำระ</span>
          <span className="font-bold num text-[var(--red)]">{fc(outstanding)} ฿</span>
        </div>
        {alreadyReceived > 0 && (
          <div className="flex justify-between mt-1">
            <span className="text-[var(--muted)]">รับเพิ่มไปแล้ว</span>
            <span className="num">{fc(alreadyReceived)} ฿</span>
          </div>
        )}
      </div>

      <label>
        วันที่รับเงิน
        <input type="date" value={receivedDate} onChange={(e) => setReceivedDate(e.target.value)} />
      </label>
      <label>
        จำนวนที่รับ (บาท)
        <input type="number" inputMode="decimal" min={0.01} step={0.01} className="num" value={amount} onChange={(e) => setAmount(+e.target.value)} />
      </label>
      <label>
        ช่องทาง
        <select value={method} onChange={(e) => setMethod(e.target.value)}>
          <option value="เงินสด">เงินสด</option>
          <option value="โอน">โอนเงิน</option>
          <option value="อื่นๆ">อื่นๆ</option>
        </select>
      </label>

      {error && <StatusBanner kind="err">{error}</StatusBanner>}

      <div className="flex flex-col-reverse sm:flex-row sm:justify-end gap-2 mt-4">
        <button type="button" className="btn btn-secondary w-full sm:w-auto" onClick={onClose}>ยกเลิก</button>
        <button type="button" className="btn btn-primary w-full sm:w-auto" onClick={submit} disabled={save.isPending}>
          {save.isPending ? 'กำลังบันทึก...' : 'บันทึกการรับเงิน'}
        </button>
      </div>
    </Modal>
  );
}
