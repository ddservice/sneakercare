import { useState, type FormEvent } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { useItemStock, useItems } from '../../lib/queries/items';
import { useSaveStockOut } from '../../lib/queries/stockTransactions';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';
import { useConfirm } from '../../components/ui/ConfirmDialog';

export default function StockOutForm() {
  const { auth } = useAuth();
  const toast = useToast();
  const confirm = useConfirm();
  const { data: items } = useItems();
  const { data: stock } = useItemStock();
  const save = useSaveStockOut();

  const [itemId, setItemId] = useState('');
  const [qty, setQty] = useState(1);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  const item = items?.find((i) => i.id === itemId) ?? null;
  const activeItems = (items ?? []).filter((i) => i.is_active);
  const stockRow = stock?.find((s) => s.item_id === itemId) ?? null;
  const isOver = Boolean(stockRow && qty > stockRow.current_qty);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!item) { setError('กรุณาเลือกสินค้า'); return; }
    if (qty <= 0) { setError('กรุณากรอกจำนวนให้ถูกต้อง'); return; }
    if (stockRow && qty > stockRow.current_qty) {
      const ok = await confirm({
        title: 'ยืนยันการเบิกเกินยอดคงเหลือ',
        message: `คงเหลือในคลังแค่ ${stockRow.current_qty} ${stockRow.base_unit} แต่กรอกเบิก ${qty} ${stockRow.base_unit} ต้องการบันทึกต่อหรือไม่?`,
        confirmLabel: 'บันทึกเบิกต่อ',
        danger: true,
      });
      if (!ok) return;
    }

    try {
      await save.mutateAsync({ item, qty, note, performedBy: auth!.userId });
      toast.success(`เบิกใช้ ${item.name} (${qty} ${item.base_unit}) เรียบร้อย`);
      setQty(1); setNote('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  return (
    <div className="card max-w-xl">
      <h2 className="mb-4">เบิกใช้งานวัสดุ</h2>
      <form onSubmit={submit}>
        <label>
          สินค้า
          <select value={itemId} onChange={(e) => setItemId(e.target.value)}>
            <option value="">- เลือกสินค้า -</option>
            {activeItems.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
          </select>
        </label>

        {stockRow && (
          <StatusBanner kind={isOver ? 'err' : 'info'}>
            <span className="num">
              คงเหลือปัจจุบัน: <strong>{stockRow.current_qty.toLocaleString('th-TH')} {stockRow.base_unit}</strong>
              {isOver && ' — จำนวนที่เบิกเกินยอดคงเหลือในคลัง'}
            </span>
          </StatusBanner>
        )}

        <label>
          จำนวน ({item ? item.base_unit : 'หน่วยฐาน'})
          <input type="number" inputMode="decimal" min={0.001} step={0.001} className="num" value={qty} onChange={(e) => setQty(+e.target.value)} />
        </label>

        <label>
          หมายเหตุ
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น ใช้หน้างาน / เติมขวดแบ่ง" />
        </label>

        {error && <StatusBanner kind="err">{error}</StatusBanner>}

        <button type="submit" className="btn btn-primary w-full sm:w-auto mt-1" disabled={save.isPending}>
          {save.isPending ? 'กำลังบันทึก...' : 'บันทึกเบิกใช้งาน'}
        </button>
      </form>
    </div>
  );
}
