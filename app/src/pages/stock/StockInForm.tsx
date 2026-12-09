import { useState, type FormEvent } from 'react';
import { useAuth } from '../../lib/AuthContext';
import { useItems } from '../../lib/queries/items';
import { useSuppliers } from '../../lib/queries/suppliers';
import { useSaveStockIn } from '../../lib/queries/stockTransactions';
import SupplierModal from './SupplierModal';
import { todayIso } from '../../lib/format';
import { IconPlus } from '../../components/Icons';
import { StatusBanner } from '../../components/ui/Primitives';
import { useToast } from '../../components/ui/ToastContext';

export default function StockInForm() {
  const { auth } = useAuth();
  const toast = useToast();
  const { data: items } = useItems();
  const { data: suppliers } = useSuppliers();
  const save = useSaveStockIn();

  const [itemId, setItemId] = useState('');
  const [qty, setQty] = useState(1);
  const [total, setTotal] = useState(0);
  const [supplierId, setSupplierId] = useState('');
  const [date, setDate] = useState(todayIso());
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [supplierModalOpen, setSupplierModalOpen] = useState(false);

  const item = items?.find((i) => i.id === itemId) ?? null;
  const activeItems = (items ?? []).filter((i) => i.is_active);
  const totalBaseQty = item ? qty * item.purchase_unit_qty : 0;
  const estUnitCost = totalBaseQty > 0 ? total / totalBaseQty : 0;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    if (!item) { setError('กรุณาเลือกสินค้า'); return; }
    if (qty <= 0) { setError('กรุณากรอกจำนวนให้ถูกต้อง'); return; }
    if (isNaN(total) || total < 0) { setError('กรุณากรอกยอดที่จ่ายให้ถูกต้อง'); return; }
    if (date > todayIso()) { setError('วันที่รับของเข้าเป็นวันที่ในอนาคตไม่ได้'); return; }

    try {
      await save.mutateAsync({
        item, purchaseQty: qty, totalCost: total, supplierId: supplierId || null,
        txnDate: date, note, performedBy: auth!.userId,
      });
      toast.success(`รับเข้า ${item.name} (+${totalBaseQty.toLocaleString('th-TH')} ${item.base_unit}) เรียบร้อย`);
      setQty(1); setTotal(0); setSupplierId(''); setNote(''); setDate(todayIso());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'บันทึกไม่สำเร็จ');
    }
  };

  return (
    <div className="card max-w-2xl">
      <h2 className="mb-4">รับของเข้าคลัง</h2>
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
            จำนวน ({item ? item.purchase_unit : 'หน่วยซื้อ'})
            <input type="number" inputMode="decimal" min={0.001} step={0.001} className="num" value={qty} onChange={(e) => setQty(+e.target.value)} />
          </label>
          <label>
            ยอดที่จ่ายจริงทั้งหมด (บาท)
            <input type="number" inputMode="decimal" min={0} step={0.01} className="num" value={total} onChange={(e) => setTotal(+e.target.value)} />
          </label>
        </div>

        {item && qty > 0 && (
          <div className="sub-panel mb-3.5 text-xs flex flex-wrap justify-between gap-2 num">
            <span className="text-[var(--muted)]">
              เข้าคลังสุทธิ: <strong className="text-[var(--text)]">{totalBaseQty.toLocaleString('th-TH')} {item.base_unit}</strong>
            </span>
            <span className="text-[var(--muted)]">
              ต้นทุนเฉลี่ยรอบนี้: <strong className="text-[var(--primary-ink)]">{estUnitCost.toLocaleString('th-TH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ฿/{item.base_unit}</strong>
            </span>
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <label>
            Supplier
            <div className="flex gap-2">
              <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} className="flex-1 min-w-0">
                <option value="">- ไม่ระบุ -</option>
                {suppliers?.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
              </select>
              <button
                type="button"
                className="btn btn-soft btn-icon shrink-0"
                aria-label="เพิ่ม Supplier ใหม่"
                onClick={() => setSupplierModalOpen(true)}
              >
                <IconPlus width={17} height={17} />
              </button>
            </div>
          </label>
          <label>
            วันที่รับของเข้า
            <input type="date" max={todayIso()} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
        </div>

        <label>
          หมายเหตุ / เลขบิล
          <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="เช่น เลขใบเสร็จ / ช่องทางสั่งซื้อ" />
        </label>

        {error && <StatusBanner kind="err">{error}</StatusBanner>}

        <button type="submit" className="btn btn-primary w-full sm:w-auto mt-1" disabled={save.isPending}>
          {save.isPending ? 'กำลังบันทึก...' : 'บันทึกรับของเข้า'}
        </button>
      </form>

      {supplierModalOpen && (
        <SupplierModal
          supplier={null}
          onClose={() => setSupplierModalOpen(false)}
          onSaved={(id) => setSupplierId(id)}
        />
      )}
    </div>
  );
}
